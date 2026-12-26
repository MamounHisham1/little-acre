(() => {
  "use strict";

  const HP = window.HP;
  const H = window.ANIMAL_HELPERS;
  const {
    hexToRgb01, createTaperedLimb: _createTaperedLimbRaw, makeEye, createFeatherBladeGeo,
    createHairLock, makeSculptCoatMat, makeHornMat, makeWetNoseMat, sdChain, GROUND_Y
  } = H;
  const {
    smin, smax, sdSphere, sdEllipsoid, sdEllipsoidRotX,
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

  function groundGroup(group) {
    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group);
    if (Number.isFinite(box.min.y)) {
      group.position.y += GROUND_Y - box.min.y;
      group.updateMatrixWorld(true);
    }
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
      side: opts.side ?? THREE.DoubleSide,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(opts.normalScale ?? 0.34, opts.normalScale ?? 0.34),
      roughnessMap: pbr.roughnessMap,
      roughness: opts.roughness ?? 0.88,
      metalness: opts.metalness ?? 0.0,
      sheen: opts.sheen ?? 0.55,
      sheenRoughness: opts.sheenRoughness ?? 0.48,
      sheenColor: new THREE.Color(opts.sheenColor ?? hex),
      iridescence: opts.iridescence ?? 0.0,
      iridescenceIOR: opts.iridescenceIOR ?? 1.38,
      clearcoat: opts.clearcoat ?? 0.0,
      clearcoatRoughness: opts.clearcoatRoughness ?? 0.32
    });
    if (opts.envMapIntensity !== undefined) mat.envMapIntensity = opts.envMapIntensity;
    mat.userData.hpMatDone = true;
    return mat;
  }

  function makeDownMat(hex, opts = {}) {
    const pbr = HP.getMicroPBR("wool", opts.repX ?? 9, opts.repY ?? 9);
    const mat = new THREE.MeshPhysicalMaterial({
      color: hex,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(opts.normalScale ?? 0.20, opts.normalScale ?? 0.20),
      roughnessMap: pbr.roughnessMap,
      roughness: opts.roughness ?? 0.95,
      metalness: 0.0,
      sheen: opts.sheen ?? 0.92,
      sheenRoughness: opts.sheenRoughness ?? 0.85,
      sheenColor: new THREE.Color(opts.sheenColor ?? hex),
      envMapIntensity: opts.envMapIntensity ?? 0.46
    });
    mat.userData.hpMatDone = true;
    return mat;
  }

  // Basis helper matching animals_poultry.js: maps local +Y along dir and local +Z (convex outer face) toward outHint
  const _dir = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _fwd = new THREE.Vector3();
  const _mat4 = new THREE.Matrix4();
  function orientFeather(mesh, pos, dir, outHint) {
    mesh.position.copy(pos);
    _dir.copy(dir).normalize();
    _right.crossVectors(_dir, outHint);
    if (_right.lengthSq() < 1e-6) {
      _right.crossVectors(_dir, Math.abs(_dir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0));
    }
    _right.normalize();
    _fwd.crossVectors(_right, _dir).normalize();
    _mat4.makeBasis(_right, _dir, _fwd);
    mesh.quaternion.setFromRotationMatrix(_mat4);
  }

  // Articulated scaled avian foot with 3 forward toes, 1 rear hallux, curved talons & optional spur
  function addAvianLeg(parent, x, z, topY, legR, legMat, clawMat, opts = {}) {
    const side = x >= 0 ? 1 : -1;
    const fs = opts.footScale ?? 1.0;
    const grp = new THREE.Group();
    const ankleY = GROUND_Y + 0.010 * fs;
    const hockZ = z - (opts.hockBack ?? legR * 2.8);
    const hockY = lerp(ankleY, topY, 0.56);

    const shankGeo = createTaperedLimb([
      new THREE.Vector3(x, topY, z + legR * 0.48),
      new THREE.Vector3(x, hockY, hockZ),
      new THREE.Vector3(x, ankleY + 0.013 * fs, z + legR * 0.18),
      new THREE.Vector3(x, ankleY, z + legR * 0.45)
    ], legR * 1.32, legR * 0.90, opts.shankTSegs ?? 18, opts.shankRSegs ?? 14, { ridgeAmp: 0.06, ridgeFreq: 24 });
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
      const sx = x, sz = z + legR * 0.42;
      const tGeo = createTaperedLimb([
        new THREE.Vector3(sx, ankleY + (toe.back ? 0.006 * fs : 0.0015 * fs), sz),
        new THREE.Vector3(sx + dx * toe.len * 0.36, GROUND_Y + 0.0075 * fs, sz + dz * toe.len * 0.36),
        new THREE.Vector3(sx + dx * toe.len * 0.72, GROUND_Y + 0.0056 * fs, sz + dz * toe.len * 0.72),
        new THREE.Vector3(sx + dx * toe.len, GROUND_Y + 0.0038 * fs, sz + dz * toe.len)
      ], legR * 0.54, legR * 0.29, 12, 12, { ridgeAmp: 0.06, ridgeFreq: 14 });
      grp.add(new THREE.Mesh(tGeo, legMat));

      const cl = toe.len * 0.25;
      const cGeo = createTaperedLimb([
        new THREE.Vector3(sx + dx * toe.len * 0.96, GROUND_Y + 0.0048 * fs, sz + dz * toe.len * 0.96),
        new THREE.Vector3(sx + dx * (toe.len + cl * 0.6), GROUND_Y + 0.0054 * fs, sz + dz * (toe.len + cl * 0.6)),
        new THREE.Vector3(sx + dx * (toe.len + cl), GROUND_Y + 0.0009, sz + dz * (toe.len + cl))
      ], legR * 0.27, 0.0007, 12, 12);
      grp.add(new THREE.Mesh(cGeo, clawMat));
    }

    if (opts.spur) {
      const sy = lerp(ankleY, hockY, 0.42);
      const sz = lerp(z + legR * 0.18, hockZ, 0.42);
      const spurGeo = createTaperedLimb([
        new THREE.Vector3(x, sy, sz),
        new THREE.Vector3(x - side * legR * 1.4, sy + legR * 0.65, sz - legR * 2.1),
        new THREE.Vector3(x - side * legR * 2.5, sy + legR * 1.9, sz - legR * 3.5)
      ], legR * 0.50, 0.0012, 12, 12);
      grp.add(new THREE.Mesh(spurGeo, clawMat));
    }

    parent.add(grp);
    return grp;
  }

  // Contoured webbed waterfowl leg & scalloped arching swim web (scaled for chicks/adults)
  function addWebbedLeg(parent, x, z, topY, legR, footLen, footMat, clawMat, opts = {}) {
    const fs = opts.footScale ?? 1.0;
    const grp = new THREE.Group();
    const ankleY = GROUND_Y + 0.0085 * fs;
    const hockY = lerp(ankleY, topY, 0.55);
    const sz = z + legR * 0.30;

    const shankGeo = createTaperedLimb([
      new THREE.Vector3(x, topY, z),
      new THREE.Vector3(x, hockY, z - legR * 1.7),
      new THREE.Vector3(x, ankleY, sz)
    ], legR * 1.32, legR * 0.92, 14, 12, { ridgeAmp: 0.035, ridgeFreq: 18 });
    grp.add(new THREE.Mesh(shankGeo, footMat));

    const yaws = [-0.54, 0.0, 0.54];
    const lens = [footLen * 0.88, footLen, footLen * 0.88];
    for (let i = 0; i < 3; i++) {
      const dx = Math.sin(yaws[i]), dz = Math.cos(yaws[i]);
      const tGeo = createTaperedLimb([
        new THREE.Vector3(x, ankleY, sz),
        new THREE.Vector3(x + dx * lens[i] * 0.52, GROUND_Y + 0.0062 * fs, sz + dz * lens[i] * 0.52),
        new THREE.Vector3(x + dx * lens[i], GROUND_Y + 0.0036 * fs, sz + dz * lens[i])
      ], legR * 0.54, legR * 0.28, 12, 12);
      grp.add(new THREE.Mesh(tGeo, footMat));

      const cl = Math.max(0.0055, footLen * 0.14);
      const cGeo = createTaperedLimb([
        new THREE.Vector3(x + dx * lens[i] * 0.95, GROUND_Y + 0.0042 * fs, sz + dz * lens[i] * 0.95),
        new THREE.Vector3(x + dx * (lens[i] + cl), GROUND_Y + 0.0009, sz + dz * (lens[i] + cl))
      ], legR * 0.23, 0.0007, 12, 12);
      grp.add(new THREE.Mesh(cGeo, clawMat));
    }

    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    const p0x = Math.sin(yaws[0]) * lens[0], p0y = Math.cos(yaws[0]) * lens[0];
    const p1x = Math.sin(yaws[1]) * lens[1], p1y = Math.cos(yaws[1]) * lens[1];
    const p2x = Math.sin(yaws[2]) * lens[2], p2y = Math.cos(yaws[2]) * lens[2];
    shape.lineTo(p0x, p0y);
    shape.quadraticCurveTo((p0x + p1x) * 0.5, (p0y + p1y) * 0.44, p1x, p1y);
    shape.quadraticCurveTo((p1x + p2x) * 0.5, (p1y + p2y) * 0.44, p2x, p2y);
    shape.lineTo(0, 0);
    const webDepth = 0.0038 * fs;
    const bevel = 0.0014 * fs;
    const webGeo = HP.raw(() => new HP.Orig.ExtrudeGeometry(shape, {
      depth: webDepth,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 2,
      curveSegments: 14
    }));
    webGeo.rotateX(Math.PI * 0.5);
    const web = new THREE.Mesh(webGeo, footMat);
    web.position.set(x, GROUND_Y + webDepth + bevel + 0.0008, sz);
    grp.add(web);

    parent.add(grp);
    return grp;
  }

  // Dual-mandible curved sculpted pointed beak
  function addPointedBeak(parent, x, y, z, len, w, h, upperMat, droop = 0.009, lowerMat = null) {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    const upper = createTaperedLimb([
      new THREE.Vector3(0, h * 0.16, -0.003),
      new THREE.Vector3(0, h * 0.11, len * 0.48),
      new THREE.Vector3(0, -droop, len)
    ], h * 0.48, 0.0011, 14, 14, { flatX: w / Math.max(1e-4, h) });
    grp.add(new THREE.Mesh(upper, upperMat));
    const lower = createTaperedLimb([
      new THREE.Vector3(0, -h * 0.15, -0.002),
      new THREE.Vector3(0, -h * 0.15, len * 0.44),
      new THREE.Vector3(0, -h * 0.08 - droop * 0.42, len * 0.85)
    ], h * 0.34, 0.0011, 12, 12, { flatX: (w * 0.86) / Math.max(1e-4, h) });
    grp.add(new THREE.Mesh(lower, lowerMat || upperMat));
    parent.add(grp);
    return grp;
  }

  // Layered folded wing made of tiered overlapping rachis-shafted 3D feather blades aligned snugly along -Z
  function addLayeredWing(parent, side, origin, scale, mats, opts = {}) {
    const grp = new THREE.Group();
    grp.position.set(side * origin[0], origin[1], origin[2]);
    const droop = opts.droop ?? 0;
    const lenMul = opts.lenScale ?? 1.0;
    const widMul = opts.widScale ?? 1.0;
    const hug = opts.hug ?? 1.0;
    const segU = opts.segU ?? 10;
    const segV = opts.segV ?? 6;

    const tiers = opts.tiers || [
      { count: 9,  len: 0.210, wid: 0.044, yOff: -0.024, zOff: -0.046, xOff: 0.009, mat: mats[2] || mats[0] },
      { count: 9,  len: 0.158, wid: 0.045, yOff:  0.004, zOff: -0.016, xOff: 0.018, mat: mats[1] || mats[0] },
      { count: 10, len: 0.104, wid: 0.041, yOff:  0.028, zOff:  0.016, xOff: 0.025, mat: mats[0] }
    ];

    for (const tier of tiers) {
      const fLen = tier.len * scale * lenMul;
      const fWid = tier.wid * scale * widMul;
      const taper = tier.pointy !== undefined ? (tier.pointy ? 0.84 : 0.42) : (opts.pointy ? 0.80 : 0.44);
      const arch = fLen * (tier.archFrac ?? 0.19);
      const geo = createFeatherBladeGeo(fLen, fWid, fWid * 0.34, taper, arch, segU, segV);
      for (let i = 0; i < tier.count; i++) {
        const t = i / Math.max(1, tier.count - 1);
        const m = new THREE.Mesh(geo, tier.matFn ? tier.matFn(i, t) : tier.mat);
        const ySpan = (tier.ySpan ?? 0.052) * scale;
        const zSpan = (tier.zSpan ?? 0.042) * scale;
        const px = side * (tier.xOff * scale * hug + Math.sin(t * Math.PI) * 0.009 * scale * hug - t * 0.007 * scale);
        const py = tier.yOff * scale + (0.5 - t) * ySpan;
        const pz = tier.zOff * scale - t * zSpan;
        // Sweep blade +Y backward along -Z hugging flank ribcage; convex +Z faces outward along side
        const dirX = -side * (0.14 + t * 0.14);
        const dirY = (tier.baseDirY ?? -0.15) - droop * 0.65 + (0.45 - t) * (tier.fanSpread ?? 0.38);
        const dirZ = -0.96 + Math.abs(droop) * 0.14;
        orientFeather(
          m,
          new THREE.Vector3(px, py, pz),
          new THREE.Vector3(dirX, dirY, dirZ),
          new THREE.Vector3(side * 0.96, 0.24 + (0.5 - t) * 0.24, 0.08)
        );
        grp.add(m);
      }
    }
    parent.add(grp);
    return grp;
  }

  // Soft pillowy stubby downy wing nub for baby chicks/ducklings (aligned along -Z, zero spiky pins)
  function addDownWingNub(parent, side, origin, size, mainMat, tipMat) {
    const grp = new THREE.Group();
    grp.position.set(side * origin[0], origin[1], origin[2]);
    const [sx, sy, sz] = size;

    const padGeo = HP.raw(() => new HP.Orig.SphereGeometry(1, 28, 22));
    const mainPad = new THREE.Mesh(padGeo, mainMat);
    mainPad.scale.set(sx, sy, sz);
    mainPad.position.set(side * sx * 0.22, -sy * 0.12, -sz * 0.42);
    mainPad.rotation.set(-0.24, -side * 0.18, -side * 0.14);
    grp.add(mainPad);

    const upperPuff = new THREE.Mesh(padGeo, mainMat);
    upperPuff.scale.set(sx * 0.92, sy * 0.78, sz * 0.72);
    upperPuff.position.set(side * sx * 0.34, sy * 0.24, -sz * 0.14);
    upperPuff.rotation.set(-0.14, -side * 0.12, -side * 0.10);
    grp.add(upperPuff);

    const tipNub = new THREE.Mesh(padGeo, tipMat || mainMat);
    tipNub.scale.set(sx * 0.68, sy * 0.56, sz * 0.62);
    tipNub.position.set(-side * sx * 0.02, -sy * 0.26, -sz * 0.96);
    tipNub.rotation.set(-0.18, -side * 0.28, -side * 0.10);
    grp.add(tipNub);

    parent.add(grp);
    return grp;
  }

  // Smooth curved low-poly quill shaft matching createFeatherBladeGeo's exact longitudinal arch (-v^1.75 * archZ)
  function createArchedQuillGeo(len, rBase, rTip, archZ, tSegs = 6, rSegs = 5) {
    const pos = [];
    const uvs = [];
    const idx = [];
    const stride = rSegs + 1;
    for (let i = 0; i <= tSegs; i++) {
      const v = i / tSegs;
      const y = v * len;
      const z = -Math.pow(v, 1.75) * archZ;
      const r = lerp(rBase, rTip, Math.pow(v, 0.85));
      for (let j = 0; j <= rSegs; j++) {
        const a = (j / rSegs) * Math.PI * 2;
        pos.push(Math.cos(a) * r, y, z + Math.sin(a) * r);
        uvs.push(j / rSegs, v);
      }
    }
    for (let i = 0; i < tSegs; i++) {
      for (let j = 0; j < rSegs; j++) {
        const a = i * stride + j;
        const b = a + stride;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1));
    geo.computeVertexNormals();
    geo.userData.hpUpgraded = true;
    return geo;
  }

  // Helper to evaluate imbricated dark-rimmed plumage scallop factor (0 = pale core, 1 = crisp dark arc border)
  function scallopRim(u, v, freqU, freqV) {
    const row = Math.floor(v * freqV);
    const vf = v * freqV - row;
    const uShift = u * freqU + (row & 1) * 0.5;
    const uf = (uShift - Math.floor(uShift)) - 0.5;
    const r = Math.hypot(uf * 1.18, vf * 0.96);
    return smoothstep(clamp((r - 0.50) * 7.5, 0, 1)) * smoothstep(clamp((0.86 - r) * 8.0, 0, 1));
  }

  // =========================================================================
  // 1. CALIFORNIA QUAIL (Callipepla californica)
  // =========================================================================
  function buildQuail() {
    const group = new THREE.Group();
    const bodyPivot = new THREE.Group();
    bodyPivot.position.set(0, 0.218, -0.006);
    const bodyContent = new THREE.Group();
    bodyContent.position.set(0, -0.218, 0.006);
    bodyPivot.add(bodyContent);
    group.add(bodyPivot);
    const idleParts = [];

    const eyeX = 0.0295, eyeY = 0.431, eyeZ = 0.119, eyeR = 0.0080;

    function quailSDF(px, py, pz) {
      const ax = Math.abs(px);
      // Plump rounded teardrop ground-gamebird torso
      let d = sdEllipsoidRotX(px, py, pz, 0, 0.288, 0.002, 0.094, 0.089, 0.124, 0.28);
      // Generous rounded slate-blue breast
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.290, 0.070, 0.085, 0.082, 0.082), 0.052);
      // Full low scalloped belly
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.248, 0.016, 0.082, 0.056, 0.094), 0.044);
      // Compact rounded rump sloping gently backward
      d = smin(d, sdRoundCone(px, py, pz, 0, 0.294, -0.068, 0, 0.278, -0.142, 0.068, 0.027), 0.042);
      // Short sturdy tucked neck into domed round quail head
      const neck = sdChain(px, py, pz, [
        [0, 0.336, 0.074, 0.060],
        [0, 0.386, 0.094, 0.044],
        [0, 0.425, 0.103, 0.036]
      ], 0.030, 0.96);
      d = smin(d, neck, 0.040);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.431, 0.109, 0.0355, 0.0355, 0.0425), 0.022);
      // Soft feathered drumstick tufts
      d = smin(d, sdRoundCone(ax, py, pz, 0.042, 0.236, -0.006, 0.042, 0.194, -0.008, 0.033, 0.014), 0.022);
      // Soft orbital eye sockets
      d = smax(d, -sdSphere(ax, py, pz, eyeX + 0.0025, eyeY, eyeZ + 0.002, eyeR * 1.12), 0.006);
      // Delicate scalloped belly/breast plumage micro-relief
      const bellyZone = smoothstep(clamp((0.39 - py) * 14, 0, 1));
      const plum = Math.sin(py * 126 + Math.cos(px * 92 + pz * 72) * 1.6) * 0.0014 * bellyZone;
      d += plum + (fbm3(px * 26, py * 26, pz * 26, 2) - 0.5) * 0.0014;
      return d;
    }

    const colSlate     = hexToRgb01(0x4c6e8a);
    const colSlateLt   = hexToRgb01(0x6e90ab);
    const colOlive     = hexToRgb01(0x6c6148);
    const colOliveDk   = hexToRgb01(0x4d4534);
    const colBuff      = hexToRgb01(0xe7ca96);
    const colChestnut  = hexToRgb01(0x9b431f);
    const colScaleEdge = hexToRgb01(0x261a12);
    const colCrown     = hexToRgb01(0x4b3322);
    const colForeGold  = hexToRgb01(0xd2ba89);
    const colMaskBlk   = hexToRgb01(0x151313);
    const colCream     = hexToRgb01(0xf8f3e6);

    const bodyGeo = HP.buildSDFMesh(quailSDF, { min: [-0.125, 0.172, -0.175], max: [0.125, 0.490, 0.175] }, {
      resolution: 130, pad: 0.022, smoothPasses: 2, projectSteps: 1, uvScale: 4.0, ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        const n = fbm3(x * 22, y * 22, z * 22, 2);

        // Mottled olive-brown dorsal mantle & rump
        mixRGB(out, colOliveDk, colOlive, smoothstep(clamp(0.45 + (n - 0.5) * 1.15 + ny * 0.35, 0, 1)));

        // Creamy-white elongated streak teardrops along olive flank sides
        const flankMask = smoothstep(clamp((ax - 0.056) * 34, 0, 1))
          * smoothstep(clamp((0.32 - y) * 26, 0, 1))
          * smoothstep(clamp((y - 0.225) * 30, 0, 1))
          * smoothstep(clamp((0.068 - z) * 26, 0, 1));
        const streak = smoothstep(clamp((Math.sin(y * 195 + z * 34 + (n - 0.5) * 2.4) - 0.64) * 5.0, 0, 1));
        mixRGB(out, out, colCream, flankMask * streak * 0.85);

        // Rich slate-blue breast & lower neck
        const breastMask = smoothstep(clamp((z - 0.015) * 22, 0, 1))
          * smoothstep(clamp((y - 0.278) * 30, 0, 1))
          * smoothstep(clamp((0.408 - y) * 28, 0, 1));
        mixRGB(out, out, colSlate, breastMask * 0.96);
        mixRGB(out, out, colSlateLt, breastMask * smoothstep(clamp(nz * 0.6 + 0.3, 0, 1)) * 0.36);

        // Warm scalloped creamy-buff belly with rich chestnut center patch
        const bellyMask = smoothstep(clamp((0.295 - y) * 28, 0, 1))
          * smoothstep(clamp((0.080 - ax) * 28, 0, 1))
          * smoothstep(clamp((z + 0.075) * 20, 0, 1));
        const chestPatch = bellyMask
          * smoothstep(clamp((0.048 - ax) * 38, 0, 1))
          * smoothstep(clamp((0.058 - Math.abs(z - 0.022)) * 28, 0, 1))
          * smoothstep(clamp((0.266 - y) * 42, 0, 1));
        const bCol = [colBuff[0], colBuff[1], colBuff[2]];
        mixRGB(bCol, bCol, colChestnut, chestPatch * 0.88);
        const rim = scallopRim(x, y * 0.85 + z * 0.45, 34, 42);
        mixRGB(bCol, bCol, colScaleEdge, rim * 0.86);
        mixRGB(out, out, bCol, bellyMask);

        // Speckled scaly slate-grey nape/hindneck collar
        const napeMask = smoothstep(clamp((y - 0.358) * 34, 0, 1))
          * smoothstep(clamp((0.432 - y) * 34, 0, 1))
          * smoothstep(clamp((0.098 - z) * 34, 0, 1));
        const napeRim = scallopRim(Math.atan2(x, z - 0.098) * 0.045, y, 58, 72);
        const napeCol = [colSlateLt[0], colSlateLt[1], colSlateLt[2]];
        mixRGB(napeCol, napeCol, colCream, smoothstep(clamp((0.35 - napeRim) * 4, 0, 1)) * 0.42);
        mixRGB(napeCol, napeCol, colMaskBlk, napeRim * 0.78);
        mixRGB(out, out, napeCol, napeMask);

        // Warm deep-brown rounded crown cap
        const crownMask = smoothstep(clamp((y - 0.436) * 58, 0, 1))
          * smoothstep(clamp((0.136 - z) * 44, 0, 1));
        mixRGB(out, out, colCrown, crownMask);

        // Soft golden-tan forehead patch leading to plume base
        const foreMask = smoothstep(clamp((y - 0.438) * 62, 0, 1))
          * smoothstep(clamp((z - 0.128) * 65, 0, 1));
        mixRGB(out, out, colForeGold, foreMask);

        // Bold creamy-white upper eyebrow / forehead border crescent stripe
        const browDist = Math.abs((y - 0.442) + (z - 0.124) * 0.18 + Math.max(0, 0.106 - z) * 0.55);
        const browMask = smoothstep(clamp((0.0056 - browDist) * 360, 0, 1))
          * smoothstep(clamp((z - 0.082) * 52, 0, 1))
          * smoothstep(clamp((0.464 - y) * 90, 0, 1));
        mixRGB(out, out, colCream, browMask);

        // Crisp jet-black throat mask framed neatly by creamy-white crescent stripe!
        const maskDist = Math.hypot(ax * 0.92, (y - 0.415) * 1.08, (z - 0.146) * 0.78);
        const outerCream = smoothstep(clamp((0.0455 - maskDist) * 260, 0, 1))
          * smoothstep(clamp((0.440 - y) * 95, 0, 1))
          * smoothstep(clamp((z - 0.095) * 55, 0, 1));
        const innerBlack = smoothstep(clamp((0.0365 - maskDist) * 280, 0, 1))
          * smoothstep(clamp((0.437 - y) * 105, 0, 1))
          * smoothstep(clamp((z - 0.102) * 55, 0, 1));
        mixRGB(out, out, colCream, outerCream);
        mixRGB(out, out, colMaskBlk, innerBlack);

        // Delicate white lower throat rim accent along chest transition
        const chinRim = smoothstep(clamp((0.0044 - Math.abs(y - 0.379 - ax * 0.46)) * 380, 0, 1))
          * smoothstep(clamp((z - 0.106) * 50, 0, 1))
          * smoothstep(clamp((0.036 - ax) * 70, 0, 1));
        mixRGB(out, out, colCream, chinRim);
      }
    });
    bodyContent.add(new THREE.Mesh(bodyGeo, makeSculptCoatMat("feather", {
      repX: 9, repY: 9, normalScale: 0.34, roughness: 0.90, sheen: 0.52, sheenColor: 0xcfdbe6
    })));

    // Snug layered -Z-swept 3D feathered quail wings (olive-brown with warm buff covert trim)
    const fCovTop = makeFeatherMat(0x6b5f46, { sheenColor: 0xb8aa8a });
    const fCovMid = makeFeatherMat(0x887654, { sheenColor: 0xe6d3aa });
    const fPrim   = makeFeatherMat(0x4b4233, { sheenColor: 0x877b64 });
    for (const s of [-1, 1]) {
      const w = addLayeredWing(bodyContent, s, [0.080, 0.296, 0.022], 0.64, [fCovTop, fCovMid, fPrim], {
        droop: -0.04,
        lenScale: 0.94,
        hug: 0.92
      });
      idleParts.push({ mesh: w, axis: "z", base: 0, freq: 2.3, amp: 0.038, phase: s > 0 ? 0 : 0.45 });
    }

    // Compact rounded stub fan tail sweeping slightly downward-back
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.278, -0.134);
    const fTailSlate = makeFeatherMat(0x4c545c, { sheenColor: 0x8d97a1 });
    const tGeoA = createFeatherBladeGeo(0.086, 0.024, 0.006, 0.36, 0.012, 10, 6);
    const tGeoB = createFeatherBladeGeo(0.062, 0.022, 0.005, 0.42, 0.009, 8, 6);
    for (let row = 0; row < 2; row++) {
      const n = row === 0 ? 9 : 7;
      for (let i = 0; i < n; i++) {
        const u = (i / (n - 1) - 0.5) * 2;
        const m = new THREE.Mesh(row === 0 ? tGeoA : tGeoB, row === 0 ? fTailSlate : fCovTop);
        orientFeather(
          m,
          new THREE.Vector3(u * 0.017, row * 0.007 - Math.abs(u) * 0.004, row * 0.006),
          new THREE.Vector3(u * 0.26, -0.22 + row * 0.10, -0.94),
          new THREE.Vector3(u * 0.22, 0.95, -0.18)
        );
        tailPivot.add(m);
      }
    }
    bodyContent.add(tailPivot);
    idleParts.push({ mesh: tailPivot, axis: "x", base: 0, freq: 2.6, amp: 0.065, phase: 0.3 });

    // Signature California Quail forward-drooping teardrop black head plume topknot (stacked quills + bulbous tear bob)
    const plumePivot = new THREE.Group();
    plumePivot.position.set(0, 0.461, 0.123);
    const plumeMat = makeFeatherMat(0x111012, {
      roughness: 0.44, metalness: 0.08, sheen: 0.85, sheenColor: 0x4c5870, clearcoat: 0.24
    });
    for (let i = 0; i < 6; i++) {
      const f = i / 5;
      const spreadX = (f - 0.5) * 0.0028;
      const lift = f * 0.007;
      const reach = f * 0.009;
      const lock = HP.raw(() => createHairLock([
        new THREE.Vector3(spreadX * 0.35, -0.004, -f * 0.003),
        new THREE.Vector3(spreadX * 0.65, 0.032 + lift * 0.5, 0.010 + reach * 0.35),
        new THREE.Vector3(spreadX * 0.85, 0.056 + lift, 0.034 + reach * 0.72),
        new THREE.Vector3(spreadX * 0.50, 0.044 + lift * 0.65, 0.056 + reach),
        new THREE.Vector3(spreadX * 0.20, 0.025 + lift * 0.35, 0.064 + reach * 1.06)
      ], 0.0014, 0.0056, plumeMat, { tubularSegs: 14, radialSegs: 12, flatX: 0.68, flatZ: 1.38, twist: 0.2 }));
      plumePivot.add(lock);
    }
    // Sculpted bulbous feathered teardrop bob nested seamlessly at plume apex
    const bobGeo = HP.raw(() => new HP.Orig.SphereGeometry(0.0115, 18, 14));
    const bobPos = bobGeo.attributes.position;
    for (let i = 0; i < bobPos.count; i++) {
      const vx = bobPos.getX(i), vy = bobPos.getY(i), vz = bobPos.getZ(i);
      const t = clamp((vy + 0.0115) / 0.023, 0, 1);
      const tear = Math.pow(1 - t * 0.78, 0.72) * (0.45 + 0.92 * Math.sin(t * Math.PI));
      bobPos.setXYZ(i, vx * 0.58 * tear, vy * 1.48, vz * 0.98 * tear);
    }
    bobGeo.computeVertexNormals();
    const bob = new THREE.Mesh(bobGeo, plumeMat);
    bob.position.set(0, 0.035, 0.064);
    bob.rotation.set(-0.46, 0, 0);
    plumePivot.add(bob);

    const tipBlade = new THREE.Mesh(createFeatherBladeGeo(0.034, 0.016, 0.005, 0.32, 0.009, 8, 6), plumeMat);
    orientFeather(
      tipBlade,
      new THREE.Vector3(0, 0.054, 0.044),
      new THREE.Vector3(0, -0.74, 0.68),
      new THREE.Vector3(0, 0.68, 0.74)
    );
    plumePivot.add(tipBlade);
    bodyContent.add(plumePivot);
    idleParts.push({ mesh: plumePivot, axis: "x", base: 0, freq: 3.3, amp: 0.11, phase: 0.15 });

    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x26150b, { lidColor: 0x191716 });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(0, s * 1.12, 0);
      bodyContent.add(eye);
    }

    const beakMat = makeHornMat(0x23201f, 0.30);
    addPointedBeak(bodyContent, 0, 0.427, 0.145, 0.027, 0.015, 0.016, beakMat, 0.0075);

    const legMat = makeHornMat(0x4c4f54, 0.52);
    const clawMat = makeHornMat(0x262526, 0.40);
    addAvianLeg(group,  0.042, -0.008, 0.208, 0.0066, legMat, clawMat, { toeLen: 0.052, hockBack: 0.018, footScale: 0.80 });
    addAvianLeg(group, -0.042, -0.008, 0.208, 0.0066, legMat, clawMat, { toeLen: 0.052, hockBack: 0.018, footScale: 0.80 });

    idleParts.push({ mesh: bodyPivot, axis: "x", base: 0, freq: 2.1, amp: 0.028, phase: 0.0 });
    groundGroup(group);
    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 2. PIGEON / ROCK DOVE (Columba livia)
  // =========================================================================
  function buildPigeon() {
    const group = new THREE.Group();
    const bodyPivot = new THREE.Group();
    bodyPivot.position.set(0, 0.218, -0.010);
    const bodyContent = new THREE.Group();
    bodyContent.position.set(0, -0.218, 0.010);
    bodyPivot.add(bodyContent);
    group.add(bodyPivot);
    const idleParts = [];

    const eyeX = 0.0265, eyeY = 0.459, eyeZ = 0.142, eyeR = 0.0074;

    function pigeonSDF(px, py, pz) {
      const ax = Math.abs(px);
      // Sleek fusiform dove torso angled proudly upward
      let d = sdEllipsoidRotX(px, py, pz, 0, 0.296, 0.002, 0.080, 0.074, 0.148, 0.36);
      // Full proudly arched dove chest
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.314, 0.082, 0.077, 0.077, 0.084), 0.048);
      // Graceful tapered tail root
      d = smin(d, sdRoundCone(px, py, pz, 0, 0.278, -0.092, 0, 0.246, -0.184, 0.055, 0.022), 0.044);
      // Arched thick-based pigeon neck into neat rounded dove head
      const neck = sdChain(px, py, pz, [
        [0, 0.352, 0.096, 0.055],
        [0, 0.402, 0.118, 0.042],
        [0, 0.445, 0.125, 0.032]
      ], 0.030, 0.96);
      d = smin(d, neck, 0.042);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.456, 0.132, 0.0308, 0.0305, 0.0395), 0.022);
      // Tucked feathered thigh stubs
      d = smin(d, sdRoundCone(ax, py, pz, 0.038, 0.240, -0.010, 0.038, 0.200, -0.012, 0.029, 0.013), 0.020);
      // Crisp small eye sockets
      d = smax(d, -sdSphere(ax, py, pz, eyeX + 0.0022, eyeY, eyeZ + 0.0018, eyeR * 1.12), 0.0055);
      // Silky sleek fine plumage contour
      d += (fbm3(px * 24, py * 24, pz * 24, 2) - 0.5) * 0.0011;
      return d;
    }

    const colDove      = hexToRgb01(0x9aa5b1);
    const colDoveLt    = hexToRgb01(0xbcc6d0);
    const colSlateHead = hexToRgb01(0x4a5562);
    const colRumpWhite = hexToRgb01(0xeaeef2);
    const colTailDark  = hexToRgb01(0x282d35);
    const colIridGreen = hexToRgb01(0x169e74);
    const colIridViol  = hexToRgb01(0x9b3c9c);
    const colIridTeal  = hexToRgb01(0x1da89c);

    const bodyGeo = HP.buildSDFMesh(pigeonSDF, { min: [-0.096, 0.184, -0.208], max: [0.096, 0.496, 0.182] }, {
      resolution: 138, pad: 0.022, smoothPasses: 2, projectSteps: 1, uvScale: 4.0, ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const n = fbm3(x * 20, y * 20, z * 20, 2);
        // Crisp dove-grey body shifting softly lighter on belly & wingside
        mixRGB(out, colDoveLt, colDove, smoothstep(clamp(ny * 0.6 + 0.52, 0, 1)));
        // Classic bright white-pearl lower back / upper rump patch of Columba livia
        const rumpPatch = smoothstep(clamp((-z - 0.068) * 32, 0, 1))
          * smoothstep(clamp((z + 0.155) * 30, 0, 1))
          * smoothstep(clamp((ny - 0.24) * 5.0, 0, 1));
        mixRGB(out, out, colRumpWhite, rumpPatch * 0.92);
        // Slate tail base darkening
        mixRGB(out, out, colTailDark, smoothstep(clamp((-z - 0.148) * 32, 0, 1)) * 0.72);
        // Rich darker blue-slate head & throat
        const headMask = smoothstep(clamp((y - 0.412) * 38, 0, 1));
        mixRGB(out, out, colSlateHead, headMask * 0.94);

        // Glossy iridescent emerald-green and violet-magenta neck collar sheen
        const collarBand = smoothstep(clamp((y - 0.346) * 44, 0, 1))
          * smoothstep(clamp((0.428 - y) * 44, 0, 1));
        if (collarBand > 0.001) {
          const bandT = clamp((y - 0.348) / 0.078, 0, 1);
          const angleShift = 0.5 + 0.5 * Math.sin(bandT * Math.PI * 2.1 + Math.abs(nx) * 2.4 + (n - 0.5) * 1.1);
          const iridCol = [0, 0, 0];
          mixRGB(iridCol, colIridViol, colIridGreen, smoothstep(angleShift));
          mixRGB(iridCol, iridCol, colIridTeal, smoothstep(clamp(Math.abs(nx) - 0.35, 0, 1)) * 0.42);
          // Upper throat leans emerald, lower collar breast edge glows amethyst-violet
          const lowerViol = smoothstep(clamp((0.42 - bandT) * 3.8, 0, 1)) * 0.55;
          mixRGB(iridCol, iridCol, colIridViol, lowerViol);
          const upperEm = smoothstep(clamp((bandT - 0.58) * 3.8, 0, 1)) * 0.55;
          mixRGB(iridCol, iridCol, colIridGreen, upperEm);
          mixRGB(out, out, iridCol, collarBand * 0.90);
        }
      }
    });
    const pigeonBodyMat = makeSculptCoatMat("feather", {
      repX: 9, repY: 9, normalScale: 0.26, roughness: 0.72, metalness: 0.06,
      sheen: 0.74, sheenColor: 0x9ce8d4, clearcoat: 0.14, clearcoatRoughness: 0.38
    });
    pigeonBodyMat.iridescence = 0.42;
    pigeonBodyMat.iridescenceIOR = 1.44;
    bodyContent.add(new THREE.Mesh(bodyGeo, pigeonBodyMat));

    // Snug subtle collar ring of gleaming iridescent emerald & violet-magenta neck feathers
    const fCollarGreen = makeFeatherMat(0x19966f, {
      iridescence: 1.0, iridescenceIOR: 1.48, metalness: 0.26, roughness: 0.34, sheen: 0.85, sheenColor: 0x62f2c8
    });
    const fCollarViol = makeFeatherMat(0x8e3a92, {
      iridescence: 1.0, iridescenceIOR: 1.48, metalness: 0.24, roughness: 0.36, sheen: 0.85, sheenColor: 0xe688ea
    });
    const neckBladeGeo = createFeatherBladeGeo(0.036, 0.017, 0.004, 0.40, 0.008, 6, 5);
    for (let ring = 0; ring < 2; ring++) {
      const cnt = 14;
      const ry = 0.406 - ring * 0.025;
      const rad = 0.041 + ring * 0.009;
      const cz = 0.116 - ring * 0.009;
      for (let i = 0; i < cnt; i++) {
        const a = (i / cnt) * Math.PI * 2 + ring * 0.22;
        const m = new THREE.Mesh(neckBladeGeo, ring === 0 ? fCollarGreen : fCollarViol);
        orientFeather(
          m,
          new THREE.Vector3(Math.sin(a) * rad, ry, cz + Math.cos(a) * rad),
          new THREE.Vector3(Math.sin(a) * 0.34, -0.89, Math.cos(a) * 0.30),
          new THREE.Vector3(Math.sin(a), 0.32, Math.cos(a))
        );
        bodyContent.add(m);
      }
    }

    // Sleek snug layered -Z-swept dove-grey wings with iconic DOUBLE CHARCOAL WING BARS
    const fDoveWing = makeFeatherMat(0xa1acb8, { roughness: 0.78, sheenColor: 0xdce5ee });
    const fDoveMid  = makeFeatherMat(0x8e99a6, { roughness: 0.80, sheenColor: 0xcbd5e0 });
    const fCharBar  = makeFeatherMat(0x1c2026, { roughness: 0.64, sheenColor: 0x4b5563 });
    const fPrimary  = makeFeatherMat(0x3b424c, { roughness: 0.70, sheenColor: 0x717d8c });

    const pigeonWingTiers = [
      // Long sleek tapered slate-charcoal primary flight feathers projecting toward tail
      { count: 8,  len: 0.272, wid: 0.038, yOff: -0.026, zOff: -0.056, xOff: 0.006, mat: fPrimary, pointy: true, ySpan: 0.036, zSpan: 0.038, baseDirY: -0.22, fanSpread: 0.26 },
      // Dove-grey secondary margin showing between bar 2 & primary tips
      { count: 9,  len: 0.205, wid: 0.041, yOff: -0.006, zOff: -0.028, xOff: 0.013, mat: fDoveMid, pointy: false, ySpan: 0.044, zSpan: 0.036, baseDirY: -0.19, fanSpread: 0.30 },
      // BOLD REAR CHARCOAL WING BAR (#2 — greater covert tips)
      { count: 9,  len: 0.168, wid: 0.042, yOff:  0.003, zOff: -0.015, xOff: 0.017, mat: fCharBar, pointy: false, ySpan: 0.046, zSpan: 0.035, baseDirY: -0.17, fanSpread: 0.31 },
      // Crisp bright dove-grey inter-bar spacing band
      { count: 9,  len: 0.142, wid: 0.043, yOff:  0.012, zOff: -0.002, xOff: 0.021, mat: fDoveWing, pointy: false, ySpan: 0.047, zSpan: 0.034, baseDirY: -0.15, fanSpread: 0.32 },
      // BOLD FRONT CHARCOAL WING BAR (#1 — median covert tips)
      { count: 9,  len: 0.116, wid: 0.042, yOff:  0.020, zOff:  0.010, xOff: 0.0245, mat: fCharBar, pointy: false, ySpan: 0.046, zSpan: 0.032, baseDirY: -0.13, fanSpread: 0.32 },
      // Smooth rounded dove-grey lesser shoulder coverts
      { count: 10, len: 0.092, wid: 0.040, yOff:  0.030, zOff:  0.024, xOff: 0.028, mat: fDoveWing, pointy: false, ySpan: 0.044, zSpan: 0.030, baseDirY: -0.10, fanSpread: 0.32 }
    ];
    for (const s of [-1, 1]) {
      const w = addLayeredWing(bodyContent, s, [0.064, 0.304, 0.022], 0.80, null, {
        tiers: pigeonWingTiers,
        hug: 0.88,
        segU: 8,
        segV: 5
      });
      idleParts.push({ mesh: w, axis: "z", base: 0, freq: 1.9, amp: 0.030, phase: s > 0 ? 0 : 0.5 });
    }

    // Rounded flat slate-grey tail fan with crisp dark charcoal terminal band
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.246, -0.172);
    const fTailBase = makeFeatherMat(0x7c8794, { roughness: 0.80, sheenColor: 0xbac5d1 });
    const fTailEdge = makeFeatherMat(0xdce2e8, { roughness: 0.82 });
    const tTipGeo  = createFeatherBladeGeo(0.156, 0.030, 0.004, 0.24, 0.009, 9, 5);
    const tMidGeo  = createFeatherBladeGeo(0.116, 0.031, 0.005, 0.26, 0.007, 8, 5);
    const tCovGeo  = createFeatherBladeGeo(0.068, 0.026, 0.004, 0.36, 0.006, 6, 5);
    const rectCount = 11;
    for (let i = 0; i < rectCount; i++) {
      const u = (i / (rectCount - 1) - 0.5) * 2;
      const arcLenScale = 1.0 - u * u * 0.10;
      const outerEdge = (i === 0 || i === rectCount - 1);
      // Dark-tipped full rectrix
      const mTip = new THREE.Mesh(tTipGeo, fCharBar);
      mTip.scale.set(1, arcLenScale, 1);
      orientFeather(
        mTip,
        new THREE.Vector3(u * 0.022, -Math.abs(u) * 0.004, (i % 2) * 0.0015),
        new THREE.Vector3(u * 0.34, -0.22, -0.94),
        new THREE.Vector3(u * 0.16, 0.97, -0.20)
      );
      tailPivot.add(mTip);
      // Slightly shorter overlapping dove-grey body creating razor-crisp sub-terminal dark band
      const mMid = new THREE.Mesh(tMidGeo, outerEdge ? fTailEdge : fTailBase);
      mMid.scale.set(1, arcLenScale, 1);
      orientFeather(
        mMid,
        new THREE.Vector3(u * 0.022, 0.0024 - Math.abs(u) * 0.004, 0.001 + (i % 2) * 0.0012),
        new THREE.Vector3(u * 0.34, -0.22, -0.94),
        new THREE.Vector3(u * 0.16, 0.97, -0.20)
      );
      tailPivot.add(mMid);
    }
    for (let i = 0; i < 7; i++) {
      const u = (i / 6 - 0.5) * 2;
      const mc = new THREE.Mesh(tCovGeo, fDoveWing);
      orientFeather(
        mc,
        new THREE.Vector3(u * 0.018, 0.009, 0.008),
        new THREE.Vector3(u * 0.28, -0.18, -0.95),
        new THREE.Vector3(u * 0.15, 0.98, -0.16)
      );
      tailPivot.add(mc);
    }
    bodyContent.add(tailPivot);
    idleParts.push({ mesh: tailPivot, axis: "x", base: 0, freq: 2.2, amp: 0.048, phase: 0.4 });

    // Bright amber-orange iris eyes with pale dove-grey orbital ring lid
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0xf27916, { lidColor: 0xc9cfd6 });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(0, s * 1.16, 0);
      bodyContent.add(eye);
    }

    // Delicate slender dark beak with prominent creamy-white bilobed fleshy cere bump at base
    const beakMat = makeHornMat(0x23262b, 0.28);
    addPointedBeak(bodyContent, 0, 0.453, 0.166, 0.036, 0.0115, 0.0115, beakMat, 0.0042);

    const cereMat = makeWetNoseMat(0xf4eee2);
    cereMat.roughness = 0.50;
    cereMat.clearcoat = 0.22;
    const cereGeo = HP.raw(() => new HP.Orig.SphereGeometry(0.0062, 14, 12));
    for (const s of [-1, 1]) {
      const lobe = new THREE.Mesh(cereGeo, cereMat);
      lobe.scale.set(0.92, 0.68, 1.32);
      lobe.position.set(s * 0.0038, 0.4582, 0.171);
      lobe.rotation.set(0.24, s * 0.22, -s * 0.24);
      bodyContent.add(lobe);
    }

    // Coral-pink avian legs & dark keratin nails
    const footMat = makeHornMat(0xd65b67, 0.46);
    const clawMat = makeHornMat(0x282426, 0.38);
    addAvianLeg(group,  0.038, -0.012, 0.214, 0.0064, footMat, clawMat, { toeLen: 0.056, hockBack: 0.019, footScale: 0.78 });
    addAvianLeg(group, -0.038, -0.012, 0.214, 0.0064, footMat, clawMat, { toeLen: 0.056, hockBack: 0.019, footScale: 0.78 });

    // Classic gentle pigeon walking head/chest bob
    idleParts.push({ mesh: bodyPivot, axis: "x", base: 0, freq: 3.1, amp: 0.030, phase: 0.0 });
    groundGroup(group);
    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 3. INDIAN BLUE PEACOCK (Pavo cristatus) — HERO SHOWSTOPPER
  // =========================================================================
  function buildPeacock() {
    const group = new THREE.Group();
    const bodyPivot = new THREE.Group();
    bodyPivot.position.set(0, 0.365, -0.008);
    const bodyContent = new THREE.Group();
    bodyContent.position.set(0, -0.365, 0.008);
    bodyPivot.add(bodyContent);
    group.add(bodyPivot);
    const idleParts = [];

    const eyeX = 0.0235, eyeY = 0.918, eyeZ = 0.230, eyeR = 0.0072;

    function peacockSDF(px, py, pz) {
      const ax = Math.abs(px);
      // Graceful regal sculpted body angled proudly upward
      let d = sdEllipsoidRotX(px, py, pz, 0, 0.496, 0.012, 0.116, 0.106, 0.194, 0.34);
      // Full arched royal cobalt breast
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.518, 0.118, 0.102, 0.112, 0.104), 0.056);
      // Elevated rump cushion anchoring the towering tail fan
      d = smin(d, sdRoundCone(px, py, pz, 0, 0.516, -0.100, 0, 0.576, -0.196, 0.094, 0.056), 0.052);
      // Slender majestic sweeping S-curved neck
      const neck = sdChain(px, py, pz, [
        [0, 0.568, 0.140, 0.067],
        [0, 0.654, 0.172, 0.043],
        [0, 0.750, 0.168, 0.032],
        [0, 0.840, 0.184, 0.0275],
        [0, 0.902, 0.204, 0.0275]
      ], 0.036, 0.94);
      d = smin(d, neck, 0.048);
      // Refined sleek narrow regal peacock head
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.914, 0.220, 0.0268, 0.0275, 0.0445), 0.020);
      // Sturdy feathered upper thighs
      d = smin(d, sdRoundCone(ax, py, pz, 0.060, 0.410, -0.006, 0.060, 0.346, -0.010, 0.045, 0.019), 0.026);
      // Delicate eye sockets
      d = smax(d, -sdSphere(ax, py, pz, eyeX + 0.002, eyeY, eyeZ + 0.0018, eyeR * 1.12), 0.0055);
      // Subtle imbricated metallic feather wave on mantle & breast
      const scaleWave = Math.sin(py * 112 + Math.cos(px * 86 + pz * 74) * 1.5) * 0.0014 * smoothstep(clamp((0.84 - py) * 10, 0, 1));
      d += scaleWave + (fbm3(px * 20, py * 20, pz * 20, 2) - 0.5) * 0.0016;
      return d;
    }

    const colSapphire   = hexToRgb01(0x0b3dc2);
    const colCobaltHi   = hexToRgb01(0x166df0);
    const colTurqSheen  = hexToRgb01(0x0cb3d4);
    const colDeepIndigo = hexToRgb01(0x0a1c5c);
    const colBellyDark  = hexToRgb01(0x162238);
    const colMantleEm   = hexToRgb01(0x14824f);
    const colMantleGold = hexToRgb01(0xb8962a);
    const colMantleRim  = hexToRgb01(0x08281a);
    const colFaceWhite  = hexToRgb01(0xf8f6f0);
    const colLoreDark   = hexToRgb01(0x090e1d);

    const bodyGeo = HP.buildSDFMesh(peacockSDF, { min: [-0.135, 0.326, -0.252], max: [0.135, 0.954, 0.274] }, {
      resolution: 138, pad: 0.022, smoothPasses: 2, projectSteps: 1, uvScale: 4.0, ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        const n = fbm3(x * 18, y * 18, z * 18, 2);

        // Electric royal sapphire-cobalt base across breast, slender neck & head
        const fres = 1.0 - Math.abs(nz);
        mixRGB(out, colSapphire, colCobaltHi, smoothstep(clamp(0.45 + ny * 0.35 + (n - 0.5) * 0.4, 0, 1)));
        // Gleaming cyan-turquoise iridescent curvature sheen along neck flanks & upper chest
        const neckSheen = smoothstep(clamp((y - 0.49) * 10, 0, 1)) * smoothstep(clamp(Math.abs(nx) * 0.85 + fres * 0.35 - 0.25, 0, 1));
        mixRGB(out, out, colTurqSheen, neckSheen * 0.58);
        // Deep royal indigo richness under breast curve
        mixRGB(out, out, colDeepIndigo, smoothstep(clamp((-ny - 0.15) * 2.6, 0, 1)) * 0.58);

        // Dark velvet blue-slate lower belly & drumsticks
        const bellyMask = smoothstep(clamp((0.46 - y) * 18, 0, 1)) * smoothstep(clamp((0.085 - z) * 16, 0, 1));
        mixRGB(out, out, colBellyDark, bellyMask * 0.90);

        // Scaly metallic emerald-green & burnished gold dorsal mantle back
        const mantleMask = smoothstep(clamp((0.098 - z) * 18, 0, 1))
          * smoothstep(clamp((ny - 0.10) * 4.5, 0, 1))
          * smoothstep(clamp((0.635 - y) * 18, 0, 1));
        if (mantleMask > 0.001) {
          const mCol = [0, 0, 0];
          mixRGB(mCol, colMantleEm, colMantleGold, smoothstep(clamp(0.42 + (z + 0.04) * 3.0 + (n - 0.5) * 0.6, 0, 1)));
          const rim = scallopRim(x, z, 28, 30);
          mixRGB(mCol, mCol, colMantleRim, rim * 0.84);
          mixRGB(out, out, mCol, mantleMask * 0.96);
        }

        // Crisp dark lore/eye-line strip with iconic WHITE facial crescent stripes above & below dark eyes
        const faceMask = smoothstep(clamp((ax - 0.016) * 160, 0, 1))
          * smoothstep(clamp((z - 0.198) * 75, 0, 1))
          * smoothstep(clamp((0.264 - z) * 75, 0, 1))
          * smoothstep(clamp((y - 0.896) * 120, 0, 1))
          * smoothstep(clamp((0.938 - y) * 120, 0, 1));
        if (faceMask > 0.001) {
          const loreDist = Math.abs(y - 0.9165);
          const lore = smoothstep(clamp((0.0048 - loreDist) * 420, 0, 1));
          mixRGB(out, out, colLoreDark, faceMask * lore * 0.92);
          // Upper arched white eyebrow crescent
          const upperC = Math.hypot((y - 0.9272) * 2.4, (z - 0.228) * 0.92);
          mixRGB(out, out, colFaceWhite, faceMask * smoothstep(clamp((0.0155 - upperC) * 320, 0, 1)));
          // Bold lower white teardrop cheek crescent
          const lowerC = Math.hypot((y - 0.9065) * 1.95, (z - 0.229) * 0.78);
          mixRGB(out, out, colFaceWhite, faceMask * smoothstep(clamp((0.0185 - lowerC) * 320, 0, 1)));
        }
      }
    });
    const peacockBodyMat = makeSculptCoatMat("feather", {
      repX: 9, repY: 9, normalScale: 0.30, roughness: 0.44, metalness: 0.26,
      sheen: 0.88, sheenRoughness: 0.32, sheenColor: 0x38dcff,
      clearcoat: 0.36, clearcoatRoughness: 0.26, envMapIntensity: 0.92
    });
    peacockBodyMat.iridescence = 0.96;
    peacockBodyMat.iridescenceIOR = 1.46;
    bodyContent.add(new THREE.Mesh(bodyGeo, peacockBodyMat));

    // Fan-shaped golden-tipped ROYAL HEAD CREST CROWN (9 fine vertical createHairLock quills + turquoise-gold spade droplets)
    const crestPivot = new THREE.Group();
    crestPivot.position.set(0, 0.938, 0.214);
    const quillCrownMat = makeHornMat(0xc7b072, 0.34);
    const spadeGoldMat = makeFeatherMat(0xdab834, {
      metalness: 0.48, roughness: 0.24, iridescence: 0.92, iridescenceIOR: 1.46, sheenColor: 0xfff08a
    });
    const spadeTurqMat = makeFeatherMat(0x0ec2c9, {
      metalness: 0.42, roughness: 0.20, iridescence: 1.0, iridescenceIOR: 1.50, sheenColor: 0x70f8ff
    });
    const spadeGeo = HP.raw(() => new HP.Orig.SphereGeometry(0.0056, 10, 8));
    for (let i = 0; i < 9; i++) {
      const u = (i / 8 - 0.5) * 2; // -1..1 fanning fore-to-aft with crisp slight lateral splay
      const h = 0.086 - u * u * 0.016;
      const spreadZ = u * 0.044;
      const spreadX = Math.sin(u * Math.PI * 1.5) * 0.0065 + (i % 2 === 0 ? 0.0028 : -0.0028);
      const qMesh = HP.raw(() => createHairLock([
        new THREE.Vector3(spreadX * 0.18, -0.003, spreadZ * 0.14),
        new THREE.Vector3(spreadX * 0.52, h * 0.48, spreadZ * 0.48 - 0.005),
        new THREE.Vector3(spreadX, h, spreadZ - 0.011)
      ], 0.0010, 0.0007, quillCrownMat, { tubularSegs: 12, radialSegs: 12, flatX: 1.0, flatZ: 1.0, twist: 0 }));
      crestPivot.add(qMesh);

      // Gold-edged outer spade droplet
      const outerDrop = new THREE.Mesh(spadeGeo, spadeGoldMat);
      outerDrop.scale.set(0.55, 1.32, 1.18);
      outerDrop.position.set(spreadX, h + 0.005, spreadZ - 0.011);
      outerDrop.rotation.x = u * 0.46;
      crestPivot.add(outerDrop);

      // Luminous turquoise-sapphire jewel center inset
      const innerDrop = new THREE.Mesh(spadeGeo, spadeTurqMat);
      innerDrop.scale.set(0.68, 0.88, 0.78);
      innerDrop.position.set(spreadX, h + 0.0055, spreadZ - 0.011);
      innerDrop.rotation.x = u * 0.46;
      crestPivot.add(innerDrop);
    }
    bodyContent.add(crestPivot);
    idleParts.push({ mesh: crestPivot, axis: "x", base: 0, freq: 2.9, amp: 0.052, phase: 0.25 });

    // Snug barred bronze-cream layered 3D wings aligned strictly along -Z flanks
    const fWingCream  = makeFeatherMat(0xdec492, { roughness: 0.78, sheenColor: 0xf7e7c4 });
    const fWingBronze = makeFeatherMat(0x4b3320, { roughness: 0.66, metalness: 0.14, sheenColor: 0x9c7244 });
    const fWingGoldBr = makeFeatherMat(0x8e6638, { roughness: 0.68, metalness: 0.16, sheenColor: 0xdcb474 });
    const fWingCinn   = makeFeatherMat(0xa44d22, { roughness: 0.76, sheenColor: 0xdc824e });
    const fWingTeal   = makeFeatherMat(0x0f7c8a, { iridescence: 0.90, metalness: 0.24, roughness: 0.36, sheenColor: 0x52e0f0 });

    const peacockWingTiers = [
      { count: 8,  len: 0.295, wid: 0.048, yOff: -0.024, zOff: -0.062, xOff: 0.008, mat: fWingCinn, pointy: true, ySpan: 0.048, zSpan: 0.042, baseDirY: -0.14 },
      { count: 9,  len: 0.236, wid: 0.050, yOff: -0.004, zOff: -0.036, xOff: 0.014, mat: fWingBronze, ySpan: 0.052, zSpan: 0.040, baseDirY: -0.12 },
      { count: 9,  len: 0.196, wid: 0.050, yOff:  0.008, zOff: -0.018, xOff: 0.019, mat: fWingCream, ySpan: 0.052, zSpan: 0.038, baseDirY: -0.10 },
      { count: 9,  len: 0.158, wid: 0.049, yOff:  0.019, zOff:  0.000, xOff: 0.0235, mat: fWingBronze, ySpan: 0.050, zSpan: 0.036, baseDirY: -0.08 },
      { count: 9,  len: 0.122, wid: 0.047, yOff:  0.029, zOff:  0.018, xOff: 0.0275, mat: fWingCream, matFn: (i) => (i === 0 ? fWingTeal : fWingCream), ySpan: 0.046, zSpan: 0.034, baseDirY: -0.06 },
      { count: 9,  len: 0.088, wid: 0.044, yOff:  0.039, zOff:  0.034, xOff: 0.031, mat: fWingGoldBr, matFn: (i) => (i < 2 ? fWingTeal : (i % 2 === 0 ? fWingBronze : fWingGoldBr)), ySpan: 0.042, zSpan: 0.030, baseDirY: -0.04 }
    ];
    for (const s of [-1, 1]) {
      const w = addLayeredWing(bodyContent, s, [0.094, 0.506, 0.026], 0.94, null, {
        tiers: peacockWingTiers,
        hug: 0.90,
        segU: 7,
        segV: 5
      });
      idleParts.push({ mesh: w, axis: "z", base: 0, freq: 1.5, amp: 0.030, phase: s > 0 ? 0 : 0.6 });
    }

    // BREATHTAKING TOWERING 4-TIER SEMICIRCULAR IRIDESCENT TRAIN TAIL FAN (62 feathers + concentric metallic ocellus medallions!)
    const fanPivot = new THREE.Group();
    fanPivot.position.set(0, 0.562, -0.158);
    const fanPulse = new THREE.Group();
    fanPivot.add(fanPulse);

    const fTrainOuter = makeFeatherMat(0x168a58, {
      metalness: 0.34, roughness: 0.34, iridescence: 0.96, iridescenceIOR: 1.48, sheen: 0.85, sheenColor: 0x72f5a8
    });
    const fTrainMidA = makeFeatherMat(0x117f6b, {
      metalness: 0.36, roughness: 0.32, iridescence: 0.98, iridescenceIOR: 1.50, sheen: 0.85, sheenColor: 0x56f0dc
    });
    const fTrainMidB = makeFeatherMat(0x1c7848, {
      metalness: 0.34, roughness: 0.34, iridescence: 0.92, iridescenceIOR: 1.44, sheen: 0.82, sheenColor: 0xc2e858
    });
    const fTrainInner = makeFeatherMat(0x7c7b20, {
      metalness: 0.40, roughness: 0.30, iridescence: 0.94, iridescenceIOR: 1.46, sheen: 0.85, sheenColor: 0xf0d85a
    });
    const quillGoldMat = new THREE.MeshPhysicalMaterial({
      color: 0xc9a952, metalness: 0.46, roughness: 0.32, clearcoat: 0.25
    });
    quillGoldMat.userData.hpMatDone = true;

    // Crisp concentric metallic ocellus eye-spot medallion materials (unmistakable even with zero Canvas textures)
    const makeEyeDiscMat = (hex, metalness, roughness, sheenHex) => {
      const m = new THREE.MeshPhysicalMaterial({
        color: hex,
        side: THREE.DoubleSide,
        metalness,
        roughness,
        iridescence: 1.0,
        iridescenceIOR: 1.50,
        clearcoat: 0.52,
        clearcoatRoughness: 0.16,
        sheen: 0.65,
        sheenColor: new THREE.Color(sheenHex),
        envMapIntensity: 1.15
      });
      m.userData.hpMatDone = true;
      return m;
    };
    const matOcBronze = makeEyeDiscMat(0xb86d1c, 0.58, 0.28, 0xffbe66);
    const matOcGold   = makeEyeDiscMat(0xebd038, 0.50, 0.24, 0xfff799);
    const matOcEmTeal = makeEyeDiscMat(0x0bc7a8, 0.44, 0.20, 0x70ffe8);
    const matOcSapph  = makeEyeDiscMat(0x112cb8, 0.52, 0.16, 0x5c85ff);
    const matOcCore   = makeEyeDiscMat(0x1b0938, 0.36, 0.14, 0x8b6eff);
    const discGeo = HP.raw(() => new HP.Orig.CircleGeometry(1, 20));

    // Helper: create a custom flaring spatulate peacock train blade widened gracefully around its tip eye-spot
    function createPeacockBladeGeo(len, wid, archZ) {
      const geo = HP.raw(() => new HP.Orig.PlaneGeometry(wid, len, 6, 9));
      geo.translate(0, len * 0.5, 0);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i);
        const v = clamp(y / len, 0, 1);
        const u = x / (wid * 0.5);
        // Slender plumed stem broadening cleanly into a lush rounded oval paddle fan tip around v = 0.84
        const stemW = 0.22 + 0.42 * smoothstep(clamp(v * 2.2, 0, 1));
        const paddle = 0.58 * Math.exp(-Math.pow((v - 0.83) / 0.19, 2));
        const tipCap = Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, (v - 0.78) / 0.22), 2.1)), 0.48);
        const fringe = 1.0 - 0.08 * (0.5 + 0.5 * Math.sin(v * 44)) * (1 - Math.exp(-u * u * 6));
        const xOut = x * (stemW + paddle) * tipCap * fringe;
        const cupZ = (1 - u * u) * (wid * 0.13) * Math.sin(v * Math.PI);
        const arch = -Math.pow(v, 1.75) * archZ;
        pos.setXYZ(i, xOut, y, cupZ + arch);
      }
      geo.computeVertexNormals();
      geo.userData.hpUpgraded = true;
      return geo;
    }

    // 4 tiers totaling 19 + 17 + 15 + 11 = 62 radiating sculpted train feathers
    const trainTiers = [
      { count: 19, len: 0.88, wid: 0.088, span: Math.PI * 0.525, zOff: -0.056, tilt: -0.17, archZ: 0.082, ocScale: 0.039, mat: fTrainOuter, inner: false },
      { count: 17, len: 0.70, wid: 0.084, span: Math.PI * 0.492, zOff: -0.036, tilt: -0.14, archZ: 0.064, ocScale: 0.035, mat: fTrainMidA,  inner: false },
      { count: 15, len: 0.52, wid: 0.078, span: Math.PI * 0.456, zOff: -0.016, tilt: -0.11, archZ: 0.048, ocScale: 0.031, mat: fTrainMidB,  inner: false },
      { count: 11, len: 0.35, wid: 0.072, span: Math.PI * 0.410, zOff:  0.004, tilt: -0.08, archZ: 0.032, ocScale: 0.025, mat: fTrainInner, inner: true }
    ];

    const ocV = 0.835;
    for (let ti = 0; ti < trainTiers.length; ti++) {
      const tier = trainTiers[ti];
      const bladeGeo = createPeacockBladeGeo(tier.len, tier.wid, tier.archZ);
      const quillGeo = createArchedQuillGeo(tier.len * 0.84, 0.0032, 0.0010, tier.archZ * Math.pow(0.84, 1.75), 8, 6);
      const ocY = tier.len * ocV;
      const cupCenter = (tier.wid * 0.13) * Math.sin(ocV * Math.PI);
      const ocZ = cupCenter - Math.pow(ocV, 1.75) * tier.archZ;
      const slopeDzDv = -(1.75 * Math.pow(ocV, 0.75) * tier.archZ) + (tier.wid * 0.13) * Math.PI * Math.cos(ocV * Math.PI);
      const ocPitchX = Math.atan2(slopeDzDv, tier.len);

      for (let i = 0; i < tier.count; i++) {
        const u = (i / (tier.count - 1) - 0.5) * 2;
        const ang = u * tier.span;
        // Subtle majestic cathedral arch dome elongation near top center
        const crownLenScale = 0.94 + 0.09 * Math.cos(u * Math.PI * 0.5);
        const fUnit = new THREE.Group();
        orientFeather(
          fUnit,
          new THREE.Vector3(
            Math.sin(ang) * (0.048 - ti * 0.004),
            Math.cos(ang) * (0.040 - ti * 0.004),
            tier.zOff + (i % 2) * 0.0036
          ),
          new THREE.Vector3(Math.sin(ang), Math.cos(ang), tier.tilt - u * u * 0.06),
          new THREE.Vector3(Math.sin(ang) * 0.12, 0.16, 1.0)
        );
        fUnit.scale.set(1.0, crownLenScale, 1.0);

        fUnit.add(new THREE.Mesh(bladeGeo, tier.mat));
        const qm = new THREE.Mesh(quillGeo, quillGoldMat);
        qm.position.z = 0.0018;
        fUnit.add(qm);

        // Concentric layered metallic ocellus eye-spot medallion mounted tangent to blade tip
        const oc = new THREE.Group();
        oc.position.set(0, ocY, ocZ);
        oc.rotation.x = ocPitchX;
        const r = tier.ocScale;
        const layers = tier.inner
          ? [
              [r * 1.12, r * 1.38,  0.0018,  0.000, matOcBronze],
              [r * 0.86, r * 1.08,  0.0034,  0.001, matOcGold],
              [r * 0.62, r * 0.76,  0.0050, -0.001, matOcEmTeal],
              [r * 0.36, r * 0.44,  0.0066, -0.003, matOcSapph]
            ]
          : [
              [r * 1.14, r * 1.42,  0.0020,  0.000, matOcBronze],
              [r * 0.88, r * 1.10,  0.0038,  0.0012, matOcGold],
              [r * 0.66, r * 0.80,  0.0056, -0.0008, matOcEmTeal],
              [r * 0.41, r * 0.48,  0.0074, -0.0038, matOcSapph],
              [r * 0.21, r * 0.24,  0.0090, -0.0056, matOcCore]
            ];
        for (const [rx, ry, dz, dy, mat] of layers) {
          const disc = new THREE.Mesh(discGeo, mat);
          disc.scale.set(rx, ry, 1);
          disc.position.set(0, dy, dz);
          oc.add(disc);
        }
        // Subtle bronze-gold medallion backing visible from rear view
        const backDisc = new THREE.Mesh(discGeo, matOcBronze);
        backDisc.scale.set(r * 0.92, r * 1.16, 1);
        backDisc.position.set(0, 0, -0.0024);
        oc.add(backDisc);

        fUnit.add(oc);
        fanPulse.add(fUnit);
      }
    }

    // Lush emerald-sapphire rump covert hub fringe softening base of the grand fan
    const hubGeo = createFeatherBladeGeo(0.165, 0.050, 0.009, 0.36, 0.018, 6, 4);
    for (let i = 0; i < 11; i++) {
      const u = (i / 10 - 0.5) * 2;
      const ang = u * Math.PI * 0.42;
      const hm = new THREE.Mesh(hubGeo, i % 2 === 0 ? fTrainOuter : fWingTeal);
      orientFeather(
        hm,
        new THREE.Vector3(Math.sin(ang) * 0.032, Math.cos(ang) * 0.024, 0.018),
        new THREE.Vector3(Math.sin(ang), Math.cos(ang), -0.02),
        new THREE.Vector3(0, 0.2, 1)
      );
      fanPulse.add(hm);
    }

    bodyContent.add(fanPivot);
    // Gentle regal tail fan pulse & sway
    idleParts.push({ mesh: fanPivot, axis: "z", base: 0, freq: 0.92, amp: 0.032, phase: 0.2 });
    idleParts.push({ mesh: fanPulse, axis: "x", base: 0, freq: 1.85, amp: 0.030, phase: 0.7 });

    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x1e130c, { lidColor: 0xf4f1ea });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(0, s * 1.18, 0);
      bodyContent.add(eye);
    }

    const beakMat = makeHornMat(0x827b70, 0.34);
    addPointedBeak(bodyContent, 0, 0.911, 0.258, 0.052, 0.018, 0.019, beakMat, 0.011);

    // Sturdy grey-brown spurred avian legs
    const legMat = makeHornMat(0x766d62, 0.52);
    const clawMat = makeHornMat(0x362f28, 0.40);
    addAvianLeg(group,  0.060, -0.008, 0.362, 0.0108, legMat, clawMat, { toeLen: 0.088, hockBack: 0.032, spur: true });
    addAvianLeg(group, -0.060, -0.008, 0.362, 0.0108, legMat, clawMat, { toeLen: 0.088, hockBack: 0.032, spur: true });

    idleParts.push({ mesh: bodyPivot, axis: "x", base: 0, freq: 1.4, amp: 0.018, phase: 0.0 });
    groundGroup(group);
    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 4. BABY CHICK (Gallus gallus domesticus)
  // =========================================================================
  function buildChick() {
    const group = new THREE.Group();
    const bodyPivot = new THREE.Group();
    bodyPivot.position.set(0, 0.192, -0.004);
    const bodyContent = new THREE.Group();
    bodyContent.position.set(0, -0.192, 0.004);
    bodyPivot.add(bodyContent);
    group.add(bodyPivot);
    const idleParts = [];

    const eyeX = 0.0375, eyeY = 0.312, eyeZ = 0.077, eyeR = 0.0098;

    function chickSDF(px, py, pz) {
      const ax = Math.abs(px);
      // Plump velvety egg-shaped downy body
      let d = sdEllipsoidRotX(px, py, pz, 0, 0.233, -0.004, 0.064, 0.059, 0.073, 0.24);
      // Soft round chubby belly puff
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.219, 0.008, 0.060, 0.047, 0.063), 0.036);
      // Tiny uplifted fluffy rounded rump nub
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.257, -0.067, 0.032, 0.029, 0.032), 0.030);
      // Seamless cuddly short baby neck into oversized round head
      d = smin(d, sdSphere(px, py, pz, 0, 0.279, 0.033, 0.046), 0.034);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.308, 0.046, 0.0525, 0.0505, 0.0525), 0.032);
      // Soft downy cheek puffs framing the tiny beak
      d = smin(d, sdEllipsoid(ax, py, pz, 0.033, 0.295, 0.063, 0.025, 0.020, 0.022), 0.022);
      // Gentle plush forehead crown dome
      d = smin(d, sdSphere(px, py, pz, 0, 0.326, 0.044, 0.035), 0.026);
      // Tiny fluffy drumstick thigh cushions
      d = smin(d, sdRoundCone(ax, py, pz, 0.026, 0.200, -0.004, 0.026, 0.180, -0.005, 0.022, 0.0105), 0.014);
      // Soft shallow eye sockets
      d = smax(d, -sdSphere(ax, py, pz, eyeX + 0.0022, eyeY, eyeZ + 0.002, eyeR * 1.06), 0.005);
      // Ultra-soft velvety down grain (no spiky bumps or pins)
      d += (fbm3(px * 34, py * 34, pz * 34, 2) - 0.5) * 0.0010;
      return d;
    }

    const colButter  = hexToRgb01(0xffe047);
    const colCreamY  = hexToRgb01(0xfff4a3);
    const colHoney   = hexToRgb01(0xf4b626);
    const colBlush   = hexToRgb01(0xffb57d);

    const bodyGeo = HP.buildSDFMesh(chickSDF, { min: [-0.088, 0.162, -0.112], max: [0.088, 0.378, 0.118] }, {
      resolution: 128, pad: 0.022, smoothPasses: 2, projectSteps: 1, uvScale: 4.0, ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        const n = fbm3(x * 26, y * 26, z * 26, 2);
        // Warm golden honey undertone rising into bright sunny butter-yellow
        mixRGB(out, colHoney, colButter, smoothstep(clamp(ny * 0.55 + 0.58 + (n - 0.5) * 0.22, 0, 1)));
        // Soft sunlit lemon-cream fluff on crown, face front, and rounded chest belly
        const crownGlow = smoothstep(clamp((y - 0.322) * 32, 0, 1)) * smoothstep(clamp(ny * 0.9, 0, 1));
        const tummyGlow = smoothstep(clamp((z - 0.022) * 20, 0, 1)) * smoothstep(clamp((0.305 - y) * 18, 0, 1));
        mixRGB(out, out, colCreamY, clamp(crownGlow * 0.62 + tummyGlow * 0.38, 0, 0.72));
        // Cozy soft warm-gold dimple under neck crease
        const crease = smoothstep(clamp((0.020 - Math.abs(y - 0.268)) * 55, 0, 1)) * smoothstep(clamp(z * 16, 0, 1));
        mixRGB(out, out, colHoney, crease * 0.32);
        // Tiny warm peach cheek puff blush
        const cheek = smoothstep(clamp((0.022 - Math.hypot(ax - 0.036, y - 0.295, z - 0.075)) * 70, 0, 1));
        mixRGB(out, out, colBlush, cheek * 0.28);
      }
    });
    bodyContent.add(new THREE.Mesh(bodyGeo, makeSculptCoatMat("wool", {
      repX: 11, repY: 11, normalScale: 0.19, roughness: 0.96, metalness: 0.0,
      sheen: 0.96, sheenRoughness: 0.86, sheenColor: 0xfff8c8, envMapIntensity: 0.46
    })));

    // Miniature stubby tucked velvety down-wing nubs sweeping back along -Z
    const downWingMat = makeDownMat(0xfcd93d, { sheenColor: 0xfff6be });
    const downTipMat  = makeDownMat(0xffeb7d, { sheenColor: 0xfffad1 });
    for (const s of [-1, 1]) {
      const w = addDownWingNub(bodyContent, s, [0.056, 0.236, 0.008], [0.015, 0.022, 0.034], downWingMat, downTipMat);
      idleParts.push({ mesh: w, axis: "z", base: 0, freq: 3.6, amp: 0.095, phase: s > 0 ? 0 : 0.35 });
    }

    // Tiny uplifted fluffy rump puff (soft rounded velvet tuft, zero spikes)
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.258, -0.070);
    const puffGeo = HP.raw(() => new HP.Orig.SphereGeometry(0.019, 16, 14));
    const tailMain = new THREE.Mesh(puffGeo, downTipMat);
    tailMain.scale.set(1.12, 0.88, 1.18);
    tailMain.position.set(0, 0.005, -0.010);
    tailPivot.add(tailMain);
    const tailTop = new THREE.Mesh(puffGeo, downTipMat);
    tailTop.scale.set(0.76, 0.68, 0.85);
    tailTop.position.set(0, 0.013, -0.018);
    tailPivot.add(tailTop);
    bodyContent.add(tailPivot);
    idleParts.push({ mesh: tailPivot, axis: "x", base: 0, freq: 4.1, amp: 0.09, phase: 0.5 });

    // Large glossy expressive round dark eyes turned slightly forward for baby cuteness
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x160d07, { lidColor: 0xf2cb38 });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(0, s * 0.72, 0);
      bodyContent.add(eye);
    }

    // Crisp warm peach-orange tiny triangular beak
    const upperBeakMat = makeHornMat(0xf58b36, 0.32);
    const lowerBeakMat = makeHornMat(0xe67322, 0.36);
    addPointedBeak(bodyContent, 0, 0.301, 0.092, 0.021, 0.016, 0.0145, upperBeakMat, 0.0024, lowerBeakMat);

    // Slender warm orange avian feet & delicate splayed toes grounded at GROUND_Y
    const footMat = makeHornMat(0xf28b2c, 0.44);
    const clawMat = makeHornMat(0xdca86e, 0.40);
    addAvianLeg(group,  0.026, -0.004, 0.188, 0.0044, footMat, clawMat, { toeLen: 0.032, hockBack: 0.010, footScale: 0.54 });
    addAvianLeg(group, -0.026, -0.004, 0.188, 0.0044, footMat, clawMat, { toeLen: 0.032, hockBack: 0.010, footScale: 0.54 });

    idleParts.push({ mesh: bodyPivot, axis: "x", base: 0, freq: 2.9, amp: 0.036, phase: 0.0 });
    groundGroup(group);
    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 5. BABY DUCKLING (Anas platyrhynchos)
  // =========================================================================
  function buildDuckling() {
    const group = new THREE.Group();
    const bodyPivot = new THREE.Group();
    bodyPivot.position.set(0, 0.186, -0.010);
    const bodyContent = new THREE.Group();
    bodyContent.position.set(0, -0.186, 0.010);
    bodyPivot.add(bodyContent);
    group.add(bodyPivot);
    const idleParts = [];

    const eyeX = 0.034, eyeY = 0.326, eyeZ = 0.104, eyeR = 0.0090;

    function ducklingSDF(px, py, pz) {
      const ax = Math.abs(px);
      // Plump buoyant pear-shaped downy duckling body
      let d = sdEllipsoidRotX(px, py, pz, 0, 0.224, -0.010, 0.066, 0.055, 0.091, 0.18);
      // Low cozy rounded floating belly
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.207, 0.006, 0.062, 0.043, 0.078), 0.036);
      // Pert tiny pointed upturned tail nub
      d = smin(d, sdRoundCone(px, py, pz, 0, 0.236, -0.075, 0, 0.264, -0.118, 0.031, 0.009), 0.025);
      // Cozy curved downy neck flowing smoothly into oversized rounded head
      const neck = sdChain(px, py, pz, [
        [0, 0.256, 0.046, 0.044],
        [0, 0.290, 0.064, 0.035],
        [0, 0.318, 0.073, 0.040]
      ], 0.026, 0.98);
      d = smin(d, neck, 0.030);
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.321, 0.078, 0.045, 0.043, 0.052), 0.024);
      // Rounded fluffy baby duckling cheeks
      d = smin(d, sdEllipsoid(ax, py, pz, 0.030, 0.309, 0.090, 0.023, 0.0185, 0.022), 0.020);
      // Tiny plump low thigh cushions
      d = smin(d, sdRoundCone(ax, py, pz, 0.031, 0.193, -0.012, 0.031, 0.175, -0.014, 0.0195, 0.010), 0.013);
      // Soft orbital eye sockets
      d = smax(d, -sdSphere(ax, py, pz, eyeX + 0.002, eyeY, eyeZ + 0.0018, eyeR * 1.06), 0.0048);
      // Velvety fine downy fuzz texture
      d += (fbm3(px * 34, py * 34, pz * 34, 2) - 0.5) * 0.0010;
      return d;
    }

    const colLemon   = hexToRgb01(0xfce14c);
    const colCreamL  = hexToRgb01(0xfff4a6);
    const colAmberY  = hexToRgb01(0xeeb62c);
    const colCapOliv = hexToRgb01(0x846d34);
    const colSaddle  = hexToRgb01(0x7c6630);

    const bodyGeo = HP.buildSDFMesh(ducklingSDF, { min: [-0.078, 0.162, -0.130], max: [0.078, 0.372, 0.134] }, {
      resolution: 138, pad: 0.022, smoothPasses: 2, projectSteps: 1, uvScale: 4.0, ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        const n = fbm3(x * 24, y * 24, z * 24, 2);
        const edge = (n - 0.5) * 0.018;

        // Bright golden-lemon down body with soft amber lower curve
        mixRGB(out, colAmberY, colLemon, smoothstep(clamp(ny * 0.55 + 0.58 + (n - 0.5) * 0.2, 0, 1)));
        // Creamy pale-lemon cheeks, throat & buoyant breast
        const faceBright = smoothstep(clamp((z - 0.042) * 18, 0, 1)) * smoothstep(clamp((0.335 - y) * 24, 0, 1));
        mixRGB(out, out, colCreamL, faceBright * 0.54);

        // Soft warm olive-caramel duckling crown cap tapering gently down hindneck
        const capMask = smoothstep(clamp((y - 0.344 + edge) * 68, 0, 1))
          * smoothstep(clamp((0.114 - z + edge) * 44, 0, 1))
          * smoothstep(clamp((0.036 - ax + edge) * 62, 0, 1));
        const hindStripe = smoothstep(clamp((y - 0.268) * 32, 0, 1))
          * smoothstep(clamp((0.352 - y) * 40, 0, 1))
          * smoothstep(clamp((0.052 - z + edge) * 52, 0, 1))
          * smoothstep(clamp((0.021 - ax + edge) * 78, 0, 1));
        mixRGB(out, out, colCapOliv, clamp(capMask * 0.88 + hindStripe * 0.72, 0, 0.90));

        // Delicate soft olive-caramel eye-dash stripe behind each eye
        const eyeLine = smoothstep(clamp((0.0058 - Math.abs(y - 0.326 + (0.095 - z) * 0.14)) * 280, 0, 1))
          * smoothstep(clamp((0.098 - z) * 65, 0, 1))
          * smoothstep(clamp((z - 0.046) * 55, 0, 1))
          * smoothstep(clamp((ax - 0.022) * 80, 0, 1));
        mixRGB(out, out, colCapOliv, eyeLine * 0.62);

        // Warm olive-caramel saddle patch across upper back with twin sunny yellow baby wing-back dots
        const saddleMask = smoothstep(clamp((ny - 0.34 + edge * 3.5) * 4.8, 0, 1))
          * smoothstep(clamp((0.032 - z + edge) * 32, 0, 1))
          * smoothstep(clamp((z + 0.120) * 30, 0, 1));
        const yellowDot = smoothstep(clamp((0.017 - Math.hypot(ax - 0.029, z + 0.048)) * 90, 0, 1));
        mixRGB(out, out, colSaddle, saddleMask * (1 - yellowDot * 0.82) * 0.82);

        // Soft caramel blush atop tiny upturned tail tip
        const tailTip = smoothstep(clamp((-z - 0.092 + edge) * 52, 0, 1)) * smoothstep(clamp(ny * 2.5, 0, 1));
        mixRGB(out, out, colSaddle, tailTip * 0.72);
      }
    });
    bodyContent.add(new THREE.Mesh(bodyGeo, makeSculptCoatMat("wool", {
      repX: 11, repY: 11, normalScale: 0.18, roughness: 0.94, metalness: 0.0,
      sheen: 0.93, sheenRoughness: 0.84, sheenColor: 0xfff8bf, envMapIntensity: 0.48
    })));

    // Cute tiny stubby tucked downy duckling wings sweeping back along -Z
    const dWingMat = makeDownMat(0xf5d646, { sheenColor: 0xfff6ba });
    const dWingTip = makeDownMat(0x9a8042, { sheenColor: 0xdfd098 });
    for (const s of [-1, 1]) {
      const w = addDownWingNub(bodyContent, s, [0.059, 0.230, 0.004], [0.014, 0.020, 0.036], dWingMat, dWingTip);
      idleParts.push({ mesh: w, axis: "z", base: 0, freq: 3.2, amp: 0.075, phase: s > 0 ? 0 : 0.4 });
    }

    // Tiny waggling pointed upturned tail tuft tip
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.259, -0.110);
    const tailCone = createTaperedLimb([
      new THREE.Vector3(0, -0.004, 0.008),
      new THREE.Vector3(0, 0.006, -0.009),
      new THREE.Vector3(0, 0.016, -0.022)
    ], 0.013, 0.0032, 12, 12, { flatX: 1.25 });
    tailPivot.add(new THREE.Mesh(tailCone, dWingMat));
    bodyContent.add(tailPivot);
    idleParts.push({ mesh: tailPivot, axis: "z", base: 0, freq: 4.4, amp: 0.16, phase: 0.2 });

    // Broad flat spatula soft peach-orange duckling bill with nostrils & cute nail tip
    const billMat = makeWetNoseMat(0xf4944e);
    billMat.roughness = 0.30;
    const upperGeo = createTaperedLimb([
      new THREE.Vector3(0, 0.319, 0.120),
      new THREE.Vector3(0, 0.313, 0.143),
      new THREE.Vector3(0, 0.311, 0.162),
      new THREE.Vector3(0, 0.312, 0.171)
    ], 0.0155, 0.0128, 16, 16, { flatX: 1.54, flatZ: 0.56 });
    const upperBill = new THREE.Mesh(upperGeo, billMat);
    upperBill.scale.set(1.0, 0.60, 1.0);
    upperBill.position.y = 0.314 * (1 - 0.60);
    bodyContent.add(upperBill);

    const lowerGeo = createTaperedLimb([
      new THREE.Vector3(0, 0.307, 0.120),
      new THREE.Vector3(0, 0.304, 0.149),
      new THREE.Vector3(0, 0.306, 0.166)
    ], 0.0118, 0.0095, 12, 12, { flatX: 1.32 });
    const lowerBill = new THREE.Mesh(lowerGeo, makeHornMat(0xe07634, 0.36));
    lowerBill.scale.set(1.0, 0.46, 1.0);
    lowerBill.position.y = 0.306 * (1 - 0.46);
    bodyContent.add(lowerBill);

    const nail = new THREE.Mesh(HP.raw(() => new HP.Orig.SphereGeometry(0.0062, 12, 10)), makeHornMat(0xffcaa0, 0.26));
    nail.scale.set(1.18, 0.50, 0.92);
    nail.position.set(0, 0.3136, 0.169);
    bodyContent.add(nail);

    const nareMat = makeHornMat(0x7d461d, 0.58);
    const nareGeo = HP.raw(() => new HP.Orig.SphereGeometry(0.0022, 10, 8));
    for (const s of [-1, 1]) {
      const nare = new THREE.Mesh(nareGeo, nareMat);
      nare.scale.set(0.72, 0.48, 1.48);
      nare.position.set(s * 0.0068, 0.3192, 0.137);
      bodyContent.add(nare);

      const eye = makeEye(eyeR, 0x160e08, { lidColor: 0xf0cf42 });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(0, s * 0.86, 0);
      bodyContent.add(eye);
    }

    // Delicate orange webbed duckling feet flush at GROUND_Y
    const footMat = makeHornMat(0xf07e28, 0.44);
    const clawMat = makeHornMat(0xc99660, 0.40);
    addWebbedLeg(group,  0.031, -0.012, 0.181, 0.0046, 0.047, footMat, clawMat, { footScale: 0.56 });
    addWebbedLeg(group, -0.031, -0.012, 0.181, 0.0046, 0.047, footMat, clawMat, { footScale: 0.56 });

    idleParts.push({ mesh: bodyPivot, axis: "x", base: 0, freq: 2.5, amp: 0.032, phase: 0.0 });
    groundGroup(group);
    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 6. TURKEY CHICK / POULT (Meleagris gallopavo)
  // =========================================================================
  function buildTurkeyChick() {
    const group = new THREE.Group();
    const bodyPivot = new THREE.Group();
    bodyPivot.position.set(0, 0.214, -0.008);
    const bodyContent = new THREE.Group();
    bodyContent.position.set(0, -0.214, 0.008);
    bodyPivot.add(bodyContent);
    group.add(bodyPivot);
    const idleParts = [];

    const eyeX = 0.0268, eyeY = 0.421, eyeZ = 0.111, eyeR = 0.0082;

    function poultSDF(px, py, pz) {
      const ax = Math.abs(px);
      // Plump lively upward-tilted poult torso
      let d = sdEllipsoidRotX(px, py, pz, 0, 0.278, -0.006, 0.070, 0.064, 0.095, 0.34);
      // Soft rounded fawn-buff breast
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.282, 0.048, 0.062, 0.059, 0.062), 0.040);
      // Compact stubby rising tail wedge
      d = smin(d, sdRoundCone(px, py, pz, 0, 0.292, -0.066, 0, 0.312, -0.116, 0.044, 0.018), 0.028);
      // Taller slender curious poult neck
      const neck = sdChain(px, py, pz, [
        [0, 0.318, 0.058, 0.040],
        [0, 0.364, 0.080, 0.0265],
        [0, 0.405, 0.089, 0.024]
      ], 0.024, 0.96);
      d = smin(d, neck, 0.030);
      // Softly feathered pale high-domed downy head
      d = smin(d, sdEllipsoid(px, py, pz, 0, 0.417, 0.098, 0.0328, 0.0320, 0.0405), 0.020);
      d = smin(d, sdEllipsoid(ax, py, pz, 0.019, 0.408, 0.105, 0.016, 0.014, 0.017), 0.016);
      // Longer downy poult drumstick thighs
      d = smin(d, sdRoundCone(ax, py, pz, 0.035, 0.236, -0.008, 0.035, 0.206, -0.010, 0.028, 0.0125), 0.018);
      // Soft soulful eye sockets
      d = smax(d, -sdSphere(ax, py, pz, eyeX + 0.002, eyeY, eyeZ + 0.0018, eyeR * 1.08), 0.005);
      // Gentle soft mottled-down micro texture
      d += (fbm3(px * 30, py * 30, pz * 30, 2) - 0.5) * 0.0012;
      return d;
    }

    const colBuff     = hexToRgb01(0xebd4ab);
    const colCreamB   = hexToRgb01(0xf6ead0);
    const colFawn     = hexToRgb01(0xc78f50);
    const colChestnut = hexToRgb01(0x733f20);
    const colUmber    = hexToRgb01(0x3f2212);
    const colRosy     = hexToRgb01(0xdf9f93);

    const bodyGeo = HP.buildSDFMesh(poultSDF, { min: [-0.078, 0.190, -0.136], max: [0.078, 0.456, 0.142] }, {
      resolution: 138, pad: 0.022, smoothPasses: 2, projectSteps: 1, uvScale: 4.0, ao: true,
      colorFn: (x, y, z, nx, ny, nz, ao, out) => {
        const ax = Math.abs(x);
        const n1 = fbm3(x * 26, y * 24, z * 22, 3);
        const n2 = noise3(x * 64, y * 64, z * 56);

        // Pale warm fawn-buff base, brighter cream across belly & chest
        mixRGB(out, colBuff, colCreamB, smoothstep(clamp(nz * 0.6 + 0.35 - ny * 0.25, 0, 1)));

        // Mottled warm tawny-fawn & chestnut-brown patterned torso back & flanks
        const torsoBack = smoothstep(clamp((0.334 - y) * 24, 0, 1))
          * smoothstep(clamp((0.048 - z + (n1 - 0.5) * 0.03) * 20, 0, 1))
          * smoothstep(clamp((ny + 0.24) * 2.8, 0, 1));
        if (torsoBack > 0.001) {
          // Classic natural striped + dappled woodland poult mottling
          const stripe = 0.5 + 0.5 * Math.cos(ax * 96 + (n1 - 0.5) * 2.6);
          const mottle = clamp(stripe * 0.58 + n1 * 0.52 - 0.14, 0, 1);
          const pCol = [colFawn[0], colFawn[1], colFawn[2]];
          mixRGB(pCol, pCol, colChestnut, smoothstep(clamp((mottle - 0.34) * 3.0, 0, 1)));
          mixRGB(pCol, pCol, colUmber, smoothstep(clamp((mottle - 0.68 + n2 * 0.16) * 4.2, 0, 1)) * 0.85);
          mixRGB(out, out, pCol, torsoBack * 0.94);
        }

        // Warm tawny blush softly tinting sides of the slender neck
        const neckTint = smoothstep(clamp((y - 0.312) * 26, 0, 1))
          * smoothstep(clamp((0.405 - y) * 28, 0, 1));
        mixRGB(out, out, colFawn, neckTint * smoothstep(clamp((0.088 - z) * 28, 0, 1)) * 0.45);

        // Classic chestnut dorsal nape stripe leading up into mottled russet crown cap speckles
        const dorsalLine = smoothstep(clamp((0.015 - ax + (n1 - 0.5) * 0.010) * 90, 0, 1))
          * smoothstep(clamp((y - 0.315) * 28, 0, 1))
          * smoothstep(clamp((0.095 - z) * 34, 0, 1));
        const crownSpot = smoothstep(clamp((y - 0.434 + (n1 - 0.5) * 0.014) * 65, 0, 1))
          * smoothstep(clamp((n1 - 0.36) * 3.6, 0, 1));
        mixRGB(out, out, colChestnut, clamp(dorsalLine * 0.78 + crownSpot * 0.72, 0, 0.86));

        // Subtle rosy skin flush right on forehead above the beak
        const browFlush = smoothstep(clamp((0.015 - Math.hypot(ax, y - 0.425, z - 0.132)) * 95, 0, 1));
        mixRGB(out, out, colRosy, browFlush * 0.55);
      }
    });
    bodyContent.add(new THREE.Mesh(bodyGeo, makeSculptCoatMat("wool", {
      repX: 10, repY: 10, normalScale: 0.25, roughness: 0.92, metalness: 0.0,
      sheen: 0.82, sheenRoughness: 0.78, sheenColor: 0xf7e4c6, envMapIntensity: 0.50
    })));

    // Miniature layered speckled bronze-buff stub wings aligned strictly along -Z flanks
    const fPoultBuff   = makeFeatherMat(0xecd6ad, { roughness: 0.86, sheenColor: 0xfaf0d8 });
    const fPoultBronze = makeFeatherMat(0x8e572c, { roughness: 0.80, metalness: 0.06, sheenColor: 0xd8a36c });
    const fPoultDark   = makeFeatherMat(0x4e2c16, { roughness: 0.82, sheenColor: 0x996540 });
    const poultWingTiers = [
      { count: 7, len: 0.168, wid: 0.038, yOff: -0.016, zOff: -0.036, xOff: 0.008, matFn: (i) => (i % 2 === 0 ? fPoultDark : fPoultBronze), ySpan: 0.044, zSpan: 0.034 },
      { count: 7, len: 0.126, wid: 0.040, yOff:  0.006, zOff: -0.014, xOff: 0.016, matFn: (i) => (i % 2 === 0 ? fPoultBuff : fPoultBronze), ySpan: 0.044, zSpan: 0.032 },
      { count: 8, len: 0.088, wid: 0.038, yOff:  0.024, zOff:  0.012, xOff: 0.023, matFn: (i) => (i % 3 === 0 ? fPoultDark : fPoultBuff), ySpan: 0.040, zSpan: 0.028 }
    ];
    for (const s of [-1, 1]) {
      const w = addLayeredWing(bodyContent, s, [0.062, 0.284, 0.014], 0.45, null, {
        tiers: poultWingTiers,
        hug: 0.90,
        segU: 7,
        segV: 5
      });
      idleParts.push({ mesh: w, axis: "z", base: 0, freq: 3.1, amp: 0.072, phase: s > 0 ? 0 : 0.45 });
    }

    // Tiny cute fanned fledgling sprout tail feathers
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.308, -0.108);
    const tGeoA = createFeatherBladeGeo(0.056, 0.017, 0.004, 0.34, 0.007, 7, 4);
    const tGeoB = createFeatherBladeGeo(0.040, 0.015, 0.0035, 0.38, 0.005, 6, 4);
    for (let row = 0; row < 2; row++) {
      const n = row === 0 ? 9 : 7;
      for (let i = 0; i < n; i++) {
        const u = (i / (n - 1) - 0.5) * 2;
        const m = new THREE.Mesh(row === 0 ? tGeoA : tGeoB, row === 0 ? (i % 2 === 0 ? fPoultBronze : fPoultDark) : fPoultBuff);
        orientFeather(
          m,
          new THREE.Vector3(u * 0.012, row * -0.005, row * 0.006),
          new THREE.Vector3(u * 0.56, 0.62 - Math.abs(u) * 0.22 - row * 0.12, -0.78),
          new THREE.Vector3(u * 0.35, 0.62, 0.70)
        );
        tailPivot.add(m);
      }
    }
    bodyContent.add(tailPivot);
    idleParts.push({ mesh: tailPivot, axis: "x", base: 0, freq: 2.8, amp: 0.085, phase: 0.35 });

    // Large dark soulful poult eyes
    for (const s of [-1, 1]) {
      const eye = makeEye(eyeR, 0x1d110a, { lidColor: 0xd9bf9a });
      eye.position.set(s * eyeX, eyeY, eyeZ);
      eye.rotation.set(0, s * 0.94, 0);
      bodyContent.add(eye);
    }

    // Delicate pale amber curved beak + tiny rosy bump proto-snood above bridge
    const beakMat = makeHornMat(0xdcb980, 0.34);
    const lowerBeakMat = makeHornMat(0xc8a26a, 0.38);
    addPointedBeak(bodyContent, 0, 0.414, 0.132, 0.030, 0.014, 0.014, beakMat, 0.0065, lowerBeakMat);

    const snoodMat = makeWetNoseMat(0xe27c84);
    snoodMat.roughness = 0.38;
    const snood = new THREE.Mesh(HP.raw(() => new HP.Orig.SphereGeometry(0.0046, 12, 10)), snoodMat);
    snood.scale.set(0.84, 1.38, 1.05);
    snood.position.set(0, 0.4255, 0.1365);
    snood.rotation.x = 0.48;
    bodyContent.add(snood);

    // Taller slender pinkish-tan avian legs & delicate splayed toes grounded at GROUND_Y
    const legMat = makeHornMat(0xd6968e, 0.50);
    const clawMat = makeHornMat(0x7c5d49, 0.42);
    addAvianLeg(group,  0.035, -0.010, 0.218, 0.0056, legMat, clawMat, { toeLen: 0.047, hockBack: 0.018, footScale: 0.70 });
    addAvianLeg(group, -0.035, -0.010, 0.218, 0.0056, legMat, clawMat, { toeLen: 0.047, hockBack: 0.018, footScale: 0.70 });

    idleParts.push({ mesh: bodyPivot, axis: "x", base: 0, freq: 2.4, amp: 0.034, phase: 0.0 });
    groundGroup(group);
    enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  window.ANIMAL_SPECIES = window.ANIMAL_SPECIES || {};
  Object.assign(window.ANIMAL_SPECIES, {
    quail: {
      name: "Quail",
      latin: "Callipepla californica",
      color: "#4c6e8a",
      camera: { theta: 0.72, phi: 1.30, radius: 0.96, target: [0.02, 0.34, 0.01] },
      build: buildQuail
    },
    pigeon: {
      name: "Pigeon",
      latin: "Columba livia",
      color: "#6b7d8e",
      camera: { theta: 0.72, phi: 1.30, radius: 1.04, target: [0.02, 0.34, 0.0] },
      build: buildPigeon
    },
    peacock: {
      name: "Peacock",
      latin: "Pavo cristatus",
      color: "#0e5ec4",
      camera: { theta: 0.54, phi: 1.29, radius: 2.74, target: [0.0, 0.82, -0.08] },
      build: buildPeacock
    },
    chick: {
      name: "Chick",
      latin: "Gallus gallus domesticus",
      color: "#ffd83d",
      camera: { theta: 0.64, phi: 1.28, radius: 0.58, target: [0.01, 0.255, 0.01] },
      build: buildChick
    },
    duckling: {
      name: "Duckling",
      latin: "Anas platyrhynchos",
      color: "#f5d43d",
      camera: { theta: 0.68, phi: 1.30, radius: 0.62, target: [0.01, 0.255, 0.015] },
      build: buildDuckling
    },
    turkey_chick: {
      name: "Turkey Chick",
      latin: "Meleagris gallopavo",
      color: "#b8824a",
      camera: { theta: 0.70, phi: 1.30, radius: 0.82, target: [0.02, 0.31, 0.01] },
      build: buildTurkeyChick
    }
  });
})();

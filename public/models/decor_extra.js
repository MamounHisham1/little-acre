(() => {
  "use strict";

  const H = window.PLACE_HELPERS;
  const HP = window.HP;
  const GROUND_Y = H.GROUND_Y;
  window.DECOR_SPECIES = window.DECOR_SPECIES || {};

  // =========================================================================
  // SHARED UTILITIES
  // =========================================================================
  function safeRoundRect(ctx, x, y, w, h, r) {
    if (ctx.roundRect) {
      ctx.roundRect(x, y, w, h, r);
      return;
    }
    const rr = Math.min(typeof r === "number" ? r : 4, w * 0.5, h * 0.5);
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function raw(fn) {
    return HP && HP.raw ? HP.raw(fn) : fn();
  }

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

  function instMat(mat) {
    const c = mat.clone();
    c.vertexColors = false;
    return c;
  }

  function makeClearGlassMat(hex = 0xdff4fa, opacity = 0.25) {
    const m = new THREE.MeshPhysicalMaterial({
      color: hex,
      roughness: 0.06,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    m.userData.noCastShadow = true;
    return m;
  }

  function makeWarmGlowGlassMat(hex = 0xffe49e, emissiveHex = 0xffa62e, intensity = 1.15, opacity = 0.88) {
    const m = new THREE.MeshPhysicalMaterial({
      color: hex,
      emissive: emissiveHex,
      emissiveIntensity: intensity,
      roughness: 0.16,
      metalness: 0.02,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
      transparent: opacity < 0.99,
      opacity,
      depthWrite: opacity >= 0.72
    });
    if (opacity < 0.85) m.userData.noCastShadow = true;
    return m;
  }

  function finalizeShadows(group) {
    H.enableShadows(group);
    group.traverse((obj) => {
      if (!obj.isMesh) return;
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (obj.userData.noCastShadow || (mat && mat.userData && mat.userData.noCastShadow)) {
        obj.castShadow = false;
        if (mat && mat.transparent && mat.opacity <= 0.35) obj.receiveShadow = false;
      }
    });
  }

  function setTypedIndex(geo, arr) {
    geo.setIndex(new THREE.BufferAttribute(arr, 1));
  }

  function makeLeafGeo(len = 0.09, wid = 0.048, arch = 0.02) {
    return raw(() => {
      const geo = new THREE.PlaneGeometry(wid, len, 3, 5);
      geo.translate(0, len * 0.5, 0);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const v = THREE.MathUtils.clamp(y / Math.max(1e-4, len), 0, 1);
        const u = x / Math.max(1e-4, wid * 0.5);
        const env = Math.sin(Math.pow(v, 0.72) * Math.PI);
        const fold = Math.abs(u) * wid * 0.14 * env;
        const bend = -v * v * arch;
        pos.setXYZ(i, x * env, y * (1 - 0.06 * v * v), fold + bend);
      }
      geo.computeVertexNormals();
      return geo;
    });
  }

  function makePetalGeo(len, wid, cup, arch, segU = 4, segV = 3) {
    return raw(() => HP.createSculptedPetalGeo(len, wid, cup, arch, segU, segV));
  }

  function makeBloomPatch(specs, opts = {}) {
    // specs: [{ x, y, z, r, pColor, cColor, tiltX, tiltZ, yaw, petals }]
    const grp = new THREE.Group();
    if (!specs.length) return grp;
    const basePetGeo = makePetalGeo(1.0, opts.petalWid || 0.58, opts.cup || 0.22, opts.arch || 0.20, opts.segU || 4, opts.segV || 2);
    const baseCtrGeo = raw(() => new THREE.SphereGeometry(0.36, 8, 6));
    const pMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.66, side: THREE.DoubleSide });
    const cMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });

    let totalPetals = 0;
    for (const s of specs) totalPetals += (s.petals || 7);

    const pInst = new THREE.InstancedMesh(basePetGeo, pMat, totalPetals);
    const cInst = new THREE.InstancedMesh(baseCtrGeo, cMat, specs.length);
    const parentObj = new THREE.Object3D();
    const childObj = new THREE.Object3D();
    const worldM = new THREE.Matrix4();
    const col = new THREE.Color();
    let pi = 0;

    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const rad = s.r || 0.065;
      parentObj.position.set(s.x, s.y, s.z);
      parentObj.rotation.set(s.tiltX || 0, s.yaw || 0, s.tiltZ || 0);
      parentObj.scale.set(rad, rad, rad);
      parentObj.updateMatrix();

      childObj.position.set(0, 0.06, 0);
      childObj.rotation.set(0, 0, 0);
      childObj.scale.set(1.0, 0.62, 1.0);
      childObj.updateMatrix();
      worldM.multiplyMatrices(parentObj.matrix, childObj.matrix);
      cInst.setMatrixAt(i, worldM);
      col.setHex(s.cColor !== undefined ? s.cColor : 0xf4c428);
      cInst.setColorAt(i, col);

      const nPet = s.petals || 7;
      const layers = s.double ? 2 : 1;
      for (let k = 0; k < nPet; k++) {
        const layer = layers === 2 ? (k % 2) : 0;
        const ang = (k / nPet) * Math.PI * 2 + layer * 0.25;
        childObj.rotation.order = "YXZ";
        childObj.rotation.set((s.openAngle || 1.08) - layer * 0.36, ang, 0);
        const offsetR = layer === 0 ? 0.24 : 0.14;
        childObj.position.set(Math.sin(ang) * offsetR, layer * 0.08, Math.cos(ang) * offsetR);
        const sc = layer === 0 ? 1.0 : 0.72;
        childObj.scale.set(sc, sc, sc);
        childObj.updateMatrix();
        worldM.multiplyMatrices(parentObj.matrix, childObj.matrix);
        pInst.setMatrixAt(pi, worldM);
        col.setHex(s.pColor);
        if (layer === 1) col.multiplyScalar(1.08);
        pInst.setColorAt(pi, col);
        pi++;
      }
    }
    pInst.instanceMatrix.needsUpdate = true;
    cInst.instanceMatrix.needsUpdate = true;
    if (pInst.instanceColor) pInst.instanceColor.needsUpdate = true;
    if (cInst.instanceColor) cInst.instanceColor.needsUpdate = true;
    grp.add(cInst, pInst);
    return grp;
  }

  function addInstancedLeaves(parent, items, baseHex = 0x3b7828, len = 0.095, wid = 0.052) {
    // items: [{ x, y, z, rx, ry, rz, s, shade }]
    if (!items.length) return null;
    const geo = makeLeafGeo(len, wid, len * 0.24);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68, side: THREE.DoubleSide });
    const inst = new THREE.InstancedMesh(geo, mat, items.length);
    const dum = new THREE.Object3D();
    const base = new THREE.Color(baseHex);
    const col = new THREE.Color();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      dum.position.set(it.x, it.y, it.z);
      dum.rotation.order = "YXZ";
      dum.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0);
      const s = it.s || 1;
      dum.scale.set(s, s, s);
      dum.updateMatrix();
      inst.setMatrixAt(i, dum.matrix);
      col.copy(base).multiplyScalar(it.shade || 1);
      inst.setColorAt(i, col);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    parent.add(inst);
    return inst;
  }

  function addChainRun(parent, p0, p1, links, linkR, tubeR, mat) {
    const geo = raw(() => new THREE.TorusGeometry(linkR, tubeR, 6, 12));
    const inst = new THREE.InstancedMesh(geo, instMat(mat), links);
    const dir = new THREE.Vector3().subVectors(p1, p0);
    const qAlign = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    const qTwist = new THREE.Quaternion();
    const dum = new THREE.Object3D();
    for (let i = 0; i < links; i++) {
      const t = (i + 0.5) / links;
      dum.position.lerpVectors(p0, p1, t);
      qTwist.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (i % 2) * Math.PI * 0.5);
      dum.quaternion.copy(qAlign).multiply(qTwist);
      dum.scale.set(0.76, 1.18, 0.76);
      dum.updateMatrix();
      inst.setMatrixAt(i, dum.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    parent.add(inst);
    return inst;
  }

  function addGrassTufts(parent, count, rMin, rMax, baseY, seed, colorHex = 0x4b7d2c) {
    const rng = H.mulberry32(seed);
    const bladeGeo = raw(() => {
      const g = new THREE.PlaneGeometry(0.024, 0.14, 1, 3);
      g.translate(0, 0.07, 0);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const t = y / 0.14;
        pos.setX(i, pos.getX(i) * (1 - t * 0.88));
        pos.setZ(i, t * t * 0.042);
      }
      g.computeVertexNormals();
      return g;
    });
    const inst = new THREE.InstancedMesh(bladeGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84, side: THREE.DoubleSide }), count);
    const dum = new THREE.Object3D();
    const base = new THREE.Color(colorHex);
    const col = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const rad = THREE.MathUtils.lerp(rMin, rMax, Math.sqrt(rng()));
      dum.position.set(Math.cos(a) * rad, baseY - 0.01, Math.sin(a) * rad);
      dum.rotation.set(0.12 + rng() * 0.34, rng() * Math.PI * 2, (rng() - 0.5) * 0.18);
      const s = 0.65 + rng() * 0.72;
      dum.scale.set(s, s, s);
      dum.updateMatrix();
      inst.setMatrixAt(i, dum.matrix);
      col.copy(base).multiplyScalar(0.82 + rng() * 0.36);
      inst.setColorAt(i, col);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    parent.add(inst);
    return inst;
  }

  function addFlagstone(parent, x, y, z, rx, rz, h, rotY, mat) {
    const shape = new THREE.Shape();
    const sides = 7;
    const rng = H.mulberry32(Math.round((x * 137 + z * 263 + rx * 91) * 100) + 501);
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const jit = 0.86 + rng() * 0.24;
      const px = Math.cos(a) * rx * jit;
      const py = Math.sin(a) * rz * jit;
      if (i === 0) shape.moveTo(px, py);
      else shape.lineTo(px, py);
    }
    shape.closePath();
    const geo = raw(() => {
      const g = new THREE.ExtrudeGeometry(shape, {
        depth: h,
        bevelEnabled: true,
        bevelThickness: Math.min(0.014, h * 0.36),
        bevelSize: Math.min(0.018, Math.min(rx, rz) * 0.12),
        bevelSegments: 2,
        curveSegments: 6
      });
      g.rotateX(-Math.PI * 0.5);
      return g;
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    parent.add(m);
    return m;
  }

  function makeRibbedPumpkin(rx, ry, hex, stemMat, ribs = 11, seed = 41) {
    const grp = new THREE.Group();
    const rng = H.mulberry32(seed);
    const geo = raw(() => {
      const g = new THREE.SphereGeometry(1, 44, 24);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
        const ang = Math.atan2(vz, vx);
        const horiz = Math.hypot(vx, vz);
        const lobe = 1.0 + Math.abs(Math.cos(ang * ribs * 0.5)) * 0.12 * Math.pow(horiz, 0.85);
        const dimple = Math.exp(-horiz * horiz * 6.5) * 0.24 * (vy >= 0 ? -1 : 0.7);
        const wobble = 1.0 + Math.sin(ang * 3 + seed) * 0.025;
        pos.setXYZ(i, vx * rx * lobe * wobble, (vy + dimple) * ry, vz * rx * lobe * wobble);
      }
      g.computeVertexNormals();
      return g;
    });
    const mat = new THREE.MeshStandardMaterial({
      color: hex,
      roughness: 0.46 + rng() * 0.12,
      metalness: 0.02
    });
    const body = new THREE.Mesh(geo, mat);
    body.position.y = ry * 0.82;
    grp.add(body);

    const sCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, ry * 1.46, 0),
      new THREE.Vector3(rx * 0.04, ry * 1.72, rx * 0.02),
      new THREE.Vector3(rx * 0.14, ry * 1.92, -rx * 0.05),
      new THREE.Vector3(rx * 0.22, ry * 1.98, -rx * 0.08)
    ]);
    const stem = new THREE.Mesh(raw(() => new THREE.TubeGeometry(sCurve, 12, rx * 0.095, 7, false)), stemMat);
    grp.add(stem);
    return grp;
  }

  function makeRusticLantern(scale, frameMat, glowHex = 0xffe296, emissiveHex = 0xffa428) {
    const g = new THREE.Group();
    g.scale.setScalar(scale);
    g.add(makeCyl(0.11, 0.135, 0.045, 8, frameMat, 0, 0.022, 0));
    g.add(makeCyl(0.095, 0.105, 0.028, 8, frameMat, 0, 0.056, 0));
    const glass = new THREE.Mesh(
      raw(() => new THREE.CylinderGeometry(0.082, 0.072, 0.18, 12)),
      makeWarmGlowGlassMat(glowHex, emissiveHex, 1.3, 0.88)
    );
    glass.position.y = 0.155;
    g.add(glass);
    const flameCore = new THREE.Mesh(
      raw(() => new THREE.SphereGeometry(0.028, 8, 8)),
      new THREE.MeshStandardMaterial({ color: 0xfffce0, emissive: 0xffd25a, emissiveIntensity: 1.9, roughness: 0.1 })
    );
    flameCore.scale.set(0.75, 1.45, 0.75);
    flameCore.position.y = 0.14;
    g.add(flameCore);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      const bar = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.008, 0.008, 0.195, 6)), frameMat);
      bar.position.set(Math.cos(a) * 0.092, 0.16, Math.sin(a) * 0.092);
      g.add(bar);
    }
    g.add(makeCyl(0.115, 0.095, 0.03, 8, frameMat, 0, 0.262, 0));
    const cap = new THREE.Mesh(raw(() => new THREE.ConeGeometry(0.125, 0.095, 8)), frameMat);
    cap.position.y = 0.32;
    g.add(cap);
    const ring = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.034, 0.007, 6, 14)), frameMat);
    ring.position.y = 0.39;
    g.add(ring);
    return g;
  }

  function makeOakBarrel(rMid, rEnd, height, halfBarrel, woodHex, ironMat, seed) {
    const grp = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({
      map: H.makePlankTexture(woodHex, { horizontal: false, boards: 14, seed }),
      roughness: 0.82
    });
    const segY = 12;
    const pts = [];
    for (let i = 0; i <= segY; i++) {
      const t = i / segY;
      const fullT = halfBarrel ? t * 0.5 : t;
      const bulge = Math.sin(fullT * Math.PI);
      const rad = THREE.MathUtils.lerp(rEnd, rMid, Math.pow(bulge, 0.72));
      pts.push(new THREE.Vector2(Math.max(0.01, rad), t * height));
    }
    const shell = new THREE.Mesh(HP.createSmoothLathe(pts, 36, 2), woodMat);
    grp.add(shell);

    // Distinct vertical raised stave bevel ribs
    const staves = 18;
    const staveGeo = raw(() => {
      const curvePts = [];
      for (let i = 0; i <= 6; i++) {
        const t = i / 6;
        const fullT = halfBarrel ? t * 0.5 : t;
        const rad = THREE.MathUtils.lerp(rEnd, rMid, Math.pow(Math.sin(fullT * Math.PI), 0.72)) + 0.004;
        curvePts.push(new THREE.Vector3(rad, t * height, 0));
      }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curvePts), 10, 0.006, 5, false);
    });
    const darkSeamMat = new THREE.MeshStandardMaterial({ color: 0x2c1b0e, roughness: 0.94 });
    const seamInst = new THREE.InstancedMesh(staveGeo, darkSeamMat, staves);
    const dum = new THREE.Object3D();
    for (let i = 0; i < staves; i++) {
      dum.position.set(0, 0, 0);
      dum.rotation.set(0, (i / staves) * Math.PI * 2, 0);
      dum.scale.set(1, 1, 1);
      dum.updateMatrix();
      seamInst.setMatrixAt(i, dum.matrix);
    }
    seamInst.instanceMatrix.needsUpdate = true;
    grp.add(seamInst);

    // Chime lip ring & recessed lid or soil top
    const topR = halfBarrel ? rMid : rEnd;
    const chime = new THREE.Mesh(raw(() => new THREE.TorusGeometry(topR - 0.01, 0.014, 8, 32)), woodMat);
    chime.rotation.x = Math.PI * 0.5;
    chime.position.y = height;
    grp.add(chime);
    const capMesh = new THREE.Mesh(
      raw(() => new THREE.CylinderGeometry(topR - 0.018, topR - 0.018, 0.03, 28)),
      halfBarrel
        ? new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#3f2b18", { seed: seed + 9 }), roughness: 0.96 })
        : woodMat
    );
    capMesh.position.y = height - (halfBarrel ? 0.025 : 0.028);
    grp.add(capMesh);

    // Riveted flat iron hoops
    const bandFracs = halfBarrel ? [0.16, 0.56, 0.90] : [0.10, 0.31, 0.69, 0.90];
    const rivetGeo = raw(() => new THREE.SphereGeometry(0.0085, 6, 5));
    const rivCount = bandFracs.length * 12;
    const rivInst = new THREE.InstancedMesh(rivetGeo, instMat(ironMat), rivCount);
    let ri = 0;
    for (const f of bandFracs) {
      const fullF = halfBarrel ? f * 0.5 : f;
      const br = THREE.MathUtils.lerp(rEnd, rMid, Math.pow(Math.sin(fullF * Math.PI), 0.72)) + 0.009;
      const hoop = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(br, br, 0.036, 36, 1, true)), instMat(ironMat));
      hoop.material.side = THREE.DoubleSide;
      hoop.position.y = f * height;
      grp.add(hoop);
      const edgeRing = new THREE.Mesh(raw(() => new THREE.TorusGeometry(br, 0.006, 6, 32)), instMat(ironMat));
      edgeRing.rotation.x = Math.PI * 0.5;
      edgeRing.position.y = f * height;
      grp.add(edgeRing);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2 + f * 0.7;
        dum.position.set(Math.cos(a) * (br + 0.004), f * height, Math.sin(a) * (br + 0.004));
        dum.rotation.set(0, 0, 0);
        dum.scale.set(1, 0.85, 1);
        dum.updateMatrix();
        rivInst.setMatrixAt(ri++, dum.matrix);
      }
    }
    rivInst.instanceMatrix.needsUpdate = true;
    grp.add(rivInst);
    return grp;
  }

  function makeTrailingIvy(parent, startVec, dirAng, length, dropH, leafArr, stemMat, seed) {
    const rng = H.mulberry32(seed);
    const pts = [];
    for (let i = 0; i <= 5; i++) {
      const t = i / 5;
      const out = Math.sin(t * Math.PI * 0.65) * length;
      const sway = Math.sin(t * Math.PI * 2.1 + seed) * 0.045;
      const lx = startVec.x + Math.cos(dirAng) * out - Math.sin(dirAng) * sway;
      const lz = startVec.z + Math.sin(dirAng) * out + Math.cos(dirAng) * sway;
      const ly = startVec.y + Math.sin(t * Math.PI) * 0.04 - Math.pow(t, 1.55) * dropH;
      pts.push(new THREE.Vector3(lx, ly, lz));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    parent.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(curve, 12, 0.007, 5, false)), stemMat));
    const nLeaves = 8;
    for (let k = 1; k <= nLeaves; k++) {
      const t = k / (nLeaves + 0.4);
      const p = curve.getPoint(t);
      const side = (k % 2 === 0 ? 1 : -1);
      leafArr.push({
        x: p.x,
        y: p.y,
        z: p.z,
        rx: 1.15 + rng() * 0.55,
        ry: dirAng + side * (0.65 + rng() * 0.4),
        rz: side * 0.3,
        s: (0.95 - t * 0.42) * (0.85 + rng() * 0.3),
        shade: 0.78 + rng() * 0.38
      });
    }
  }

  // =========================================================================
  // 1. WOODEN FARM SIGN ("SUNNYBROOK FARM")
  // =========================================================================
  function buildWoodenFarmSign() {
    const group = new THREE.Group();
    const rng = H.mulberry32(2101);

    group.add(H.createTerrainPad(1.58, 1.12, { topY: GROUND_Y, skirtY: -0.09, bevel: 0.24, roundness: 0.58 }));
    const cedarMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#7e5330", { seed: 2102, boards: 6 }), roughness: 0.84 });
    const darkCedar = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#58371e", { seed: 2103, boards: 6 }), roughness: 0.88 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x26282c, roughness: 0.42, metalness: 0.72 });
    const soilMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#4b3520", { seed: 2104 }), roughness: 0.96 });

    // Twin stout chamfered cedar posts with base plinth collars & mortised cap finials
    for (const sx of [-1, 1]) {
      const px = sx * 0.92;
      group.add(makeBox(0.165, 1.88, 0.165, cedarMat, px, GROUND_Y + 0.94, 0));
      group.add(makeBox(0.22, 0.12, 0.22, darkCedar, px, GROUND_Y + 0.06, 0));
      group.add(makeBox(0.215, 0.055, 0.215, darkCedar, px, GROUND_Y + 1.90, 0));
      const capPyr = new THREE.Mesh(new THREE.ConeGeometry(0.145, 0.10, 4), darkCedar);
      capPyr.rotation.y = Math.PI * 0.25;
      capPyr.position.set(px, GROUND_Y + 1.975, 0);
      group.add(capPyr);

      // Mortised through-tenon wedges protruding outside each post
      group.add(makeBox(0.08, 0.09, 0.09, darkCedar, px + sx * 0.11, GROUND_Y + 1.66, 0));
      group.add(makeBox(0.032, 0.15, 0.04, ironMat, px + sx * 0.125, GROUND_Y + 1.66, 0));

      // Curved ornamental mortised knee braces
      const bCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(px - sx * 0.06, GROUND_Y + 1.24, 0),
        new THREE.Vector3(px - sx * 0.22, GROUND_Y + 1.48, 0),
        new THREE.Vector3(px - sx * 0.44, GROUND_Y + 1.65, 0)
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(bCurve, 14, 0.046, 8, false), darkCedar));
    }

    // Mortised arched crossbar beam spanning twin posts
    const archShape = new THREE.Shape();
    const steps = 20;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = THREE.MathUtils.lerp(-1.14, 1.14, t);
      const y = 1.61 + Math.cos((t - 0.5) * Math.PI) * 0.20;
      if (i === 0) archShape.moveTo(x, y);
      else archShape.lineTo(x, y);
    }
    for (let i = steps; i >= 0; i--) {
      const t = i / steps;
      const x = THREE.MathUtils.lerp(-1.14, 1.14, t);
      const y = 1.76 + Math.cos((t - 0.5) * Math.PI) * 0.25;
      archShape.lineTo(x, y);
    }
    archShape.closePath();
    const archGeo = new THREE.ExtrudeGeometry(archShape, {
      depth: 0.13,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.012,
      bevelSegments: 2
    });
    archGeo.translate(0, GROUND_Y, -0.065);
    group.add(new THREE.Mesh(archGeo, cedarMat));

    // Hanging carved scalloped timber plaque
    const pw = 1.38, ph = 0.70, sr = 0.12;
    const pShape = new THREE.Shape();
    pShape.moveTo(-pw * 0.5 + sr, -ph * 0.5);
    pShape.lineTo(pw * 0.5 - sr, -ph * 0.5);
    pShape.absarc(pw * 0.5, -ph * 0.5, sr, Math.PI, Math.PI * 0.5, true);
    pShape.lineTo(pw * 0.5, ph * 0.5 - sr);
    pShape.absarc(pw * 0.5, ph * 0.5, sr, -Math.PI * 0.5, Math.PI, true);
    pShape.lineTo(-pw * 0.5 + sr, ph * 0.5);
    pShape.absarc(-pw * 0.5, ph * 0.5, sr, 0, -Math.PI * 0.5, true);
    pShape.lineTo(-pw * 0.5, -ph * 0.5 + sr);
    pShape.absarc(-pw * 0.5, -ph * 0.5, sr, Math.PI * 0.5, 0, true);

    const plaqueGeo = new THREE.ExtrudeGeometry(pShape, {
      depth: 0.065,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.014,
      bevelSegments: 3
    });
    plaqueGeo.translate(0, 0, -0.0325);
    const plaqueY = GROUND_Y + 1.15;
    const plaqueGrp = new THREE.Group();
    plaqueGrp.position.set(0, plaqueY, 0);
    plaqueGrp.add(new THREE.Mesh(plaqueGeo, darkCedar));

    // Crisp painted "SUNNYBROOK FARM" canvas on front and back panels
    const signTex = H.makeCanvasTex(1024, 512, (ctx, w, h) => {
      ctx.fillStyle = "#5f3d21";
      ctx.fillRect(0, 0, w, h);
      // Warm brushed plank interior gradient
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#754d2b");
      g.addColorStop(0.5, "#613e22");
      g.addColorStop(1, "#4e3018");
      ctx.fillStyle = g;
      ctx.fillRect(18, 18, w - 36, h - 36);
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = "rgba(25,14,6,0.22)";
        ctx.fillRect(18, 18 + (i * (h - 36)) / 6, w - 36, 3);
      }
      // Double cream-gold filigree border
      ctx.strokeStyle = "#f2dfb3";
      ctx.lineWidth = 8;
      ctx.beginPath();
      safeRoundRect(ctx, 36, 34, w - 72, h - 68, 28);
      ctx.stroke();
      ctx.strokeStyle = "#d9b466";
      ctx.lineWidth = 3;
      ctx.beginPath();
      safeRoundRect(ctx, 52, 50, w - 104, h - 100, 20);
      ctx.stroke();

      // Botanical corner leaf scroll art
      const drawFlourish = (cx, cy, sx, sy) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(sx, sy);
        ctx.strokeStyle = "#c9d48b";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(48, -10, 74, 34);
        ctx.quadraticCurveTo(40, 20, 20, 48);
        ctx.stroke();
        ctx.fillStyle = "#8cb85c";
        for (const [lx, ly, ang] of [[28, -4, -0.35], [52, 8, 0.3], [36, 26, 0.85], [14, 34, 1.2]]) {
          ctx.beginPath();
          ctx.ellipse(lx, ly, 16, 7, ang, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      };
      drawFlourish(86, 82, 1, 1);
      drawFlourish(w - 86, 82, -1, 1);
      drawFlourish(86, h - 82, 1, -1);
      drawFlourish(w - 86, h - 82, -1, -1);

      // Decorative wheat/leaf divider under title
      ctx.strokeStyle = "#e8c87a";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(220, 290);
      ctx.lineTo(445, 290);
      ctx.moveTo(579, 290);
      ctx.lineTo(804, 290);
      ctx.stroke();
      ctx.fillStyle = "#9ac468";
      ctx.beginPath();
      ctx.ellipse(492, 290, 22, 9, -0.25, 0, Math.PI * 2);
      ctx.ellipse(532, 290, 22, 9, 0.25, 0, Math.PI * 2);
      ctx.fill();

      // Bold painted lettering
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#2b1708";
      ctx.font = "bold 92px Georgia, serif";
      ctx.fillText("SUNNYBROOK", w * 0.5 + 4, 204);
      ctx.font = "bold 74px Georgia, serif";
      ctx.fillText("FARM", w * 0.5 + 4, 376);
      ctx.fillStyle = "#fbf2d8";
      ctx.font = "bold 92px Georgia, serif";
      ctx.fillText("SUNNYBROOK", w * 0.5, 200);
      ctx.fillStyle = "#f2d282";
      ctx.font = "bold 74px Georgia, serif";
      ctx.fillText("FARM", w * 0.5, 372);
    });
    const faceMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.62 });
    const faceGeo = raw(() => new THREE.PlaneGeometry(pw * 0.83, ph * 0.80));
    const front = new THREE.Mesh(faceGeo, faceMat);
    front.position.z = 0.049;
    const back = new THREE.Mesh(faceGeo, faceMat);
    back.rotation.y = Math.PI;
    back.position.z = -0.049;
    plaqueGrp.add(front, back);
    group.add(plaqueGrp);

    // Wrought-iron hanging chain links & eye-bolts
    for (const sx of [-1, 1]) {
      const cx = sx * 0.48;
      const topY = GROUND_Y + 1.61 + Math.cos((cx / 2.28) * Math.PI) * 0.20;
      const botY = plaqueY + ph * 0.5;
      const topEye = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.008, 8, 16), ironMat);
      topEye.position.set(cx, topY - 0.015, 0);
      const botEye = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.008, 8, 16), ironMat);
      botEye.position.set(cx, botY + 0.015, 0);
      group.add(topEye, botEye);
      addChainRun(group, new THREE.Vector3(cx, topY - 0.02, 0), new THREE.Vector3(cx, botY + 0.02, 0), 5, 0.022, 0.007, ironMat);
    }

    // Mossy stone-framed flower mound along the base
    const mound = new THREE.Mesh(new THREE.SphereGeometry(0.95, 28, 16), soilMat);
    mound.scale.set(1.22, 0.16, 0.48);
    mound.position.set(0, GROUND_Y + 0.01, 0.02);
    group.add(mound);

    const rockProtos = [0, 1, 2].map((k) => HP.createDisplacedRock(0.115, 2, 2110 + k * 7, 0.06, 0.12));
    const rColors = [0x8b8a80, 0x9b9485, 0x6f7c61, 0x7e7d76];
    const rockCount = 18;
    for (let i = 0; i < rockCount; i++) {
      const a = (i / rockCount) * Math.PI * 2;
      const rx = Math.cos(a) * (1.14 + (rng() - 0.5) * 0.08);
      const rz = Math.sin(a) * (0.44 + (rng() - 0.5) * 0.06);
      const rm = new THREE.Mesh(rockProtos[i % 3].clone(), new THREE.MeshStandardMaterial({ color: rColors[i % 4], roughness: 0.90 }));
      rm.position.set(rx, GROUND_Y + 0.045, rz);
      rm.scale.set(1.1 + rng() * 0.35, 0.58 + rng() * 0.28, 0.92 + rng() * 0.25);
      rm.rotation.y = rng() * Math.PI * 2;
      group.add(rm);
    }

    const leaves = [];
    const blooms = [];
    const bPal = [0xf5be24, 0xe85a48, 0xfaf6ec, 0xf08c28];
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x3e7428, roughness: 0.86 });
    for (let i = 0; i < 24; i++) {
      const fx = (rng() - 0.5) * 1.92;
      const fz = (rng() - 0.5) * 0.58;
      if (Math.abs(Math.abs(fx) - 0.92) < 0.14 && Math.abs(fz) < 0.14) continue;
      const fh = 0.14 + rng() * 0.22;
      const st = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.008, 0.011, fh, 5)), stemMat);
      st.position.set(fx, GROUND_Y + 0.07 + fh * 0.5, fz);
      group.add(st);
      blooms.push({
        x: fx,
        y: GROUND_Y + 0.08 + fh,
        z: fz,
        r: 0.058 + rng() * 0.025,
        pColor: bPal[i % bPal.length],
        cColor: i % 4 === 0 ? 0x5c3412 : 0xf2bf24,
        tiltX: (rng() - 0.5) * 0.45,
        tiltZ: (rng() - 0.5) * 0.45,
        yaw: rng() * Math.PI * 2,
        petals: 8
      });
      for (let l = 0; l < 3; l++) {
        leaves.push({
          x: fx,
          y: GROUND_Y + 0.10 + rng() * 0.07,
          z: fz,
          rx: 0.85 + rng() * 0.45,
          ry: rng() * Math.PI * 2,
          rz: 0,
          s: 1.0 + rng() * 0.45,
          shade: 0.8 + rng() * 0.35
        });
      }
    }
    group.add(makeBloomPatch(blooms));
    addInstancedLeaves(group, leaves, 0x3f7a29, 0.11, 0.058);
    addGrassTufts(group, 64, 0.48, 1.18, GROUND_Y, 2125, 0x4f8430);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 2. WELCOME SIGN (Scrolled Cottage Gallows Post & Climbing Rose Vine)
  // =========================================================================
  function buildWelcomeSign() {
    const group = new THREE.Group();
    const idleParts = [];
    const rng = H.mulberry32(2201);

    group.add(H.createTerrainPad(1.22, 1.12, { topY: GROUND_Y, skirtY: -0.09, bevel: 0.22, roundness: 0.72 }));
    const whiteMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#f1ede3", { seed: 2202, boards: 4 }), roughness: 0.62 });
    const sageMat = new THREE.MeshStandardMaterial({ color: 0x6c8d71, roughness: 0.58 });
    const darkSage = new THREE.MeshStandardMaterial({ color: 0x48664e, roughness: 0.62 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2f3632, roughness: 0.44, metalness: 0.68 });
    const vineMat = new THREE.MeshStandardMaterial({ color: 0x3b6327, roughness: 0.86 });
    const flagMat = new THREE.MeshStandardMaterial({ color: 0xa49e92, roughness: 0.88 });

    // Charming base cobblestones
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      addFlagstone(group, Math.cos(a) * 0.56 - 0.05, GROUND_Y + 0.008, Math.sin(a) * 0.44, 0.20, 0.16, 0.032, a, flagMat);
    }

    const postX = -0.44;
    // Stepped cottage pedestal base & upright white post
    group.add(makeBox(0.28, 0.10, 0.28, sageMat, postX, GROUND_Y + 0.05, 0));
    group.add(makeBox(0.22, 0.09, 0.22, whiteMat, postX, GROUND_Y + 0.145, 0));
    group.add(makeBox(0.175, 0.05, 0.175, sageMat, postX, GROUND_Y + 0.215, 0));
    group.add(makeBox(0.125, 1.62, 0.125, whiteMat, postX, GROUND_Y + 1.03, 0));
    group.add(makeBox(0.18, 0.055, 0.18, sageMat, postX, GROUND_Y + 1.84, 0));

    // Turned acorn finial crowning upright post
    const capPts = [
      new THREE.Vector2(0.068, 0.0),
      new THREE.Vector2(0.056, 0.03),
      new THREE.Vector2(0.088, 0.065),
      new THREE.Vector2(0.092, 0.098),
      new THREE.Vector2(0.072, 0.11)
    ];
    const acornCap = new THREE.Mesh(HP.createSmoothLathe(capPts, 32, 2), darkSage);
    acornCap.position.set(postX, GROUND_Y + 1.865, 0);
    group.add(acornCap);
    const nutPts = [
      new THREE.Vector2(0.074, 0.0),
      new THREE.Vector2(0.078, 0.055),
      new THREE.Vector2(0.056, 0.115),
      new THREE.Vector2(0.018, 0.155),
      new THREE.Vector2(0.002, 0.175)
    ];
    const acornNut = new THREE.Mesh(HP.createSmoothLathe(nutPts, 32, 2), whiteMat);
    acornNut.position.set(postX, GROUND_Y + 1.965, 0);
    group.add(acornNut);

    // Side-arm cottage gallows crossbar & ball finial
    const armY = GROUND_Y + 1.68;
    group.add(makeBox(1.18, 0.082, 0.082, whiteMat, postX + 0.56, armY, 0));
    group.add(makeBox(0.08, 0.115, 0.115, sageMat, postX + 0.06, armY, 0));
    const endBall = new THREE.Mesh(new THREE.SphereGeometry(0.062, 20, 16), sageMat);
    endBall.position.set(postX + 1.18, armY, 0);
    group.add(endBall);

    // Scrolled cottage S-bracket supporting side-arm
    const sPts = [
      new THREE.Vector3(postX + 0.06, armY - 0.54, 0),
      new THREE.Vector3(postX + 0.19, armY - 0.50, 0),
      new THREE.Vector3(postX + 0.24, armY - 0.30, 0),
      new THREE.Vector3(postX + 0.42, armY - 0.14, 0),
      new THREE.Vector3(postX + 0.68, armY - 0.05, 0)
    ];
    group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sPts), 24, 0.018, 8, false), sageMat));
    const curlPts = [
      new THREE.Vector3(postX + 0.22, armY - 0.32, 0),
      new THREE.Vector3(postX + 0.14, armY - 0.22, 0),
      new THREE.Vector3(postX + 0.21, armY - 0.12, 0),
      new THREE.Vector3(postX + 0.32, armY - 0.15, 0),
      new THREE.Vector3(postX + 0.28, armY - 0.24, 0)
    ];
    group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curlPts), 20, 0.013, 8, false), darkSage));
    // Upper crest scroll above arm
    const topScroll = new THREE.CatmullRomCurve3([
      new THREE.Vector3(postX + 0.06, armY + 0.12, 0),
      new THREE.Vector3(postX + 0.24, armY + 0.20, 0),
      new THREE.Vector3(postX + 0.44, armY + 0.09, 0),
      new THREE.Vector3(postX + 0.62, armY + 0.15, 0),
      new THREE.Vector3(postX + 0.78, armY + 0.05, 0)
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(topScroll, 22, 0.012, 8, false), ironMat));

    // Swaying oval beveled floral-bordered "WELCOME" signboard
    const signPivot = new THREE.Group();
    signPivot.position.set(postX + 0.62, armY - 0.04, 0);
    group.add(signPivot);
    idleParts.push({ mesh: signPivot, axis: "z", base: 0, freq: 1.55, amp: 0.065, phase: 0.3 });

    const rx = 0.48, ry = 0.29;
    const ovalShape = new THREE.Shape();
    ovalShape.absellipse(0, 0, rx, ry, 0, Math.PI * 2, false, 0);
    const ovalRimGeo = new THREE.ExtrudeGeometry(ovalShape, {
      depth: 0.048,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.016,
      bevelSegments: 3,
      curveSegments: 36
    });
    ovalRimGeo.translate(0, 0, -0.024);
    const ovalMesh = new THREE.Mesh(ovalRimGeo, sageMat);
    ovalMesh.position.y = -0.49;
    signPivot.add(ovalMesh);

    for (const sx of [-1, 1]) {
      const cx = sx * 0.25;
      addChainRun(signPivot, new THREE.Vector3(cx, 0, 0), new THREE.Vector3(cx, -0.24, 0), 5, 0.018, 0.0055, ironMat);
      const ey = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.022, 0.006, 6, 12)), ironMat);
      ey.position.set(cx, -0.235, 0);
      signPivot.add(ey);
    }

    const ovalTex = H.makeCanvasTex(512, 320, (ctx, w, h) => {
      ctx.fillStyle = "#faf6ec";
      ctx.fillRect(0, 0, w, h);
      const cx = w * 0.5, cy = h * 0.5;
      ctx.strokeStyle = "#6c8d71";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.ellipse(cx, cy, w * 0.45, h * 0.43, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "#d9a2a8";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(cx, cy, w * 0.405, h * 0.375, 0, 0, Math.PI * 2);
      ctx.stroke();
      // Floral wreath sprigs around rim
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        const lx = cx + Math.cos(a) * (w * 0.428);
        const ly = cy + Math.sin(a) * (h * 0.402);
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(a + Math.PI * 0.5);
        ctx.fillStyle = i % 2 === 0 ? "#729b68" : "#567d52";
        ctx.beginPath();
        ctx.ellipse(0, 0, 14, 6, 0.22, 0, Math.PI * 2);
        ctx.fill();
        if (i % 4 === 0) {
          ctx.fillStyle = "#eb8ea0";
          ctx.beginPath();
          ctx.arc(0, 0, 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#f9d0d7";
          ctx.beginPath();
          ctx.arc(-2, -2, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#35513b";
      ctx.font = "bold 72px Georgia, serif";
      ctx.fillText("WELCOME", cx, cy + 4);
    });
    const innerOvalGeo = raw(() => {
      const g = new THREE.CircleGeometry(1, 40);
      g.scale(rx * 0.90, ry * 0.89, 1);
      return g;
    });
    const oFaceMat = new THREE.MeshStandardMaterial({ map: ovalTex, roughness: 0.52 });
    const oFront = new THREE.Mesh(innerOvalGeo, oFaceMat);
    oFront.position.set(0, -0.49, 0.041);
    const oBack = new THREE.Mesh(innerOvalGeo, oFaceMat);
    oBack.rotation.y = Math.PI;
    oBack.position.set(0, -0.49, -0.041);
    signPivot.add(oFront, oBack);

    // Climbing curling rose vine wrapping upright post & top beam
    const vinePts = [];
    for (let i = 0; i <= 26; i++) {
      const t = i / 26;
      const ang = t * Math.PI * 4.8;
      const rad = 0.088 + Math.sin(t * Math.PI * 3) * 0.012;
      vinePts.push(new THREE.Vector3(postX + Math.cos(ang) * rad, GROUND_Y + 0.14 + t * 1.58, Math.sin(ang) * rad));
    }
    vinePts.push(
      new THREE.Vector3(postX + 0.18, armY + 0.055, 0.045),
      new THREE.Vector3(postX + 0.42, armY + 0.062, -0.04),
      new THREE.Vector3(postX + 0.66, armY + 0.045, 0.048)
    );
    const vineCurve = new THREE.CatmullRomCurve3(vinePts);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(vineCurve, 56, 0.015, 7, false), vineMat));

    const vLeaves = [];
    const roses = [];
    const roseCols = [0xf7b2be, 0xee859a, 0xfbd3da, 0xe36b84];
    for (let i = 1; i < 36; i++) {
      const t = i / 36;
      const p = vineCurve.getPoint(t);
      const outAng = Math.atan2(p.z, p.x - postX);
      vLeaves.push({
        x: p.x + Math.cos(outAng) * 0.02,
        y: p.y,
        z: p.z + Math.sin(outAng) * 0.02,
        rx: 0.75 + rng() * 0.55,
        ry: outAng + (rng() - 0.5) * 1.1,
        rz: (rng() - 0.5) * 0.4,
        s: 0.85 + rng() * 0.4,
        shade: 0.8 + rng() * 0.35
      });
      if (i % 2 === 0) {
        roses.push({
          x: p.x + Math.cos(outAng) * 0.042,
          y: p.y + 0.015,
          z: p.z + Math.sin(outAng) * 0.042,
          r: 0.044 + rng() * 0.018,
          pColor: roseCols[i % roseCols.length],
          cColor: 0xf4c452,
          tiltX: 0.45 + (rng() - 0.5) * 0.4,
          tiltZ: (rng() - 0.5) * 0.5,
          yaw: outAng,
          petals: 10,
          double: true,
          openAngle: 0.88
        });
      }
    }
    // Cozy rose cluster around the post base
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const br = 0.24 + rng() * 0.14;
      const bx = postX + Math.cos(a) * br;
      const bz = Math.sin(a) * br;
      for (let l = 0; l < 4; l++) {
        vLeaves.push({ x: bx, y: GROUND_Y + 0.09 + rng() * 0.08, z: bz, rx: 0.9, ry: rng() * Math.PI * 2, rz: 0, s: 1.15, shade: 0.78 + rng() * 0.3 });
      }
      roses.push({
        x: bx, y: GROUND_Y + 0.18 + rng() * 0.08, z: bz, r: 0.052,
        pColor: roseCols[i % roseCols.length], cColor: 0xf2c24e, tiltX: 0.25, tiltZ: 0, yaw: a, petals: 10, double: true, openAngle: 0.9
      });
    }
    addInstancedLeaves(group, vLeaves, 0x38702a, 0.095, 0.055);
    group.add(makeBloomPatch(roses, { petalWid: 0.76, cup: 0.34, arch: 0.14 }));
    addGrassTufts(group, 48, 0.46, 0.96, GROUND_Y, 2230, 0x4f8432);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 3. FLOWER POTS (5 Staggered Terracotta & Glazed Cobalt Ceramic Planters)
  // =========================================================================
  function buildFlowerPots() {
    const group = new THREE.Group();
    const windClusters = [];
    const rng = H.mulberry32(2301);

    group.add(H.createTerrainPad(1.36, 1.28, { topY: GROUND_Y, skirtY: -0.08, bevel: 0.22, roundness: 0.76 }));
    const flagMat = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#aca596", { seed: 2302, rows: 3, cols: 3 }), roughness: 0.88 });
    const terraMat1 = new THREE.MeshStandardMaterial({ color: 0xc8643c, roughness: 0.78, metalness: 0.02 });
    const terraMat2 = new THREE.MeshStandardMaterial({ color: 0xb95632, roughness: 0.82, metalness: 0.02 });
    const cobaltMat = new THREE.MeshPhysicalMaterial({ color: 0x2251a0, roughness: 0.14, metalness: 0.06, clearcoat: 0.96, clearcoatRoughness: 0.05 });
    const cobaltDeep = new THREE.MeshPhysicalMaterial({ color: 0x1a3f82, roughness: 0.16, metalness: 0.06, clearcoat: 0.96, clearcoatRoughness: 0.06 });
    const soilMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#3d2a18", { seed: 2303 }), roughness: 0.96 });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x3b7226, roughness: 0.86 });

    // Sunlit flagstone base circle
    addFlagstone(group, 0, GROUND_Y + 0.008, 0, 0.44, 0.40, 0.036, 0.2, flagMat);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addFlagstone(group, Math.cos(a) * 0.64, GROUND_Y + 0.006, Math.sin(a) * 0.58, 0.30, 0.25, 0.032, a + 0.4, flagMat);
    }

    function makePlanter(rBot, rTop, h, mat, belly = 1.04) {
      const g = new THREE.Group();
      // Matching saucer dish
      const saucerPts = [
        new THREE.Vector2(0.002, 0),
        new THREE.Vector2(rBot * 1.12, 0),
        new THREE.Vector2(rBot * 1.24, 0.042),
        new THREE.Vector2(rBot * 1.18, 0.046),
        new THREE.Vector2(rBot * 1.06, 0.015)
      ];
      g.add(new THREE.Mesh(HP.createSmoothLathe(saucerPts, 34, 2), mat));
      // Rolled-rim tapered pot body
      const rimH = Math.max(0.048, h * 0.15);
      const pts = [
        new THREE.Vector2(0.002, 0.015),
        new THREE.Vector2(rBot, 0.018),
        new THREE.Vector2(THREE.MathUtils.lerp(rBot, rTop, 0.48) * belly, h * 0.46),
        new THREE.Vector2(rTop * 0.96, h - rimH * 1.05),
        new THREE.Vector2(rTop * 1.11, h - rimH * 0.92),
        new THREE.Vector2(rTop * 1.14, h - rimH * 0.45),
        new THREE.Vector2(rTop * 1.10, h),
        new THREE.Vector2(rTop * 0.93, h + 0.004),
        new THREE.Vector2(rTop * 0.88, h - rimH * 0.72)
      ];
      g.add(new THREE.Mesh(HP.createSmoothLathe(pts, 40, 2), mat));
      const soil = new THREE.Mesh(raw(() => new THREE.SphereGeometry(rTop * 0.91, 20, 12)), soilMat);
      soil.scale.y = 0.24;
      soil.position.y = h - 0.028;
      g.add(soil);
      return g;
    }

    const pots = [
      { x: -0.06, z: -0.24, rBot: 0.16, rTop: 0.25, h: 0.56, mat: terraMat1, kind: "geranium", belly: 1.08 },
      { x: 0.42, z: -0.06, rBot: 0.145, rTop: 0.22, h: 0.45, mat: cobaltMat, kind: "daisy", belly: 1.10 },
      { x: -0.46, z: 0.04, rBot: 0.135, rTop: 0.20, h: 0.37, mat: terraMat2, kind: "marigold", belly: 1.03 },
      { x: -0.02, z: 0.30, rBot: 0.19, rTop: 0.28, h: 0.28, mat: terraMat1, kind: "mixed", belly: 1.06 },
      { x: 0.40, z: 0.36, rBot: 0.11, rTop: 0.165, h: 0.26, mat: cobaltDeep, kind: "marigold", belly: 1.12 }
    ];

    const ivyLeaves = [];
    const foliageLeaves = [];
    const blooms = [];

    pots.forEach((p, idx) => {
      const potGrp = makePlanter(p.rBot, p.rTop, p.h, p.mat, p.belly);
      potGrp.position.set(p.x, GROUND_Y + 0.035, p.z);
      group.add(potGrp);

      const topY = GROUND_Y + 0.035 + p.h;
      const sway = new THREE.Group();
      sway.position.set(p.x, topY, p.z);
      group.add(sway);
      windClusters.push({ group: sway, baseQuat: sway.quaternion.clone(), amp: 0.038, phase: idx * 0.95 });

      const count = Math.round(8 + p.rTop * 26);
      for (let i = 0; i < count; i++) {
        const a = rng() * Math.PI * 2;
        const rad = Math.sqrt(rng()) * p.rTop * 0.76;
        const sx = Math.cos(a) * rad;
        const sz = Math.sin(a) * rad;
        const sh = (0.14 + rng() * 0.20) * (1.15 - rad / Math.max(0.1, p.rTop) * 0.42);
        const st = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.007, 0.010, sh, 5)), stemMat);
        st.position.set(sx, sh * 0.5 - 0.02, sz);
        st.rotation.set(sz * 0.85, 0, -sx * 0.85);
        sway.add(st);

        let pColor = 0xe63638, cColor = 0xf9d84a, petals = 8, dbl = false, br = 0.062;
        if (p.kind === "geranium") {
          pColor = i % 2 === 0 ? 0xe43242 : 0xf45d68;
          cColor = 0xffe49c; petals = 7; br = 0.066;
        } else if (p.kind === "marigold") {
          pColor = i % 2 === 0 ? 0xf69818 : 0xfcc322;
          cColor = 0xb85008; petals = 10; dbl = true; br = 0.060;
        } else if (p.kind === "daisy") {
          pColor = 0xfbfaf4;
          cColor = 0xf2be22; petals = 10; br = 0.062;
        } else {
          const pick = i % 3;
          pColor = pick === 0 ? 0xe84266 : (pick === 1 ? 0xf7b924 : 0xfaf7f0);
          cColor = pick === 2 ? 0xeeb422 : 0xfff0a0;
          petals = 8; br = 0.058;
        }

        blooms.push({
          x: p.x + sx * 1.15,
          y: topY + sh - 0.01,
          z: p.z + sz * 1.15,
          r: br * (0.85 + rng() * 0.32),
          pColor,
          cColor,
          tiltX: sz * 1.2 + (rng() - 0.5) * 0.3,
          tiltZ: -sx * 1.2 + (rng() - 0.5) * 0.3,
          yaw: rng() * Math.PI * 2,
          petals,
          double: dbl
        });
        for (let l = 0; l < 2; l++) {
          foliageLeaves.push({
            x: p.x + sx * 1.05,
            y: topY + 0.04 + rng() * 0.08,
            z: p.z + sz * 1.05,
            rx: 0.92 + rng() * 0.4,
            ry: a + (rng() - 0.5) * 1.2,
            rz: 0,
            s: 0.95 + rng() * 0.45,
            shade: 0.78 + rng() * 0.38
          });
        }
      }

      // Draping emerald trailing ivy vines spilling over rolled rims
      const nTrails = 4;
      for (let t = 0; t < nTrails; t++) {
        const ang = (t / nTrails) * Math.PI * 2 + idx * 0.75 + 0.2;
        const start = new THREE.Vector3(
          p.x + Math.cos(ang) * p.rTop * 0.94,
          topY + 0.015,
          p.z + Math.sin(ang) * p.rTop * 0.94
        );
        makeTrailingIvy(group, start, ang, 0.14, p.h * 0.68, ivyLeaves, stemMat, 2340 + idx * 17 + t * 5);
      }
    });

    // Small wooden-handled gardening trowel leaning casually against front bowl
    const trowelG = new THREE.Group();
    trowelG.position.set(-0.34, GROUND_Y + 0.14, 0.50);
    trowelG.rotation.set(-0.48, 0.55, 0.38);
    trowelG.add(makeCyl(0.016, 0.019, 0.15, 10, new THREE.MeshStandardMaterial({ color: 0x9b6b3e, roughness: 0.78 }), 0, 0.11, 0));
    const blade = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.045, 10, 8, 0, Math.PI)), new THREE.MeshStandardMaterial({ color: 0x9ca4ab, roughness: 0.32, metalness: 0.82, side: THREE.DoubleSide }));
    blade.scale.set(0.85, 1.85, 0.45);
    blade.position.y = -0.05;
    trowelG.add(blade);
    group.add(trowelG);

    group.add(makeBloomPatch(blooms));
    addInstancedLeaves(group, foliageLeaves, 0x3b7a2a, 0.115, 0.068);
    addInstancedLeaves(group, ivyLeaves, 0x2f6c25, 0.088, 0.056);
    addGrassTufts(group, 50, 0.74, 1.06, GROUND_Y, 2390, 0x4f8430);

    finalizeShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 4. HANGING FLOWER BASKETS (Double-Hook Wrought-Iron Scroll Stand)
  // =========================================================================
  function buildHangingBaskets() {
    const group = new THREE.Group();
    const idleParts = [];
    const rng = H.mulberry32(2401);

    group.add(H.createTerrainPad(1.42, 1.06, { topY: GROUND_Y, skirtY: -0.09, bevel: 0.22, roundness: 0.64 }));
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x222528, roughness: 0.38, metalness: 0.78 });
    const coirMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#7a502d", { seed: 2402 }), roughness: 0.96, side: THREE.DoubleSide });
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x3c2917, roughness: 0.96 });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x366d26, roughness: 0.86 });
    const cobbleMat = new THREE.MeshStandardMaterial({ color: 0x8d8980, roughness: 0.88 });

    // Cobblestone turf collar ring
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      addFlagstone(group, Math.cos(a) * 0.36, GROUND_Y + 0.008, Math.sin(a) * 0.30, 0.14, 0.11, 0.032, a, cobbleMat);
    }

    // Stepped cast-iron anchor plinth & slender tall vertical post
    const plinthPts = [
      new THREE.Vector2(0.22, 0),
      new THREE.Vector2(0.19, 0.06),
      new THREE.Vector2(0.11, 0.12),
      new THREE.Vector2(0.065, 0.20),
      new THREE.Vector2(0.042, 0.28)
    ];
    const plinth = new THREE.Mesh(HP.createSmoothLathe(plinthPts, 28, 2), ironMat);
    plinth.position.y = GROUND_Y;
    group.add(plinth);
    group.add(makeCyl(0.026, 0.034, 1.88, 16, ironMat, 0, GROUND_Y + 1.12, 0));
    // Decorative wrought-iron rings & spear finial peak
    for (const ry of [0.82, 1.38, 1.72]) {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.011, 8, 20), ironMat);
      collar.rotation.x = Math.PI * 0.5;
      collar.position.y = GROUND_Y + ry;
      group.add(collar);
    }
    const spear = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.19, 8), ironMat);
    spear.position.y = GROUND_Y + 2.15;
    group.add(spear);

    // 4 curved foot scroll anchor legs
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      const fc = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * 0.04, GROUND_Y + 0.38, Math.sin(a) * 0.04),
        new THREE.Vector3(Math.cos(a) * 0.20, GROUND_Y + 0.24, Math.sin(a) * 0.20),
        new THREE.Vector3(Math.cos(a) * 0.30, GROUND_Y + 0.04, Math.sin(a) * 0.30)
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(fc, 14, 0.013, 7, false), ironMat));
    }

    // Twin arched double-hook swan-neck scroll arms + hanging swaying baskets
    for (const sx of [-1, 1]) {
      const hookCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, GROUND_Y + 1.54, 0),
        new THREE.Vector3(sx * 0.18, GROUND_Y + 1.94, 0),
        new THREE.Vector3(sx * 0.44, GROUND_Y + 2.09, 0),
        new THREE.Vector3(sx * 0.62, GROUND_Y + 1.96, 0),
        new THREE.Vector3(sx * 0.58, GROUND_Y + 1.84, 0)
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(hookCurve, 32, 0.017, 10, false), ironMat));

      // Delicate inner spiral C-scroll volute brace
      const brace = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, GROUND_Y + 1.28, 0),
        new THREE.Vector3(sx * 0.19, GROUND_Y + 1.42, 0),
        new THREE.Vector3(sx * 0.31, GROUND_Y + 1.66, 0),
        new THREE.Vector3(sx * 0.46, GROUND_Y + 1.82, 0),
        new THREE.Vector3(sx * 0.36, GROUND_Y + 1.90, 0),
        new THREE.Vector3(sx * 0.29, GROUND_Y + 1.82, 0)
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(brace, 26, 0.011, 7, false), ironMat));

      // Lower mini flourish scroll
      const lowCurl = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.18, GROUND_Y + 1.42, 0),
        new THREE.Vector3(sx * 0.26, GROUND_Y + 1.32, 0),
        new THREE.Vector3(sx * 0.17, GROUND_Y + 1.24, 0),
        new THREE.Vector3(sx * 0.11, GROUND_Y + 1.32, 0)
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(lowCurl, 16, 0.009, 6, false), ironMat));

      // Swaying woven coco-coir hemispherical wire basket pivot
      const bPivot = new THREE.Group();
      bPivot.position.set(sx * 0.59, GROUND_Y + 1.85, 0);
      group.add(bPivot);
      idleParts.push({ mesh: bPivot, axis: "z", base: 0, freq: 1.45, amp: 0.072, phase: sx > 0 ? 0.2 : 1.7 });

      const topRing = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.025, 0.006, 6, 14)), ironMat);
      bPivot.add(topRing);

      const rimY = -0.44;
      const bRad = 0.26;
      // Triple fine iron suspension chains
      for (let c = 0; c < 3; c++) {
        const ca = (c / 3) * Math.PI * 2 + (sx > 0 ? 0 : Math.PI);
        addChainRun(
          bPivot,
          new THREE.Vector3(0, -0.02, 0),
          new THREE.Vector3(Math.cos(ca) * bRad, rimY, Math.sin(ca) * bRad),
          10, 0.015, 0.0045, ironMat
        );
      }

      // Hemispherical coco-coir liner bowl
      const coir = new THREE.Mesh(raw(() => new THREE.SphereGeometry(bRad - 0.012, 26, 14, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5)), coirMat);
      coir.position.y = rimY;
      bPivot.add(coir);
      const soil = new THREE.Mesh(raw(() => new THREE.SphereGeometry(bRad - 0.02, 20, 10)), soilMat);
      soil.scale.y = 0.28;
      soil.position.y = rimY + 0.01;
      bPivot.add(soil);

      // Black wire cage hoops & meridian ribs
      for (const [ry, rr, tr] of [[0, bRad, 0.008], [-0.09, bRad * 0.93, 0.0055], [-0.18, bRad * 0.72, 0.005]]) {
        const hoop = new THREE.Mesh(raw(() => new THREE.TorusGeometry(rr, tr, 6, 26)), ironMat);
        hoop.rotation.x = Math.PI * 0.5;
        hoop.position.y = rimY + ry;
        bPivot.add(hoop);
      }
      for (let m = 0; m < 10; m++) {
        const ma = (m / 10) * Math.PI * 2;
        const arcPts = [];
        for (let s = 0; s <= 6; s++) {
          const phi = (s / 6) * Math.PI * 0.5;
          arcPts.push(new THREE.Vector3(Math.cos(ma) * Math.cos(phi) * bRad, rimY - Math.sin(phi) * bRad, Math.sin(ma) * Math.cos(phi) * bRad));
        }
        bPivot.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arcPts), 8, 0.0045, 5, false)), ironMat));
      }

      // Sumptuous cascading bright magenta petunias, golden blossoms & curving green ivy
      const bBlooms = [];
      const bLeaves = [];
      const bPalette = [0xdc1e82, 0xf23ca0, 0xf7c324, 0xfce0ee, 0xc71574, 0xf7a81b];
      for (let f = 0; f < 30; f++) {
        const a = rng() * Math.PI * 2;
        const rad = Math.sqrt(rng()) * (bRad + 0.07);
        const domeY = Math.max(-0.08, (1 - (rad / (bRad + 0.08)) ** 2) * 0.24);
        bBlooms.push({
          x: Math.cos(a) * rad,
          y: rimY + 0.04 + domeY,
          z: Math.sin(a) * rad,
          r: 0.056 + rng() * 0.022,
          pColor: bPalette[f % bPalette.length],
          cColor: f % 3 === 2 ? 0xa84c0a : 0xffe468,
          tiltX: Math.sin(a) * (rad / bRad) * 0.85,
          tiltZ: -Math.cos(a) * (rad / bRad) * 0.85,
          yaw: rng() * Math.PI * 2,
          petals: 7,
          openAngle: 0.96
        });
        bLeaves.push({
          x: Math.cos(a) * rad * 0.9,
          y: rimY + 0.02 + domeY * 0.8,
          z: Math.sin(a) * rad * 0.9,
          rx: 0.85 + rng() * 0.5,
          ry: a,
          rz: 0,
          s: 0.95 + rng() * 0.4,
          shade: 0.78 + rng() * 0.36
        });
      }
      for (let t = 0; t < 11; t++) {
        const ta = (t / 11) * Math.PI * 2 + (sx > 0 ? 0.15 : 0.45);
        const start = new THREE.Vector3(Math.cos(ta) * (bRad + 0.01), rimY + 0.02, Math.sin(ta) * (bRad + 0.01));
        makeTrailingIvy(bPivot, start, ta, 0.16, 0.38 + rng() * 0.24, bLeaves, stemMat, 2440 + (sx > 0 ? 0 : 100) + t * 7);
        if (t % 2 === 0) {
          bBlooms.push({
            x: Math.cos(ta) * (bRad + 0.11),
            y: rimY - 0.15 - rng() * 0.14,
            z: Math.sin(ta) * (bRad + 0.11),
            r: 0.052,
            pColor: t % 4 === 0 ? 0xe8248e : 0xf7c426,
            cColor: 0xfff0a0,
            tiltX: Math.sin(ta) * 1.15,
            tiltZ: -Math.cos(ta) * 1.15,
            yaw: ta,
            petals: 6
          });
        }
      }
      bPivot.add(makeBloomPatch(bBlooms, { petalWid: 0.74, cup: 0.28, arch: 0.22 }));
      addInstancedLeaves(bPivot, bLeaves, 0x357428, 0.095, 0.056);
    }

    // Small blooming ring around stand foot
    const baseBlooms = [];
    const baseLeaves = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.15;
      const bx = Math.cos(a) * 0.42, bz = Math.sin(a) * 0.34;
      baseBlooms.push({ x: bx, y: GROUND_Y + 0.12, z: bz, r: 0.048, pColor: i % 2 === 0 ? 0xe83b92 : 0xf7c324, cColor: 0xfff2a8, yaw: a, petals: 7 });
      baseLeaves.push({ x: bx, y: GROUND_Y + 0.08, z: bz, rx: 0.9, ry: a, rz: 0, s: 1.0, shade: 0.85 });
    }
    group.add(makeBloomPatch(baseBlooms));
    addInstancedLeaves(group, baseLeaves, 0x3b782a, 0.10, 0.056);
    addGrassTufts(group, 52, 0.44, 1.02, GROUND_Y, 2495, 0x4d822f);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 5. GARDEN GNOMES (Endearing Pair with Layered Flowing Beards & Toadstool)
  // =========================================================================
  function buildGardenGnomes() {
    const group = new THREE.Group();
    const rng = H.mulberry32(2501);

    group.add(H.createTerrainPad(1.22, 1.14, { topY: GROUND_Y, skirtY: -0.08, bevel: 0.22, roundness: 0.78 }));
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf4bfa0, roughness: 0.56 });
    const noseMat = new THREE.MeshStandardMaterial({ color: 0xeb9282, roughness: 0.48 });
    const beardMat = new THREE.MeshStandardMaterial({ color: 0xf7f6f1, roughness: 0.72 });
    const beltMat = new THREE.MeshStandardMaterial({ color: 0x332114, roughness: 0.52 });
    const bootMat = new THREE.MeshPhysicalMaterial({ color: 0x241913, roughness: 0.28, clearcoat: 0.55 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9a83c, roughness: 0.26, metalness: 0.86 });
    const eyeMat = new THREE.MeshPhysicalMaterial({ color: 0x161414, roughness: 0.10, clearcoat: 1.0 });

    function makeCurvedHatGeo(baseR, height, bendX, bendZ) {
      const radSeg = 34, hSeg = 26;
      const positions = [];
      const uvs = [];
      const indices = [];
      for (let j = 0; j <= hSeg; j++) {
        const t = j / hSeg;
        const r = baseR * Math.pow(1 - t, 1.12) * (1 + Math.sin(t * Math.PI) * 0.16) + 0.002;
        const cx = Math.pow(t, 1.75) * bendX;
        const cz = Math.pow(t, 1.65) * bendZ;
        const cy = Math.sin(t * Math.PI * 0.5) * height - Math.pow(t, 2.8) * Math.hypot(bendX, bendZ) * 0.24;
        // Tangent approximation for clean ring tilt
        const tx = 1.75 * Math.pow(Math.max(0.001, t), 0.75) * bendX;
        const tz = 1.65 * Math.pow(Math.max(0.001, t), 0.65) * bendZ;
        const ty = Math.max(0.18, Math.cos(t * Math.PI * 0.5) * height * Math.PI * 0.5);
        const up = new THREE.Vector3(tx, ty, tz).normalize();
        const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 0, 1), up);
        if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
        else right.normalize();
        const fwd = new THREE.Vector3().crossVectors(up, right).normalize();

        for (let i = 0; i <= radSeg; i++) {
          const u = i / radSeg;
          const a = u * Math.PI * 2;
          const crease = 1 + Math.sin(t * Math.PI * 3.0) * 0.045 * Math.cos(a) * (1 - t);
          const ca = Math.cos(a) * r * crease;
          const sa = Math.sin(a) * r * crease;
          positions.push(cx + right.x * ca + fwd.x * sa, cy + right.y * ca + fwd.y * sa, cz + right.z * ca + fwd.z * sa);
          uvs.push(u, t);
        }
      }
      const stride = radSeg + 1;
      for (let j = 0; j < hSeg; j++) {
        for (let i = 0; i < radSeg; i++) {
          const a = j * stride + i, b = a + 1, c = a + stride + 1, d = a + stride;
          indices.push(a, b, c, a, c, d);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      setTypedIndex(geo, new Uint16Array(indices));
      geo.computeVertexNormals();
      return geo;
    }

    function makeGnome(opts) {
      const g = new THREE.Group();
      const tunicMat = new THREE.MeshStandardMaterial({ color: opts.tunicHex, roughness: 0.72 });
      const hatMat = new THREE.MeshStandardMaterial({ color: opts.hatHex, roughness: 0.78 });
      const mittenMat = new THREE.MeshStandardMaterial({ color: opts.mittenHex, roughness: 0.74 });

      // Smooth peeking dark rounded boots
      for (const sx of [-1, 1]) {
        const boot = new THREE.Mesh(new THREE.SphereGeometry(0.088, 18, 14), bootMat);
        boot.scale.set(0.86, 0.62, 1.38);
        boot.position.set(sx * 0.115, 0.052, 0.095);
        boot.rotation.y = sx * 0.22;
        g.add(boot);
      }

      // Plump belted tunic body
      const bodyPts = [
        new THREE.Vector2(0.01, 0.04),
        new THREE.Vector2(0.21, 0.06),
        new THREE.Vector2(0.245, 0.18),
        new THREE.Vector2(0.235, 0.31),
        new THREE.Vector2(0.195, 0.43),
        new THREE.Vector2(0.155, 0.50),
        new THREE.Vector2(0.145, 0.56)
      ];
      g.add(new THREE.Mesh(HP.createSmoothLathe(bodyPts, 38, 2), tunicMat));

      // Belt strap & gleaming brass rectangular buckle
      const belt = new THREE.Mesh(new THREE.TorusGeometry(0.232, 0.028, 10, 32), beltMat);
      belt.rotation.x = Math.PI * 0.5;
      belt.position.y = 0.255;
      g.add(belt);
      g.add(makeBox(0.088, 0.072, 0.028, brassMat, 0, 0.255, 0.25));
      g.add(makeBox(0.044, 0.036, 0.034, beltMat, 0, 0.255, 0.252));

      // Warm cozy round head & cheeks
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 24, 18), skinMat);
      head.position.set(0, 0.59, 0.015);
      g.add(head);

      // Prominant rosy round nose & glossy peeking eyes
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.056, 18, 14), noseMat);
      nose.scale.set(1.12, 0.94, 1.08);
      nose.position.set(0, 0.585, 0.185);
      g.add(nose);
      for (const sx of [-1, 1]) {
        const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), noseMat);
        cheek.position.set(sx * 0.088, 0.562, 0.142);
        g.add(cheek);
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), eyeMat);
        eye.position.set(sx * 0.054, 0.625, 0.156);
        g.add(eye);
      }

      // Dramatic lush layered sculpted flowing snow-white tapered beard
      const beardCoreGeo = raw(() => {
        const bg = new THREE.ConeGeometry(0.205, 0.44, 24, 14);
        bg.rotateX(Math.PI);
        const pos = bg.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          const t = (0.22 - y) / 0.44; // 0 at top -> 1 at tip
          const a = Math.atan2(x, z);
          const flute = 1 + Math.sin(a * 9) * 0.09 * Math.sin(t * Math.PI);
          const puff = 1 + Math.sin(t * Math.PI * 0.78) * 0.26;
          const curveZ = Math.sin(t * Math.PI) * 0.065 + t * t * 0.035;
          pos.setXYZ(i, x * flute * puff, y, z * 0.68 * flute * puff + curveZ);
        }
        bg.computeVertexNormals();
        return bg;
      });
      const beardCore = new THREE.Mesh(beardCoreGeo, beardMat);
      beardCore.position.set(0, 0.37, 0.115);
      g.add(beardCore);

      // 13 layered curved sculpted beard locks wrapping from cheeks down to a flowing curling tip
      for (let l = 0; l < 13; l++) {
        const frac = (l / 12) * 2 - 1; // -1..1
        const len = 0.39 - Math.abs(frac) * 0.18;
        const rad0 = 0.054 - Math.abs(frac) * 0.012;
        const lCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(frac * 0.145, 0.56 - Math.abs(frac) * 0.02, 0.125 - Math.abs(frac) * 0.045),
          new THREE.Vector3(frac * 0.165, 0.56 - len * 0.38, 0.215 - Math.abs(frac) * 0.068),
          new THREE.Vector3(frac * 0.092, 0.56 - len * 0.76, 0.225 - Math.abs(frac) * 0.065),
          new THREE.Vector3(frac * 0.025 + Math.sin(l) * 0.012, 0.56 - len, 0.202 - Math.abs(frac) * 0.05)
        ]);
        const lGeo = raw(() => {
          const tg = new THREE.TubeGeometry(lCurve, 12, 1, 8, false);
          const p = tg.attributes.position;
          const frames = lCurve.computeFrenetFrames(12, false);
          for (let j = 0; j <= 12; j++) {
            const t = j / 12;
            const ctr = lCurve.getPointAt(t);
            const r = Math.max(0.004, rad0 * Math.pow(1 - t, 0.78) * (0.85 + 0.3 * Math.sin(t * Math.PI)));
            for (let k = 0; k <= 8; k++) {
              const idx = j * 9 + k;
              const ang = (k / 8) * Math.PI * 2;
              const v = new THREE.Vector3()
                .copy(frames.normals[j]).multiplyScalar(Math.cos(ang) * r)
                .addScaledVector(frames.binormals[j], Math.sin(ang) * r * 0.85)
                .add(ctr);
              p.setXYZ(idx, v.x, v.y, v.z);
            }
          }
          tg.computeVertexNormals();
          return tg;
        });
        g.add(new THREE.Mesh(lGeo, beardMat));
      }

      // Lush sweeping curled mustache wings framing rosy nose
      for (const sx of [-1, 1]) {
        const mCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(sx * 0.015, 0.548, 0.182),
          new THREE.Vector3(sx * 0.078, 0.556, 0.215),
          new THREE.Vector3(sx * 0.145, 0.525, 0.195),
          new THREE.Vector3(sx * 0.175, 0.542, 0.165)
        ]);
        g.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(mCurve, 12, 0.029, 8, false)), beardMat));
      }

      // Snug rolled felt hat cuff brim + tall curved tilted pointed hat
      const brim = new THREE.Mesh(new THREE.TorusGeometry(0.176, 0.036, 12, 32), hatMat);
      brim.rotation.x = Math.PI * 0.44;
      brim.position.set(0, 0.655, -0.008);
      g.add(brim);
      const hat = new THREE.Mesh(makeCurvedHatGeo(0.192, 0.54, opts.bendX, opts.bendZ), hatMat);
      hat.position.set(0, 0.652, -0.008);
      g.add(hat);

      // Curved sleeves & cozy mittened hands
      const armL = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.18, 0.45, 0.01),
        new THREE.Vector3(-0.26, 0.36, 0.08),
        new THREE.Vector3(-0.25, 0.28, 0.17)
      ]);
      const armR = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.18, 0.45, 0.01),
        new THREE.Vector3(0.28, 0.39, 0.10),
        new THREE.Vector3(0.29, opts.rightHandY, 0.22)
      ]);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(armL, 14, 0.056, 10, false), tunicMat));
      g.add(new THREE.Mesh(new THREE.TubeGeometry(armR, 14, 0.056, 10, false), tunicMat));
      const hL = new THREE.Mesh(new THREE.SphereGeometry(0.052, 14, 12), mittenMat);
      hL.position.set(-0.25, 0.275, 0.18);
      const hR = new THREE.Mesh(new THREE.SphereGeometry(0.052, 14, 12), mittenMat);
      hR.position.set(0.29, opts.rightHandY, 0.23);
      g.add(hL, hR);

      if (opts.prop === "lantern") {
        const lan = makeRusticLantern(0.68, brassMat);
        lan.position.set(0.29, opts.rightHandY - 0.27, 0.24);
        g.add(lan);
      } else {
        // Miniature wooden-handled steel garden spade
        const spadeWood = new THREE.MeshStandardMaterial({ color: 0x8e5c32, roughness: 0.78 });
        const steelMat = new THREE.MeshStandardMaterial({ color: 0xa4adb5, roughness: 0.30, metalness: 0.85 });
        const sp = new THREE.Group();
        sp.position.set(0.30, 0.02, 0.23);
        sp.rotation.z = -0.08;
        sp.add(makeCyl(0.017, 0.019, 0.56, 10, spadeWood, 0, 0.38, 0));
        sp.add(makeCyl(0.016, 0.016, 0.12, 10, spadeWood, 0, 0.66, 0).rotateZ(Math.PI * 0.5));
        const bShape = new THREE.Shape();
        bShape.moveTo(-0.075, 0.16);
        bShape.lineTo(0.075, 0.16);
        bShape.lineTo(0.068, 0.05);
        bShape.quadraticCurveTo(0, -0.03, -0.068, 0.05);
        bShape.closePath();
        const bGeo = new THREE.ExtrudeGeometry(bShape, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 1 });
        bGeo.translate(0, 0, -0.007);
        sp.add(new THREE.Mesh(bGeo, steelMat));
        g.add(sp);
      }

      g.scale.setScalar(opts.scale || 1.0);
      return g;
    }

    const gnomeA = makeGnome({
      hatHex: 0xc6242c, tunicHex: 0x2c5c94, mittenHex: 0xc6242c,
      bendX: -0.17, bendZ: -0.11, rightHandY: 0.44, prop: "lantern", scale: 1.02
    });
    gnomeA.position.set(-0.34, GROUND_Y, 0.04);
    gnomeA.rotation.y = 0.24;
    group.add(gnomeA);

    const gnomeB = makeGnome({
      hatHex: 0x1e6b3c, tunicHex: 0x9c3d28, mittenHex: 0x247342,
      bendX: 0.16, bendZ: -0.09, rightHandY: 0.38, prop: "spade", scale: 0.90
    });
    gnomeB.position.set(0.32, GROUND_Y, 0.08);
    gnomeB.rotation.y = -0.32;
    group.add(gnomeB);

    // Whimsical red-capped white-spotted toadstool mushroom trio
    const mStemMat = new THREE.MeshStandardMaterial({ color: 0xf4ecd8, roughness: 0.78 });
    const mCapMat = new THREE.MeshPhysicalMaterial({ color: 0xd92626, roughness: 0.34, clearcoat: 0.45 });
    const spotMat = new THREE.MeshStandardMaterial({ color: 0xfbf8f0, roughness: 0.72 });
    const shrooms = [
      { x: 0.02, z: -0.32, s: 1.0 },
      { x: 0.24, z: -0.40, s: 0.56 },
      { x: -0.68, z: -0.22, s: 0.62 }
    ];
    for (const sh of shrooms) {
      const mg = new THREE.Group();
      mg.position.set(sh.x, GROUND_Y, sh.z);
      mg.scale.setScalar(sh.s);
      mg.add(makeCyl(0.068, 0.098, 0.26, 16, mStemMat, 0, 0.13, 0));
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.54), mCapMat);
      cap.position.y = 0.21;
      mg.add(cap);
      const gill = makeCyl(0.20, 0.065, 0.03, 18, new THREE.MeshStandardMaterial({ color: 0xe6d9bc, roughness: 0.88 }), 0, 0.22, 0);
      mg.add(gill);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + sh.s;
        const elev = i % 2 === 0 ? 0.46 : 0.78;
        const sr = 0.216;
        const sp = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.028, 8, 6)), spotMat);
        sp.position.set(Math.cos(a) * Math.cos(elev) * sr, 0.21 + Math.sin(elev) * sr, Math.sin(a) * Math.cos(elev) * sr);
        mg.add(sp);
      }
      group.add(mg);
    }

    // Accent mossy pebbles & daisies
    const mossRock = HP.createDisplacedRock(0.11, 2, 2540, 0.05, 0.11);
    const pMat = new THREE.MeshStandardMaterial({ color: 0x7d8474, roughness: 0.90 });
    for (const [px, pz, sc] of [[-0.64, 0.34, 0.95], [0.68, -0.18, 1.05], [0.02, 0.44, 0.72]]) {
      const rk = new THREE.Mesh(mossRock.clone(), pMat);
      rk.scale.set(sc * 1.25, sc * 0.55, sc);
      rk.position.set(px, GROUND_Y + 0.035, pz);
      group.add(rk);
    }
    const daisies = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.25;
      daisies.push({ x: Math.cos(a) * (0.72 + rng() * 0.14), y: GROUND_Y + 0.09, z: Math.sin(a) * (0.64 + rng() * 0.14), r: 0.044, pColor: i % 3 === 0 ? 0xf7cf34 : 0xfbfaf4, cColor: 0xeeb422, yaw: a, petals: 8 });
    }
    group.add(makeBloomPatch(daisies));
    addGrassTufts(group, 68, 0.42, 0.96, GROUND_Y, 2577, 0x4c822d);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 6. BIRD FEEDERS (Turned Cedar Pedestal, Glass Hex Feeder & Blue Songbird)
  // =========================================================================
  function buildBirdFeeders() {
    const group = new THREE.Group();
    const idleParts = [];
    const rng = H.mulberry32(2601);

    group.add(H.createTerrainPad(1.22, 1.22, { topY: GROUND_Y, skirtY: -0.09, bevel: 0.22, roundness: 0.76 }));
    const cedarMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#8f5f36", { seed: 2602, boards: 6 }), roughness: 0.76 });
    const darkCedar = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#623f22", { seed: 2603, boards: 6 }), roughness: 0.82 });
    const copperRoofMat = new THREE.MeshStandardMaterial({
      map: H.makeShingleTexture("#9b5d3b", { seed: 2604, rows: 7, cols: 7 }),
      roughness: 0.36,
      metalness: 0.68
    });
    const bronzeTrim = new THREE.MeshStandardMaterial({ color: 0x4d3a2c, roughness: 0.34, metalness: 0.78 });
    const flagMat = new THREE.MeshStandardMaterial({ color: 0xa49e90, roughness: 0.88 });

    // Octagonal courtyard flagstone plinth
    const baseSlab = makeCyl(0.56, 0.62, 0.075, 8, flagMat, 0, GROUND_Y + 0.037, 0);
    group.add(baseSlab);

    // Ornate tall turned cedar pedestal
    const pedPts = [
      new THREE.Vector2(0.28, 0),
      new THREE.Vector2(0.27, 0.05),
      new THREE.Vector2(0.20, 0.11),
      new THREE.Vector2(0.115, 0.18),
      new THREE.Vector2(0.088, 0.25),
      new THREE.Vector2(0.115, 0.30),
      new THREE.Vector2(0.076, 0.36),
      new THREE.Vector2(0.092, 0.66),
      new THREE.Vector2(0.072, 0.94),
      new THREE.Vector2(0.105, 1.00),
      new THREE.Vector2(0.076, 1.06),
      new THREE.Vector2(0.15, 1.13),
      new THREE.Vector2(0.24, 1.18)
    ];
    const ped = new THREE.Mesh(HP.createSmoothLathe(pedPts, 36, 2), cedarMat);
    ped.position.y = GROUND_Y + 0.07;
    group.add(ped);

    const trayY = GROUND_Y + 1.26;
    // 4 curved decorative brackets under dining tray
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      const bc = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * 0.08, trayY - 0.24, Math.sin(a) * 0.08),
        new THREE.Vector3(Math.cos(a) * 0.22, trayY - 0.15, Math.sin(a) * 0.22),
        new THREE.Vector3(Math.cos(a) * 0.36, trayY - 0.01, Math.sin(a) * 0.36)
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(bc, 12, 0.018, 7, false), darkCedar));
    }

    // Wrap-around hexagonal rimmed dining perch tray
    group.add(makeCyl(0.45, 0.41, 0.05, 6, cedarMat, 0, trayY, 0));
    for (let i = 0; i < 6; i++) {
      const a0 = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const a1 = ((i + 1) / 6) * Math.PI * 2 + Math.PI / 6;
      const mx = (Math.cos(a0) + Math.cos(a1)) * 0.21;
      const mz = (Math.sin(a0) + Math.sin(a1)) * 0.21;
      const rail = makeBox(0.44, 0.048, 0.036, darkCedar, mx, trayY + 0.042, mz);
      rail.rotation.y = -(i / 6) * Math.PI * 2 - Math.PI / 3;
      group.add(rail);
    }

    // Speckled tan-gold birdseed texture & generous visible conical mound inside glass
    const seedTex = H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#c9a050";
      ctx.fillRect(0, 0, w, h);
      const sr = H.mulberry32(2612);
      const cols = ["#e2c074", "#b5883a", "#8a662b", "#45392e", "#edd28e", "#6d5533"];
      for (let i = 0; i < 1400; i++) {
        ctx.fillStyle = cols[Math.floor(sr() * cols.length)];
        ctx.beginPath();
        ctx.ellipse(sr() * w, sr() * h, 2 + sr() * 3.5, 1.2 + sr() * 2, sr() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }, 2, 2);
    const seedMat = new THREE.MeshStandardMaterial({ map: seedTex, roughness: 0.92 });
    // Tray floor seed sprinkle mound
    const traySeeds = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.36, 0.39, 0.036, 18)), seedMat);
    traySeeds.position.y = trayY + 0.034;
    group.add(traySeeds);
    // Tall visible birdseed column inside hexagonal hopper
    const seedBody = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.20, 0.215, 0.29, 6)), seedMat);
    seedBody.position.y = trayY + 0.19;
    group.add(seedBody);
    const seedPeak = new THREE.Mesh(raw(() => new THREE.ConeGeometry(0.205, 0.11, 12)), seedMat);
    seedPeak.position.y = trayY + 0.385;
    group.add(seedPeak);
    // Tiny scattered 3D seeds along perch tray
    const grainGeo = raw(() => new THREE.SphereGeometry(0.009, 5, 4));
    const grainInst = new THREE.InstancedMesh(grainGeo, new THREE.MeshStandardMaterial({ color: 0xdfb962, roughness: 0.88 }), 48);
    const dum = new THREE.Object3D();
    for (let i = 0; i < 48; i++) {
      const a = rng() * Math.PI * 2;
      const rad = 0.24 + rng() * 0.13;
      dum.position.set(Math.cos(a) * rad, trayY + 0.055, Math.sin(a) * rad);
      dum.scale.set(1.4, 0.65, 0.85);
      dum.rotation.y = rng() * Math.PI;
      dum.updateMatrix();
      grainInst.setMatrixAt(i, dum.matrix);
    }
    grainInst.instanceMatrix.needsUpdate = true;
    group.add(grainInst);

    // Clearcoat glass-sided hexagonal lantern seed gazebo walls & corner cedar mullions
    const hexR = 0.245, glassH = 0.44;
    const glassMat = makeClearGlassMat(0xe2f6fc, 0.25);
    const topRingY = trayY + 0.09 + glassH;
    group.add(makeCyl(hexR + 0.025, hexR + 0.025, 0.036, 6, darkCedar, 0, trayY + 0.09, 0));
    group.add(makeCyl(hexR + 0.032, hexR + 0.025, 0.042, 6, darkCedar, 0, topRingY, 0));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const post = makeCyl(0.017, 0.017, glassH + 0.08, 10, darkCedar, Math.cos(a) * hexR, trayY + 0.29, Math.sin(a) * hexR);
      group.add(post);
      const a2 = ((i + 1) / 6) * Math.PI * 2 + Math.PI / 6;
      const mx = (Math.cos(a) + Math.cos(a2)) * hexR * 0.485;
      const mz = (Math.sin(a) + Math.sin(a2)) * hexR * 0.485;
      const sideW = hexR * 0.96;
      const pane = new THREE.Mesh(raw(() => new THREE.PlaneGeometry(sideW, glassH)), glassMat);
      pane.position.set(mx, trayY + 0.09 + glassH * 0.5, mz);
      pane.rotation.y = Math.atan2(mx, mz);
      pane.userData.noCastShadow = true;
      group.add(pane);
    }

    // Mini overhanging 3D shingled copper gable canopy roof (H.createGableRoof)
    const roof = H.createGableRoof(0.68, 0.66, 0.36, 0.14, copperRoofMat, bronzeTrim);
    roof.position.set(0, topRingY + 0.015, 0);
    group.add(roof);
    // Triangular solid cedar gable pediment walls closing front & back
    const pedShape = new THREE.Shape();
    pedShape.moveTo(-0.34, 0);
    pedShape.lineTo(0, 0.34);
    pedShape.lineTo(0.34, 0);
    pedShape.closePath();
    const pedGeo = raw(() => new THREE.ExtrudeGeometry(pedShape, { depth: 0.035, bevelEnabled: false }));
    for (const sz of [-1, 1]) {
      const gw = new THREE.Mesh(pedGeo, cedarMat);
      gw.position.set(0, topRingY + 0.01, sz * 0.30 - 0.0175);
      group.add(gw);
    }
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 12), bronzeTrim);
    finial.position.set(0, topRingY + 0.43, 0);
    group.add(finial);

    // Sleek sculpted sky-blue perched songbird on the front-right dining rim
    const birdPiv = new THREE.Group();
    birdPiv.position.set(0.24, trayY + 0.072, 0.31);
    birdPiv.rotation.y = -0.68;
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x3b96dc, roughness: 0.48 });
    const deepBlue = new THREE.MeshStandardMaterial({ color: 0x2266a8, roughness: 0.52 });
    const breastMat = new THREE.MeshStandardMaterial({ color: 0xf4dec0, roughness: 0.62 });
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xe6a828, roughness: 0.42 });
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.068, 18, 14), blueMat);
    torso.scale.set(0.76, 0.80, 1.38);
    torso.position.set(0, 0.075, 0);
    torso.rotation.x = 0.28;
    birdPiv.add(torso);
    const breast = new THREE.Mesh(new THREE.SphereGeometry(0.056, 14, 12), breastMat);
    breast.scale.set(0.74, 0.78, 1.05);
    breast.position.set(0, 0.062, 0.026);
    birdPiv.add(breast);
    for (const sx of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), deepBlue);
      wing.scale.set(0.28, 0.62, 1.48);
      wing.position.set(sx * 0.046, 0.082, -0.018);
      wing.rotation.set(0.26, sx * -0.1, sx * 0.14);
      birdPiv.add(wing);
      const leg = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.005, 0.004, 0.048, 5)), beakMat);
      leg.position.set(sx * 0.022, 0.022, 0.01);
      birdPiv.add(leg);
    }
    const tail = new THREE.Mesh(raw(() => new THREE.BoxGeometry(0.048, 0.012, 0.125)), deepBlue);
    tail.position.set(0, 0.055, -0.125);
    tail.rotation.x = -0.34;
    birdPiv.add(tail);
    const bHead = new THREE.Mesh(new THREE.SphereGeometry(0.046, 16, 14), blueMat);
    bHead.position.set(0, 0.142, 0.068);
    birdPiv.add(bHead);
    const beak = new THREE.Mesh(raw(() => new THREE.ConeGeometry(0.012, 0.042, 8)), beakMat);
    beak.rotation.x = Math.PI * 0.52;
    beak.position.set(0, 0.140, 0.124);
    birdPiv.add(beak);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.0075, 8, 6)), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.1 }));
      eye.position.set(sx * 0.036, 0.152, 0.09);
      birdPiv.add(eye);
    }
    group.add(birdPiv);
    idleParts.push({ mesh: birdPiv, axis: "y", base: -0.68, freq: 1.9, amp: 0.16, phase: 0.5 });

    // Base moss blooms & river grass
    const bBlooms = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      bBlooms.push({ x: Math.cos(a) * 0.68, y: GROUND_Y + 0.09, z: Math.sin(a) * 0.68, r: 0.045, pColor: i % 2 === 0 ? 0xfaf7ef : 0xf4c430, cColor: 0xe69f18, yaw: a, petals: 8 });
    }
    group.add(makeBloomPatch(bBlooms));
    addGrassTufts(group, 54, 0.58, 0.98, GROUND_Y, 2680, 0x4d8230);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 7. WIND CHIMES (Arched Bamboo Frame & 7 Graduated Brass/Copper Tubes)
  // =========================================================================
  function buildWindChimes() {
    const group = new THREE.Group();
    const idleParts = [];
    const rng = H.mulberry32(2701);

    group.add(H.createTerrainPad(1.32, 1.04, { topY: GROUND_Y, skirtY: -0.09, bevel: 0.22, roundness: 0.66 }));
    const bambooMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#b99a56", { horizontal: false, boards: 4, seed: 2702 }), roughness: 0.46 });
    const nodeMat = new THREE.MeshStandardMaterial({ color: 0x8a6d32, roughness: 0.58 });
    const cedarMat = new THREE.MeshPhysicalMaterial({ map: H.makePlankTexture("#784928", { seed: 2703 }), roughness: 0.34, clearcoat: 0.55 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xbda172, roughness: 0.92 });
    const cordMat = new THREE.MeshStandardMaterial({ color: 0x3a3228, roughness: 0.72 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xe2bc5c, roughness: 0.18, metalness: 0.92 });
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xd68452, roughness: 0.20, metalness: 0.90 });

    // Zen pebble oval border at base
    const gravel = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.92, 0.96, 0.032, 32)), new THREE.MeshStandardMaterial({ color: 0xbcb6a8, roughness: 0.94 }));
    gravel.scale.set(1.02, 1, 0.68);
    gravel.position.y = GROUND_Y + 0.015;
    group.add(gravel);
    const pebGeo = HP.createDisplacedRock(0.062, 2, 2710, 0.04, 0.09);
    const pebInst = new THREE.InstancedMesh(pebGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 }), 26);
    const dum = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      dum.position.set(Math.cos(a) * 0.90, GROUND_Y + 0.032, Math.sin(a) * 0.60);
      dum.scale.set(1.25 + rng() * 0.4, 0.52, 0.92 + rng() * 0.3);
      dum.rotation.y = rng() * Math.PI;
      dum.updateMatrix();
      pebInst.setMatrixAt(i, dum.matrix);
      const v = 0.48 + rng() * 0.24;
      col.setRGB(v, v * 0.98, v * 0.94);
      pebInst.setColorAt(i, col);
    }
    pebInst.instanceMatrix.needsUpdate = true;
    if (pebInst.instanceColor) pebInst.instanceColor.needsUpdate = true;
    group.add(pebInst);

    // Timber base sled shoes & twin segmented vertical bamboo uprights
    for (const sx of [-1, 1]) {
      const px = sx * 0.64;
      group.add(makeBox(0.14, 0.09, 0.64, cedarMat, px, GROUND_Y + 0.055, 0));
      group.add(makeCyl(0.040, 0.048, 1.66, 18, bambooMat, px, GROUND_Y + 0.90, 0));
      // Raised natural bamboo culm node rings
      for (let n = 0; n < 5; n++) {
        const ring = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.045 - n * 0.001, 0.0085, 8, 20)), nodeMat);
        ring.rotation.x = Math.PI * 0.5;
        ring.position.set(px, GROUND_Y + 0.30 + n * 0.32, 0);
        group.add(ring);
      }
      // Fore/aft stabilizing diagonal timber anchor struts
      for (const sz of [-1, 1]) {
        const sc = new THREE.CatmullRomCurve3([
          new THREE.Vector3(px, GROUND_Y + 0.09, sz * 0.26),
          new THREE.Vector3(px, GROUND_Y + 0.40, sz * 0.03)
        ]);
        group.add(new THREE.Mesh(new THREE.TubeGeometry(sc, 8, 0.022, 8, false), cedarMat));
      }
      // Hemp cross-lashing collar at beam joint
      for (let k = 0; k < 3; k++) {
        const lr = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.056, 0.011, 6, 16)), ropeMat);
        lr.position.set(px, GROUND_Y + 1.69, 0);
        lr.rotation.set(0.45 * (k - 1), 0.3 * k, 0.65);
        group.add(lr);
      }
    }

    // Sweeping arched natural bamboo bow crossbar
    const archCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.88, GROUND_Y + 1.62, 0),
      new THREE.Vector3(-0.62, GROUND_Y + 1.72, 0),
      new THREE.Vector3(0, GROUND_Y + 2.02, 0),
      new THREE.Vector3(0.62, GROUND_Y + 1.72, 0),
      new THREE.Vector3(0.88, GROUND_Y + 1.62, 0)
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(archCurve, 40, 0.044, 16, false), bambooMat));
    // Secondary straight bamboo tie-bar just beneath the arch
    const tie = makeCyl(0.024, 0.024, 1.32, 14, bambooMat, 0, GROUND_Y + 1.69, 0);
    tie.rotation.z = Math.PI * 0.5;
    group.add(tie);
    for (const sx of [-1, 1]) {
      const kStrut = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.62, GROUND_Y + 1.36, 0),
        new THREE.Vector3(sx * 0.36, GROUND_Y + 1.69, 0)
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(kStrut, 10, 0.020, 8, false), bambooMat));
    }

    // Center brass hanging hook & swaying chime assembly
    const chimePivot = new THREE.Group();
    chimePivot.position.set(0, GROUND_Y + 1.98, 0);
    group.add(chimePivot);
    idleParts.push({ mesh: chimePivot, axis: "z", base: 0, freq: 1.75, amp: 0.075, phase: 0.4 });

    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.008, 8, 18), brassMat);
    chimePivot.add(hook);
    chimePivot.add(new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.005, 0.005, 0.24, 6)), cordMat).translateY(-0.13));

    // Turned varnished cedar striker crown disc
    const crownPts = [
      new THREE.Vector2(0.002, 0),
      new THREE.Vector2(0.185, 0),
      new THREE.Vector2(0.198, 0.020),
      new THREE.Vector2(0.182, 0.042),
      new THREE.Vector2(0.125, 0.052),
      new THREE.Vector2(0.042, 0.072),
      new THREE.Vector2(0.002, 0.082)
    ];
    const crown = new THREE.Mesh(HP.createSmoothLathe(crownPts, 38, 2), cedarMat);
    crown.position.y = -0.32;
    chimePivot.add(crown);

    // 7 graduated gleaming polished brushed-brass & copper acoustic chime tubes
    const ringR = 0.142;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const len = 0.46 + i * 0.078;
      const drop = 0.12;
      const tx = Math.cos(a) * ringR;
      const tz = Math.sin(a) * ringR;
      const mat = i % 2 === 0 ? brassMat : copperMat;
      const cord = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.0032, 0.0032, drop + 0.04, 5)), cordMat);
      cord.position.set(tx, -0.32 - drop * 0.5, tz);
      chimePivot.add(cord);
      const tPiv = new THREE.Group();
      tPiv.position.set(tx, -0.32 - drop, tz);
      const tube = makeCyl(0.020, 0.020, len, 18, mat, 0, -len * 0.5, 0);
      tPiv.add(tube);
      const plug = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.020, 0.004, 6, 16)), brassMat);
      plug.rotation.x = Math.PI * 0.5;
      plug.position.y = -0.01;
      tPiv.add(plug);
      chimePivot.add(tPiv);
      idleParts.push({ mesh: tPiv, axis: "z", base: 0, freq: 2.35 + i * 0.18, amp: 0.055, phase: i * 0.85 });
    }

    // Central suspended wooden clapper puck & dangling leaf-shaped wind-catcher sail
    const clapperPivot = new THREE.Group();
    clapperPivot.position.set(0, -0.32, 0);
    chimePivot.add(clapperPivot);
    idleParts.push({ mesh: clapperPivot, axis: "z", base: 0, freq: 2.15, amp: 0.14, phase: 1.1 });

    clapperPivot.add(new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.004, 0.004, 1.05, 6)), cordMat).translateY(-0.525));
    const clapper = makeCyl(0.068, 0.068, 0.042, 24, cedarMat, 0, -0.56, 0);
    clapperPivot.add(clapper);
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), brassMat);
    bead.position.y = -0.82;
    clapperPivot.add(bead);

    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, 0);
    leafShape.bezierCurveTo(0.095, -0.06, 0.115, -0.20, 0, -0.34);
    leafShape.bezierCurveTo(-0.115, -0.20, -0.095, -0.06, 0, 0);
    const sailGeo = new THREE.ExtrudeGeometry(leafShape, {
      depth: 0.016,
      bevelEnabled: true,
      bevelThickness: 0.005,
      bevelSize: 0.005,
      bevelSegments: 2
    });
    sailGeo.translate(0, 0, -0.008);
    const sail = new THREE.Mesh(sailGeo, cedarMat);
    sail.position.y = -1.03;
    clapperPivot.add(sail);
    const vein = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.003, 0.005, 0.27, 6)), brassMat);
    vein.position.set(0, -1.19, 0);
    clapperPivot.add(vein);

    // Small decorative side bamboo shoots & grass tufts
    for (const [bx, bz, bh] of [[-0.86, -0.28, 0.62], [-0.94, -0.18, 0.44], [0.88, -0.24, 0.56]]) {
      group.add(new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.014, 0.018, bh, 8)), new THREE.MeshStandardMaterial({ color: 0x5c8c38, roughness: 0.55 })).translateX(bx).translateY(GROUND_Y + bh * 0.5).translateZ(bz));
    }
    addGrassTufts(group, 52, 0.68, 1.06, GROUND_Y, 2788, 0x4f8430);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 8. DECORATIVE HAY STACKS (2 Thatched Haycocks, Bale, 3 Pumpkins & Lantern)
  // =========================================================================
  function buildDecorHayStacks() {
    const group = new THREE.Group();
    const rng = H.mulberry32(2801);

    group.add(H.createTerrainPad(1.66, 1.42, { topY: GROUND_Y, skirtY: -0.09, bevel: 0.24, roundness: 0.68 }));
    const strawTex = H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#d4a644";
      ctx.fillRect(0, 0, w, h);
      const sr = H.mulberry32(2802);
      for (let i = 0; i < 950; i++) {
        ctx.strokeStyle = sr() < 0.48 ? "rgba(248,218,118,0.45)" : "rgba(132,88,24,0.34)";
        ctx.lineWidth = 1.2 + sr() * 1.4;
        const x = sr() * w, y = sr() * h;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (sr() - 0.5) * 16, y + 18 + sr() * 28);
        ctx.stroke();
      }
    }, 3, 2);
    const hayMat = new THREE.MeshStandardMaterial({ map: strawTex, roughness: 0.94 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0x7e5a2c, roughness: 0.92 });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x4f5a24, roughness: 0.88 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: 0.46, metalness: 0.72 });

    const wispMatrices = [];
    const wispShades = [];
    const dum = new THREE.Object3D();

    function makeHaycock(x, z, rBase, height, seed) {
      const hr = H.mulberry32(seed);
      const g = new THREE.Group();
      g.position.set(x, GROUND_Y, z);
      const pts = [
        new THREE.Vector2(rBase * 0.92, 0),
        new THREE.Vector2(rBase * 1.02, height * 0.14),
        new THREE.Vector2(rBase * 0.98, height * 0.28),
        new THREE.Vector2(rBase * 0.87, height * 0.36), // rope cinch indent
        new THREE.Vector2(rBase * 0.97, height * 0.48),
        new THREE.Vector2(rBase * 0.86, height * 0.67),
        new THREE.Vector2(rBase * 0.62, height * 0.84),
        new THREE.Vector2(rBase * 0.28, height * 0.96),
        new THREE.Vector2(0.02, height * 1.02)
      ];
      const lathe = HP.createSmoothLathe(pts, 40, 2);
      const pos = lathe.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
        const a = Math.atan2(vz, vx);
        const n = 1 + Math.sin(a * 7 + vy * 6 + seed) * 0.032 + Math.cos(a * 13 - vy * 9) * 0.018;
        pos.setXYZ(i, vx * n, vy, vz * n);
      }
      lathe.computeVertexNormals();
      g.add(new THREE.Mesh(lathe, hayMat));

      // Braided twisted double straw belt rope around waist
      for (const dy of [-0.022, 0.018]) {
        const belt = new THREE.Mesh(new THREE.TorusGeometry(rBase * 0.89, 0.028, 10, 38), ropeMat);
        belt.rotation.x = Math.PI * 0.5 + (hr() - 0.5) * 0.05;
        belt.position.y = height * 0.36 + dy;
        g.add(belt);
      }
      // Decorative knot & dangling straw rope ends
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), ropeMat);
      knot.position.set(0, height * 0.36, rBase * 0.90);
      g.add(knot);
      for (const sx of [-1, 1]) {
        const tail = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, height * 0.36, rBase * 0.90),
          new THREE.Vector3(sx * 0.08, height * 0.25, rBase * 0.96),
          new THREE.Vector3(sx * 0.13, height * 0.14, rBase * 0.99)
        ]);
        g.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(tail, 8, 0.017, 6, false)), ropeMat));
      }

      // Grazing layered angled straw wisp stalks clinging across the dome
      const count = 95;
      for (let i = 0; i < count; i++) {
        const frac = 0.08 + hr() * 0.84;
        const a = hr() * Math.PI * 2;
        const profR = rBase * (1 - Math.pow(frac, 2.2) * 0.86) * (0.94 + (frac > 0.32 && frac < 0.40 ? -0.08 : 0.03));
        dum.position.set(x + Math.cos(a) * profR, GROUND_Y + frac * height, z + Math.sin(a) * profR);
        dum.rotation.order = "YXZ";
        dum.rotation.set(0.32 + frac * 0.62 + (hr() - 0.5) * 0.25, -a + Math.PI * 0.5 + (hr() - 0.5) * 0.45, (hr() - 0.5) * 0.25);
        const s = 0.85 + hr() * 0.75;
        dum.scale.set(s, s, s);
        dum.updateMatrix();
        wispMatrices.push(dum.matrix.clone());
        wispShades.push(0.80 + hr() * 0.38);
      }
      group.add(g);
    }

    makeHaycock(-0.34, -0.26, 0.56, 1.34, 2810);
    makeHaycock(0.56, -0.30, 0.43, 0.98, 2820);

    // Crisp rectangular twine-bound hay bale in foreground
    const baleG = new THREE.Group();
    baleG.position.set(0.14, GROUND_Y + 0.22, 0.44);
    baleG.rotation.y = -0.18;
    baleG.add(makeBox(1.06, 0.44, 0.54, hayMat, 0, 0, 0));
    for (const sx of [-0.30, 0.30]) {
      const band = makeBox(0.026, 0.46, 0.56, ropeMat, sx, 0, 0);
      baleG.add(band);
    }
    // Poking straw whiskers at both rectangular bale ends
    for (let i = 0; i < 36; i++) {
      const sx = i % 2 === 0 ? 1 : -1;
      const wp = new THREE.Vector3(sx * 0.52, (rng() - 0.5) * 0.36, (rng() - 0.5) * 0.46);
      wp.applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.18).add(baleG.position);
      dum.position.copy(wp);
      dum.rotation.set((rng() - 0.5) * 0.7, (rng() - 0.5) * 0.7, sx * (1.35 + (rng() - 0.5) * 0.3));
      dum.scale.set(0.8, 0.9, 0.8);
      dum.updateMatrix();
      wispMatrices.push(dum.matrix.clone());
      wispShades.push(0.85 + rng() * 0.3);
    }
    group.add(baleG);

    // Instanced golden straw wisps (including stray wisps on ground)
    for (let i = 0; i < 40; i++) {
      const a = rng() * Math.PI * 2;
      const rad = 0.55 + rng() * 0.72;
      dum.position.set(Math.cos(a) * rad, GROUND_Y + 0.015, Math.sin(a) * rad);
      dum.rotation.set(Math.PI * 0.48, rng() * Math.PI * 2, 0);
      dum.scale.set(0.9, 1.0, 0.9);
      dum.updateMatrix();
      wispMatrices.push(dum.matrix.clone());
      wispShades.push(0.82 + rng() * 0.32);
    }
    const wispGeo = raw(() => {
      const g = new THREE.ConeGeometry(0.016, 0.24, 4, 2);
      g.translate(0, -0.10, 0);
      return g;
    });
    const wInst = new THREE.InstancedMesh(wispGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94 }), wispMatrices.length);
    const baseStraw = new THREE.Color(0xdcb04c);
    const col = new THREE.Color();
    for (let i = 0; i < wispMatrices.length; i++) {
      wInst.setMatrixAt(i, wispMatrices[i]);
      col.copy(baseStraw).multiplyScalar(wispShades[i]);
      wInst.setColorAt(i, col);
    }
    wInst.instanceMatrix.needsUpdate = true;
    if (wInst.instanceColor) wInst.instanceColor.needsUpdate = true;
    group.add(wInst);

    // 3 plump ribbed orange & cream heirloom harvest pumpkins atop the bale
    const p1 = makeRibbedPumpkin(0.21, 0.16, 0xe46418, stemMat, 12, 2851);
    p1.position.set(-0.14, GROUND_Y + 0.435, 0.42);
    const p2 = makeRibbedPumpkin(0.16, 0.18, 0xf28c22, stemMat, 10, 2852);
    p2.position.set(0.16, GROUND_Y + 0.435, 0.36);
    const p3 = makeRibbedPumpkin(0.17, 0.125, 0xf0e4c8, stemMat, 12, 2853);
    p3.position.set(0.06, GROUND_Y + 0.435, 0.56);
    group.add(p1, p2, p3);

    // Glowing amber glass rustic harvest lantern atop right corner of bale
    const lantern = makeRusticLantern(0.88, ironMat, 0xffdf8c, 0xff9d22);
    lantern.position.set(0.46, GROUND_Y + 0.44, 0.49);
    group.add(lantern);

    // Warm crimson & burgundy autumn blooms framing front corners
    const aBlooms = [];
    const aLeaves = [];
    const mumSpots = [[-0.62, 0.48], [-0.46, 0.62], [0.78, 0.34], [0.68, 0.54]];
    const mumCols = [0xb91d2c, 0xd93829, 0x8f1826, 0xe66824];
    for (const [mx, mz] of mumSpots) {
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + rng() * 0.5;
        const rr = k === 0 ? 0 : 0.10;
        aBlooms.push({
          x: mx + Math.cos(a) * rr, y: GROUND_Y + 0.13 + (k === 0 ? 0.08 : rng() * 0.04), z: mz + Math.sin(a) * rr,
          r: 0.064, pColor: mumCols[(k + Math.round(mx * 5 + 10)) % mumCols.length], cColor: 0xf4b626,
          petals: 10, double: true, yaw: rng() * Math.PI * 2
        });
        aLeaves.push({ x: mx + Math.cos(a) * (rr + 0.04), y: GROUND_Y + 0.09, z: mz + Math.sin(a) * (rr + 0.04), rx: 0.9, ry: a, rz: 0, s: 1.05, shade: 0.78 });
      }
    }
    group.add(makeBloomPatch(aBlooms));
    addInstancedLeaves(group, aLeaves, 0x4c6e26, 0.11, 0.06);
    addGrassTufts(group, 46, 0.88, 1.32, GROUND_Y, 2890, 0x7b8632);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 9. WOODEN PERGOLA (Cedar Arbor, 9 Scroll-Cut Rafters & Wisteria Vines)
  // =========================================================================
  function buildWoodenPergola() {
    const group = new THREE.Group();
    const windClusters = [];
    const rng = H.mulberry32(2901);

    group.add(H.createTerrainPad(2.38, 2.15, { topY: GROUND_Y, skirtY: -0.10, bevel: 0.28, roundness: 0.36 }));
    const cedarMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#8f5d34", { horizontal: true, boards: 6, seed: 2902 }), roughness: 0.82 });
    const cedarVert = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#865630", { horizontal: false, boards: 5, seed: 2903 }), roughness: 0.84 });
    const stoneMat = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#9e988c", { seed: 2904, rows: 4, cols: 3 }), roughness: 0.90 });
    const capStone = new THREE.MeshStandardMaterial({ color: 0xbcb6a9, roughness: 0.84 });
    const flagMat = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#b4ad9f", { seed: 2905, rows: 3, cols: 3 }), roughness: 0.88 });
    const vineMat = new THREE.MeshStandardMaterial({ color: 0x4f3b28, roughness: 0.92 });
    const boltMat = new THREE.MeshStandardMaterial({ color: 0x26282a, roughness: 0.45, metalness: 0.76 });

    // Dressed flagstone patio walkway beneath the arbor
    for (let ix = -2; ix <= 2; ix++) {
      for (let iz = -2; iz <= 2; iz++) {
        if (Math.abs(ix) === 2 && Math.abs(iz) === 2) continue;
        const p = makeBox(0.68, 0.04, 0.58, flagMat, ix * 0.74 + (iz % 2) * 0.08, GROUND_Y + 0.018, iz * 0.64);
        group.add(p);
      }
    }

    const postX = 1.26, postZ = 1.04, postH = 2.12;
    const beamY = GROUND_Y + postH + 0.06;

    // Curved ornamental knee brace geometry
    const braceShape = new THREE.Shape();
    braceShape.moveTo(0, 0);
    braceShape.lineTo(0.46, 0);
    braceShape.lineTo(0.46, -0.09);
    braceShape.quadraticCurveTo(0.16, -0.14, 0.09, -0.46);
    braceShape.lineTo(0, -0.46);
    braceShape.closePath();
    const braceGeo = raw(() => {
      const g = new THREE.ExtrudeGeometry(braceShape, { depth: 0.085, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.007, bevelSegments: 2 });
      g.translate(0, 0, -0.0425);
      return g;
    });

    // 4 chunky cedar columns on sculpted stone pedestal plinths with 8 curved knee braces
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = sx * postX, pz = sz * postZ;
        group.add(makeBox(0.40, 0.48, 0.40, stoneMat, px, GROUND_Y + 0.24, pz));
        group.add(makeBox(0.47, 0.075, 0.47, capStone, px, GROUND_Y + 0.51, pz));
        group.add(makeBox(0.24, 0.06, 0.24, cedarVert, px, GROUND_Y + 0.57, pz));
        group.add(makeBox(0.18, postH - 0.52, 0.18, cedarVert, px, GROUND_Y + 0.56 + (postH - 0.52) * 0.5, pz));

        const braceMat = cedarMat.clone();
        braceMat.side = THREE.DoubleSide;
        const bx = new THREE.Mesh(braceGeo, braceMat);
        bx.position.set(px - sx * 0.07, beamY - 0.06, pz);
        if (sx > 0) bx.rotation.y = Math.PI;
        group.add(bx);

        const bz = new THREE.Mesh(braceGeo, braceMat);
        bz.position.set(px, beamY - 0.06, pz - sz * 0.07);
        bz.rotation.y = sz > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
        group.add(bz);
      }
    }

    // Helper for scroll-cut notched beam profile along X
    function makeScrollBeamGeo(span, h, thick) {
      const half = span * 0.5;
      const sh = new THREE.Shape();
      sh.moveTo(-half, h);
      sh.lineTo(half, h);
      sh.lineTo(half, h * 0.58);
      sh.bezierCurveTo(half - 0.09, h * 0.58, half - 0.12, h * 0.12, half - 0.24, 0);
      sh.lineTo(-half + 0.24, 0);
      sh.bezierCurveTo(-half + 0.12, h * 0.12, -half + 0.09, h * 0.58, -half, h * 0.58);
      sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.007, bevelSegments: 2, curveSegments: 10 });
      g.translate(0, 0, -thick * 0.5);
      return g;
    }

    // Paired notched double header girders along Z (left & right)
    const girderGeo = raw(() => makeScrollBeamGeo(2.88, 0.19, 0.068));
    for (const sx of [-1, 1]) {
      for (const off of [-0.115, 0.115]) {
        const gm = new THREE.Mesh(girderGeo, cedarMat);
        gm.rotation.y = Math.PI * 0.5;
        gm.position.set(sx * postX + off, beamY - 0.06, 0);
        group.add(gm);
      }
      for (const sz of [-1, 1]) {
        const bolt = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.018, 0.018, 0.34, 8)), boltMat);
        bolt.rotation.z = Math.PI * 0.5;
        bolt.position.set(sx * postX, beamY + 0.035, sz * postZ);
        group.add(bolt);
      }
    }

    // 9 overhanging scroll-cut top cross-rafters spanning X
    const rafterGeo = raw(() => makeScrollBeamGeo(3.48, 0.145, 0.056));
    const rafterY = beamY + 0.105;
    for (let i = 0; i < 9; i++) {
      const z = THREE.MathUtils.lerp(-1.26, 1.26, i / 8);
      const rf = new THREE.Mesh(rafterGeo, cedarMat);
      rf.position.set(0, rafterY, z);
      group.add(rf);
    }

    // 14 slender orthogonal purlin shade slats atop rafters
    const slatGeo = raw(() => HP.createBeveledBox(0.044, 0.036, 2.84, 0.006, 1));
    const slatInst = new THREE.InstancedMesh(slatGeo, instMat(cedarMat), 14);
    const dum = new THREE.Object3D();
    for (let i = 0; i < 14; i++) {
      const x = THREE.MathUtils.lerp(-1.52, 1.52, i / 13);
      dum.position.set(x, rafterY + 0.16, 0);
      dum.rotation.set(0, 0, 0);
      dum.scale.set(1, 1, 1);
      dum.updateMatrix();
      slatInst.setMatrixAt(i, dum.matrix);
    }
    slatInst.instanceMatrix.needsUpdate = true;
    group.add(slatInst);

    // Artfully twined gnarled woody wisteria vines up two diagonal pillars & across trellis roof
    const leaves = [];
    const wisteriaSpots = [];
    const addWisteriaCorner = (sx, sz, seed) => {
      const vr = H.mulberry32(seed);
      const px = sx * postX, pz = sz * postZ;
      const pts = [];
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        const a = t * Math.PI * 4.2 + seed;
        const rad = t < 0.22 ? 0.245 : 0.132;
        pts.push(new THREE.Vector3(px + Math.cos(a) * rad, GROUND_Y + 0.04 + t * (postH + 0.18), pz + Math.sin(a) * rad));
      }
      pts.push(
        new THREE.Vector3(px - sx * 0.45, rafterY + 0.18, pz - sz * 0.08),
        new THREE.Vector3(px - sx * 1.15, rafterY + 0.19, pz - sz * 0.36),
        new THREE.Vector3(px - sx * 1.82, rafterY + 0.17, pz - sz * 0.14)
      );
      const c1 = new THREE.CatmullRomCurve3(pts);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(c1, 52, 0.028, 7, false), vineMat));

      // Second roof runner fanning along Z header
      const c2 = new THREE.CatmullRomCurve3([
        new THREE.Vector3(px, rafterY + 0.16, pz),
        new THREE.Vector3(px - sx * 0.18, rafterY + 0.19, pz - sz * 0.72),
        new THREE.Vector3(px - sx * 0.48, rafterY + 0.17, pz - sz * 1.48)
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(c2, 24, 0.020, 6, false), vineMat));

      for (const curve of [c1, c2]) {
        const nL = curve === c1 ? 58 : 28;
        for (let i = 3; i < nL; i++) {
          const t = i / nL;
          const p = curve.getPoint(t);
          for (let k = 0; k < 2; k++) {
            leaves.push({
              x: p.x + (vr() - 0.5) * 0.26,
              y: p.y + (vr() - 0.5) * 0.12,
              z: p.z + (vr() - 0.5) * 0.26,
              rx: 0.75 + vr() * 0.7,
              ry: vr() * Math.PI * 2,
              rz: (vr() - 0.5) * 0.4,
              s: 1.05 + vr() * 0.55,
              shade: 0.75 + vr() * 0.40
            });
          }
          if (p.y > beamY - 0.15 && i % 2 === 0) {
            wisteriaSpots.push({ x: p.x + (vr() - 0.5) * 0.22, y: p.y - 0.02, z: p.z + (vr() - 0.5) * 0.22, len: 0.28 + vr() * 0.28 });
          }
        }
      }
    };
    addWisteriaCorner(-1, 1, 2941);
    addWisteriaCorner(1, -1, 2963);

    // Drooping pendulous violet-lavender cupped wisteria raceme clusters
    const wisPetalGeo = makePetalGeo(0.056, 0.038, 0.015, 0.014, 3, 2);
    const floretsPerRaceme = 14;
    const wisInst = new THREE.InstancedMesh(
      wisPetalGeo,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, side: THREE.DoubleSide }),
      wisteriaSpots.length * floretsPerRaceme
    );
    const wPal = [0x7e4fd4, 0x996ee6, 0xb896f2, 0x6b3ec2, 0xd1b8fa];
    const col = new THREE.Color();
    let wi = 0;
    for (const sp of wisteriaSpots) {
      for (let k = 0; k < floretsPerRaceme; k++) {
        const t = k / (floretsPerRaceme - 1);
        const a = k * 2.399;
        const rad = (1 - t * 0.78) * 0.055;
        dum.position.set(sp.x + Math.cos(a) * rad, sp.y - t * sp.len, sp.z + Math.sin(a) * rad);
        dum.rotation.order = "YXZ";
        dum.rotation.set(2.35 + (rng() - 0.5) * 0.35, a, 0);
        const sc = 1.15 - t * 0.55;
        dum.scale.set(sc, sc, sc);
        dum.updateMatrix();
        wisInst.setMatrixAt(wi, dum.matrix);
        col.setHex(wPal[Math.min(wPal.length - 1, Math.floor(t * 3.2 + rng() * 2))]);
        wisInst.setColorAt(wi, col);
        wi++;
      }
    }
    wisInst.instanceMatrix.needsUpdate = true;
    if (wisInst.instanceColor) wisInst.instanceColor.needsUpdate = true;
    const wisGrp = new THREE.Group();
    wisGrp.add(wisInst);
    group.add(wisGrp);
    windClusters.push({ group: wisGrp, baseQuat: wisGrp.quaternion.clone(), amp: 0.012, phase: 0.4 });

    addInstancedLeaves(group, leaves, 0x3b782b, 0.125, 0.068);
    addGrassTufts(group, 64, 1.55, 2.08, GROUND_Y, 2991, 0x4d8230);

    finalizeShadows(group);
    return { group, windClusters, windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 10. PICNIC TABLE (Honey-Cedar A-Frame, 7 Top Planks, Runner & Basket)
  // =========================================================================
  function buildPicnicTable() {
    const group = new THREE.Group();
    const rng = H.mulberry32(3001);

    group.add(H.createTerrainPad(1.88, 1.62, { topY: GROUND_Y, skirtY: -0.09, bevel: 0.24, roundness: 0.62 }));
    const honeyMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#b87c3e", { horizontal: true, boards: 4, seed: 3002 }), roughness: 0.72 });
    const honeyAlt = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#a96e34", { horizontal: true, boards: 4, seed: 3003 }), roughness: 0.76 });
    const honeyDark = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#8f5a28", { horizontal: true, boards: 4, seed: 3004 }), roughness: 0.80 });
    const boltMat = new THREE.MeshStandardMaterial({ color: 0x26282c, roughness: 0.36, metalness: 0.82 });

    const tableLen = 2.02;
    const topY = GROUND_Y + 0.76;
    const benchY = GROUND_Y + 0.44;
    const legSpanX = 0.68;
    const bolts = [];

    // 7 spaced beveled tabletop boards
    const boardW = 0.122, gap = 0.014;
    const totalW = 7 * boardW + 6 * gap;
    for (let i = 0; i < 7; i++) {
      const z = -totalW * 0.5 + boardW * 0.5 + i * (boardW + gap);
      const bMat = i % 3 === 0 ? honeyAlt : honeyMat;
      group.add(makeBox(tableLen, 0.044, boardW, bMat, 0, topY, z));
      for (const sx of [-1, 1]) {
        bolts.push([sx * legSpanX, topY + 0.023, z - 0.028]);
        bolts.push([sx * legSpanX, topY + 0.023, z + 0.028]);
      }
    }

    // 3 transverse under-table cleat braces
    for (const cx of [-legSpanX, 0, legSpanX]) {
      group.add(makeBox(0.068, 0.088, totalW - 0.04, honeyDark, cx, topY - 0.064, 0));
    }

    // Sturdy splayed crossed X-legs, twin horizontal bench stretcher beams & diagonal braces
    for (const sx of [-1, 1]) {
      const lx = sx * legSpanX;
      group.add(makeBox(0.068, 0.088, 1.82, honeyDark, lx, benchY - 0.064, 0));
      for (const sz of [-1, 1]) {
        const legCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(lx, GROUND_Y + 0.01, sz * 0.66),
          new THREE.Vector3(lx, topY - 0.04, -sz * 0.04)
        ]);
        const legLen = legCurve.getLength();
        const leg = makeBox(0.072, legLen, 0.115, honeyMat, lx, (GROUND_Y + topY - 0.03) * 0.5, sz * 0.31);
        leg.rotation.x = -sz * Math.atan2(0.70, topY - GROUND_Y - 0.05);
        group.add(leg);
        bolts.push([lx + sx * 0.038, benchY - 0.064, sz * 0.42]);
      }
      // Diagonal longitudinal anti-sway strut under table
      const diag = makeBox(0.68, 0.056, 0.056, honeyDark, sx * (legSpanX * 0.48), (benchY + topY) * 0.5 - 0.05, 0);
      diag.rotation.z = sx * 0.48;
      group.add(diag);
    }

    // Twin parallel attached bench seats (2 thick spaced beveled boards per side)
    for (const side of [-1, 1]) {
      for (const bi of [-1, 1]) {
        const bz = side * 0.77 + bi * 0.074;
        group.add(makeBox(tableLen, 0.042, 0.134, honeyMat, 0, benchY, bz));
        for (const sx of [-1, 1]) {
          bolts.push([sx * legSpanX, benchY + 0.022, bz]);
        }
      }
      for (const sx of [-1, 1]) {
        group.add(makeBox(0.055, 0.06, 0.28, honeyDark, sx * (tableLen * 0.44), benchY - 0.046, side * 0.77));
      }
    }

    // Instanced domed carriage bolt studs
    const boltGeo = raw(() => new THREE.SphereGeometry(0.011, 7, 5));
    const boltInst = new THREE.InstancedMesh(boltGeo, instMat(boltMat), bolts.length);
    const dum = new THREE.Object3D();
    for (let i = 0; i < bolts.length; i++) {
      dum.position.set(bolts[i][0], bolts[i][1], bolts[i][2]);
      dum.scale.set(1, 0.48, 1);
      dum.updateMatrix();
      boltInst.setMatrixAt(i, dum.matrix);
    }
    boltInst.instanceMatrix.needsUpdate = true;
    group.add(boltInst);

    // Charming red-and-white checkered painted linen center runner draped across both edges
    const ginghamTex = H.makeCanvasTex(512, 512, (ctx, w, h) => {
      ctx.fillStyle = "#faf5ec";
      ctx.fillRect(0, 0, w, h);
      const cell = 32;
      for (let y = 0; y < h; y += cell) {
        for (let x = 0; x < w; x += cell) {
          const rx = (x / cell) % 2 === 0;
          const ry = (y / cell) % 2 === 0;
          if (rx && ry) { ctx.fillStyle = "#c8262e"; ctx.fillRect(x, y, cell, cell); }
          else if (rx || ry) { ctx.fillStyle = "rgba(210, 62, 68, 0.48)"; ctx.fillRect(x, y, cell, cell); }
        }
      }
      ctx.strokeStyle = "#f2e7d6";
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, w - 10, h - 10);
    }, 1, 2);
    const runnerMat = new THREE.MeshStandardMaterial({ map: ginghamTex, roughness: 0.88 });
    const rw = 0.56, halfD = totalW * 0.5 + 0.008;
    group.add(makeBox(rw, 0.012, totalW + 0.022, runnerMat, 0, topY + 0.027, 0));
    for (const sz of [-1, 1]) {
      const drape = makeBox(rw, 0.21, 0.012, runnerMat, 0, topY - 0.072, sz * (halfD + 0.004));
      drape.rotation.x = -sz * 0.04;
      group.add(drape);
    }

    // Woven wicker double-lid picnic basket with leather straps & twin handles
    const wickerTex = H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#b98548";
      ctx.fillRect(0, 0, w, h);
      const step = 16;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const alt = ((x + y) / step) % 2 === 0;
          ctx.fillStyle = alt ? "rgba(242,202,138,0.34)" : "rgba(86,52,18,0.34)";
          ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
        }
      }
    }, 2, 1);
    const wickerMat = new THREE.MeshStandardMaterial({ map: wickerTex, roughness: 0.86 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x5c3018, roughness: 0.54 });
    const basketG = new THREE.Group();
    basketG.position.set(-0.08, topY + 0.032, -0.06);
    basketG.rotation.y = 0.14;
    basketG.add(makeBox(0.46, 0.25, 0.31, wickerMat, 0, 0.125, 0));
    basketG.add(makeBox(0.495, 0.038, 0.345, wickerMat, 0, 0.255, 0));
    basketG.add(makeBox(0.495, 0.012, 0.016, leatherMat, 0, 0.274, 0));
    for (const sx of [-0.13, 0.13]) {
      basketG.add(makeBox(0.032, 0.085, 0.018, leatherMat, sx, 0.23, 0.172));
      const hArc = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx, 0.265, -0.15),
        new THREE.Vector3(sx, 0.45, -0.07),
        new THREE.Vector3(sx, 0.45, 0.07),
        new THREE.Vector3(sx, 0.265, 0.15)
      ]);
      basketG.add(new THREE.Mesh(new THREE.TubeGeometry(hArc, 18, 0.013, 7, false), wickerMat));
    }
    group.add(basketG);

    // Two glazed ceramic mugs with handles & dark warm coffee discs
    const mugSpecs = [
      { x: 0.34, z: 0.16, hex: 0xf6f0e2, rot: 0.4 },
      { x: 0.26, z: -0.18, hex: 0x628c74, rot: -1.1 }
    ];
    const coffeeMat = new THREE.MeshPhysicalMaterial({ color: 0x3b2110, roughness: 0.12, clearcoat: 0.9 });
    for (const ms of mugSpecs) {
      const mMat = new THREE.MeshPhysicalMaterial({ color: ms.hex, roughness: 0.18, clearcoat: 0.92 });
      const mg = new THREE.Group();
      mg.position.set(ms.x, topY + 0.032, ms.z);
      mg.rotation.y = ms.rot;
      mg.add(makeCyl(0.048, 0.043, 0.102, 20, mMat, 0, 0.051, 0));
      const drink = new THREE.Mesh(raw(() => new THREE.CircleGeometry(0.041, 16)), coffeeMat);
      drink.rotation.x = -Math.PI * 0.5;
      drink.position.y = 0.103;
      mg.add(drink);
      const ear = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.030, 0.0085, 8, 16, Math.PI)), mMat);
      ear.rotation.z = -Math.PI * 0.5;
      ear.position.set(0.046, 0.054, 0);
      mg.add(ear);
      group.add(mg);
    }

    addGrassTufts(group, 68, 1.05, 1.56, GROUND_Y, 3088, 0x4f8430);
    // Subtle small edge clover blossoms
    const clovers = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + rng() * 0.2;
      clovers.push({ x: Math.cos(a) * 1.38, y: GROUND_Y + 0.07, z: Math.sin(a) * 1.18, r: 0.038, pColor: 0xfaf8f0, cColor: 0xf4cc36, yaw: a, petals: 7 });
    }
    group.add(makeBloomPatch(clovers));

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 11. OUTDOOR DINING SET (Round Teak Table, Tilted Umbrella & 4 Armchairs)
  // =========================================================================
  function buildOutdoorDiningSet() {
    const group = new THREE.Group();

    group.add(H.createTerrainPad(2.08, 2.08, { topY: GROUND_Y, skirtY: -0.10, bevel: 0.26, roundness: 0.88 }));
    const patioMat = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#c6beae", { seed: 3101, rows: 6, cols: 6, mortar: "#989184", repX: 2, repY: 2 }), roughness: 0.86 });
    const borderMat = new THREE.MeshStandardMaterial({ color: 0x9f988a, roughness: 0.88 });
    const teakMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#9e693a", { horizontal: true, boards: 5, seed: 3102 }), roughness: 0.68 });
    const teakDark = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#7c4f28", { horizontal: true, boards: 5, seed: 3103 }), roughness: 0.74 });
    const creamCanvas = new THREE.MeshStandardMaterial({ color: 0xf6f0e2, roughness: 0.84, side: THREE.DoubleSide });
    const sageCanvas = new THREE.MeshStandardMaterial({ color: 0x6f9074, roughness: 0.84, side: THREE.DoubleSide });
    const cushionMat = new THREE.MeshStandardMaterial({ color: 0x67886d, roughness: 0.82 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a844, roughness: 0.28, metalness: 0.86 });
    const ironBaseMat = new THREE.MeshStandardMaterial({ color: 0x2c3032, roughness: 0.48, metalness: 0.72 });

    // Circular dressed flagstone patio disc with beveled stone ring border
    group.add(makeCyl(1.74, 1.78, 0.055, 40, patioMat, 0, GROUND_Y + 0.027, 0));
    const borderRing = new THREE.Mesh(new THREE.TorusGeometry(1.74, 0.042, 8, 44), borderMat);
    borderRing.rotation.x = Math.PI * 0.5;
    borderRing.position.y = GROUND_Y + 0.04;
    group.add(borderRing);

    const floorY = GROUND_Y + 0.055;
    const tableY = floorY + 0.72;
    const tableR = 0.74;

    // Weighted cast-iron umbrella stand & round slatted teak patio table
    group.add(makeCyl(0.28, 0.31, 0.055, 24, ironBaseMat, 0, floorY + 0.027, 0));
    group.add(makeCyl(0.068, 0.088, 0.64, 20, teakDark, 0, floorY + 0.36, 0));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const legCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * 0.06, floorY + 0.34, Math.sin(a) * 0.06),
        new THREE.Vector3(Math.cos(a) * 0.36, floorY + 0.22, Math.sin(a) * 0.36),
        new THREE.Vector3(Math.cos(a) * 0.54, floorY + 0.02, Math.sin(a) * 0.54)
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(legCurve, 14, 0.032, 8, false), teakMat));
    }

    // Outer circular beveled teak fascia rim & 13 chord-trimmed spaced top slats
    const rimTorus = new THREE.Mesh(new THREE.TorusGeometry(tableR - 0.022, 0.032, 12, 44), teakDark);
    rimTorus.rotation.x = Math.PI * 0.5;
    rimTorus.position.y = tableY;
    group.add(rimTorus);
    const apron = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(tableR - 0.06, tableR - 0.06, 0.058, 36, 1, true)), teakDark);
    apron.material.side = THREE.DoubleSide;
    apron.position.y = tableY - 0.032;
    group.add(apron);

    const nSlats = 13;
    const pitch = (tableR * 1.84) / nSlats;
    for (let i = 0; i < nSlats; i++) {
      const z = -(tableR * 0.92) + (i + 0.5) * pitch;
      const innerR = tableR - 0.032;
      if (Math.abs(z) >= innerR) continue;
      const chord = 2 * Math.sqrt(Math.max(0.01, innerR * innerR - z * z));
      const slat = new THREE.Mesh(raw(() => HP.createBeveledBox(chord, 0.028, pitch * 0.84, 0.006, 1)), i % 2 === 0 ? teakMat : teakDark);
      slat.position.set(0, tableY + 0.008, z);
      group.add(slat);
    }
    const grommet = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.044, 0.011, 8, 20)), brassMat);
    grommet.rotation.x = Math.PI * 0.5;
    grommet.position.y = tableY + 0.024;
    group.add(grommet);

    // Broad tilted cream-and-sage scalloped octagonal canvas market sun umbrella
    group.add(makeCyl(0.026, 0.028, 1.86, 16, teakDark, 0, floorY + 0.96, 0));
    group.add(makeBox(0.075, 0.11, 0.065, brassMat, 0.035, tableY + 0.42, 0));
    const umbTilt = new THREE.Group();
    umbTilt.position.set(0, floorY + 1.86, 0);
    umbTilt.rotation.set(-0.14, 0.22, -0.10);
    group.add(umbTilt);

    const joint = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), brassMat);
    umbTilt.add(joint);
    umbTilt.add(makeCyl(0.024, 0.025, 0.62, 14, teakDark, 0, 0.31, 0));
    const runner = makeCyl(0.046, 0.042, 0.075, 16, brassMat, 0, 0.12, 0);
    umbTilt.add(runner);

    const umbR = 1.56, umbPeak = 0.64, umbEave = 0.08;
    const sides = 8;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const cMat = i % 2 === 0 ? creamCanvas : sageCanvas;

      // Slightly arched parabolic canopy gore triangle
      const goreGeo = raw(() => {
        const rings = 5;
        const pos = [];
        const idx = [];
        pos.push(0, umbPeak, 0);
        for (let r = 1; r <= rings; r++) {
          const t = r / rings;
          const rad = umbR * t;
          const y = THREE.MathUtils.lerp(umbPeak, umbEave, Math.pow(t, 1.38));
          const midR = rad * 0.99;
          pos.push(Math.cos(a0) * rad, y, Math.sin(a0) * rad);
          pos.push(Math.cos((a0 + a1) * 0.5) * midR, y - 0.015 * t, Math.sin((a0 + a1) * 0.5) * midR);
          pos.push(Math.cos(a1) * rad, y, Math.sin(a1) * rad);
        }
        idx.push(0, 2, 1, 0, 3, 2);
        for (let r = 1; r < rings; r++) {
          const b0 = 1 + (r - 1) * 3;
          const b1 = 1 + r * 3;
          idx.push(b0, b1 + 1, b1, b0, b0 + 1, b1 + 1);
          idx.push(b0 + 1, b1 + 2, b1 + 1, b0 + 1, b0 + 2, b1 + 2);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        setTypedIndex(g, new Uint16Array(idx));
        g.computeVertexNormals();
        return g;
      });
      umbTilt.add(new THREE.Mesh(goreGeo, cMat));

      // Hanging scalloped valance flap along outer edge
      const p0 = new THREE.Vector3(Math.cos(a0) * umbR, umbEave, Math.sin(a0) * umbR);
      const p1 = new THREE.Vector3(Math.cos(a1) * umbR, umbEave, Math.sin(a1) * umbR);
      const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
      const edgeLen = p0.distanceTo(p1);
      const vShape = new THREE.Shape();
      vShape.moveTo(-edgeLen * 0.5, 0);
      vShape.lineTo(edgeLen * 0.5, 0);
      vShape.lineTo(edgeLen * 0.5, -0.07);
      vShape.quadraticCurveTo(edgeLen * 0.25, -0.17, 0, -0.075);
      vShape.quadraticCurveTo(-edgeLen * 0.25, -0.17, -edgeLen * 0.5, -0.07);
      vShape.closePath();
      const val = new THREE.Mesh(raw(() => new THREE.ShapeGeometry(vShape, 8)), cMat);
      val.position.copy(mid);
      val.rotation.y = Math.atan2(mid.x, mid.z);
      umbTilt.add(val);

      // Underside wooden spreader rib & radial strut
      const ribC = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, umbPeak - 0.025, 0),
        new THREE.Vector3(Math.cos(a0) * umbR * 0.55, THREE.MathUtils.lerp(umbPeak, umbEave, 0.44) - 0.025, Math.sin(a0) * umbR * 0.55),
        new THREE.Vector3(Math.cos(a0) * umbR, umbEave - 0.015, Math.sin(a0) * umbR)
      ]);
      umbTilt.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(ribC, 10, 0.011, 6, false)), teakDark));
      const strutC = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a0) * 0.04, 0.12, Math.sin(a0) * 0.04),
        new THREE.Vector3(Math.cos(a0) * umbR * 0.52, THREE.MathUtils.lerp(umbPeak, umbEave, 0.44) - 0.025, Math.sin(a0) * umbR * 0.52)
      ]);
      umbTilt.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(strutC, 6, 0.008, 5, false)), teakDark));
    }
    // Vented upper mini cap & turned finial
    const ventCap = new THREE.Mesh(raw(() => new THREE.ConeGeometry(0.42, 0.16, 8)), sageCanvas);
    ventCap.position.y = umbPeak + 0.04;
    umbTilt.add(ventCap);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.044, 14, 12), brassMat);
    finial.position.y = umbPeak + 0.15;
    umbTilt.add(finial);

    // 4 matching slatted curved-back wooden patio armchairs with plump sage cushions
    function makeArmchair() {
      const cg = new THREE.Group();
      const seatY = 0.43;
      for (const sx of [-1, 1]) {
        // Front vertical leg up to armrest
        const fl = new THREE.Mesh(raw(() => HP.createBeveledBox(0.042, 0.64, 0.042, 0.008, 1)), teakMat);
        fl.position.set(sx * 0.25, 0.32, 0.21);
        cg.add(fl);
        // Back gently reclined leg up to backrest top rail
        const blCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(sx * 0.25, 0.0, -0.25),
          new THREE.Vector3(sx * 0.25, seatY, -0.21),
          new THREE.Vector3(sx * 0.25, 0.87, -0.32)
        ]);
        cg.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(blCurve, 12, 0.022, 7, false)), teakMat));
        // Side rail & arched smooth armrest
        cg.add(new THREE.Mesh(raw(() => HP.createBeveledBox(0.036, 0.042, 0.44, 0.006, 1)), teakDark).translateX(sx * 0.25).translateY(seatY - 0.02));
        cg.add(new THREE.Mesh(raw(() => HP.createBeveledBox(0.026, 0.028, 0.44, 0.005, 1)), teakDark).translateX(sx * 0.25).translateY(0.16));
        const armC = new THREE.CatmullRomCurve3([
          new THREE.Vector3(sx * 0.25, 0.65, -0.26),
          new THREE.Vector3(sx * 0.265, 0.675, 0.0),
          new THREE.Vector3(sx * 0.255, 0.645, 0.24)
        ]);
        cg.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(armC, 12, 0.023, 7, false)), teakMat));
      }
      // Front & rear seat rails + slatted seat base
      cg.add(new THREE.Mesh(raw(() => HP.createBeveledBox(0.50, 0.046, 0.038, 0.006, 1)), teakDark).translateY(seatY - 0.02).translateZ(0.21));
      cg.add(new THREE.Mesh(raw(() => HP.createBeveledBox(0.50, 0.046, 0.038, 0.006, 1)), teakDark).translateY(seatY - 0.02).translateZ(-0.21));
      for (let s = 0; s < 5; s++) {
        const sl = new THREE.Mesh(raw(() => HP.createBeveledBox(0.46, 0.020, 0.068, 0.004, 1)), teakMat);
        sl.position.set(0, seatY, -0.16 + s * 0.08);
        cg.add(sl);
      }
      // Plump rounded sage fabric seat cushion with subtle tufted button & piped rim
      const cush = new THREE.Mesh(raw(() => HP.createBeveledBox(0.46, 0.074, 0.42, 0.030, 2)), cushionMat);
      cush.position.set(0, seatY + 0.046, 0.0);
      cg.add(cush);
      // Curved sweeping backrest rails & 5 curved vertical back slats
      const topRailC = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.26, 0.86, -0.30),
        new THREE.Vector3(0, 0.90, -0.37),
        new THREE.Vector3(0.26, 0.86, -0.30)
      ]);
      const lowRailC = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.25, 0.54, -0.23),
        new THREE.Vector3(0, 0.54, -0.29),
        new THREE.Vector3(0.25, 0.54, -0.23)
      ]);
      cg.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(topRailC, 16, 0.024, 7, false)), teakMat));
      cg.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(lowRailC, 14, 0.018, 6, false)), teakDark));
      for (let k = 0; k < 5; k++) {
        const f = (k / 4) * 2 - 1;
        const bx = f * 0.175;
        const curveOut = (1 - f * f) * 0.06;
        const bs = new THREE.Mesh(raw(() => HP.createBeveledBox(0.048, 0.34, 0.016, 0.004, 1)), teakMat);
        bs.position.set(bx, 0.71, -0.265 - curveOut);
        bs.rotation.set(-0.22, -f * 0.32, 0);
        cg.add(bs);
      }
      return cg;
    }

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      const ch = makeArmchair();
      ch.position.set(Math.cos(a) * 1.12, floorY, Math.sin(a) * 1.12);
      ch.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
      group.add(ch);
    }

    // Center glass lemonade pitcher with sunny yellow lemonade, lemon slice & 2 tumblers
    const pGlass = makeClearGlassMat(0xecfbff, 0.34);
    const lemMat = new THREE.MeshPhysicalMaterial({ color: 0xfae14b, roughness: 0.12, clearcoat: 0.9, transparent: true, opacity: 0.88 });
    const pit = new THREE.Group();
    pit.position.set(0.24, tableY + 0.022, 0.18);
    const pitPts = [
      new THREE.Vector2(0.068, 0),
      new THREE.Vector2(0.088, 0.075),
      new THREE.Vector2(0.074, 0.17),
      new THREE.Vector2(0.084, 0.23)
    ];
    pit.add(new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.068, 0.078, 0.15, 18)), lemMat).translateY(0.082));
    pit.add(new THREE.Mesh(HP.createSmoothLathe(pitPts, 24, 1), pGlass));
    const slice = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.030, 0.030, 0.008, 12)), new THREE.MeshStandardMaterial({ color: 0xf4c818, roughness: 0.45 }));
    slice.position.set(0.02, 0.155, 0.01);
    slice.rotation.z = 0.38;
    pit.add(slice);
    const pEar = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.062, 0.010, 7, 16, Math.PI)), pGlass);
    pEar.rotation.z = -Math.PI * 0.5;
    pEar.position.set(0.076, 0.13, 0);
    pit.add(pEar);
    group.add(pit);

    for (const [gx, gz] of [[0.06, 0.34], [0.36, -0.02]]) {
      const tg = new THREE.Group();
      tg.position.set(gx, tableY + 0.022, gz);
      tg.add(new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.032, 0.027, 0.076, 14)), lemMat).translateY(0.042));
      tg.add(new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.036, 0.030, 0.098, 14)), pGlass).translateY(0.049));
      group.add(tg);
    }

    addGrassTufts(group, 52, 1.80, 1.98, GROUND_Y, 3190, 0x4f8430);
    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 12. STONE WELL (Flower-Filled Wishing Well Planter, Split-Birch & Roof)
  // =========================================================================
  function buildStoneWellDecor() {
    const group = new THREE.Group();
    const idleParts = [];
    const rng = H.mulberry32(3201);

    group.add(H.createTerrainPad(1.62, 1.54, { topY: GROUND_Y, skirtY: -0.09, bevel: 0.24, roundness: 0.76 }));
    const mortarMat = new THREE.MeshStandardMaterial({ color: 0x746f65, roughness: 0.96 });
    const soilMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#3e2b18", { seed: 3202 }), roughness: 0.96 });
    const flagMat = new THREE.MeshStandardMaterial({ color: 0xada698, roughness: 0.86 });
    const roofMat = new THREE.MeshStandardMaterial({ map: H.makeShingleTexture("#805836", { seed: 3203, rows: 9, cols: 8 }), roughness: 0.86 });
    const trimMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#5c3b20", { seed: 3204 }), roughness: 0.88 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xc2a26c, roughness: 0.92 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.44, metalness: 0.76 });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x3a7228, roughness: 0.86 });

    // Authentic white-cream striated split-birch bark texture
    const birchTex = H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#e8e2d5";
      ctx.fillRect(0, 0, w, h);
      const br = H.mulberry32(3205);
      for (let i = 0; i < 120; i++) {
        ctx.fillStyle = br() < 0.65 ? "rgba(52,44,38,0.68)" : "rgba(130,114,96,0.42)";
        ctx.fillRect(br() * w, br() * h, 14 + br() * 44, 1.8 + br() * 3.2);
      }
    }, 1, 2);
    const birchMat = new THREE.MeshStandardMaterial({ map: birchTex, roughness: 0.82 });

    // Front approach stepping stones
    addFlagstone(group, 0, GROUND_Y + 0.008, 0.98, 0.34, 0.22, 0.034, 0.1, flagMat);
    addFlagstone(group, -0.46, GROUND_Y + 0.008, 0.84, 0.24, 0.18, 0.032, -0.3, flagMat);
    addFlagstone(group, 0.48, GROUND_Y + 0.008, 0.82, 0.24, 0.18, 0.032, 0.35, flagMat);

    // Inner recessed mortar drum core
    const wallH = 0.68, coreR = 0.56;
    group.add(makeCyl(coreR, coreR + 0.03, wallH, 28, mortarMat, 0, GROUND_Y + wallH * 0.5, 0));

    // 5 staggered courses of instanced 3D warm cottage fieldstones (seed is 3rd arg!)
    const courses = 5, perCourse = 16;
    const rockProtos = [0, 1, 2, 3].map((k) => HP.createDisplacedRock(0.118, 2, 3220 + k * 13, 0.06, 0.12));
    const stoneTints = [0xa89f8e, 0x999080, 0xb8aa90, 0x868a74, 0x938d84, 0xbfb49c];
    const buckets = [[], [], [], []];
    const dum = new THREE.Object3D();
    for (let c = 0; c < courses; c++) {
      const cy = GROUND_Y + 0.068 + c * (wallH - 0.11) / (courses - 1);
      const stag = (c % 2) * (Math.PI / perCourse);
      for (let i = 0; i < perCourse; i++) {
        const a = (i / perCourse) * Math.PI * 2 + stag;
        const rr = coreR + 0.035 + (rng() - 0.5) * 0.022;
        dum.position.set(Math.cos(a) * rr, cy, Math.sin(a) * rr);
        dum.rotation.set((rng() - 0.5) * 0.16, -a + (rng() - 0.5) * 0.22, (rng() - 0.5) * 0.14);
        dum.scale.set(0.76 + rng() * 0.18, 0.66 + rng() * 0.18, 1.18 + rng() * 0.24);
        dum.updateMatrix();
        buckets[(c * perCourse + i) % 4].push({ m: dum.matrix.clone(), hex: stoneTints[Math.floor(rng() * stoneTints.length)] });
      }
    }
    const col = new THREE.Color();
    for (let b = 0; b < 4; b++) {
      const list = buckets[b];
      const inst = new THREE.InstancedMesh(rockProtos[b], new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.90 }), list.length);
      for (let i = 0; i < list.length; i++) {
        inst.setMatrixAt(i, list[i].m);
        col.setHex(list[i].hex);
        inst.setColorAt(i, col);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      group.add(inst);
    }

    // Top ring of 14 beveled flat flagstone coping wedges
    const rimY = GROUND_Y + wallH + 0.038;
    const wedgeGeo = raw(() => HP.createBeveledBox(0.28, 0.068, 0.28, 0.014, 1));
    const wedgeInst = new THREE.InstancedMesh(wedgeGeo, instMat(flagMat), 14);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      dum.position.set(Math.cos(a) * (coreR + 0.025), rimY, Math.sin(a) * (coreR + 0.025));
      dum.rotation.set(0, -a, 0);
      dum.scale.set(0.95, 1.0, 1.05);
      dum.updateMatrix();
      wedgeInst.setMatrixAt(i, dum.matrix);
    }
    wedgeInst.instanceMatrix.needsUpdate = true;
    group.add(wedgeInst);

    // Rich domed soil bed filling well rim
    const soil = new THREE.Mesh(raw(() => new THREE.SphereGeometry(coreR - 0.02, 22, 12)), soilMat);
    soil.scale.y = 0.22;
    soil.position.y = rimY + 0.01;
    group.add(soil);

    // Blooming pastel pink, yellow & cream flowers overflowing directly from the soil-filled rim
    const blooms = [];
    const leaves = [];
    const pastelPal = [0xf7a2b8, 0xfce068, 0xfcf7eb, 0xf27ea0, 0xf9cc48];
    for (let i = 0; i < 38; i++) {
      const a = rng() * Math.PI * 2;
      const rad = 0.14 + Math.sqrt(rng()) * (coreR + 0.08);
      const lift = (1 - Math.min(1, rad / (coreR + 0.14))) * 0.14;
      blooms.push({
        x: Math.cos(a) * rad,
        y: rimY + 0.08 + lift + rng() * 0.09,
        z: Math.sin(a) * rad,
        r: 0.058 + rng() * 0.024,
        pColor: pastelPal[i % pastelPal.length],
        cColor: 0xf0b220,
        tiltX: Math.sin(a) * (rad / coreR) * 0.55,
        tiltZ: -Math.cos(a) * (rad / coreR) * 0.55,
        yaw: rng() * Math.PI * 2,
        petals: 8
      });
      leaves.push({
        x: Math.cos(a) * rad * 0.94,
        y: rimY + 0.05 + lift,
        z: Math.sin(a) * rad * 0.94,
        rx: 0.85 + rng() * 0.45,
        ry: a,
        rz: 0,
        s: 1.05 + rng() * 0.42,
        shade: 0.78 + rng() * 0.35
      });
    }
    for (let t = 0; t < 8; t++) {
      const a = (t / 8) * Math.PI * 2 + 0.38;
      if (Math.abs(Math.sin(a)) < 0.22) continue;
      makeTrailingIvy(group, new THREE.Vector3(Math.cos(a) * (coreR + 0.12), rimY + 0.03, Math.sin(a) * (coreR + 0.12)), a, 0.14, 0.42 + rng() * 0.16, leaves, stemMat, 3260 + t * 9);
    }

    // Twin rustic split-birch roof posts & angled birch braces
    const postH = 1.06;
    const eaveY = rimY + postH;
    for (const sx of [-1, 1]) {
      const px = sx * (coreR - 0.01);
      group.add(makeCyl(0.058, 0.068, postH + 0.08, 16, birchMat, px, rimY + postH * 0.5, 0));
      const brace = makeCyl(0.028, 0.030, 0.36, 10, birchMat, px - sx * 0.13, eaveY - 0.14, 0);
      brace.rotation.z = sx * 0.78;
      group.add(brace);
      group.add(makeBox(0.06, 0.12, 0.06, ironMat, px - sx * 0.055, rimY + 0.62, 0));
    }

    // Helical rope roller windlass, iron hand crank & coiled hemp rope
    const rollerY = rimY + 0.62;
    const roller = makeCyl(0.044, 0.044, coreR * 1.98, 16, trimMat, 0, rollerY, 0);
    roller.rotation.z = Math.PI * 0.5;
    group.add(roller);
    const coilPts = [];
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      const ang = t * Math.PI * 14;
      const x = THREE.MathUtils.lerp(-0.22, 0.22, t);
      coilPts.push(new THREE.Vector3(x, rollerY + Math.cos(ang) * 0.054, Math.sin(ang) * 0.054));
    }
    group.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coilPts), 64, 0.013, 6, false)), ropeMat));
    // Crank handle on right post
    const crankC = new THREE.CatmullRomCurve3([
      new THREE.Vector3(coreR + 0.04, rollerY, 0),
      new THREE.Vector3(coreR + 0.16, rollerY, 0),
      new THREE.Vector3(coreR + 0.16, rollerY - 0.16, 0.10),
      new THREE.Vector3(coreR + 0.30, rollerY - 0.16, 0.10)
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(crankC, 16, 0.012, 7, false), ironMat));
    group.add(makeCyl(0.020, 0.020, 0.12, 10, birchMat, coreR + 0.25, rollerY - 0.16, 0.10).rotateZ(Math.PI * 0.5));

    // Hanging swaying flower-pot oak bucket suspended from roller
    const buckPiv = new THREE.Group();
    buckPiv.position.set(0, rollerY - 0.05, 0);
    group.add(buckPiv);
    idleParts.push({ mesh: buckPiv, axis: "z", base: 0, freq: 1.5, amp: 0.06, phase: 0.6 });
    buckPiv.add(new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.011, 0.011, 0.22, 6)), ropeMat).translateY(-0.11));
    const bail = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.115, 0.008, 6, 18, Math.PI)), ironMat);
    bail.position.y = -0.27;
    buckPiv.add(bail);
    const bucket = makeOakBarrel(0.125, 0.098, 0.19, true, "#875933", ironMat, 3280);
    bucket.position.y = -0.45;
    buckPiv.add(bucket);
    const buckBlooms = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const rr = i === 0 ? 0 : 0.072;
      buckBlooms.push({ x: Math.cos(a) * rr, y: -0.24 + (i === 0 ? 0.04 : 0), z: Math.sin(a) * rr, r: 0.042, pColor: pastelPal[i % pastelPal.length], cColor: 0xf4be22, yaw: a, petals: 7 });
    }
    buckPiv.add(makeBloomPatch(buckBlooms));

    // Overhanging 3D shingled cedar gable canopy rotated so gable peaks face X (above the twin posts)
    const roof = H.createGableRoof(1.22, 1.32, 0.58, 0.18, roofMat, trimMat);
    roof.position.set(0, eaveY + 0.02, 0);
    roof.rotation.y = Math.PI * 0.5;
    group.add(roof);
    // Solid cedar tie beams under roof eaves
    for (const sz of [-0.52, 0.52]) {
      group.add(makeBox(1.32, 0.075, 0.075, trimMat, 0, eaveY, sz));
    }

    group.add(makeBloomPatch(blooms));
    addInstancedLeaves(group, leaves, 0x3b7829, 0.105, 0.060);
    addGrassTufts(group, 64, 0.72, 1.32, GROUND_Y, 3295, 0x4c822f);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 13. CAMPFIRE (14 Granite Boulders, 7 Tepee Logs, Flames & Curved Benches)
  // =========================================================================
  function buildCampfire() {
    const group = new THREE.Group();
    const idleParts = [];
    const rng = H.mulberry32(3301);

    group.add(H.createTerrainPad(1.88, 1.78, { topY: GROUND_Y, skirtY: -0.09, bevel: 0.25, roundness: 0.78 }));
    const dirtMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#5a4733", { seed: 3302 }), roughness: 0.96 });
    const ashMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#282422", { seed: 3303 }), roughness: 0.98 });
    const barkMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#4c331f", { horizontal: false, boards: 10, seed: 3304 }), roughness: 0.92 });
    const splitWoodMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#c4935a", { horizontal: true, boards: 4, seed: 3305 }), roughness: 0.78 });
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x4b772e, roughness: 0.92 });

    // Pine-needle dirt clearing & dark charred ash firebed dome
    group.add(makeCyl(1.42, 1.48, 0.022, 34, dirtMat, 0, GROUND_Y + 0.011, 0));
    const ashBed = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.56, 24, 12)), ashMat);
    ashBed.scale.y = 0.24;
    ashBed.position.y = GROUND_Y + 0.02;
    group.add(ashBed);

    // Irregular mossy ring of 14 sculpted 3D granite hearth boulders
    const gTints = [0x7c7b77, 0x6a6b69, 0x8e8a80, 0x61635f, 0x847e74];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + (rng() - 0.5) * 0.14;
      const rad = 0.57 + (rng() - 0.5) * 0.055;
      const bRad = 0.135 + rng() * 0.045;
      const geo = HP.createDisplacedRock(bRad, 3, 3310 + i * 11, 0.05, 0.13);
      const bMat = new THREE.MeshStandardMaterial({ color: gTints[i % gTints.length], roughness: 0.88 });
      const boulder = new THREE.Mesh(geo, bMat);
      boulder.scale.set(1.15 + rng() * 0.28, 0.72 + rng() * 0.25, 0.92 + rng() * 0.24);
      boulder.position.set(Math.cos(a) * rad, GROUND_Y + bRad * 0.44, Math.sin(a) * rad);
      boulder.rotation.set((rng() - 0.5) * 0.3, a + rng() * 0.8, (rng() - 0.5) * 0.3);
      group.add(boulder);
      if (i % 3 === 0) {
        const moss = new THREE.Mesh(raw(() => new THREE.SphereGeometry(bRad * 0.62, 10, 7)), mossMat);
        moss.scale.set(1.1, 0.32, 0.85);
        moss.position.set(Math.cos(a) * (rad + 0.04), GROUND_Y + bRad * 0.96, Math.sin(a) * (rad + 0.04));
        group.add(moss);
      }
    }

    // Scattered small hearth gravel pebbles tucking boulders into turf
    const hPebGeo = raw(() => HP.createDisplacedRock(0.048, 2, 3388, 0.04, 0.09));
    const hPebMat = new THREE.MeshStandardMaterial({ color: 0x7b7870, roughness: 0.90 });
    const hPebInst = new THREE.InstancedMesh(hPebGeo, hPebMat, 28);
    const pDum = new THREE.Object3D();
    const pCol = new THREE.Color();
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2 + (rng() - 0.5) * 0.25;
      const rr = 0.72 + rng() * 0.28;
      pDum.position.set(Math.cos(a) * rr, GROUND_Y + 0.018, Math.sin(a) * rr);
      pDum.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      pDum.scale.set(0.8 + rng() * 0.65, 0.42 + rng() * 0.28, 0.75 + rng() * 0.55);
      pDum.updateMatrix();
      hPebInst.setMatrixAt(i, pDum.matrix);
      pCol.setHex(gTints[i % gTints.length]);
      hPebInst.setColorAt(i, pCol);
    }
    hPebInst.instanceMatrix.needsUpdate = true;
    if (hPebInst.instanceColor) hPebInst.instanceColor.needsUpdate = true;
    group.add(hPebInst);

    // Glowing fiery molten crimson-orange ember coals
    const coalGeo = raw(() => new THREE.DodecahedronGeometry(0.052, 1));
    const coalMat = new THREE.MeshStandardMaterial({
      color: 0xff5a12,
      emissive: 0xff3606,
      emissiveIntensity: 1.55,
      roughness: 0.42
    });
    const coalInst = new THREE.InstancedMesh(coalGeo, coalMat, 36);
    const dum = new THREE.Object3D();
    const col = new THREE.Color();
    const eCols = [0xff2c04, 0xff5e10, 0xff981a, 0x3b1a10];
    for (let i = 0; i < 36; i++) {
      const a = rng() * Math.PI * 2;
      const rr = Math.sqrt(rng()) * 0.40;
      dum.position.set(Math.cos(a) * rr, GROUND_Y + 0.115 + (1 - rr / 0.42) * 0.06, Math.sin(a) * rr);
      dum.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      dum.scale.set(0.75 + rng() * 0.7, 0.48 + rng() * 0.35, 0.75 + rng() * 0.7);
      dum.updateMatrix();
      coalInst.setMatrixAt(i, dum.matrix);
      col.setHex(eCols[i % eCols.length]);
      coalInst.setColorAt(i, col);
    }
    coalInst.instanceMatrix.needsUpdate = true;
    if (coalInst.instanceColor) coalInst.instanceColor.needsUpdate = true;
    group.add(coalInst);

    // 7 notched split oak firewood logs stacked in a crisp rustic tepee pyramid
    const charMat = new THREE.MeshStandardMaterial({ color: 0x221915, emissive: 0x781c04, emissiveIntensity: 0.45, roughness: 0.94 });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.15;
      const logLen = 0.72 + (i % 2) * 0.08;
      const lg = new THREE.Group();
      const baseR = 0.34;
      lg.position.set(Math.cos(a) * baseR, GROUND_Y + 0.12, Math.sin(a) * baseR);
      lg.rotation.order = "YXZ";
      lg.rotation.y = -a + Math.PI * 0.5;
      lg.rotation.x = -0.56 + (i % 3 - 1) * 0.04;
      // Split half-log rounded bark outside + flat pale split face inside
      const halfBark = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.056, 0.068, logLen, 12, 2, false, 0, Math.PI)), barkMat);
      halfBark.position.y = logLen * 0.48;
      halfBark.rotation.y = Math.PI;
      const splitFace = new THREE.Mesh(raw(() => new THREE.PlaneGeometry(0.122, logLen)), splitWoodMat);
      splitFace.position.y = logLen * 0.48;
      // Glowing charred lower tip near coals
      const endChar = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.058, 0.066, 0.22, 10)), charMat);
      endChar.position.y = 0.14;
      const topCap = new THREE.Mesh(raw(() => new THREE.CircleGeometry(0.055, 10, 0, Math.PI)), splitWoodMat);
      topCap.rotation.x = -Math.PI * 0.5;
      topCap.position.y = logLen * 0.98;
      lg.add(halfBark, splitFace, endChar, topCap);
      group.add(lg);
    }

    // Multi-layered translucent sculpted golden, tangerine & amber 3D curved flame tongues
    function makeFlameTongueGeo(rad, height, swayX, swayZ, seed) {
      const rSeg = 14, hSeg = 14;
      const pos = [];
      const idx = [];
      for (let j = 0; j <= hSeg; j++) {
        const t = j / hSeg;
        const env = Math.sin(Math.pow(t, 0.55) * Math.PI) * (1 - t * 0.32);
        const cx = Math.sin(t * Math.PI * 1.45 + seed) * swayX * t;
        const cz = Math.cos(t * Math.PI * 1.25 + seed) * swayZ * t;
        const cy = t * height;
        for (let i = 0; i <= rSeg; i++) {
          const a = (i / rSeg) * Math.PI * 2;
          const flat = 0.72 + 0.28 * Math.cos(a * 2 + seed);
          pos.push(cx + Math.cos(a) * rad * env * flat, cy, cz + Math.sin(a) * rad * env * 0.65);
        }
      }
      const stride = rSeg + 1;
      for (let j = 0; j < hSeg; j++) {
        for (let i = 0; i < rSeg; i++) {
          const a = j * stride + i, b = a + 1, c = a + stride + 1, d = a + stride;
          idx.push(a, c, b, a, d, c);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      setTypedIndex(g, new Uint16Array(idx));
      g.computeVertexNormals();
      return g;
    }

    const flameSpecs = [
      { x: 0, z: 0, r: 0.19, h: 0.84, hex: 0xff6212, em: 0xff4c08, op: 0.70, sx: 0.08, sz: 0.05 },
      { x: -0.10, z: 0.08, r: 0.14, h: 0.66, hex: 0xff7b14, em: 0xff6208, op: 0.72, sx: -0.09, sz: 0.06 },
      { x: 0.11, z: 0.05, r: 0.135, h: 0.62, hex: 0xff5a10, em: 0xff4506, op: 0.72, sx: 0.09, sz: -0.05 },
      { x: -0.06, z: -0.11, r: 0.13, h: 0.68, hex: 0xff8418, em: 0xff6a0c, op: 0.72, sx: -0.07, sz: -0.07 },
      { x: 0.08, z: -0.09, r: 0.125, h: 0.58, hex: 0xff6e14, em: 0xff5208, op: 0.72, sx: 0.07, sz: 0.07 },
      { x: 0, z: 0.02, r: 0.13, h: 0.64, hex: 0xffb824, em: 0xff9e12, op: 0.82, sx: -0.05, sz: 0.04 },
      { x: -0.05, z: 0.04, r: 0.095, h: 0.48, hex: 0xffcb34, em: 0xffb218, op: 0.84, sx: 0.06, sz: -0.04 },
      { x: 0.05, z: -0.03, r: 0.095, h: 0.46, hex: 0xffc62e, em: 0xffab16, op: 0.84, sx: -0.05, sz: 0.05 },
      { x: 0, z: 0, r: 0.082, h: 0.39, hex: 0xfff4b0, em: 0xffe466, op: 0.92, sx: 0.03, sz: 0.02 }
    ];
    flameSpecs.forEach((fs, idx) => {
      const fMat = new THREE.MeshStandardMaterial({
        color: fs.hex,
        emissive: fs.em,
        emissiveIntensity: 1.55,
        roughness: 0.18,
        transparent: true,
        opacity: fs.op,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      fMat.userData.noCastShadow = true;
      const fm = new THREE.Mesh(makeFlameTongueGeo(fs.r, fs.h, fs.sx, fs.sz, idx * 1.4), fMat);
      fm.position.set(fs.x, GROUND_Y + 0.14, fs.z);
      fm.userData.noCastShadow = true;
      group.add(fm);
      idleParts.push({ mesh: fm, axis: idx % 2 === 0 ? "z" : "x", base: 0, freq: 5.4 + idx * 0.55, amp: 0.095, phase: idx * 0.9 });
    });

    // Floating tiny glowing amber spark embers drifting tightly overhead
    const sparkPivot = new THREE.Group();
    sparkPivot.position.set(0, GROUND_Y + 0.98, 0);
    const sparkGeo = raw(() => new THREE.SphereGeometry(0.014, 6, 5));
    const sparkMat = new THREE.MeshStandardMaterial({ color: 0xffe680, emissive: 0xff9818, emissiveIntensity: 2.0 });
    sparkMat.userData.noCastShadow = true;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const sm = new THREE.Mesh(sparkGeo, sparkMat);
      sm.position.set(Math.cos(a) * (0.08 + rng() * 0.14), rng() * 0.42, Math.sin(a) * (0.08 + rng() * 0.14));
      sm.userData.noCastShadow = true;
      sparkPivot.add(sm);
    }
    group.add(sparkPivot);
    idleParts.push({ mesh: sparkPivot, axis: "y", base: 0, spin: 0.85 });

    // Two rustic curved split-log seating benches curving gracefully around hearth
    function addCurvedLogBench(centerAng, arcSpan, radius) {
      const segs = 16;
      const arcPts = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs - 0.5;
        const a = centerAng + t * arcSpan;
        arcPts.push(new THREE.Vector3(Math.cos(a) * radius, GROUND_Y + 0.36, Math.sin(a) * radius));
      }
      // Build custom half-cylinder curved seat slab (flat smooth split top, rounded bark bottom)
      const profN = 10;
      const positions = [], uvs = [], indices = [];
      for (let j = 0; j <= segs; j++) {
        const t = j / segs;
        const a = centerAng + (t - 0.5) * arcSpan;
        const cx = Math.cos(a) * radius, cz = Math.sin(a) * radius;
        const rx = Math.cos(a), rz = Math.sin(a);
        for (let k = 0; k <= profN; k++) {
          const v = k / profN;
          let ox, oy;
          if (v <= 0.65) {
            const pa = (v / 0.65) * Math.PI; // bottom rounded bark arc
            ox = Math.cos(pa) * 0.17;
            oy = -Math.sin(pa) * 0.145;
          } else {
            const ft = (v - 0.65) / 0.35; // flat seating top
            ox = THREE.MathUtils.lerp(-0.17, 0.17, ft);
            oy = 0.0;
          }
          positions.push(cx + rx * ox, GROUND_Y + 0.37 + oy, cz + rz * ox);
          uvs.push(t * 2.5, v);
        }
      }
      const stride = profN + 1;
      for (let j = 0; j < segs; j++) {
        for (let k = 0; k < profN; k++) {
          const p0 = j * stride + k, p1 = p0 + 1, p2 = p0 + stride + 1, p3 = p0 + stride;
          indices.push(p0, p1, p2, p0, p2, p3);
        }
      }
      const bGeo = new THREE.BufferGeometry();
      bGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      bGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      setTypedIndex(bGeo, new Uint16Array(indices));
      bGeo.computeVertexNormals();
      group.add(new THREE.Mesh(bGeo, barkMat));

      // Flat warm honey split-wood plank strip inlay sitting atop curved seat
      const topArc = new THREE.Shape();
      const rIn = radius - 0.16, rOut = radius + 0.16;
      const aStart = centerAng - arcSpan * 0.5, aEnd = centerAng + arcSpan * 0.5;
      topArc.absarc(0, 0, rOut, aStart, aEnd, false);
      topArc.absarc(0, 0, rIn, aEnd, aStart, true);
      topArc.closePath();
      const topGeo = raw(() => {
        const g = new THREE.ExtrudeGeometry(topArc, { depth: 0.024, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 1, curveSegments: 16 });
        g.rotateX(Math.PI * 0.5);
        return g;
      });
      const topMesh = new THREE.Mesh(topGeo, splitWoodMat);
      topMesh.position.y = GROUND_Y + 0.388;
      group.add(topMesh);

      // Twin chunky notched bark saddle support stumps
      for (const sOff of [-0.34, 0.34]) {
        const sa = centerAng + sOff * arcSpan;
        const stump = makeCyl(0.125, 0.142, 0.31, 14, barkMat, Math.cos(sa) * radius, GROUND_Y + 0.155, Math.sin(sa) * radius);
        group.add(stump);
      }
    }

    addCurvedLogBench(-Math.PI * 0.72, 1.18, 1.24);
    addCurvedLogBench(-Math.PI * 0.24, 1.18, 1.24);

    addGrassTufts(group, 74, 1.38, 1.72, GROUND_Y, 3392, 0x457429);
    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 14. OUTDOOR FIREPLACE (Stacked-Fieldstone Patio Hearth & Chimney Tower)
  // =========================================================================
  function buildOutdoorFireplace() {
    const group = new THREE.Group();
    const idleParts = [];
    const rng = H.mulberry32(3401);

    group.add(H.createTerrainPad(1.78, 1.54, { topY: GROUND_Y, skirtY: -0.10, bevel: 0.24, roundness: 0.28 }));
    const patioMat = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#b4ada0", { seed: 3402, rows: 5, cols: 6, mortar: "#888276" }), roughness: 0.86 });
    const stoneWall = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#8f887c", { seed: 3403, rows: 9, cols: 6, mortar: "#6a645a" }), roughness: 0.90 });
    const limestoneMat = new THREE.MeshStandardMaterial({ color: 0xcbc4b4, roughness: 0.78 });
    const slateMat = new THREE.MeshStandardMaterial({ color: 0x4e5256, roughness: 0.74 });
    const sootBrick = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#302824", { seed: 3404, rows: 8, cols: 6, mortar: "#1e1917" }), roughness: 0.96 });
    const barkMat = new THREE.MeshStandardMaterial({ color: 0x563922, roughness: 0.92 });
    const cutEndTex = H.makeCanvasTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = "#d4a66a";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(116,74,32,0.45)";
      ctx.lineWidth = 2;
      for (let r = 8; r < 58; r += 8) {
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.5, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = "#4d321c";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.5, 60, 0, Math.PI * 2);
      ctx.stroke();
    });
    const cutEndMat = new THREE.MeshStandardMaterial({ map: cutEndTex, roughness: 0.84 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x242629, roughness: 0.42, metalness: 0.78 });

    // Flagstone terrace deck
    group.add(makeBox(3.04, 0.06, 2.52, patioMat, 0, GROUND_Y + 0.03, 0.04));
    const fy = GROUND_Y + 0.06;

    // Helper: extruded wall block with semicircular arched opening
    function makeArchedFacade(w, h, d, archW, archStraightH, mat) {
      const sh = new THREE.Shape();
      sh.moveTo(-w * 0.5, 0);
      sh.lineTo(w * 0.5, 0);
      sh.lineTo(w * 0.5, h);
      sh.lineTo(-w * 0.5, h);
      sh.closePath();
      const hole = new THREE.Path();
      const ar = archW * 0.5;
      hole.moveTo(-ar, 0);
      hole.lineTo(-ar, archStraightH);
      hole.absarc(0, archStraightH, ar, Math.PI, 0, true);
      hole.lineTo(ar, 0);
      hole.closePath();
      sh.holes.push(hole);
      const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.010, bevelSegments: 2, curveSegments: 22 });
      g.translate(0, 0, -d * 0.5);
      return new THREE.Mesh(g, mat);
    }

    // Lower base masonry pedestal with arched firewood storage cubby
    const baseH = 0.62, baseW = 1.92, baseD = 1.06;
    const baseBack = makeBox(baseW, baseH, baseD - 0.44, stoneWall, 0, fy + baseH * 0.5, -0.32);
    const baseFront = makeArchedFacade(baseW, baseH, 0.44, 0.94, 0.16, stoneWall);
    baseFront.position.set(0, fy, 0.12);
    const cubbyDark = makeBox(0.96, baseH - 0.05, 0.04, new THREE.MeshStandardMaterial({ color: 0x1e1814, roughness: 0.98 }), 0, fy + (baseH - 0.05) * 0.5, -0.09);
    group.add(baseBack, baseFront, cubbyDark);

    // Arched lower firewood storage cubby stacked full of round oak log ends
    const logRows = [
      { y: 0.08, xs: [-0.36, -0.22, -0.07, 0.07, 0.22, 0.36] },
      { y: 0.20, xs: [-0.30, -0.15, 0.0, 0.15, 0.30] },
      { y: 0.32, xs: [-0.24, -0.08, 0.08, 0.24] },
      { y: 0.44, xs: [-0.14, 0.02, 0.16] }
    ];
    for (const row of logRows) {
      for (const lx of row.xs) {
        const lr = 0.062 + (rng() - 0.5) * 0.014;
        const logLen = 0.42 + (rng() - 0.5) * 0.04;
        const mLog = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(lr, lr, logLen, 10)), [barkMat, cutEndMat, cutEndMat]);
        mLog.rotation.x = Math.PI * 0.5;
        mLog.position.set(lx, fy + row.y, 0.13 + (rng() - 0.5) * 0.03);
        group.add(mLog);
      }
    }

    // Protruding carved beveled limestone hearth apron shelf
    const hearthY = fy + baseH + 0.055;
    group.add(makeBox(baseW + 0.24, 0.11, baseD + 0.44, limestoneMat, 0, hearthY, 0.10));

    // Main firebox masonry body with recessed blackened brick arched firebox
    const boxY = hearthY + 0.055;
    const boxH = 0.96, boxW = 1.78, boxD = 0.98;
    group.add(makeBox(boxW, boxH, boxD - 0.52, stoneWall, 0, boxY + boxH * 0.5, -0.34));
    group.add(makeBox(1.04, boxH - 0.08, 0.06, sootBrick, 0, boxY + (boxH - 0.08) * 0.5, -0.08));
    for (const sx of [-1, 1]) {
      group.add(makeBox(0.06, boxH - 0.12, 0.52, sootBrick, sx * 0.50, boxY + (boxH - 0.12) * 0.5, 0.12));
    }
    group.add(makeBox(1.02, 0.04, 0.52, sootBrick, 0, boxY + 0.02, 0.12));
    const boxFront = makeArchedFacade(boxW, boxH, 0.48, 0.98, 0.32, stoneWall);
    boxFront.position.set(0, boxY, 0.14);
    group.add(boxFront);

    // Radiating dressed wedge voussoir arch surround stones around firebox arch
    for (let i = 0; i < 9; i++) {
      const a = Math.PI - (i / 8) * Math.PI;
      const vx = Math.cos(a) * 0.54;
      const vy = boxY + 0.32 + Math.sin(a) * 0.54;
      const vs = new THREE.Mesh(raw(() => HP.createBeveledBox(0.12, 0.15, 0.10, 0.012, 1)), i === 4 ? limestoneMat : slateMat);
      vs.position.set(vx, vy, 0.36);
      vs.rotation.z = a - Math.PI * 0.5;
      if (i === 4) vs.scale.set(1.18, 1.24, 1.15);
      group.add(vs);
    }

    // Wrought-iron hearth grate, stacked glowing firewood logs & translucent amber flames
    for (let i = 0; i < 5; i++) {
      const gx = -0.32 + i * 0.16;
      group.add(new THREE.Mesh(raw(() => new THREE.BoxGeometry(0.022, 0.022, 0.32)), ironMat).translateX(gx).translateY(boxY + 0.08).translateZ(0.14));
    }
    const glowCoal = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.32, 16, 10)), new THREE.MeshStandardMaterial({ color: 0xff4e0c, emissive: 0xff3204, emissiveIntensity: 1.5, roughness: 0.45 }));
    glowCoal.scale.set(1.12, 0.28, 0.72);
    glowCoal.position.set(0, boxY + 0.09, 0.14);
    group.add(glowCoal);
    for (let i = 0; i < 5; i++) {
      const l = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.052, 0.058, 0.58, 10)), barkMat);
      l.rotation.set(0.12 * (i - 2), 0.25 * (i % 2 ? 1 : -1), Math.PI * 0.5 + (i - 2) * 0.09);
      l.position.set((i - 2) * 0.06, boxY + 0.16 + (i >= 3 ? 0.08 : 0), 0.14 + (i % 2) * 0.05);
      group.add(l);
    }
    for (let i = 0; i < 5; i++) {
      const fh = 0.36 + (i === 2 ? 0.14 : (i % 2) * 0.08);
      const fm = new THREE.Mesh(
        raw(() => new THREE.ConeGeometry(0.075, fh, 10)),
        new THREE.MeshStandardMaterial({
          color: i === 2 ? 0xffe474 : 0xff7e18,
          emissive: i === 2 ? 0xffb824 : 0xff4e08,
          emissiveIntensity: 1.65,
          transparent: true,
          opacity: 0.80,
          depthWrite: false
        })
      );
      fm.position.set((i - 2) * 0.11, boxY + 0.24 + fh * 0.42, 0.14);
      fm.userData.noCastShadow = true;
      group.add(fm);
      idleParts.push({ mesh: fm, axis: "z", base: (i - 2) * 0.08, freq: 5.8 + i * 0.7, amp: 0.11, phase: i * 1.1 });
    }

    // Wide protruding chunky carved limestone mantel shelf & twin corbels
    const mantelY = boxY + boxH + 0.065;
    group.add(makeBox(boxW + 0.36, 0.13, boxD + 0.34, limestoneMat, 0, mantelY, 0.04));
    for (const sx of [-0.66, 0.66]) {
      group.add(makeBox(0.16, 0.18, 0.22, limestoneMat, sx, mantelY - 0.14, 0.39));
    }

    // Twin glowing glass bronze pillar lanterns crowning the limestone mantel
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x3b3128, roughness: 0.38, metalness: 0.76 });
    for (const sx of [-0.74, 0.74]) {
      const lan = makeRusticLantern(0.95, bronzeMat, 0xffe69c, 0xffa62c);
      lan.position.set(sx, mantelY + 0.065, 0.28);
      group.add(lan);
    }

    // Tapering stepped masonry chimney breast & tall flue tower
    const chY = mantelY + 0.065;
    // Extruded stepped tapered 4-sided stone chimney pyramid shaft
    const tapGeo = raw(() => {
      const g = new THREE.CylinderGeometry(0.52, 1.0, 0.68, 4);
      g.rotateY(Math.PI * 0.25);
      g.scale(1.18, 1, 0.68);
      return g;
    });
    const breast = new THREE.Mesh(tapGeo, stoneWall);
    breast.position.set(0, chY + 0.34, -0.06);
    group.add(breast);
    group.add(makeBox(0.98, 0.065, 0.64, limestoneMat, 0, chY + 0.68, -0.06));
    group.add(makeBox(0.86, 0.68, 0.56, stoneWall, 0, chY + 1.04, -0.06));

    // Instanced protruding 3D fieldstone corner quoins for tactile masonry silhouette
    const quoinGeo = raw(() => HP.createBeveledBox(0.19, 0.105, 0.16, 0.016, 1));
    const quoinMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.90 });
    const qMats = [];
    for (let r = 0; r < 14; r++) {
      const qy = fy + 0.08 + r * 0.115;
      const hw = qy < hearthY ? baseW * 0.5 : boxW * 0.5;
      const alt = (r % 2) * 0.05;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          qMats.push({
            x: sx * (hw - 0.03),
            y: qy,
            z: sz * 0.44 - (sz > 0 ? 0.07 : 0.14),
            sx: 1.0 + alt * 4,
            shade: 0.48 + rng() * 0.24
          });
        }
      }
    }
    const qInst = new THREE.InstancedMesh(quoinGeo, quoinMat, qMats.length);
    const dum = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < qMats.length; i++) {
      const q = qMats[i];
      dum.position.set(q.x, q.y, q.z);
      dum.scale.set(q.sx, 0.92, 1.05);
      dum.updateMatrix();
      qInst.setMatrixAt(i, dum.matrix);
      col.setRGB(q.shade * 1.04, q.shade * 1.0, q.shade * 0.93);
      qInst.setColorAt(i, col);
    }
    qInst.instanceMatrix.needsUpdate = true;
    if (qInst.instanceColor) qInst.instanceColor.needsUpdate = true;
    group.add(qInst);

    // Stepped slate chimney rain cap perched on 4 corner piers
    const capBaseY = chY + 1.38;
    group.add(makeBox(1.04, 0.075, 0.72, limestoneMat, 0, capBaseY + 0.037, -0.06));
    for (const sx of [-0.36, 0.36]) {
      for (const sz of [-0.22, 0.22]) {
        group.add(makeBox(0.11, 0.22, 0.11, slateMat, sx, capBaseY + 0.18, -0.06 + sz));
      }
    }
    group.add(makeBox(1.16, 0.065, 0.84, slateMat, 0, capBaseY + 0.31, -0.06));
    group.add(makeBox(0.92, 0.055, 0.62, slateMat, 0, capBaseY + 0.37, -0.06));

    // Tiny mantel ivy drape accent
    const mLeaves = [];
    makeTrailingIvy(group, new THREE.Vector3(-0.34, mantelY + 0.06, 0.38), Math.PI * 0.55, 0.12, 0.24, mLeaves, new THREE.MeshStandardMaterial({ color: 0x366a26, roughness: 0.86 }), 3470);
    makeTrailingIvy(group, new THREE.Vector3(0.32, mantelY + 0.06, 0.38), Math.PI * 0.45, 0.12, 0.22, mLeaves, new THREE.MeshStandardMaterial({ color: 0x366a26, roughness: 0.86 }), 3479);
    addInstancedLeaves(group, mLeaves, 0x3b782a, 0.088, 0.052);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 15. GARDEN PATH LIGHTS (4 Weathered-Bronze Pagoda Bollard Lanterns)
  // =========================================================================
  function buildGardenPathLights() {
    const group = new THREE.Group();
    const rng = H.mulberry32(3501);

    group.add(H.createTerrainPad(1.88, 1.18, { topY: GROUND_Y, skirtY: -0.09, bevel: 0.24, roundness: 0.62 }));
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x3d3126, roughness: 0.36, metalness: 0.78 });
    const copperMat = new THREE.MeshStandardMaterial({ color: 0x7a5438, roughness: 0.32, metalness: 0.82 });
    const patinaTrim = new THREE.MeshStandardMaterial({ color: 0x4f7868, roughness: 0.52, metalness: 0.56 });
    const stepMat = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#aea798", { seed: 3502, rows: 3, cols: 3 }), roughness: 0.86 });
    const mulchMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#4b3928", { seed: 3503 }), roughness: 0.96 });

    // Curved stepping-stone pathway
    const stepPts = [
      [-1.32, 0.28], [-0.68, 0.38], [0.0, 0.24], [0.68, 0.06], [1.32, 0.18]
    ];
    stepPts.forEach(([sx, sz], i) => {
      addFlagstone(group, sx, GROUND_Y + 0.01, sz, 0.29, 0.21, 0.042, (i - 2) * 0.14, stepMat);
    });

    // Curved raised pebble border strip cradling the 4 lanterns
    const borderCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.42, GROUND_Y + 0.025, -0.22),
      new THREE.Vector3(-0.55, GROUND_Y + 0.025, -0.06),
      new THREE.Vector3(0.45, GROUND_Y + 0.025, -0.34),
      new THREE.Vector3(1.42, GROUND_Y + 0.025, -0.22)
    ]);
    const ribbon = new THREE.Mesh(new THREE.TubeGeometry(borderCurve, 32, 0.26, 10, false), mulchMat);
    ribbon.scale.y = 0.24;
    ribbon.position.y = GROUND_Y + 0.012;
    group.add(ribbon);

    // Instanced smooth mossy river pebbles along border
    const pebGeo = HP.createDisplacedRock(0.052, 2, 3510, 0.03, 0.08);
    const pebInst = new THREE.InstancedMesh(pebGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 }), 68);
    const dum = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < 68; i++) {
      const p = borderCurve.getPoint(rng());
      dum.position.set(p.x + (rng() - 0.5) * 0.44, GROUND_Y + 0.042, p.z + (rng() - 0.5) * 0.44);
      dum.scale.set(1.2 + rng() * 0.5, 0.46, 0.9 + rng() * 0.4);
      dum.rotation.y = rng() * Math.PI * 2;
      dum.updateMatrix();
      pebInst.setMatrixAt(i, dum.matrix);
      const v = 0.42 + rng() * 0.30;
      col.setRGB(v * 1.02, v, v * 0.95);
      pebInst.setColorAt(i, col);
    }
    pebInst.instanceMatrix.needsUpdate = true;
    if (pebInst.instanceColor) pebInst.instanceColor.needsUpdate = true;
    group.add(pebInst);

    function makePagodaBollard(h) {
      const g = new THREE.Group();
      // Flanged stepped staked base plinth
      g.add(makeCyl(0.092, 0.112, 0.05, 8, bronzeMat, 0, 0.025, 0));
      g.add(makeCyl(0.055, 0.078, 0.06, 8, bronzeMat, 0, 0.078, 0));
      // Slender fluted bronze post shaft
      const shaftH = h - 0.34;
      g.add(makeCyl(0.030, 0.036, shaftH, 16, bronzeMat, 0, 0.10 + shaftH * 0.5, 0));
      for (let f = 0; f < 6; f++) {
        const a = (f / 6) * Math.PI * 2;
        g.add(new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.0055, 0.006, shaftH, 5)), copperMat)
          .translateX(Math.cos(a) * 0.032).translateY(0.10 + shaftH * 0.5).translateZ(Math.sin(a) * 0.032));
      }
      const lanY = 0.10 + shaftH;
      // Stepped collar pan
      g.add(makeBox(0.21, 0.034, 0.21, bronzeMat, 0, lanY, 0));
      // Clearcoat frosted warm-amber glowing beveled glass globe
      const globe = new THREE.Mesh(
        new THREE.CylinderGeometry(0.078, 0.068, 0.19, 16),
        makeWarmGlowGlassMat(0xffe7a4, 0xffaa30, 1.38, 0.90)
      );
      globe.position.y = lanY + 0.11;
      g.add(globe);
      // Caged in 4 slim bronze mullions & mid horizontal craftsman fret bars
      for (let c = 0; c < 4; c++) {
        const a = (c / 4) * Math.PI * 2 + Math.PI * 0.25;
        g.add(new THREE.Mesh(raw(() => new THREE.BoxGeometry(0.014, 0.20, 0.014)), bronzeMat)
          .translateX(Math.cos(a) * 0.102).translateY(lanY + 0.115).translateZ(Math.sin(a) * 0.102));
      }
      const fret = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.104, 0.006, 5, 4)), bronzeMat);
      fret.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.25);
      fret.position.y = lanY + 0.115;
      g.add(fret);

      // Stepped 2-tier overhanging pyramidal pagoda copper cap roof
      const tier1 = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.115, 4), copperMat);
      tier1.rotation.y = Math.PI * 0.25;
      tier1.position.y = lanY + 0.255;
      g.add(tier1);
      g.add(makeBox(0.24, 0.026, 0.24, patinaTrim, 0, lanY + 0.295, 0));
      const tier2 = new THREE.Mesh(new THREE.ConeGeometry(0.195, 0.098, 4), copperMat);
      tier2.rotation.y = Math.PI * 0.25;
      tier2.position.y = lanY + 0.35;
      g.add(tier2);
      const bud = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), patinaTrim);
      bud.position.y = lanY + 0.41;
      g.add(bud);
      return g;
    }

    const lampFracs = [0.10, 0.36, 0.64, 0.90];
    const lampHs = [0.76, 0.86, 0.82, 0.72];
    lampFracs.forEach((f, i) => {
      const p = borderCurve.getPoint(f);
      const b = makePagodaBollard(lampHs[i]);
      b.position.set(p.x, GROUND_Y + 0.035, p.z);
      b.rotation.y = (i - 1.5) * 0.22;
      group.add(b);
    });

    // Dainty white/gold low accent blooms & hosta leaves along mossy border
    const leaves = [];
    const blooms = [];
    for (let i = 0; i < 16; i++) {
      const p = borderCurve.getPoint((i + 0.5) / 16);
      const ox = (rng() - 0.5) * 0.48, oz = (i % 2 === 0 ? -0.26 : 0.20) + (rng() - 0.5) * 0.1;
      for (let l = 0; l < 3; l++) {
        leaves.push({ x: p.x + ox, y: GROUND_Y + 0.08, z: p.z + oz, rx: 0.92, ry: rng() * Math.PI * 2, rz: 0, s: 1.15, shade: 0.78 + rng() * 0.35 });
      }
      if (i % 2 === 0) {
        blooms.push({ x: p.x + ox, y: GROUND_Y + 0.18, z: p.z + oz, r: 0.044, pColor: i % 4 === 0 ? 0xfcf8ee : 0xf7cf44, cColor: 0xe69f1a, yaw: rng() * 6, petals: 8 });
      }
    }
    group.add(makeBloomPatch(blooms));
    addInstancedLeaves(group, leaves, 0x3b762a, 0.12, 0.072);
    addGrassTufts(group, 62, 0.72, 1.48, GROUND_Y, 3585, 0x4c822f);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 16. DECORATIVE BARRELS (Full Oak Cask + 2 Overflowing Half-Barrel Planters)
  // =========================================================================
  function buildDecorBarrels() {
    const group = new THREE.Group();
    const rng = H.mulberry32(3601);

    group.add(H.createTerrainPad(1.52, 1.32, { topY: GROUND_Y, skirtY: -0.09, bevel: 0.24, roundness: 0.74 }));
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x25272b, roughness: 0.42, metalness: 0.78 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9963b, roughness: 0.32, metalness: 0.82 });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x376f26, roughness: 0.86 });
    const flagMat = new THREE.MeshStandardMaterial({ color: 0xa09a8d, roughness: 0.88 });

    // Inlaid rustic winery cobblestones
    addFlagstone(group, 0, GROUND_Y + 0.008, 0, 0.52, 0.44, 0.032, 0.15, flagMat);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addFlagstone(group, Math.cos(a) * 0.76, GROUND_Y + 0.006, Math.sin(a) * 0.62, 0.32, 0.25, 0.030, a + 0.3, flagMat);
    }

    const baseY = GROUND_Y + 0.032;
    // Full upright oak cask (rear center)
    const fullBarrel = makeOakBarrel(0.35, 0.29, 0.90, false, "#7d512d", ironMat, 3602);
    fullBarrel.position.set(0.0, baseY, -0.34);
    group.add(fullBarrel);

    // Vintage lantern & ceramic stoneware flower vase resting atop full cask
    const lantern = makeRusticLantern(0.92, brassMat, 0xffe498, 0xffa428);
    lantern.position.set(-0.11, baseY + 0.89, -0.28);
    group.add(lantern);

    const vasePts = [
      new THREE.Vector2(0.002, 0),
      new THREE.Vector2(0.066, 0),
      new THREE.Vector2(0.092, 0.085),
      new THREE.Vector2(0.056, 0.18),
      new THREE.Vector2(0.068, 0.235)
    ];
    const vaseMat = new THREE.MeshPhysicalMaterial({ color: 0xefe7d6, roughness: 0.20, clearcoat: 0.92 });
    const vase = new THREE.Mesh(HP.createSmoothLathe(vasePts, 28, 2), vaseMat);
    vase.position.set(0.11, baseY + 0.89, -0.40);
    group.add(vase);

    const blooms = [];
    const leaves = [];
    // Vase mini floral spray
    const vaseCols = [0x8b56c8, 0xf5be24, 0xf27294];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const rr = i === 0 ? 0 : 0.068;
      blooms.push({
        x: 0.11 + Math.cos(a) * rr,
        y: baseY + 1.18 + (i === 0 ? 0.08 : rng() * 0.05),
        z: -0.40 + Math.sin(a) * rr,
        r: 0.044, pColor: vaseCols[i % 3], cColor: 0xfff0a0, yaw: a, petals: 8
      });
    }

    // Two sawed half-barrel whiskey planters overflowing with crimson, marigold & violet blooms
    const planters = [
      { x: -0.42, z: 0.24, rMid: 0.34, rEnd: 0.28, h: 0.48, wood: "#885832", cols: [0xcf2232, 0xe84248, 0xf59f18, 0xfbc826], seed: 3620 },
      { x: 0.42, z: 0.28, rMid: 0.31, rEnd: 0.255, h: 0.44, wood: "#754b2a", cols: [0x8244c6, 0xa86be8, 0xf6bc24, 0xee6296], seed: 3640 }
    ];
    for (const pl of planters) {
      const hb = makeOakBarrel(pl.rMid, pl.rEnd, pl.h, true, pl.wood, ironMat, pl.seed);
      hb.position.set(pl.x, baseY, pl.z);
      group.add(hb);
      const topY = baseY + pl.h;
      const pr = H.mulberry32(pl.seed + 5);
      for (let i = 0; i < 32; i++) {
        const a = pr() * Math.PI * 2;
        const rad = Math.sqrt(pr()) * (pl.rMid + 0.05);
        const dome = (1 - Math.min(1, rad / (pl.rMid + 0.08)) ** 2) * 0.24;
        blooms.push({
          x: pl.x + Math.cos(a) * rad,
          y: topY + 0.05 + dome + pr() * 0.06,
          z: pl.z + Math.sin(a) * rad,
          r: 0.058 + pr() * 0.024,
          pColor: pl.cols[i % pl.cols.length],
          cColor: 0xfbe066,
          tiltX: Math.sin(a) * (rad / pl.rMid) * 0.7,
          tiltZ: -Math.cos(a) * (rad / pl.rMid) * 0.7,
          yaw: pr() * Math.PI * 2,
          petals: 8,
          double: i % 3 === 0
        });
        leaves.push({
          x: pl.x + Math.cos(a) * rad * 0.92,
          y: topY + 0.02 + dome * 0.8,
          z: pl.z + Math.sin(a) * rad * 0.92,
          rx: 0.85 + pr() * 0.45,
          ry: a,
          rz: 0,
          s: 1.0 + pr() * 0.42,
          shade: 0.76 + pr() * 0.36
        });
      }
      for (let t = 0; t < 7; t++) {
        const ta = (t / 7) * Math.PI * 2 + pl.seed * 0.1;
        makeTrailingIvy(group, new THREE.Vector3(pl.x + Math.cos(ta) * pl.rMid, topY + 0.01, pl.z + Math.sin(ta) * pl.rMid), ta, 0.14, pl.h * 0.74, leaves, stemMat, pl.seed + 100 + t * 7);
      }
    }

    group.add(makeBloomPatch(blooms));
    addInstancedLeaves(group, leaves, 0x357328, 0.10, 0.058);
    addGrassTufts(group, 52, 0.88, 1.24, GROUND_Y, 3690, 0x4d8230);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 17. DECORATIVE WAGON (Turquoise & Weathered-Pine Antique Flatbed Cart)
  // =========================================================================
  function buildDecorWagon() {
    const group = new THREE.Group();
    const rng = H.mulberry32(3701);

    group.add(H.createTerrainPad(1.86, 1.34, { topY: GROUND_Y, skirtY: -0.09, bevel: 0.24, roundness: 0.60 }));
    const turqMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#72b3b0", { horizontal: true, boards: 5, seed: 3702 }), roughness: 0.68 });
    const turqDark = new THREE.MeshStandardMaterial({ color: 0x4d8986, roughness: 0.72 });
    const pineMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#a4835b", { horizontal: true, boards: 6, seed: 3703 }), roughness: 0.84 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.46, metalness: 0.76 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xc2a16b, roughness: 0.92 });
    const terraMat = new THREE.MeshStandardMaterial({ color: 0xc6623a, roughness: 0.80 });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x4b5824, roughness: 0.88 });

    // Gravel resting strip
    const gravelPad = makeCyl(1.48, 1.54, 0.025, 32, new THREE.MeshStandardMaterial({ color: 0xaba292, roughness: 0.94 }), 0, GROUND_Y + 0.012, 0);
    gravelPad.scale.set(1.0, 1, 0.64);
    group.add(gravelPad);

    // Antique wooden spoked wheel facing XY plane with HORIZONTAL hub along Z (rotation.x = PI/2!)
    function makeSpokedWheel(radius, spokeCount) {
      const wg = new THREE.Group();
      // Turquoise wooden felloe rim
      wg.add(new THREE.Mesh(new THREE.TorusGeometry(radius, 0.028, 10, 32), turqMat));
      // Outer dark wrought-iron flat tire ring
      const tire = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(radius + 0.030, radius + 0.030, 0.048, 36, 1, true)), instMat(ironMat));
      tire.material.side = THREE.DoubleSide;
      tire.rotation.x = Math.PI * 0.5;
      wg.add(tire);
      // Radial turned weathered-pine spokes in XY plane
      const spGeo = raw(() => new THREE.CylinderGeometry(0.011, 0.016, radius * 1.84, 8));
      const spInst = new THREE.InstancedMesh(spGeo, instMat(pineMat), spokeCount);
      const dum = new THREE.Object3D();
      for (let i = 0; i < spokeCount; i++) {
        dum.position.set(0, 0, 0);
        dum.rotation.set(0, 0, (i / spokeCount) * Math.PI);
        dum.updateMatrix();
        spInst.setMatrixAt(i, dum.matrix);
      }
      spInst.instanceMatrix.needsUpdate = true;
      wg.add(spInst);
      // Horizontal cylindrical wooden hub rotated cleanly onto Z axle with double riveted iron bands!
      const hub = makeCyl(0.064, 0.064, 0.145, 18, turqDark);
      hub.rotation.x = Math.PI * 0.5;
      wg.add(hub);
      for (const hz of [-0.052, 0.052]) {
        const band = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.068, 0.068, 0.024, 18, 1, true)), instMat(ironMat));
        band.material.side = THREE.DoubleSide;
        band.rotation.x = Math.PI * 0.5;
        band.position.z = hz;
        wg.add(band);
        for (let r = 0; r < 6; r++) {
          const a = (r / 6) * Math.PI * 2;
          wg.add(new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.007, 5, 4)), ironMat)
            .translateX(Math.cos(a) * 0.070).translateY(Math.sin(a) * 0.070).translateZ(hz));
        }
      }
      const cap = makeCyl(0.036, 0.042, 0.175, 12, ironMat);
      cap.rotation.x = Math.PI * 0.5;
      wg.add(cap);
      return wg;
    }

    const rearR = 0.34, frontR = 0.27;
    const rearX = -0.60, frontX = 0.56;
    const trackHalfZ = 0.50;
    const fy = GROUND_Y + 0.025;

    for (const sz of [-1, 1]) {
      const rw = makeSpokedWheel(rearR, 12);
      rw.position.set(rearX, fy + rearR + 0.015, sz * trackHalfZ);
      const fw = makeSpokedWheel(frontR, 10);
      fw.position.set(frontX, fy + frontR + 0.015, sz * trackHalfZ);
      group.add(rw, fw);
    }
    // Axles & bolster blocks leveling the flatbed
    group.add(makeCyl(0.032, 0.032, trackHalfZ * 2.08, 12, ironMat, rearX, fy + rearR + 0.015, 0).rotateX(Math.PI * 0.5));
    group.add(makeBox(0.11, 0.09, trackHalfZ * 1.85, turqDark, rearX, fy + rearR + 0.075, 0));
    group.add(makeCyl(0.028, 0.028, trackHalfZ * 2.08, 12, ironMat, frontX, fy + frontR + 0.015, 0).rotateX(Math.PI * 0.5));
    group.add(makeBox(0.11, 0.22, trackHalfZ * 1.85, turqDark, frontX, fy + frontR + 0.145, 0));
    // Central reach beam connecting rear & front axles
    group.add(makeBox(1.22, 0.065, 0.085, turqDark, -0.02, fy + rearR + 0.075, 0));

    // Curved forward pull tongue handle resting smoothly to turf
    for (const sz of [-0.14, 0.14]) {
      const tc = new THREE.CatmullRomCurve3([
        new THREE.Vector3(frontX + 0.04, fy + frontR + 0.03, sz),
        new THREE.Vector3(frontX + 0.48, fy + 0.21, sz * 0.35),
        new THREE.Vector3(frontX + 0.96, fy + 0.045, 0)
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(tc, 14, 0.016, 7, false), ironMat));
    }
    group.add(makeCyl(0.019, 0.019, 0.30, 10, pineMat, frontX + 0.98, fy + 0.045, 0).rotateX(Math.PI * 0.5));

    // Flatbed plank deck (8 distinct weathered pine planks) framed by turquoise apron & low slatted side rails
    const deckY = fy + rearR + 0.14;
    const bedL = 1.66, bedW = 0.88;
    for (let i = 0; i < 8; i++) {
      const pz = -bedW * 0.5 + 0.055 + i * 0.11;
      group.add(makeBox(bedL, 0.038, 0.098, pineMat, -0.02, deckY, pz));
    }
    for (const sz of [-1, 1]) {
      group.add(makeBox(bedL + 0.06, 0.088, 0.044, turqMat, -0.02, deckY + 0.008, sz * (bedW * 0.5 + 0.018)));
      // Low removable turquoise slatted side stake rails
      for (const sx of [-0.74, -0.26, 0.22, 0.70]) {
        group.add(makeBox(0.042, 0.28, 0.036, turqDark, sx, deckY + 0.16, sz * (bedW * 0.5 + 0.012)));
        group.add(makeBox(0.054, 0.075, 0.048, ironMat, sx, deckY + 0.015, sz * (bedW * 0.5 + 0.024)));
      }
      group.add(makeBox(bedL + 0.02, 0.056, 0.026, turqMat, -0.02, deckY + 0.20, sz * (bedW * 0.5 + 0.012)));
      group.add(makeBox(bedL + 0.02, 0.056, 0.026, turqMat, -0.02, deckY + 0.285, sz * (bedW * 0.5 + 0.012)));
    }
    for (const sx of [-1, 1]) {
      group.add(makeBox(0.044, 0.088, bedW + 0.08, turqMat, -0.02 + sx * (bedL * 0.5 + 0.018), deckY + 0.008, 0));
      group.add(makeBox(0.028, 0.056, bedW + 0.04, turqMat, -0.02 + sx * (bedL * 0.5 + 0.010), deckY + 0.22, 0));
    }

    // Centerpiece cargo: striped burlap cushion, 3 ribbed pumpkins, stacked terracotta pots, rope & flowers
    const burlapTex = H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#c9b088";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#6c4832";
      for (let x = 28; x < w; x += 64) {
        ctx.fillRect(x, 0, 12, h);
        ctx.fillRect(x + 18, 0, 4, h);
      }
      ctx.fillStyle = "rgba(255,246,230,0.28)";
      for (let y = 0; y < h; y += 6) ctx.fillRect(0, y, w, 2);
    });
    const cushion = makeBox(0.54, 0.14, 0.44, new THREE.MeshStandardMaterial({ map: burlapTex, roughness: 0.92 }), -0.44, deckY + 0.09, -0.04);
    cushion.rotation.y = 0.08;
    group.add(cushion);

    const p1 = makeRibbedPumpkin(0.19, 0.15, 0xe46218, stemMat, 12, 3721);
    p1.position.set(-0.46, deckY + 0.16, -0.06);
    const p2 = makeRibbedPumpkin(0.16, 0.135, 0xf2b22c, stemMat, 10, 3722);
    p2.position.set(-0.08, deckY + 0.02, 0.12);
    const p3 = makeRibbedPumpkin(0.14, 0.115, 0xf1e6cc, stemMat, 11, 3723);
    p3.position.set(-0.14, deckY + 0.02, -0.18);
    group.add(p1, p2, p3);

    // 3 stacked / tipped clay terracotta flower pots
    const pot1 = makeCyl(0.11, 0.078, 0.18, 18, terraMat, 0.28, deckY + 0.11, -0.16);
    const pot2 = makeCyl(0.095, 0.068, 0.15, 18, terraMat, 0.28, deckY + 0.24, -0.16);
    pot2.rotation.z = 0.12;
    const pot3 = makeCyl(0.095, 0.068, 0.16, 18, terraMat, 0.46, deckY + 0.10, -0.04);
    pot3.rotation.set(0.2, 0.4, Math.PI * 0.47);
    group.add(pot1, pot2, pot3);

    // Coiled rustic braided hemp rope stack near front corner
    for (let r = 0; r < 3; r++) {
      const coil = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.13 - r * 0.012, 0.020, 8, 24)), ropeMat);
      coil.rotation.x = Math.PI * 0.5;
      coil.position.set(0.50, deckY + 0.04 + r * 0.032, 0.20);
      group.add(coil);
    }

    // Blooming sunny flower sprays brimming around the display
    const blooms = [];
    const leaves = [];
    const wCols = [0xf8c624, 0xf06244, 0xfcf8ee, 0xf4981e];
    for (let i = 0; i < 24; i++) {
      const fx = -0.68 + rng() * 1.18;
      const fz = (rng() - 0.5) * 0.72;
      blooms.push({
        x: fx, y: deckY + 0.22 + rng() * 0.18, z: fz,
        r: 0.056 + rng() * 0.022, pColor: wCols[i % wCols.length], cColor: 0x6b3a12,
        tiltX: (rng() - 0.5) * 0.6, tiltZ: (rng() - 0.5) * 0.6, yaw: rng() * 6, petals: 8
      });
      leaves.push({ x: fx, y: deckY + 0.17 + rng() * 0.10, z: fz, rx: 0.9, ry: rng() * 6, rz: 0, s: 1.1, shade: 0.82 + rng() * 0.3 });
    }
    group.add(makeBloomPatch(blooms));
    addInstancedLeaves(group, leaves, 0x3b782a, 0.11, 0.06);
    addGrassTufts(group, 54, 1.02, 1.56, GROUND_Y, 3789, 0x4f8430);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 18. GARDEN ARCH (Ivory-White Diamond-Lattice Bridal Arch & Coral Roses)
  // =========================================================================
  function buildGardenArchDecor() {
    const group = new THREE.Group();
    const rng = H.mulberry32(3801);

    group.add(H.createTerrainPad(2.04, 1.48, { topY: GROUND_Y, skirtY: -0.10, bevel: 0.24, roundness: 0.56 }));
    const ivoryMat = new THREE.MeshStandardMaterial({ color: 0xf6f2e8, roughness: 0.44, metalness: 0.04 });
    const pearlTrim = new THREE.MeshStandardMaterial({ color: 0xe8e1d2, roughness: 0.48 });
    const walkMat = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#c9c2b2", { seed: 3802, rows: 3, cols: 3 }), roughness: 0.86 });
    const vineMat = new THREE.MeshStandardMaterial({ color: 0x355c24, roughness: 0.86 });

    // Dressed ivory-limestone flagstone walk passing cleanly under the archway
    for (let i = 0; i < 5; i++) {
      const wz = -0.96 + i * 0.48;
      group.add(makeBox(1.12, 0.042, 0.38, walkMat, 0, GROUND_Y + 0.02, wz));
    }

    const halfSpan = 0.82, depthHalf = 0.30, springH = 1.62;
    const springY = GROUND_Y + springH;

    // 4 stout molded ivory corner posts seated on crisp plinth anchor shoes
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = sx * halfSpan, pz = sz * depthHalf;
        group.add(makeBox(0.145, 0.11, 0.145, pearlTrim, px, GROUND_Y + 0.055, pz));
        group.add(makeBox(0.088, springH, 0.088, ivoryMat, px, GROUND_Y + springH * 0.5, pz));
        group.add(makeBox(0.125, 0.052, 0.125, pearlTrim, px, springY, pz));
      }
      // Horizontal base & springline side frame rails
      group.add(makeBox(0.068, 0.085, depthHalf * 2.0, ivoryMat, sx * halfSpan, GROUND_Y + 0.14, 0));
      group.add(makeBox(0.068, 0.068, depthHalf * 2.0, ivoryMat, sx * halfSpan, springY, 0));
    }

    // Paired curved inner & outer semicircular arch beams (front & back faces)
    const rOuter = halfSpan + 0.045;
    const rInner = halfSpan - 0.125;
    for (const sz of [-1, 1]) {
      const az = sz * depthHalf;
      const oArc = new THREE.Mesh(new THREE.TorusGeometry(rOuter, 0.036, 10, 40, Math.PI), ivoryMat);
      oArc.position.set(0, springY, az);
      const iArc = new THREE.Mesh(new THREE.TorusGeometry(rInner, 0.024, 8, 36, Math.PI), pearlTrim);
      iArc.position.set(0, springY, az);
      group.add(oArc, iArc);
    }
    // Overhead barrel purlin tie rods spanning Z between front & back arches
    const purlGeo = raw(() => new THREE.CylinderGeometry(0.015, 0.015, depthHalf * 2.12, 8));
    const purlCount = 13;
    const purlInst = new THREE.InstancedMesh(purlGeo, instMat(ivoryMat), purlCount);
    const dum = new THREE.Object3D();
    for (let i = 0; i < purlCount; i++) {
      const a = (i / (purlCount - 1)) * Math.PI;
      dum.position.set(Math.cos(a) * rOuter, springY + Math.sin(a) * rOuter, 0);
      dum.rotation.set(Math.PI * 0.5, 0, 0);
      dum.scale.set(1, 1, 1);
      dum.updateMatrix();
      purlInst.setMatrixAt(i, dum.matrix);
    }
    purlInst.instanceMatrix.needsUpdate = true;
    group.add(purlInst);

    // Crisscrossed diagonal diamond-lattice strips filling both vertical side panels
    const stripGeo = raw(() => new THREE.BoxGeometry(0.018, 0.016, 1.0));
    const strips = [];
    const latH = springH - 0.18;
    const latW = depthHalf * 2 - 0.07;
    const y0 = GROUND_Y + 0.18;
    const diagStep = 0.16;
    for (const sx of [-1, 1]) {
      const xPos = sx * halfSpan;
      for (const dir of [-1, 1]) {
        for (let c = -latW; c <= latH + latW; c += diagStep) {
          // Line: y = y0 + c + dir * z, z in [-latW/2, latW/2], y in [y0, y0+latH]
          const zMin = -latW * 0.5, zMax = latW * 0.5;
          const pts = [];
          for (const zTest of [zMin, zMax]) {
            const yTest = y0 + c + dir * zTest;
            if (yTest >= y0 - 1e-4 && yTest <= y0 + latH + 1e-4) pts.push([zTest, yTest]);
          }
          for (const yTest of [y0, y0 + latH]) {
            const zTest = (yTest - y0 - c) * dir;
            if (zTest > zMin + 1e-4 && zTest < zMax - 1e-4) pts.push([zTest, yTest]);
          }
          if (pts.length === 2) {
            const dz = pts[1][0] - pts[0][0], dy = pts[1][1] - pts[0][1];
            const len = Math.hypot(dz, dy);
            if (len > 0.05) {
              strips.push({
                x: xPos,
                y: (pts[0][1] + pts[1][1]) * 0.5,
                z: (pts[0][0] + pts[1][0]) * 0.5,
                rx: -Math.atan2(dy, dz),
                len
              });
            }
          }
        }
      }
    }
    const latInst = new THREE.InstancedMesh(stripGeo, instMat(ivoryMat), strips.length);
    for (let i = 0; i < strips.length; i++) {
      const s = strips[i];
      dum.position.set(s.x, s.y, s.z);
      dum.rotation.set(s.rx, 0, 0);
      dum.scale.set(1, 1, s.len);
      dum.updateMatrix();
      latInst.setMatrixAt(i, dum.matrix);
    }
    latInst.instanceMatrix.needsUpdate = true;
    group.add(latInst);

    // Ornamental diamond spoke struts between inner & outer front/rear arch rings
    const archStrutGeo = raw(() => new THREE.CylinderGeometry(0.009, 0.009, 0.21, 6));
    const archStrutInst = new THREE.InstancedMesh(archStrutGeo, instMat(ivoryMat), 48);
    let asi = 0;
    for (const sz of [-1, 1]) {
      for (let i = 0; i < 12; i++) {
        const a0 = (i / 12) * Math.PI;
        const a1 = ((i + 1) / 12) * Math.PI;
        for (const flip of [0, 1]) {
          const p0 = new THREE.Vector3(Math.cos(a0) * (flip ? rOuter : rInner), springY + Math.sin(a0) * (flip ? rOuter : rInner), sz * depthHalf);
          const p1 = new THREE.Vector3(Math.cos(a1) * (flip ? rInner : rOuter), springY + Math.sin(a1) * (flip ? rInner : rOuter), sz * depthHalf);
          dum.position.lerpVectors(p0, p1, 0.5);
          dum.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3().subVectors(p1, p0).normalize());
          dum.scale.set(1, p0.distanceTo(p1) / 0.21, 1);
          dum.updateMatrix();
          archStrutInst.setMatrixAt(asi++, dum.matrix);
        }
      }
    }
    archStrutInst.instanceMatrix.needsUpdate = true;
    group.add(archStrutInst);

    // Ornamental scrolled bridal finial peak crest
    const peakY = springY + rOuter + 0.03;
    for (const sz of [-0.26, 0.26]) {
      for (const sx of [-1, 1]) {
        const sc = new THREE.CatmullRomCurve3([
          new THREE.Vector3(sx * 0.34, peakY - 0.04, sz),
          new THREE.Vector3(sx * 0.24, peakY + 0.14, sz),
          new THREE.Vector3(sx * 0.10, peakY + 0.07, sz),
          new THREE.Vector3(sx * 0.02, peakY + 0.21, sz)
        ]);
        group.add(new THREE.Mesh(new THREE.TubeGeometry(sc, 18, 0.015, 7, false), pearlTrim));
      }
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.042, 14, 12), ivoryMat);
      ball.position.set(0, peakY + 0.22, sz);
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.13, 10), pearlTrim);
      spire.position.set(0, peakY + 0.31, sz);
      group.add(ball, spire);
    }

    // Winding emerald climbing vine stems draped generously up both flanks & across crown
    const leaves = [];
    const roses = [];
    const roseCols = [0xf0646e, 0xf7a2ad, 0xe24258, 0xfcd2d8, 0xf4847a];
    for (const sx of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 18; i++) {
        const t = i / 18;
        const px = sx * (halfSpan + Math.sin(t * Math.PI * 5.2) * 0.085);
        const py = GROUND_Y + 0.06 + t * springH;
        const pz = Math.cos(t * Math.PI * 4.5 + sx) * (depthHalf + 0.06);
        pts.push(new THREE.Vector3(px, py, pz));
      }
      // Sweep partway over top arch curve
      const maxArc = sx < 0 ? 0.58 : 0.48;
      for (let i = 1; i <= 10; i++) {
        const t = i / 10;
        const a = sx < 0 ? Math.PI * (1 - t * maxArc) : Math.PI * (t * maxArc);
        const rr = rOuter + 0.045 + Math.sin(t * 7) * 0.025;
        pts.push(new THREE.Vector3(Math.cos(a) * rr, springY + Math.sin(a) * rr, Math.sin(t * Math.PI * 3.4) * (depthHalf + 0.04)));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 56, 0.020, 7, false), vineMat));

      for (let k = 1; k < 56; k++) {
        const p = curve.getPoint(k / 56);
        for (let l = 0; l < 2; l++) {
          leaves.push({
            x: p.x + (rng() - 0.5) * 0.20,
            y: p.y + (rng() - 0.5) * 0.16,
            z: p.z + (rng() - 0.5) * 0.20,
            rx: 0.72 + rng() * 0.7,
            ry: rng() * Math.PI * 2,
            rz: (rng() - 0.5) * 0.45,
            s: 0.95 + rng() * 0.48,
            shade: 0.74 + rng() * 0.40
          });
        }
        if (k % 2 === 1) {
          roses.push({
            x: p.x + (rng() - 0.5) * 0.17,
            y: p.y + (rng() - 0.5) * 0.14,
            z: p.z + (p.z >= 0 ? 0.06 : -0.06) + (rng() - 0.5) * 0.12,
            r: 0.056 + rng() * 0.022,
            pColor: roseCols[roses.length % roseCols.length],
            cColor: 0xf7cf56,
            tiltX: (p.z >= 0 ? 0.85 : -0.85) + (rng() - 0.5) * 0.4,
            tiltZ: -sx * 0.35 + (rng() - 0.5) * 0.4,
            yaw: rng() * Math.PI * 2,
            petals: 10,
            double: true,
            openAngle: 0.86
          });
        }
      }
    }
    group.add(makeBloomPatch(roses, { petalWid: 0.78, cup: 0.35, arch: 0.16 }));
    addInstancedLeaves(group, leaves, 0x2f6c25, 0.105, 0.062);
    addGrassTufts(group, 64, 1.05, 1.65, GROUND_Y, 3892, 0x4c822f);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 19. DECORATIVE LANTERN POSTS (Pair of Fluted Victorian Wrought-Iron Lamps)
  // =========================================================================
  function buildLanternPosts() {
    const group = new THREE.Group();
    const idleParts = [];
    const rng = H.mulberry32(3901);

    group.add(H.createTerrainPad(1.76, 1.06, { topY: GROUND_Y, skirtY: -0.09, bevel: 0.22, roundness: 0.56 }));
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.38, metalness: 0.78 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xdab048, roughness: 0.26, metalness: 0.90 });
    const stoneMat = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#aba598", { seed: 3902, rows: 4, cols: 4 }), roughness: 0.86 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xc4bdb0, roughness: 0.80 });
    const lanternGlass = makeWarmGlowGlassMat(0xffe7a0, 0xffa62c, 1.25, 0.74);

    // Low dressed stone garden border curb linking the twin octagonal plinths
    group.add(makeBox(1.76, 0.14, 0.28, stoneMat, 0, GROUND_Y + 0.07, 0));
    group.add(makeBox(1.80, 0.045, 0.33, capMat, 0, GROUND_Y + 0.16, 0));

    function makeCoachLantern() {
      const lg = new THREE.Group();
      // Hanging eye ring
      lg.add(new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.028, 0.007, 6, 14)), goldMat));
      // Pointed gilded finial spire
      lg.add(new THREE.Mesh(raw(() => new THREE.ConeGeometry(0.024, 0.12, 8)), goldMat).translateY(-0.07));
      // Flared concave hexagonal matte-black canopy cap roof
      const capPts = [
        new THREE.Vector2(0.22, -0.27),
        new THREE.Vector2(0.145, -0.22),
        new THREE.Vector2(0.072, -0.155),
        new THREE.Vector2(0.024, -0.11)
      ];
      const capGeo = raw(() => new THREE.LatheGeometry(capPts, 6));
      lg.add(new THREE.Mesh(capGeo, ironMat));
      lg.add(makeCyl(0.23, 0.225, 0.026, 6, goldMat, 0, -0.282, 0));
      // Glowing flared hexagonal amber coach glass panes
      const glassMesh = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.188, 0.108, 0.30, 6)), lanternGlass);
      glassMesh.position.y = -0.445;
      glassMesh.userData.noCastShadow = true;
      lg.add(glassMesh);
      // Warm candle stub & incandescent filament flame visibly glowing inside
      lg.add(new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.024, 0.026, 0.11, 10)), new THREE.MeshStandardMaterial({ color: 0xfbf4dc, roughness: 0.6 })).translateY(-0.52));
      const fl = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.030, 10, 8)), new THREE.MeshStandardMaterial({ color: 0xfffce4, emissive: 0xffd252, emissiveIntensity: 2.2 }));
      fl.scale.set(0.75, 1.55, 0.75);
      fl.position.y = -0.425;
      lg.add(fl);
      // 6 flared gilded-and-black corner frame mullions
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        const p0 = new THREE.Vector3(Math.cos(a) * 0.205, -0.285, Math.sin(a) * 0.205);
        const p1 = new THREE.Vector3(Math.cos(a) * 0.118, -0.60, Math.sin(a) * 0.118);
        const rib = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.0085, 0.0075, p0.distanceTo(p1), 6)), i % 2 === 0 ? goldMat : ironMat);
        rib.position.lerpVectors(p0, p1, 0.5);
        rib.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3().subVectors(p0, p1).normalize());
        lg.add(rib);
      }
      // Narrow hexagonal gilded base gallery & turned drop finial
      lg.add(makeCyl(0.125, 0.095, 0.036, 6, goldMat, 0, -0.608, 0));
      const dropFinial = new THREE.Mesh(raw(() => new THREE.ConeGeometry(0.048, 0.095, 8)), goldMat);
      dropFinial.rotation.x = Math.PI;
      dropFinial.position.y = -0.67;
      lg.add(dropFinial);
      return lg;
    }

    for (const sx of [-1, 1]) {
      const px = sx * 0.94;
      // Octagonal stepped limestone pedestal plinth
      group.add(makeCyl(0.32, 0.35, 0.14, 8, stoneMat, px, GROUND_Y + 0.07, 0));
      group.add(makeCyl(0.25, 0.27, 0.22, 8, stoneMat, px, GROUND_Y + 0.24, 0));
      group.add(makeCyl(0.29, 0.26, 0.06, 8, capMat, px, GROUND_Y + 0.37, 0));

      const baseY = GROUND_Y + 0.40;
      // Bulbous Victorian cast-iron pedestal foot
      const footPts = [
        new THREE.Vector2(0.18, 0),
        new THREE.Vector2(0.165, 0.05),
        new THREE.Vector2(0.115, 0.12),
        new THREE.Vector2(0.132, 0.21),
        new THREE.Vector2(0.088, 0.34),
        new THREE.Vector2(0.056, 0.44)
      ];
      const foot = new THREE.Mesh(HP.createSmoothLathe(footPts, 30, 2), ironMat);
      foot.position.set(px, baseY, 0);
      group.add(foot);

      // Tall tapered fluted matte-black shaft
      const shaftH = 1.62;
      group.add(makeCyl(0.034, 0.050, shaftH, 18, ironMat, px, baseY + 0.42 + shaftH * 0.5, 0));
      for (let f = 0; f < 10; f++) {
        const a = (f / 10) * Math.PI * 2;
        const flute = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.0055, 0.0072, shaftH - 0.06, 5)), ironMat);
        flute.position.set(px + Math.cos(a) * 0.042, baseY + 0.42 + shaftH * 0.5, Math.sin(a) * 0.042);
        group.add(flute);
      }
      // Mid-post beaded gilded collar & classic ladder-rest crossbar
      const midCol = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.013, 8, 22), goldMat);
      midCol.rotation.x = Math.PI * 0.5;
      midCol.position.set(px, baseY + 1.18, 0);
      group.add(midCol);
      const topY = baseY + 2.04;
      group.add(makeCyl(0.013, 0.013, 0.34, 8, ironMat, px, topY - 0.26, 0).rotateX(Math.PI * 0.5));
      for (const sz of [-0.17, 0.17]) {
        group.add(new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.025, 10, 8)), goldMat).translateX(px).translateY(topY - 0.26).translateZ(sz));
      }
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.18, 10), goldMat);
      spire.position.set(px, topY + 0.11, 0);
      group.add(spire);

      // Sweeping inner S-scroll wrought-iron bracket arm suspending flared coach lantern
      const armC = new THREE.CatmullRomCurve3([
        new THREE.Vector3(px, topY - 0.04, 0),
        new THREE.Vector3(px - sx * 0.16, topY + 0.19, 0),
        new THREE.Vector3(px - sx * 0.38, topY + 0.25, 0),
        new THREE.Vector3(px - sx * 0.48, topY + 0.14, 0),
        new THREE.Vector3(px - sx * 0.44, topY + 0.04, 0)
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(armC, 28, 0.017, 8, false), ironMat));
      const braceC = new THREE.CatmullRomCurve3([
        new THREE.Vector3(px, topY - 0.34, 0),
        new THREE.Vector3(px - sx * 0.17, topY - 0.22, 0),
        new THREE.Vector3(px - sx * 0.26, topY + 0.02, 0),
        new THREE.Vector3(px - sx * 0.36, topY + 0.12, 0),
        new THREE.Vector3(px - sx * 0.29, topY + 0.19, 0)
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(braceC, 22, 0.011, 7, false), ironMat));
      // Balancing outer miniature volute scroll
      const outC = new THREE.CatmullRomCurve3([
        new THREE.Vector3(px, topY - 0.06, 0),
        new THREE.Vector3(px + sx * 0.15, topY + 0.06, 0),
        new THREE.Vector3(px + sx * 0.21, topY - 0.04, 0),
        new THREE.Vector3(px + sx * 0.13, topY - 0.10, 0)
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(outC, 16, 0.011, 6, false), goldMat));

      const lanPivot = new THREE.Group();
      lanPivot.position.set(px - sx * 0.45, topY + 0.04, 0);
      lanPivot.add(makeCoachLantern());
      group.add(lanPivot);
      idleParts.push({ mesh: lanPivot, axis: "z", base: 0, freq: 1.45, amp: 0.042, phase: sx > 0 ? 0.1 : 1.8 });
    }

    // Compact low rose-bloom borders hugging the linking stone curb
    const blooms = [];
    const leaves = [];
    for (let i = 0; i < 16; i++) {
      const fx = THREE.MathUtils.lerp(-0.62, 0.62, i / 15);
      const fz = (i % 2 === 0 ? 0.28 : -0.28) + (rng() - 0.5) * 0.08;
      blooms.push({ x: fx, y: GROUND_Y + 0.18 + rng() * 0.06, z: fz, r: 0.048, pColor: i % 2 === 0 ? 0xe85a72 : 0xfbf4e4, cColor: 0xf4c436, yaw: rng() * 6, petals: 9 });
      for (let l = 0; l < 3; l++) {
        leaves.push({ x: fx, y: GROUND_Y + 0.10, z: fz, rx: 0.88, ry: rng() * 6, rz: 0, s: 1.05, shade: 0.78 + rng() * 0.34 });
      }
    }
    group.add(makeBloomPatch(blooms));
    addInstancedLeaves(group, leaves, 0x326a28, 0.11, 0.062);
    addGrassTufts(group, 54, 0.62, 1.38, GROUND_Y, 3988, 0x4c822f);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // APPEND 19 NEW SPECIES TO window.DECOR_SPECIES (15 existing + 19 = 34)
  // =========================================================================
  Object.assign(window.DECOR_SPECIES, {
    wooden_farm_sign: {
      name: "Wooden Farm Sign",
      latin: "Arched Cedar Entry Signboard",
      color: "#8f5d34",
      sub: "Entrance · Carved Sunnybrook Farm Plaque",
      camera: { theta: 0.28, phi: 1.24, radius: 4.3, target: [0, 0.96, 0] },
      build: buildWoodenFarmSign
    },
    welcome_sign: {
      name: "Welcome Sign",
      latin: "Cottage Gallows Post & Rose Vine",
      color: "#6c8d71",
      sub: "Cottage · Swaying Floral Welcome Plaque",
      camera: { theta: 0.24, phi: 1.24, radius: 3.9, target: [0.02, 0.96, 0] },
      build: buildWelcomeSign
    },
    flower_pots: {
      name: "Flower Pots",
      latin: "Terracotta & Cobalt Ceramic Trio+",
      color: "#c8643c",
      sub: "Patio · Five Blooming Rolled-Rim Planters",
      camera: { theta: 0.42, phi: 1.15, radius: 3.0, target: [0, 0.46, 0] },
      build: buildFlowerPots
    },
    hanging_baskets: {
      name: "Hanging Flower Baskets",
      latin: "Wrought-Iron Double Shepherd Stand",
      color: "#dc1e82",
      sub: "Garden Accent · Cascading Coir Baskets",
      camera: { theta: 0.26, phi: 1.24, radius: 4.3, target: [0, 1.06, 0] },
      build: buildHangingBaskets
    },
    garden_gnomes: {
      name: "Garden Gnomes",
      latin: "Sculpted Lawn Figurines & Toadstool",
      color: "#c6242c",
      sub: "Whimsical · Classic Bearded Gnome Pair",
      camera: { theta: 0.34, phi: 1.20, radius: 2.8, target: [0, 0.56, 0] },
      build: buildGardenGnomes
    },
    bird_feeders: {
      name: "Bird Feeders",
      latin: "Hexagonal Glass Gazebo Feeder",
      color: "#3b96dc",
      sub: "Courtyard · Cedar Pedestal & Songbird",
      camera: { theta: 0.36, phi: 1.22, radius: 3.7, target: [0, 1.06, 0] },
      build: buildBirdFeeders
    },
    wind_chimes: {
      name: "Wind Chimes",
      latin: "Arched Bamboo & Brass Chime Tubes",
      color: "#e2bc5c",
      sub: "Courtyard · Graduated Acoustic Wind Chimes",
      camera: { theta: 0.30, phi: 1.24, radius: 4.1, target: [0, 1.05, 0] },
      build: buildWindChimes
    },
    decor_hay_stacks: {
      name: "Decorative Hay Stacks",
      latin: "Thatched Haycocks & Heirloom Pumpkins",
      color: "#d4a644",
      sub: "Harvest · Autumn Haycocks, Bale & Lantern",
      camera: { theta: 0.44, phi: 1.20, radius: 4.1, target: [0, 0.68, 0] },
      build: buildDecorHayStacks
    },
    wooden_pergola: {
      name: "Wooden Pergola",
      latin: "Cedar Arbor & Climbing Wisteria",
      color: "#996ee6",
      sub: "Pavilion · Scroll-Cut Rafters & Vines",
      camera: { theta: 0.50, phi: 1.22, radius: 6.4, target: [0, 1.28, 0] },
      build: buildWoodenPergola
    },
    picnic_table: {
      name: "Picnic Table",
      latin: "Honey-Cedar A-Frame Dining Table",
      color: "#b87c3e",
      sub: "Backyard · Checkered Runner & Basket",
      camera: { theta: 0.52, phi: 1.18, radius: 4.4, target: [0, 0.58, 0] },
      build: buildPicnicTable
    },
    outdoor_dining_set: {
      name: "Outdoor Dining Set",
      latin: "Slatted Teak Suite & Market Umbrella",
      color: "#6f9074",
      sub: "Terrace · Umbrella, Table & Four Armchairs",
      camera: { theta: 0.46, phi: 1.20, radius: 5.8, target: [0, 1.25, 0] },
      build: buildOutdoorDiningSet
    },
    stone_well_decor: {
      name: "Stone Well",
      latin: "Cottage Fieldstone Wishing Well",
      color: "#f7a2b8",
      sub: "Garden Focal · Blooming Well & Birch Roof",
      camera: { theta: 0.44, phi: 1.22, radius: 4.5, target: [0, 1.12, 0] },
      build: buildStoneWellDecor
    },
    campfire: {
      name: "Campfire",
      latin: "Granite Hearth Ring & Log Benches",
      color: "#ff7b14",
      sub: "Evening · Tepee Firepit & Split-Log Seats",
      camera: { theta: 0.45, phi: 1.18, radius: 4.6, target: [0, 0.54, 0] },
      build: buildCampfire
    },
    outdoor_fireplace: {
      name: "Outdoor Fireplace",
      latin: "Stacked-Fieldstone Patio Hearth",
      color: "#8f887c",
      sub: "Terrace · Chimney Tower & Firewood Cubby",
      camera: { theta: 0.36, phi: 1.22, radius: 7.1, target: [0, 1.72, 0.05] },
      build: buildOutdoorFireplace
    },
    garden_path_lights: {
      name: "Garden Path Lights",
      latin: "Weathered-Bronze Pagoda Bollards",
      color: "#ffaa30",
      sub: "Walkway · Four Glowing Copper Path Lamps",
      camera: { theta: 0.34, phi: 1.16, radius: 3.9, target: [0, 0.48, 0] },
      build: buildGardenPathLights
    },
    decor_barrels: {
      name: "Decorative Barrels",
      latin: "Oak Cask & Half-Barrel Planters",
      color: "#885832",
      sub: "Rustic · Iron-Hooped Winery Barrel Trio",
      camera: { theta: 0.38, phi: 1.18, radius: 3.8, target: [0, 0.62, 0] },
      build: buildDecorBarrels
    },
    decor_wagon: {
      name: "Decorative Wagon",
      latin: "Turquoise Spoked Flatbed Cart",
      color: "#72b3b0",
      sub: "Vintage · Harvest Display Garden Wagon",
      camera: { theta: 0.44, phi: 1.20, radius: 4.5, target: [0.05, 0.62, 0] },
      build: buildDecorWagon
    },
    garden_arch_decor: {
      name: "Garden Arch",
      latin: "Diamond-Lattice Bridal Trellis",
      color: "#f0646e",
      sub: "Pathway · Ivory Arch & Climbing Roses",
      camera: { theta: 0.36, phi: 1.24, radius: 5.4, target: [0, 1.32, 0] },
      build: buildGardenArchDecor
    },
    lantern_posts: {
      name: "Decorative Lantern Posts",
      latin: "Fluted Victorian Wrought-Iron Lamps",
      color: "#dab048",
      sub: "Evening · Twin Gilded Coach Lamp Posts",
      camera: { theta: 0.28, phi: 1.24, radius: 5.5, target: [0, 1.30, 0] },
      build: buildLanternPosts
    }
  });
})();

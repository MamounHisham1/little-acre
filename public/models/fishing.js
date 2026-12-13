(() => {
  "use strict";

  const H = window.PLACE_HELPERS;
  const HP = window.HP;
  const GROUND_Y = H.GROUND_Y;
  window.FISHING_SPECIES = window.FISHING_SPECIES || {};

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

  function setTypedIndex(geo, arr) {
    geo.setIndex(new THREE.BufferAttribute(arr, 1));
  }

  function makeWaterMat(hex = "#1f8a9c", opts = {}) {
    const transparent = !!opts.transparent;
    const opacity = opts.opacity ?? 1.0;
    const m = new THREE.MeshPhysicalMaterial({
      color: opts.tint !== undefined ? opts.tint : 0xffffff,
      map: H.makeWaterTexture(hex, { seed: opts.seed || 4001, repX: opts.repX || 2, repY: opts.repY || 2 }),
      roughness: opts.roughness ?? 0.06,
      metalness: opts.metalness ?? 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent,
      opacity,
      depthWrite: opts.depthWrite !== undefined ? opts.depthWrite : !transparent,
      side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide
    });
    if (transparent && opacity <= 0.35) m.userData.noCastShadow = true;
    return m;
  }

  function makeTankGlassMat(hex = 0xcff4fc, opacity = 0.24) {
    const m = new THREE.MeshPhysicalMaterial({
      color: hex,
      roughness: 0.05,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    m.userData.noCastShadow = true;
    m.userData.noReceiveShadow = true;
    return m;
  }

  function makeRippledWaterPlane(rx, rz, topY, mat, segs = 44, amp = 0.011, round = true, seed = 11) {
    const geo = raw(() => {
      let g;
      if (round) {
        g = new THREE.PlaneGeometry(rx * 2, rz * 2, segs, segs);
        g.rotateX(-Math.PI * 0.5);
        const pos = g.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), z = pos.getZ(i);
          const nx = x / Math.max(0.01, rx);
          const nz = z / Math.max(0.01, rz);
          const d = Math.hypot(nx, nz);
          if (d > 1.0) {
            pos.setX(i, x / d);
            pos.setZ(i, z / d);
          }
          const px = pos.getX(i), pz = pos.getZ(i);
          const r = Math.hypot(px, pz);
          const w = (Math.sin(r * 13.0 + seed) * 0.55 + Math.sin(px * 7.2 - pz * 5.8 + seed) * 0.45) * amp;
          pos.setY(i, w * (1 - Math.min(1, d) * 0.35));
        }
      } else {
        g = new THREE.PlaneGeometry(rx * 2, rz * 2, segs, segs);
        g.rotateX(-Math.PI * 0.5);
        const pos = g.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const px = pos.getX(i), pz = pos.getZ(i);
          pos.setY(i, (Math.sin(px * 10 + seed) * Math.cos(pz * 9 - seed)) * amp);
        }
      }
      g.computeVertexNormals();
      return g;
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.y = topY;
    if (mat.userData && mat.userData.noCastShadow) m.userData.noCastShadow = true;
    return m;
  }

  function finalizeShadows(group) {
    H.enableShadows(group);
    group.traverse((obj) => {
      if (!obj.isMesh) return;
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (obj.userData.noCastShadow || (mat && mat.userData && mat.userData.noCastShadow)) {
        obj.castShadow = false;
      }
      if (obj.userData.noReceiveShadow || (mat && mat.userData && mat.userData.noReceiveShadow)) {
        obj.receiveShadow = false;
      }
    });
  }

  function makeStormLantern(scale, metalMat) {
    const g = new THREE.Group();
    g.scale.setScalar(scale);
    g.add(makeCyl(0.11, 0.14, 0.055, 14, metalMat, 0, 0.027, 0));
    const glass = new THREE.Mesh(
      raw(() => new THREE.SphereGeometry(0.088, 14, 10)),
      new THREE.MeshPhysicalMaterial({
        color: 0xffe8a6, emissive: 0xffac32, emissiveIntensity: 1.35,
        roughness: 0.16, clearcoat: 0.9, transparent: true, opacity: 0.9
      })
    );
    glass.scale.set(0.92, 1.24, 0.92);
    glass.position.y = 0.155;
    g.add(glass);
    g.add(makeCyl(0.12, 0.08, 0.045, 14, metalMat, 0, 0.275, 0));
    g.add(makeCyl(0.045, 0.068, 0.06, 12, metalMat, 0, 0.32, 0));
    for (const sx of [-1, 1]) {
      const tube = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.115, 0.045, 0),
        new THREE.Vector3(sx * 0.135, 0.16, 0),
        new THREE.Vector3(sx * 0.075, 0.29, 0)
      ]);
      g.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(tube, 10, 0.0085, 6, false)), metalMat));
    }
    const ring = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.036, 0.006, 6, 14)), metalMat);
    ring.position.y = 0.37;
    g.add(ring);
    return g;
  }

  function makeBarnaclePiling(radius, height, waterRelY, woodMat, seed) {
    const g = new THREE.Group();
    const rng = H.mulberry32(seed);
    g.add(makeCyl(radius * 0.95, radius * 1.03, height, 18, woodMat, 0, height * 0.5, 0));
    // Darkened mossy tidal waterline collar
    const mossBand = new THREE.Mesh(
      raw(() => new THREE.CylinderGeometry(radius * 1.045, radius * 1.065, 0.18, 18)),
      new THREE.MeshStandardMaterial({ color: 0x33472d, roughness: 0.92 })
    );
    mossBand.position.y = waterRelY + 0.01;
    g.add(mossBand);
    // Tiny pale dotted crustacean barnacle bumps right near tidal band
    const bGeo = raw(() => new THREE.ConeGeometry(0.014, 0.012, 5));
    const bInst = new THREE.InstancedMesh(bGeo, new THREE.MeshStandardMaterial({ color: 0xd8d3c4, roughness: 0.85 }), 12);
    const dum = new THREE.Object3D();
    for (let i = 0; i < 12; i++) {
      const a = rng() * Math.PI * 2;
      const by = waterRelY + (rng() - 0.5) * 0.12;
      dum.position.set(Math.cos(a) * (radius * 1.04), by, Math.sin(a) * (radius * 1.04));
      dum.rotation.set(0, -a, -Math.PI * 0.5);
      dum.scale.setScalar(0.75 + rng() * 0.65);
      dum.updateMatrix();
      bInst.setMatrixAt(i, dum.matrix);
    }
    bInst.instanceMatrix.needsUpdate = true;
    g.add(bInst);
    return g;
  }

  function makeCoiledRope(outerR, turns, tubeR, mat) {
    const grp = new THREE.Group();
    for (let i = 0; i < turns; i++) {
      const t = new THREE.Mesh(raw(() => new THREE.TorusGeometry(outerR - i * tubeR * 0.42, tubeR, 8, 24)), mat);
      t.rotation.x = Math.PI * 0.5;
      t.position.y = tubeR + i * tubeR * 1.62;
      grp.add(t);
    }
    return grp;
  }

  function addCattailClump(parent, x, baseY, z, stalks, seed) {
    const rng = H.mulberry32(seed);
    const g = new THREE.Group();
    g.position.set(x, baseY, z);
    const reedMat = new THREE.MeshStandardMaterial({ color: 0x3c742b, roughness: 0.78, side: THREE.DoubleSide });
    const headMat = new THREE.MeshStandardMaterial({ color: 0x5c341a, roughness: 0.94 });
    for (let i = 0; i < stalks; i++) {
      const h = 0.68 + rng() * 0.42;
      const ox = (rng() - 0.5) * 0.24, oz = (rng() - 0.5) * 0.24;
      const leanX = (rng() - 0.5) * 0.16, leanZ = (rng() - 0.5) * 0.16;
      const c = new THREE.CatmullRomCurve3([
        new THREE.Vector3(ox, 0, oz),
        new THREE.Vector3(ox + leanX * 0.4, h * 0.55, oz + leanZ * 0.4),
        new THREE.Vector3(ox + leanX, h, oz + leanZ)
      ]);
      g.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(c, 8, 0.009, 5, false)), reedMat));
      const pHead = c.getPoint(0.80);
      const spike = new THREE.Mesh(raw(() => new THREE.CapsuleGeometry(0.024, 0.13, 5, 10)), headMat);
      spike.position.copy(pHead);
      spike.rotation.set(leanZ * 0.8, 0, -leanX * 0.8);
      g.add(spike);
    }
    // Sword-green narrow curved arching blades
    const bGeo = raw(() => {
      const bg = new THREE.PlaneGeometry(0.030, 0.62, 1, 5);
      bg.translate(0, 0.31, 0);
      const pos = bg.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const t = pos.getY(i) / 0.62;
        pos.setX(i, pos.getX(i) * (1 - t * 0.92));
        pos.setZ(i, t * t * 0.18);
      }
      bg.computeVertexNormals();
      return bg;
    });
    const bInst = new THREE.InstancedMesh(bGeo, instMat(reedMat), stalks * 4);
    const dum = new THREE.Object3D();
    for (let i = 0; i < stalks * 4; i++) {
      const a = rng() * Math.PI * 2;
      dum.position.set(Math.cos(a) * rng() * 0.18, 0, Math.sin(a) * rng() * 0.18);
      dum.rotation.set(0.08 + rng() * 0.25, a, 0);
      const s = 0.68 + rng() * 0.68;
      dum.scale.set(s, s, s);
      dum.updateMatrix();
      bInst.setMatrixAt(i, dum.matrix);
    }
    bInst.instanceMatrix.needsUpdate = true;
    g.add(bInst);
    parent.add(g);
    return g;
  }

  // Sculpted notched organic radial-veined lily pad with rolled bronze-tinted edge
  function makeLilyPadMesh(radius, opts = {}) {
    const aSeg = opts.aSeg || 48;
    const rSeg = opts.rSeg || 10;
    const notchAngle = opts.notch ?? 0.38;
    const cupRim = opts.cupRim ?? (radius * 0.068);
    const veinAmp = opts.veinAmp ?? (radius * 0.015);
    const veins = opts.veins || 14;
    const seed = opts.seed || 7;
    const bronzeEdge = opts.bronzeEdge !== false;

    const geo = raw(() => {
      const positions = [];
      const colors = [];
      const uvs = [];
      const indices = [];
      const cCenter = new THREE.Color(opts.centerHex ?? 0x5ea83a);
      const cMid = new THREE.Color(opts.midHex ?? 0x2f7d2e);
      const cEdge = new THREE.Color(opts.edgeHex ?? (bronzeEdge ? 0x6f5428 : 0x226024));
      const tmpC = new THREE.Color();

      for (let j = 0; j <= rSeg; j++) {
        const rv = j / rSeg;
        for (let i = 0; i <= aSeg; i++) {
          const av = i / aSeg;
          const a = notchAngle * 0.5 + av * (Math.PI * 2 - notchAngle);
          // Slight natural organic outline lobe modulation + soft curved V-notch cheek
          const cheek = Math.sin(Math.min(1, av * 10) * Math.PI * 0.5) * Math.sin(Math.min(1, (1 - av) * 10) * Math.PI * 0.5);
          const scallop = 1 + Math.sin(a * veins + seed) * 0.018 * rv + Math.cos(a * 3 + seed) * 0.035;
          const rad = radius * rv * scallop * (0.86 + 0.14 * cheek);
          const px = Math.cos(a) * rad;
          const pz = Math.sin(a) * rad;
          // Gentle domed blade with crisp radial vein ribs & delicately upturned rolled outer lip
          const dome = Math.sin(rv * Math.PI * 0.85) * radius * 0.026;
          const veinWave = Math.pow(Math.abs(Math.cos(a * veins * 0.5 + seed * 0.3)), 4.0) * veinAmp * Math.sin(rv * Math.PI);
          const rimLift = Math.pow(Math.max(0, (rv - 0.80) / 0.20), 2.1) * cupRim;
          const rimRoll = rv > 0.94 ? -((rv - 0.94) / 0.06) * cupRim * 0.18 : 0;
          positions.push(px, dome + veinWave + rimLift + rimRoll, pz);
          uvs.push(px / (radius * 2) + 0.5, pz / (radius * 2) + 0.5);

          if (rv < 0.55) {
            tmpC.lerpColors(cCenter, cMid, rv / 0.55);
          } else {
            tmpC.lerpColors(cMid, cEdge, Math.pow((rv - 0.55) / 0.45, 1.55));
          }
          // Subtle brighter jade radial vein highlight
          const vh = Math.pow(Math.abs(Math.cos(a * veins * 0.5 + seed * 0.3)), 7.0) * (1 - rv * 0.45) * 0.22;
          tmpC.offsetHSL(-0.02 * vh, 0.05 * vh, vh * 0.45);
          colors.push(tmpC.r, tmpC.g, tmpC.b);
        }
      }
      const stride = aSeg + 1;
      for (let j = 0; j < rSeg; j++) {
        for (let i = 0; i < aSeg; i++) {
          const p0 = j * stride + i, p1 = p0 + 1, p2 = p0 + stride + 1, p3 = p0 + stride;
          indices.push(p0, p2, p1, p0, p3, p2);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      setTypedIndex(g, indices.length > 65535 ? new Uint32Array(indices) : new Uint16Array(indices));
      g.computeVertexNormals();
      return g;
    });
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.24,
      metalness: 0.02,
      clearcoat: 0.74,
      clearcoatRoughness: 0.16,
      side: THREE.DoubleSide
    });
    return new THREE.Mesh(geo, mat);
  }

  // Sculpted 4-tier blush-to-pearl lotus flower helper
  function makeLotusBloom(scale, tierCounts = [8, 8, 7, 5], segU = 6, segV = 4) {
    const grp = new THREE.Group();
    grp.scale.setScalar(scale);
    // Olive-bronze outer calyx sepals
    const sepGeo = raw(() => HP.createSculptedPetalGeo(0.24, 0.10, 0.032, 0.042, Math.max(4, segU - 2), Math.max(2, segV - 1)));
    const sepMat = new THREE.MeshStandardMaterial({ color: 0x4f6d34, roughness: 0.56, side: THREE.DoubleSide });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.18;
      const sm = new THREE.Mesh(sepGeo, sepMat);
      sm.rotation.order = "YXZ";
      sm.rotation.set(1.42, a, 0);
      sm.position.set(Math.sin(a) * 0.04, 0.01, Math.cos(a) * 0.04);
      grp.add(sm);
    }

    const tierSpecs = [
      { n: tierCounts[0], len: 0.30, wid: 0.145, cup: 0.046, arch: 0.055, tilt: 1.24, lift: 0.025, rOff: 0.046, baseHex: 0xf4b6c4, tipHex: 0xfff8f9 },
      { n: tierCounts[1], len: 0.265, wid: 0.132, cup: 0.048, arch: 0.034, tilt: 0.92, lift: 0.042, rOff: 0.040, baseHex: 0xef8ea6, tipHex: 0xffeef2 },
      { n: tierCounts[2], len: 0.225, wid: 0.114, cup: 0.046, arch: 0.018, tilt: 0.62, lift: 0.056, rOff: 0.034, baseHex: 0xe6688a, tipHex: 0xffd8e2 },
      { n: tierCounts[3], len: 0.182, wid: 0.095, cup: 0.042, arch: 0.008, tilt: 0.34, lift: 0.068, rOff: 0.026, baseHex: 0xd94c74, tipHex: 0xffc0d0 }
    ];
    tierSpecs.forEach((ts, ti) => {
      const pGeo = raw(() => {
        const g = HP.createSculptedPetalGeo(ts.len, ts.wid, ts.cup, ts.arch, segU, segV);
        const pos = g.attributes.position;
        const cols = new Float32Array(pos.count * 3);
        const cB = new THREE.Color(ts.baseHex);
        const cT = new THREE.Color(ts.tipHex);
        const tc = new THREE.Color();
        for (let i = 0; i < pos.count; i++) {
          const v = THREE.MathUtils.clamp(pos.getY(i) / ts.len, 0, 1);
          tc.lerpColors(cB, cT, Math.pow(v, 0.72));
          cols[i * 3] = tc.r; cols[i * 3 + 1] = tc.g; cols[i * 3 + 2] = tc.b;
        }
        g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
        return g;
      });
      const pMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff, vertexColors: true, roughness: 0.36, clearcoat: 0.28, clearcoatRoughness: 0.35, side: THREE.DoubleSide
      });
      for (let i = 0; i < ts.n; i++) {
        const a = (i / ts.n) * Math.PI * 2 + ti * 0.42;
        const pm = new THREE.Mesh(pGeo, pMat);
        pm.rotation.order = "YXZ";
        pm.rotation.set(ts.tilt, a, 0);
        pm.position.set(Math.sin(a) * ts.rOff, ts.lift, Math.cos(a) * ts.rOff);
        grp.add(pm);
      }
    });

    // Golden-saffron carpel seed receptacle & radiating curving stamen filaments
    const pod = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.058, 0.028, 0.072, 18)), new THREE.MeshStandardMaterial({ color: 0xe6b422, roughness: 0.58 }));
    pod.position.y = 0.085;
    grp.add(pod);
    const nStam = segU >= 8 ? 44 : 20;
    const filGeo = raw(() => new THREE.CylinderGeometry(0.0028, 0.0042, 0.095, 5));
    const anthGeo = raw(() => new THREE.SphereGeometry(0.0078, 6, 5));
    const fInst = new THREE.InstancedMesh(filGeo, new THREE.MeshStandardMaterial({ color: 0xfad236, roughness: 0.48 }), nStam);
    const aInst = new THREE.InstancedMesh(anthGeo, new THREE.MeshStandardMaterial({ color: 0xf08c10, roughness: 0.42 }), nStam);
    const dum = new THREE.Object3D();
    for (let i = 0; i < nStam; i++) {
      const ring = i % 2;
      const a = (i / nStam) * Math.PI * 2;
      const rr = ring === 0 ? 0.056 : 0.070;
      const tilt = ring === 0 ? 0.26 : 0.46;
      dum.position.set(Math.cos(a) * rr, 0.098, Math.sin(a) * rr);
      dum.rotation.order = "YXZ";
      dum.rotation.set(tilt, -a + Math.PI * 0.5, 0);
      dum.scale.set(1, 1, 1);
      dum.updateMatrix();
      fInst.setMatrixAt(i, dum.matrix);

      const tipR = rr + Math.sin(tilt) * 0.050;
      const tipY = 0.098 + Math.cos(tilt) * 0.050;
      dum.position.set(Math.cos(a) * tipR, tipY, Math.sin(a) * tipR);
      dum.scale.set(0.8, 1.55, 0.8);
      dum.updateMatrix();
      aInst.setMatrixAt(i, dum.matrix);
    }
    fInst.instanceMatrix.needsUpdate = true;
    aInst.instanceMatrix.needsUpdate = true;
    grp.add(fInst, aInst);
    return grp;
  }

  // Sleek hydrodynamic vertex-colored sculpted 3D fish (+X = head nose, -X = forked tail)
  function makeSculptedFish(opts = {}) {
    const len = opts.len || 0.34;
    const height = opts.height || len * 0.30;
    const width = opts.width || len * 0.16;
    const bend = opts.bend ?? 0.08;
    const style = opts.style || "koi"; // "koi" | "gold" | "angel" | "neon" | "mackerel" | "generic"
    const uSeg = opts.uSeg || 18;
    const vSeg = opts.vSeg || 14;
    const grp = new THREE.Group();

    const bodyGeo = raw(() => {
      const pos = [];
      const cols = [];
      const idx = [];
      const cA = new THREE.Color(opts.colorTop ?? 0xf46016);
      const cB = new THREE.Color(opts.colorMid ?? 0xfbf8f2);
      const cC = new THREE.Color(opts.colorBelly ?? 0xfefcf8);
      const cSpot = new THREE.Color(opts.spotHex ?? 0x1e1d1c);
      const tc = new THREE.Color();

      for (let i = 0; i <= uSeg; i++) {
        const t = i / uSeg; // 0 nose -> 1 tail peduncle
        const x = (0.5 - t) * len;
        let hy, wz;
        if (style === "angel") {
          hy = Math.sin(Math.pow(t, 0.72) * Math.PI) * height * 0.5 * (t < 0.75 ? 1.18 : 0.45) + 0.003;
          wz = Math.sin(Math.pow(t, 0.65) * Math.PI) * width * 0.5 + 0.002;
        } else {
          const headEnv = Math.sin(Math.pow(Math.min(1, t), 0.56) * Math.PI);
          const taper = 1 - 0.58 * Math.pow(t, 1.75);
          hy = Math.max(0.004, headEnv * taper * height * 0.58);
          wz = Math.max(0.003, headEnv * (1 - 0.68 * Math.pow(t, 1.55)) * width * 0.60);
        }
        const bendZ = Math.sin(t * Math.PI * 1.65) * len * bend * t;
        for (let j = 0; j <= vSeg; j++) {
          const a = (j / vSeg) * Math.PI * 2;
          const ca = Math.cos(a), sa = Math.sin(a);
          pos.push(x, sa * hy, ca * wz + bendZ);

          if (style === "koi") {
            const blotch = Math.sin(t * 9.5 + (opts.seed || 1)) + Math.cos(ca * 3.8 + t * 5.0);
            if (sa > -0.18 && blotch > 0.25) tc.copy(cA);
            else if (opts.sanke && sa > 0.25 && Math.sin(t * 19.0 - ca * 5.0) > 1.35) tc.copy(cSpot);
            else tc.copy(cB);
          } else if (style === "angel") {
            const stripe = (t > 0.14 && t < 0.23) || (t > 0.42 && t < 0.55) || (t > 0.72 && t < 0.83);
            tc.copy(stripe ? cA : cB);
          } else if (style === "neon") {
            if (Math.abs(sa - 0.18) < 0.34 && t < 0.78) tc.setHex(0x16d8ff);
            else if (t >= 0.46 && sa <= 0.18) tc.setHex(0xf2222c);
            else if (sa > 0.48) tc.setHex(0x185886);
            else tc.setHex(0xe8f4f8);
          } else if (style === "mackerel") {
            if (sa > 0.25) {
              const bar = Math.sin(t * 36 + sa * 5) > 0.22 ? 0.76 : 1.0;
              tc.setHex(0x1f4968).multiplyScalar(bar);
            } else if (sa > -0.25) {
              tc.lerpColors(new THREE.Color(0x6ea8c8), new THREE.Color(0xcce0ec), (0.25 - sa) * 2);
            } else {
              tc.setHex(0xedf4f8);
            }
          } else {
            if (sa >= 0) tc.lerpColors(cB, cA, sa);
            else tc.lerpColors(cB, cC, -sa);
          }
          cols.push(tc.r, tc.g, tc.b);
        }
      }
      const stride = vSeg + 1;
      for (let i = 0; i < uSeg; i++) {
        for (let j = 0; j < vSeg; j++) {
          const p0 = i * stride + j, p1 = p0 + 1, p2 = p0 + stride + 1, p3 = p0 + stride;
          idx.push(p0, p1, p2, p0, p2, p3);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
      setTypedIndex(g, new Uint16Array(idx));
      g.computeVertexNormals();
      return g;
    });

    const isMetallic = style === "mackerel";
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: isMetallic ? 0.20 : 0.26,
      metalness: isMetallic ? 0.62 : 0.08,
      clearcoat: 0.88,
      clearcoatRoughness: 0.08
    });
    grp.add(new THREE.Mesh(bodyGeo, bodyMat));

    const finMat = new THREE.MeshStandardMaterial({
      color: opts.finHex ?? (isMetallic ? 0x6b92ab : (style === "angel" ? 0xeae4d6 : 0xffb866)),
      roughness: 0.36,
      metalness: isMetallic ? 0.35 : 0.02,
      transparent: true,
      opacity: opts.finOpacity ?? 0.86,
      side: THREE.DoubleSide
    });

    // Forked caudal tail fin at -X peduncle
    const tailZ = Math.sin(Math.PI * 1.65) * len * bend;
    const tShape = new THREE.Shape();
    const tLen = len * (style === "gold" ? 0.36 : 0.27);
    const tSpan = height * (style === "angel" ? 0.54 : 0.62);
    tShape.moveTo(0, height * 0.08);
    tShape.quadraticCurveTo(-tLen * 0.55, tSpan * 0.92, -tLen, tSpan);
    tShape.quadraticCurveTo(-tLen * 0.55, 0, -tLen * 0.42, 0);
    tShape.quadraticCurveTo(-tLen * 0.55, 0, -tLen, -tSpan);
    tShape.quadraticCurveTo(-tLen * 0.55, -tSpan * 0.92, 0, -height * 0.08);
    tShape.closePath();
    const tail = new THREE.Mesh(raw(() => new THREE.ShapeGeometry(tShape, 6)), finMat);
    tail.position.set(-len * 0.47, 0, tailZ);
    tail.rotation.y = -bend * 1.8;
    grp.add(tail);

    // Swept dorsal crest fin
    const dShape = new THREE.Shape();
    if (style === "angel") {
      dShape.moveTo(len * 0.14, height * 0.38);
      dShape.quadraticCurveTo(-len * 0.05, height * 1.32, -len * 0.44, height * 1.24);
      dShape.quadraticCurveTo(-len * 0.26, height * 0.62, -len * 0.30, height * 0.24);
    } else {
      dShape.moveTo(len * 0.12, height * 0.42);
      dShape.quadraticCurveTo(-len * 0.02, height * 0.82, -len * 0.24, height * 0.66);
      dShape.lineTo(-len * 0.22, height * 0.28);
    }
    dShape.closePath();
    const dorsal = new THREE.Mesh(raw(() => new THREE.ShapeGeometry(dShape, 6)), finMat);
    dorsal.position.z = Math.sin(0.5 * Math.PI * 1.65) * len * bend * 0.35;
    grp.add(dorsal);

    if (style === "angel") {
      const aShape = new THREE.Shape();
      aShape.moveTo(len * 0.10, -height * 0.38);
      aShape.quadraticCurveTo(-len * 0.06, -height * 1.34, -len * 0.42, -height * 1.22);
      aShape.quadraticCurveTo(-len * 0.24, -height * 0.60, -len * 0.28, -height * 0.22);
      aShape.closePath();
      grp.add(new THREE.Mesh(raw(() => new THREE.ShapeGeometry(aShape, 6)), finMat));
    }

    // Paired pectoral side fins
    const pShape = new THREE.Shape();
    const pLen = len * (style === "koi" ? 0.26 : 0.20);
    pShape.moveTo(0, 0);
    pShape.quadraticCurveTo(-pLen * 0.38, pLen * 0.56, -pLen, pLen * 0.34);
    pShape.quadraticCurveTo(-pLen * 0.72, -pLen * 0.12, 0, -pLen * 0.10);
    pShape.closePath();
    const pGeo = raw(() => new THREE.ShapeGeometry(pShape, 5));
    for (const sz of [-1, 1]) {
      const pf = new THREE.Mesh(pGeo, finMat);
      pf.position.set(len * 0.16, -height * 0.14, sz * width * 0.44);
      pf.rotation.set(sz * 1.18, sz * 0.35, -0.22);
      grp.add(pf);
    }

    // Glossy 3D eyes
    const irisMat = new THREE.MeshStandardMaterial({ color: 0xf4f2e8, roughness: 0.2 });
    const pupilMat = new THREE.MeshPhysicalMaterial({ color: 0x0d0f12, roughness: 0.05, clearcoat: 1.0 });
    const eyeR = Math.max(0.008, height * 0.115);
    const eyeGeo = raw(() => new THREE.SphereGeometry(eyeR, 8, 6));
    const pupGeo = raw(() => new THREE.SphereGeometry(eyeR * 0.64, 7, 5));
    for (const sz of [-1, 1]) {
      const ey = new THREE.Mesh(eyeGeo, irisMat);
      ey.position.set(len * 0.34, height * 0.10, sz * width * 0.31);
      const pu = new THREE.Mesh(pupGeo, pupilMat);
      pu.position.set(len * 0.346, height * 0.104, sz * (width * 0.31 + eyeR * 0.48));
      grp.add(ey, pu);
    }

    return grp;
  }

  // =========================================================================
  // 1. FISHING BOAT (Clinker-Planked Curved Rowboat Skiff, Oars & Anchor)
  // =========================================================================
  function buildFishingBoat() {
    const group = new THREE.Group();
    const idleParts = [];

    // Sparkling rippled glossy teal cove pad
    const waterPad = H.createTerrainPad(1.98, 1.38, {
      topY: GROUND_Y,
      skirtY: -0.09,
      bevel: 0.24,
      roundness: 0.72,
      bumpAmp: 0.012,
      mat: makeWaterMat("#1e7c90", { seed: 4101, repX: 2, repY: 2 })
    });
    group.add(waterPad);
    // Crisp glossy rippled highlight skim + faint hull waterline foam halo
    const foamMat = new THREE.MeshStandardMaterial({ color: 0xdff6fa, roughness: 0.25, transparent: true, opacity: 0.62, depthWrite: false });
    foamMat.userData.noCastShadow = true;
    const foamHalo = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.92, 0.022, 6, 48)), foamMat);
    foamHalo.rotation.x = Math.PI * 0.5;
    foamHalo.scale.set(1.24, 0.50, 1);
    foamHalo.position.y = GROUND_Y + 0.015;
    group.add(foamHalo);

    // Nested roll + pitch gentle floating pivot
    const boatRoll = new THREE.Group();
    boatRoll.position.set(0, GROUND_Y + 0.02, 0);
    const boat = new THREE.Group();
    boatRoll.add(boat);
    group.add(boatRoll);
    idleParts.push({ mesh: boatRoll, axis: "z", base: 0, freq: 1.25, amp: 0.042, phase: 0.0 });
    idleParts.push({ mesh: boat, axis: "x", base: 0, freq: 1.58, amp: 0.048, phase: 0.85 });

    const hullWood = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#8f5932", { horizontal: true, boards: 9, seed: 4102 }), roughness: 0.58, side: THREE.DoubleSide });
    const innerOak = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#b9844c", { horizontal: true, boards: 7, seed: 4103 }), roughness: 0.68, side: THREE.DoubleSide });
    const trimWood = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#5c3318", { horizontal: true, boards: 4, seed: 4104 }), roughness: 0.50 });
    const oarWood = new THREE.MeshStandardMaterial({ color: 0xcfa066, roughness: 0.58 });
    const bladeStripe = new THREE.MeshStandardMaterial({ color: 0x224f78, roughness: 0.52 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xdab048, roughness: 0.26, metalness: 0.88 });
    const rustIron = new THREE.MeshStandardMaterial({ color: 0x4b3830, roughness: 0.72, metalness: 0.66 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xcab07e, roughness: 0.92 });

    // Boat beam/sheer profile functions: u = 0 (pointed bow at +X) .. u = 1 (flat transom stern at -X)
    const L = 2.38, maxBeam = 0.50;
    function halfBeam(u) {
      if (u <= 0.54) {
        return maxBeam * Math.pow(Math.sin((u / 0.54) * Math.PI * 0.5), 0.76);
      }
      const st = (u - 0.54) / 0.46;
      return maxBeam * (1 - 0.36 * st * st);
    }
    function keelY(u) {
      return 0.02 + Math.pow(Math.max(0, 0.28 - u) / 0.28, 2.2) * 0.22 + Math.pow(Math.max(0, u - 0.78) / 0.22, 2.0) * 0.08;
    }
    function sheerY(u) {
      return 0.41 + Math.pow(1 - u, 2.3) * 0.16 + Math.pow(Math.max(0, u - 0.65) / 0.35, 1.9) * 0.06;
    }
    function hullPt(u, v, side, thickOff = 0) {
      const x = (0.5 - u) * L;
      const hb = Math.max(0.004, halfBeam(u) * Math.pow(v, 0.56));
      const strakeJog = thickOff >= 0 ? (Math.floor(v * 6) % 2) * 0.008 + ((v * 6) % 1) * 0.007 : 0;
      const ky = keelY(u);
      const sy = sheerY(u);
      const y = THREE.MathUtils.lerp(ky, sy, Math.pow(v, 1.25));
      const z = side * (hb + strakeJog + thickOff);
      return [x, y, z];
    }

    function buildHullShell(side, thickOff, mat) {
      const uSeg = 36, vSeg = 24;
      const pos = [], uvs = [], idx = [];
      for (let i = 0; i <= uSeg; i++) {
        const u = i / uSeg;
        for (let j = 0; j <= vSeg; j++) {
          const v = j / vSeg;
          const [x, y, z] = hullPt(u, v, side, thickOff);
          pos.push(x, y, z);
          uvs.push(u * 2.2, v);
        }
      }
      const stride = vSeg + 1;
      for (let i = 0; i < uSeg; i++) {
        for (let j = 0; j < vSeg; j++) {
          const a = i * stride + j, b = a + 1, c = a + stride + 1, d = a + stride;
          if ((side > 0) === (thickOff >= 0)) idx.push(a, b, c, a, c, d);
          else idx.push(a, c, b, a, d, c);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      setTypedIndex(g, new Uint16Array(idx));
      g.computeVertexNormals();
      return new THREE.Mesh(g, mat);
    }

    for (const side of [-1, 1]) {
      boat.add(buildHullShell(side, 0.0, hullWood));
      boat.add(buildHullShell(side, -0.026, innerOak));
      // Raised sheerline mahogany gunwale cap & lower overlapping rub-rail strake
      const gunPts = [];
      const rubPts = [];
      for (let i = 0; i <= 24; i++) {
        const u = i / 24;
        gunPts.push(new THREE.Vector3(...hullPt(u, 1.0, side, -0.008)));
        rubPts.push(new THREE.Vector3(...hullPt(u, 0.72, side, 0.012)));
      }
      boat.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(gunPts), 36, 0.026, 8, false), trimWood));
      boat.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rubPts), 32, 0.012, 6, false)), trimWood));
    }

    // Flat solid beveled mahogany transom stern at u = 1
    const tShape = new THREE.Shape();
    const tSegs = 12;
    for (let i = -tSegs; i <= tSegs; i++) {
      const s = i < 0 ? -1 : 1;
      const v = Math.abs(i) / tSegs;
      const [, y, z] = hullPt(1.0, v, s, 0.0);
      if (i === -tSegs) tShape.moveTo(z, y);
      else tShape.lineTo(z, y);
    }
    tShape.closePath();
    const transomGeo = new THREE.ExtrudeGeometry(tShape, { depth: 0.036, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 1 });
    transomGeo.rotateY(Math.PI * 0.5);
    const transom = new THREE.Mesh(transomGeo, trimWood);
    transom.position.x = -L * 0.5 - 0.015;
    boat.add(transom);

    // Sweeping outer mahogany keel & curved bow stem post
    const kPts = [];
    for (let i = 0; i <= 18; i++) {
      const u = i / 18;
      kPts.push(new THREE.Vector3((0.5 - u) * L, keelY(u) - 0.012, 0));
    }
    kPts.unshift(new THREE.Vector3(L * 0.5 + 0.025, sheerY(0) + 0.02, 0));
    boat.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(kPts), 32, 0.024, 8, false), trimWood));

    // 7 curved inner bent-oak rib frame timbers
    for (let r = 1; r <= 7; r++) {
      const u = 0.14 + (r / 8) * 0.78;
      const rPts = [];
      for (let k = -8; k <= 8; k++) {
        const s = k < 0 ? -1 : 1;
        const v = Math.abs(k) / 8;
        rPts.push(new THREE.Vector3(...hullPt(u, v, s, -0.028)));
      }
      boat.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rPts), 18, 0.014, 6, false)), trimWood));
    }

    // Slatted interior duckboard floor grate
    for (let s = -2; s <= 2; s++) {
      const z = s * 0.072;
      const fLen = 1.48 - Math.abs(s) * 0.18;
      boat.add(new THREE.Mesh(raw(() => HP.createBeveledBox(fLen, 0.018, 0.058, 0.004, 1)), innerOak).translateX(-0.08).translateY(0.115).translateZ(z));
    }

    // 3 horizontal beveled oak rowing thwart bench seats (fore, mid, stern) + bow triangular forepeak deck
    for (const [u, wid] of [[0.27, 0.21], [0.53, 0.25], [0.80, 0.23]]) {
      const span = halfBeam(u) * 1.84;
      const y = sheerY(u) - 0.095;
      boat.add(makeBox(wid, 0.032, span, innerOak, (0.5 - u) * L, y, 0));
    }
    const bowShape = new THREE.Shape();
    bowShape.moveTo(L * 0.5, 0);
    const [bx, by, bz] = hullPt(0.18, 0.94, 1, -0.02);
    bowShape.lineTo(bx, bz);
    bowShape.lineTo(bx, -bz);
    bowShape.closePath();
    const bowDeck = new THREE.Mesh(raw(() => new THREE.ExtrudeGeometry(bowShape, { depth: 0.028, bevelEnabled: false }).rotateX(-Math.PI * 0.5)), trimWood);
    bowDeck.position.y = by - 0.01;
    boat.add(bowDeck);

    // Brass U-shaped side oarlocks & pair of carved tapered wooden oars with flat paddle blades
    const oarlockX = -0.04;
    const oarlockY = sheerY(0.52) + 0.03;
    const oarlockZ = halfBeam(0.52) - 0.006;
    for (const sz of [-1, 1]) {
      const ol = new THREE.Group();
      ol.position.set(oarlockX, oarlockY, sz * oarlockZ);
      ol.add(makeCyl(0.012, 0.014, 0.045, 8, brassMat, 0, 0.01, 0));
      const horn = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.028, 0.0075, 7, 16, Math.PI)), brassMat);
      horn.rotation.set(Math.PI, Math.PI * 0.5, 0);
      horn.position.y = 0.056;
      ol.add(horn);
      boat.add(ol);

      // Tapered carved wooden oar angled neatly along gunwale & extending slightly astern
      const oar = new THREE.Group();
      oar.position.set(oarlockX, oarlockY + 0.048, sz * (oarlockZ - 0.02));
      oar.rotation.set(sz * 0.06, sz * 0.14, 0.02);
      oar.add(makeCyl(0.016, 0.019, 1.56, 12, oarWood, -0.22, 0, 0).rotateZ(Math.PI * 0.5));
      // Leather sleeve collar & turned grip handle
      oar.add(makeCyl(0.023, 0.023, 0.14, 12, trimWood, 0.0, 0, 0).rotateZ(Math.PI * 0.5));
      oar.add(makeCyl(0.013, 0.016, 0.16, 10, trimWood, 0.62, 0, 0).rotateZ(Math.PI * 0.5));
      // Flat sculpted rounded paddle blade with crisp navy accent band
      const bSh = new THREE.Shape();
      bSh.moveTo(0, -0.020);
      bSh.quadraticCurveTo(-0.24, -0.068, -0.44, -0.062);
      bSh.absarc(-0.44, 0, 0.062, -Math.PI * 0.5, Math.PI * 0.5, true);
      bSh.quadraticCurveTo(-0.24, 0.068, 0, 0.020);
      bSh.closePath();
      const bGeo = raw(() => {
        const g = new THREE.ExtrudeGeometry(bSh, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 1 });
        g.rotateX(Math.PI * 0.5);
        return g;
      });
      oar.add(new THREE.Mesh(bGeo, oarWood).translateX(-0.96).translateY(0.007));
      oar.add(new THREE.Mesh(raw(() => new THREE.BoxGeometry(0.068, 0.023, 0.118)), bladeStripe).translateX(-1.31));
      boat.add(oar);
    }

    // Coiled braided hemp bow rope & rusty miniature iron fluke anchor on bow forepeak
    const bowCoil = makeCoiledRope(0.115, 3, 0.016, ropeMat);
    bowCoil.position.set(0.92, by + 0.02, 0.0);
    boat.add(bowCoil);

    const anchor = new THREE.Group();
    anchor.position.set(0.68, by + 0.01, -0.14);
    anchor.rotation.set(1.26, 0.42, -0.58);
    anchor.scale.setScalar(0.86);
    anchor.add(makeCyl(0.014, 0.016, 0.34, 8, rustIron, 0, 0.17, 0));
    anchor.add(makeCyl(0.010, 0.010, 0.22, 8, rustIron, 0, 0.28, 0).rotateZ(Math.PI * 0.5));
    const flukeArc = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.12, 0.013, 7, 18, Math.PI)), rustIron);
    flukeArc.rotation.z = Math.PI;
    flukeArc.position.y = 0.12;
    anchor.add(flukeArc);
    for (const sx of [-1, 1]) {
      const tip = new THREE.Mesh(raw(() => new THREE.ConeGeometry(0.032, 0.068, 4)), rustIron);
      tip.position.set(sx * 0.125, 0.135, 0);
      tip.rotation.z = sx * -0.18;
      anchor.add(tip);
    }
    anchor.add(new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.028, 0.007, 6, 12)), rustIron).translateY(0.36));
    boat.add(anchor);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 2. FISHING DOCK (Weathered Timber L-Shaped Dock on 8 Mossy Pilings)
  // =========================================================================
  function buildFishingDock() {
    const group = new THREE.Group();
    const rng = H.mulberry32(4201);

    // Sandy pebbled shallow pond bed beneath translucent rippled water
    const bedPad = H.createTerrainPad(2.08, 1.98, {
      topY: 0.02,
      skirtY: -0.10,
      bevel: 0.24,
      roundness: 0.58,
      mat: new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#7a7254", { seed: 4202 }), roughness: 0.96 })
    });
    group.add(bedPad);
    // Shoreline mossy bank hugging rear-left corner (-Z)
    const bank = H.createTerrainPad(1.22, 0.56, {
      topY: GROUND_Y + 0.16,
      skirtY: -0.06,
      bevel: 0.28,
      roundness: 0.65
    });
    bank.position.set(-0.46, 0, -1.32);
    group.add(bank);
    addCattailClump(group, -1.28, GROUND_Y + 0.08, -1.16, 4, 4210);
    addCattailClump(group, 0.56, GROUND_Y + 0.04, -1.36, 3, 4214);

    // Translucent rippled teal-aqua lakeside pond water sheet
    const waterY = GROUND_Y + 0.02;
    const waterSurf = makeRippledWaterPlane(1.92, 1.82, waterY, makeWaterMat("#208c9e", { seed: 4203, transparent: true, opacity: 0.30, depthWrite: false, doubleSide: true }), 46, 0.012, true, 4);
    group.add(waterSurf);

    // Submerged river pebbles showing depth under water
    const pebGeo = HP.createDisplacedRock(0.068, 2, 4220, 0.04, 0.09);
    const pebInst = new THREE.InstancedMesh(pebGeo, new THREE.MeshStandardMaterial({ color: 0x6f756a, roughness: 0.88 }), 28);
    const dum = new THREE.Object3D();
    for (let i = 0; i < 28; i++) {
      dum.position.set((rng() - 0.5) * 2.9, 0.03, (rng() - 0.5) * 2.7);
      dum.scale.set(1.3 + rng() * 0.6, 0.42, 0.95 + rng() * 0.45);
      dum.rotation.y = rng() * Math.PI * 2;
      dum.updateMatrix();
      pebInst.setMatrixAt(i, dum.matrix);
    }
    pebInst.instanceMatrix.needsUpdate = true;
    group.add(pebInst);

    const plankMat1 = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#b09c80", { horizontal: true, boards: 4, seed: 4204 }), roughness: 0.84 });
    const plankMat2 = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#9c896f", { horizontal: true, boards: 4, seed: 4205 }), roughness: 0.88 });
    const pilingMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#75634e", { horizontal: false, boards: 8, seed: 4206 }), roughness: 0.90 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2a2d30, roughness: 0.46, metalness: 0.78 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd0a242, roughness: 0.30, metalness: 0.84 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xc5ab79, roughness: 0.92 });
    const galvMat = new THREE.MeshStandardMaterial({ map: H.makeMetalTexture("#9fa9b0", { seed: 4207 }), roughness: 0.34, metalness: 0.82 });

    const deckY = GROUND_Y + 0.42;
    // 8 thick barnacle-darkened mossy round cedar pilings supporting the L-shaped dock
    const pilingCoords = [
      [-0.96, -1.08, 0.66], [0.02, -1.08, 0.66],
      [-0.96, -0.06, 0.68], [0.02, -0.06, 0.68],
      [-0.96, 0.98, 0.98],  [0.02, 0.98, 0.68],
      [1.16, 0.04, 1.32],   [1.16, 0.98, 0.96] // [1.16, 0.04] is tall bollard topped with glowing lantern!
    ];
    pilingCoords.forEach(([px, pz, ph], idx) => {
      const p = makeBarnaclePiling(0.095, ph, waterY - 0.01, pilingMat, 4240 + idx * 7);
      p.position.set(px, 0.0, pz);
      group.add(p);
    });

    // Under-deck longitudinal & transverse stringer beams
    for (const sx of [-0.90, -0.47, -0.04]) {
      group.add(makeBox(0.085, 0.11, 2.28, pilingMat, sx, deckY - 0.075, -0.05));
    }
    for (const sz of [0.10, 0.52, 0.94]) {
      group.add(makeBox(1.36, 0.11, 0.085, pilingMat, 0.60, deckY - 0.075, sz));
    }

    // Spaced individual beveled deck planks along main runway (14 planks) & right L-wing (9 planks)
    const nails = [];
    for (let i = 0; i < 14; i++) {
      const pz = -1.16 + i * 0.172;
      const pm = i % 3 === 0 ? plankMat2 : plankMat1;
      const pl = new THREE.Mesh(raw(() => HP.createBeveledBox(1.16, 0.044, 0.148, 0.008, 1)), pm);
      pl.position.set(-0.47, deckY, pz);
      pl.rotation.y = (rng() - 0.5) * 0.012;
      group.add(pl);
      nails.push([-0.90, deckY + 0.024, pz], [-0.04, deckY + 0.024, pz]);
    }
    for (let i = 0; i < 9; i++) {
      const px = 0.20 + i * 0.142;
      const pm = i % 2 === 0 ? plankMat1 : plankMat2;
      const pl = new THREE.Mesh(raw(() => HP.createBeveledBox(0.122, 0.044, 1.06, 0.008, 1)), pm);
      pl.position.set(px, deckY, 0.52);
      group.add(pl);
      nails.push([px, deckY + 0.024, 0.10], [px, deckY + 0.024, 0.94]);
    }
    const nailGeo = raw(() => new THREE.CylinderGeometry(0.008, 0.008, 0.006, 5));
    const nailInst = new THREE.InstancedMesh(nailGeo, instMat(ironMat), nails.length);
    for (let i = 0; i < nails.length; i++) {
      dum.position.set(nails[i][0], nails[i][1], nails[i][2]);
      dum.rotation.set(0, 0, 0);
      dum.scale.set(1, 1, 1);
      dum.updateMatrix();
      nailInst.setMatrixAt(i, dum.matrix);
    }
    nailInst.instanceMatrix.needsUpdate = true;
    group.add(nailInst);

    // Mooring rope cleats & coiled hemp line
    function addCleat(x, z, rotY) {
      const cg = new THREE.Group();
      cg.position.set(x, deckY + 0.022, z);
      cg.rotation.y = rotY;
      cg.add(makeBox(0.12, 0.018, 0.046, ironMat, 0, 0.009, 0));
      cg.add(makeCyl(0.014, 0.016, 0.042, 8, ironMat, -0.028, 0.032, 0));
      cg.add(makeCyl(0.014, 0.016, 0.042, 8, ironMat, 0.028, 0.032, 0));
      cg.add(makeCyl(0.012, 0.012, 0.22, 8, ironMat, 0, 0.056, 0).rotateZ(Math.PI * 0.5));
      group.add(cg);
    }
    addCleat(-0.02, -0.46, Math.PI * 0.5);
    addCleat(0.62, 0.98, 0);
    const coil = makeCoiledRope(0.145, 3, 0.018, ropeMat);
    coil.position.set(0.42, deckY + 0.022, 0.78);
    group.add(coil);

    // Tall corner bollard wrapped in spiral hemp rope & topped with glowing brass storm lantern
    for (let w = 0; w < 5; w++) {
      const rRing = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.104, 0.014, 7, 22)), ropeMat);
      rRing.rotation.x = Math.PI * 0.5;
      rRing.position.set(1.16, deckY + 0.34 + w * 0.026, 0.04);
      group.add(rRing);
    }
    const lan = makeStormLantern(0.95, brassMat);
    lan.position.set(1.16, 1.32, 0.04);
    group.add(lan);

    // Wooden/olive hinged tackle box + red-white bobber accent
    const tBox = new THREE.Group();
    tBox.position.set(-0.62, deckY + 0.022, 0.48);
    tBox.rotation.y = 0.36;
    const oliveMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#486944", { horizontal: true, boards: 3, seed: 4280 }), roughness: 0.58 });
    tBox.add(makeBox(0.36, 0.16, 0.21, oliveMat, 0, 0.08, 0));
    tBox.add(makeBox(0.375, 0.055, 0.225, new THREE.MeshStandardMaterial({ color: 0xd9cbb0, roughness: 0.55 }), 0, 0.18, 0));
    for (const sx of [-0.11, 0.11]) tBox.add(makeBox(0.028, 0.045, 0.014, brassMat, sx, 0.155, 0.116));
    const hArc = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.068, 0.010, 6, 16, Math.PI)), brassMat);
    hArc.position.y = 0.205;
    tBox.add(hArc);
    group.add(tBox);

    // Galvanized ribbed metal bait bucket with arching wire bail handle
    const bkt = new THREE.Group();
    bkt.position.set(-0.22, deckY + 0.022, 0.62);
    bkt.add(makeCyl(0.145, 0.112, 0.26, 22, galvMat, 0, 0.13, 0));
    const bWater = new THREE.Mesh(raw(() => new THREE.CircleGeometry(0.134, 20)), makeWaterMat("#28a0b2", { seed: 4288 }));
    bWater.rotation.x = -Math.PI * 0.5;
    bWater.position.y = 0.242;
    bkt.add(bWater);
    const bail = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.148, 0.007, 6, 20, Math.PI)), ironMat);
    bail.position.y = 0.24;
    bail.rotation.x = 0.32;
    bkt.add(bail);
    group.add(bkt);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 3. FISHING ROD (Hero Flexed Spinning Rod, Cork Grip, Reel, Bobber & Spoon)
  // =========================================================================
  function buildFishingRod() {
    const group = new THREE.Group();
    const idleParts = [];

    // Split mossy riverbank & shimmering clearcoat cove water plinth
    const waterPad = H.createTerrainPad(1.56, 1.32, {
      topY: GROUND_Y,
      skirtY: -0.09,
      bevel: 0.22,
      roundness: 0.72,
      bumpAmp: 0.01,
      mat: makeWaterMat("#208c9e", { seed: 4301, repX: 2, repY: 2 })
    });
    group.add(waterPad);
    const bank = H.createTerrainPad(0.86, 0.96, {
      topY: GROUND_Y + 0.12,
      skirtY: -0.07,
      bevel: 0.30,
      roundness: 0.80
    });
    bank.position.set(-0.62, 0, -0.04);
    group.add(bank);
    addCattailClump(group, -1.06, GROUND_Y + 0.10, -0.44, 3, 4308);

    // Mossy riverbank granite boulders propping the angling rod
    const rockMain = new THREE.Mesh(HP.createDisplacedRock(0.38, 3, 4311, 0.06, 0.13), new THREE.MeshStandardMaterial({ color: 0x7e7d75, roughness: 0.86 }));
    rockMain.scale.set(1.18, 0.92, 0.96);
    rockMain.position.set(-0.46, GROUND_Y + 0.34, -0.02);
    const rockSub = new THREE.Mesh(HP.createDisplacedRock(0.22, 2, 4319, 0.05, 0.11), new THREE.MeshStandardMaterial({ color: 0x6f7468, roughness: 0.88 }));
    rockSub.scale.set(1.25, 0.65, 1.0);
    rockSub.position.set(-0.88, GROUND_Y + 0.20, 0.26);
    const mossCap = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.26, 16, 10)), new THREE.MeshStandardMaterial({ color: 0x4b7d2e, roughness: 0.92 }));
    mossCap.scale.set(1.15, 0.30, 0.92);
    mossCap.position.set(-0.48, GROUND_Y + 0.66, -0.04);
    group.add(rockMain, rockSub, mossCap);

    // Segmented tan cork canvas texture
    const corkTex = H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#c99f6a";
      ctx.fillRect(0, 0, w, h);
      const cr = H.mulberry32(4325);
      for (let y = 0; y < h; y += 28) {
        ctx.fillStyle = "rgba(96,62,28,0.34)";
        ctx.fillRect(0, y, w, 2);
      }
      for (let i = 0; i < 650; i++) {
        ctx.fillStyle = cr() < 0.5 ? "rgba(92,58,24,0.28)" : "rgba(244,218,176,0.24)";
        ctx.fillRect(cr() * w, cr() * h, 3 + cr() * 6, 1.8 + cr() * 3);
      }
    });
    const corkMat = new THREE.MeshStandardMaterial({ map: corkTex, roughness: 0.84 });
    const gunmetalMat = new THREE.MeshStandardMaterial({ color: 0x2d343b, roughness: 0.28, metalness: 0.86 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce4ea, roughness: 0.14, metalness: 0.96 });
    const blankMat = new THREE.MeshPhysicalMaterial({ color: 0x165e4c, roughness: 0.20, metalness: 0.34, clearcoat: 0.96 });
    const goldWrap = new THREE.MeshStandardMaterial({ color: 0xe2b646, roughness: 0.26, metalness: 0.90 });

    // Rod axis lower straight handle assembly propped angled upward-right across the main boulder
    const handleG = new THREE.Group();
    const basePos = new THREE.Vector3(-0.98, GROUND_Y + 0.20, 0.14);
    const tiltAng = -0.64; // tilted right from vertical +Y
    handleG.position.copy(basePos);
    handleG.rotation.z = tiltAng;

    // Butt cap & contoured segmented cork handle grip + fore-grip
    handleG.add(makeCyl(0.036, 0.032, 0.055, 18, gunmetalMat, 0, 0.028, 0));
    const gripPts = [
      new THREE.Vector2(0.032, 0.05),
      new THREE.Vector2(0.036, 0.16),
      new THREE.Vector2(0.031, 0.28),
      new THREE.Vector2(0.038, 0.38),
      new THREE.Vector2(0.030, 0.45)
    ];
    handleG.add(new THREE.Mesh(HP.createSmoothLathe(gripPts, 28, 2), corkMat));
    // Brushed anodized locking reel seat with knurled threaded collar rings
    handleG.add(makeCyl(0.029, 0.029, 0.18, 20, gunmetalMat, 0, 0.54, 0));
    for (const ry of [0.46, 0.62]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.033, 0.008, 8, 22), goldWrap);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.y = ry;
      handleG.add(ring);
    }
    const forePts = [
      new THREE.Vector2(0.033, 0.63),
      new THREE.Vector2(0.031, 0.72),
      new THREE.Vector2(0.023, 0.79)
    ];
    handleG.add(new THREE.Mesh(HP.createSmoothLathe(forePts, 24, 2), corkMat));

    // Detailed spinning fishing reel mounted cleanly underneath (+X local = underside of right-leaning rod)
    const reel = new THREE.Group();
    reel.position.set(0.03, 0.54, 0);
    // Mounting foot & angled stem arm
    reel.add(makeBox(0.018, 0.11, 0.024, gunmetalMat, 0, 0, 0));
    const stem = makeBox(0.115, 0.028, 0.022, chromeMat, 0.056, -0.025, 0);
    stem.rotation.z = -0.35;
    reel.add(stem);
    // Gear housing body
    const rBody = new THREE.Mesh(new THREE.SphereGeometry(0.062, 18, 14), gunmetalMat);
    rBody.scale.set(0.88, 1.32, 0.76);
    rBody.position.set(0.125, -0.068, 0);
    reel.add(rBody);
    // Tapered aluminum line spool facing up along the rod (+Y) wound with translucent mono line
    reel.add(makeCyl(0.056, 0.056, 0.014, 22, chromeMat, 0.132, 0.015, 0));
    reel.add(makeCyl(0.048, 0.050, 0.072, 22, new THREE.MeshStandardMaterial({ color: 0xbce6ee, roughness: 0.25, metalness: 0.35 }), 0.132, 0.056, 0));
    reel.add(makeCyl(0.058, 0.052, 0.016, 22, chromeMat, 0.132, 0.098, 0));
    reel.add(makeCyl(0.026, 0.032, 0.022, 14, goldWrap, 0.132, 0.114, 0)); // drag knob
    // Spoked chrome bail wire loop arching gracefully over the spool
    for (const sz of [-1, 1]) {
      reel.add(makeBox(0.018, 0.095, 0.016, gunmetalMat, 0.132, 0.032, sz * 0.066));
    }
    const bailWire = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.068, 0.0055, 7, 22, Math.PI)), chromeMat);
    bailWire.rotation.set(0, Math.PI * 0.5, 0.35);
    bailWire.position.set(0.132, 0.075, 0);
    reel.add(bailWire);
    // Side crank arm handle with turned walnut knob
    reel.add(makeCyl(0.012, 0.012, 0.09, 8, chromeMat, 0.125, -0.068, 0.062).rotateX(Math.PI * 0.5));
    reel.add(makeBox(0.018, 0.11, 0.014, chromeMat, 0.125, -0.112, 0.105));
    reel.add(makeCyl(0.018, 0.016, 0.058, 12, new THREE.MeshStandardMaterial({ color: 0x5c361c, roughness: 0.55 }), 0.125, -0.16, 0.132).rotateX(Math.PI * 0.5));
    handleG.add(reel);
    group.add(handleG);

    // Compute exact world position where fore-grip meets curved tapered carbon-emerald blank
    const dirX = -Math.sin(tiltAng), dirY = Math.cos(tiltAng);
    const blankStart = new THREE.Vector3(basePos.x + dirX * 0.78, basePos.y + dirY * 0.78, 0.14);
    const blankCurve = new THREE.CatmullRomCurve3([
      blankStart,
      new THREE.Vector3(blankStart.x + dirX * 0.58, blankStart.y + dirY * 0.58, 0.14),
      new THREE.Vector3(0.06, GROUND_Y + 1.88, 0.13),
      new THREE.Vector3(0.54, GROUND_Y + 2.02, 0.11),
      new THREE.Vector3(0.84, GROUND_Y + 1.82, 0.10)
    ]);

    // Custom smooth tapered loft along curved flexed rod blank
    const bSegU = 44, bSegR = 14;
    const frames = blankCurve.computeFrenetFrames(bSegU, false);
    const bPos = [], bIdx = [];
    for (let i = 0; i <= bSegU; i++) {
      const t = i / bSegU;
      const ctr = blankCurve.getPointAt(t);
      const r = THREE.MathUtils.lerp(0.022, 0.0052, Math.pow(t, 0.85));
      for (let j = 0; j <= bSegR; j++) {
        const a = (j / bSegR) * Math.PI * 2;
        const n = frames.normals[i], bn = frames.binormals[i];
        bPos.push(
          ctr.x + (n.x * Math.cos(a) + bn.x * Math.sin(a)) * r,
          ctr.y + (n.y * Math.cos(a) + bn.y * Math.sin(a)) * r,
          ctr.z + (n.z * Math.cos(a) + bn.z * Math.sin(a)) * r
        );
      }
    }
    const bStride = bSegR + 1;
    for (let i = 0; i < bSegU; i++) {
      for (let j = 0; j < bSegR; j++) {
        const p0 = i * bStride + j, p1 = p0 + 1, p2 = p0 + bStride + 1, p3 = p0 + bStride;
        bIdx.push(p0, p2, p1, p0, p3, p2);
      }
    }
    const blankGeo = new THREE.BufferGeometry();
    blankGeo.setAttribute("position", new THREE.Float32BufferAttribute(bPos, 3));
    setTypedIndex(blankGeo, new Uint16Array(bIdx));
    blankGeo.computeVertexNormals();
    group.add(new THREE.Mesh(blankGeo, blankMat));

    // 7 tiny chrome ring line guides along underside of flexed blank
    const guideFracs = [0.12, 0.27, 0.42, 0.56, 0.70, 0.84, 0.995];
    const linePts = [
      new THREE.Vector3(basePos.x + dirX * 0.64 + dirY * 0.14, basePos.y + dirY * 0.64 - dirX * 0.14, 0.14)
    ];
    guideFracs.forEach((f, idx) => {
      const pt = blankCurve.getPointAt(f);
      const tan = blankCurve.getTangentAt(f);
      const under = new THREE.Vector3(tan.y, -tan.x, 0).normalize();
      const ringR = THREE.MathUtils.lerp(0.030, 0.011, idx / 6);
      const standLen = THREE.MathUtils.lerp(0.044, 0.014, idx / 6);
      const eyePos = pt.clone().addScaledVector(under, standLen + ringR * 0.4);
      linePts.push(eyePos);

      // Gold thread wrap collar on blank
      const wrap = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.023 - f * 0.016, 0.023 - f * 0.016, 0.028, 10)), goldWrap);
      wrap.position.copy(pt);
      wrap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan);
      group.add(wrap);
      // Standoff strut & chrome eye ring
      const leg = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.0032, 0.0032, standLen, 5)), chromeMat);
      leg.position.lerpVectors(pt, eyePos, 0.5);
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), under);
      group.add(leg);
      const eye = new THREE.Mesh(raw(() => new THREE.TorusGeometry(ringR, 0.0036, 7, 16)), chromeMat);
      eye.position.copy(eyePos);
      eye.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
      group.add(eye);
    });

    // Taut curving monofilament line dropping from rod tip down to glossy bobber & silver spoon lure
    const tipEye = linePts[linePts.length - 1];
    const bobberY = GROUND_Y + 0.34;
    linePts.push(new THREE.Vector3(tipEye.x + 0.05, bobberY + 0.68, tipEye.z));
    linePts.push(new THREE.Vector3(tipEye.x + 0.02, bobberY + 0.06, tipEye.z));
    const monoMat = new THREE.MeshStandardMaterial({ color: 0xe6f8fc, roughness: 0.15, transparent: true, opacity: 0.78 });
    group.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(linePts), 52, 0.0038, 5, false)), monoMat));

    // Gently nodding classic glossy red-and-white spherical bobber float + gleaming silver spoon lure
    const bobPiv = new THREE.Group();
    bobPiv.position.set(tipEye.x + 0.02, bobberY + 0.06, tipEye.z);
    group.add(bobPiv);
    idleParts.push({ mesh: bobPiv, axis: "z", base: 0, freq: 2.2, amp: 0.085, phase: 0.2 });

    const redGloss = new THREE.MeshPhysicalMaterial({ color: 0xdc2228, roughness: 0.12, clearcoat: 1.0, clearcoatRoughness: 0.04 });
    const whiteGloss = new THREE.MeshPhysicalMaterial({ color: 0xfbfaf6, roughness: 0.14, clearcoat: 1.0, clearcoatRoughness: 0.04 });
    const bTop = new THREE.Mesh(new THREE.SphereGeometry(0.082, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), redGloss);
    const bBot = new THREE.Mesh(new THREE.SphereGeometry(0.082, 24, 14, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), whiteGloss);
    bTop.position.y = -0.075;
    bBot.position.y = -0.075;
    bobPiv.add(bTop, bBot);
    bobPiv.add(makeCyl(0.014, 0.014, 0.042, 10, whiteGloss, 0, 0.014, 0));
    bobPiv.add(makeCyl(0.014, 0.014, 0.042, 10, redGloss, 0, -0.165, 0));

    // Short leader line & hammered silver spoon lure + curved J-hook dangling below float
    bobPiv.add(new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.0028, 0.0028, 0.16, 5)), monoMat).translateY(-0.245));
    const spoon = new THREE.Mesh(new THREE.SphereGeometry(0.044, 14, 10), chromeMat);
    spoon.scale.set(0.56, 1.38, 0.22);
    spoon.position.set(0, -0.34, 0);
    spoon.rotation.y = 0.42;
    bobPiv.add(spoon);
    const hookC = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.39, 0),
      new THREE.Vector3(0, -0.46, 0),
      new THREE.Vector3(0.032, -0.475, 0),
      new THREE.Vector3(0.044, -0.435, 0)
    ]);
    bobPiv.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(hookC, 12, 0.0045, 6, false)), chromeMat));
    // Rippled bright surface rings directly below hovering bobber
    for (const [rr, op] of [[0.14, 0.68], [0.26, 0.44], [0.39, 0.25]]) {
      const rp = new THREE.Mesh(raw(() => new THREE.RingGeometry(rr, rr + 0.018, 32)), new THREE.MeshStandardMaterial({ color: 0xeafafd, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide }));
      rp.rotation.x = -Math.PI * 0.5;
      rp.position.set(tipEye.x + 0.02, GROUND_Y + 0.016, tipEye.z);
      rp.userData.noCastShadow = true;
      group.add(rp);
    }

    // Small tackle box resting on mossy riverbank beside boulder
    const tin = makeBox(0.32, 0.13, 0.20, new THREE.MeshStandardMaterial({ color: 0x3f6b56, roughness: 0.46, metalness: 0.35 }), -0.78, GROUND_Y + 0.185, -0.32);
    tin.rotation.y = 0.45;
    group.add(tin);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 4. FISHING NET (Long-Handled Bent-Ash Dip Net + Draped Weighted Cast Net)
  // =========================================================================
  function buildFishingNetGear() {
    const group = new THREE.Group();
    const rng = H.mulberry32(4401);

    group.add(H.createTerrainPad(1.50, 1.28, { topY: GROUND_Y, skirtY: -0.09, bevel: 0.22, roundness: 0.68 }));
    const wetStoneMat = new THREE.MeshPhysicalMaterial({ color: 0x676b69, roughness: 0.26, clearcoat: 0.65 });
    const crateWood = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#9c7b54", { horizontal: true, boards: 5, seed: 4402 }), roughness: 0.86 });
    const crateDark = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#755a3b", { horizontal: true, boards: 4, seed: 4403 }), roughness: 0.90 });
    const ashWood = new THREE.MeshPhysicalMaterial({ map: H.makePlankTexture("#cca46e", { horizontal: false, boards: 4, seed: 4404 }), roughness: 0.42, clearcoat: 0.38 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x522e18, roughness: 0.64 });
    const meshTwine = new THREE.MeshStandardMaterial({ color: 0xdccaa6, roughness: 0.88 });
    const corkMat = new THREE.MeshStandardMaterial({ color: 0xc98c4c, roughness: 0.82 });
    const leadMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.48, metalness: 0.84 });

    // Wet glossy shoreline rocks framing the dock corner
    for (const [rx, rz, rr] of [[-0.68, 0.46, 0.16], [-0.40, 0.58, 0.13], [0.58, 0.50, 0.18], [0.84, 0.22, 0.14], [-0.88, -0.10, 0.15]]) {
      const rk = new THREE.Mesh(HP.createDisplacedRock(rr, 2, 4410 + Math.round(rx * 20), 0.05, 0.11), wetStoneMat);
      rk.scale.set(1.3, 0.58, 1.0);
      rk.position.set(rx, GROUND_Y + rr * 0.34, rz);
      group.add(rk);
    }

    // Simple rustic upright timber twin-post angler's gear prop rack
    for (const sx of [-1, 1]) {
      const px = -0.44 + sx * 0.42;
      group.add(makeBox(0.085, 1.54, 0.085, crateDark, px, GROUND_Y + 0.77, -0.34));
      group.add(makeBox(0.11, 0.075, 0.48, crateDark, px, GROUND_Y + 0.038, -0.34));
    }
    group.add(makeBox(1.06, 0.075, 0.065, crateWood, -0.44, GROUND_Y + 1.38, -0.34));
    group.add(makeBox(1.02, 0.065, 0.055, crateWood, -0.44, GROUND_Y + 0.56, -0.34));

    // 1. Long-handled bent-ash tear-drop woven mesh landing dip net leaning prominently upright
    const dip = new THREE.Group();
    dip.position.set(-0.42, GROUND_Y + 0.02, 0.08);
    dip.rotation.set(-0.26, 0.22, -0.10);
    // Turned ash pole handle with leather grip wrap & brass end cap
    dip.add(makeCyl(0.024, 0.028, 1.18, 16, ashWood, 0, 0.59, 0));
    for (let w = 0; w < 8; w++) {
      const wr = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.0285, 0.0055, 6, 16)), leatherMat);
      wr.rotation.x = Math.PI * 0.5 + 0.16;
      wr.position.y = 0.10 + w * 0.028;
      dip.add(wr);
    }
    // Sculpted triangular yoke throat ferrule
    dip.add(makeCyl(0.044, 0.026, 0.10, 12, leatherMat, 0, 1.18, 0));
    // Graceful bent-ash laminated teardrop hoop loop
    const hoopPts = [];
    const nHoop = 28;
    function teardropXZ(u) {
      const a = u * Math.PI * 2;
      const t = (1 - Math.cos(a)) * 0.5; // 0 throat -> 1 broad rounded apex
      const x = Math.sin(a) * (0.31 * Math.pow(t, 0.62) * (1 - 0.12 * t));
      const y = 1.21 + t * 0.78;
      return [x, y];
    }
    for (let i = 0; i < nHoop; i++) {
      const [hx, hy] = teardropXZ(i / nHoop);
      hoopPts.push(new THREE.Vector3(hx, hy, 0));
    }
    const hoopCurve = new THREE.CatmullRomCurve3(hoopPts, true);
    dip.add(new THREE.Mesh(new THREE.TubeGeometry(hoopCurve, 44, 0.019, 10, true), ashWood));

    // 3D sagging parabolic woven diamond-mesh landing net bag (real intersecting curved twine chords)
    const bagDepth = 0.42;
    const rings = 7;
    for (let r = 1; r <= rings; r++) {
      const f = r / rings;
      const scaleR = Math.cos(f * Math.PI * 0.47);
      const sagZ = Math.sin(f * Math.PI * 0.5) * bagDepth;
      const rPts = [];
      for (let i = 0; i < 20; i++) {
        const [hx, hy] = teardropXZ(i / 20);
        rPts.push(new THREE.Vector3(hx * scaleR, THREE.MathUtils.lerp(1.62, hy, scaleR) - f * 0.08, -sagZ));
      }
      dip.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rPts, true), 24, 0.0042, 4, true)), meshTwine));
    }
    const meridians = 16;
    for (let m = 0; m < meridians; m++) {
      const u0 = m / meridians;
      const mPts = [];
      for (let s = 0; s <= 6; s++) {
        const f = s / 6;
        const twist = f * 0.14 * (m % 2 === 0 ? 1 : -1);
        const [hx, hy] = teardropXZ((u0 + twist + 1) % 1);
        const scaleR = Math.cos(f * Math.PI * 0.48);
        const sagZ = Math.sin(f * Math.PI * 0.5) * bagDepth;
        mPts.push(new THREE.Vector3(hx * scaleR, THREE.MathUtils.lerp(1.62, hy, scaleR) - f * 0.08, -sagZ));
      }
      dip.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(mPts), 10, 0.0040, 4, false)), meshTwine));
    }
    group.add(dip);

    // 2. Weathered slatted wooden dock crate carrying gathered draped weighted cast net with cork floats
    const crateG = new THREE.Group();
    const cx = 0.34, cz = 0.12;
    crateG.position.set(cx, GROUND_Y, cz);
    crateG.rotation.y = -0.24;
    const cw = 0.72, ch = 0.52, cd = 0.58;
    // Recessed crate core & crisp outer corner posts + horizontal side slats + diagonal brace
    crateG.add(makeBox(cw - 0.07, ch - 0.06, cd - 0.07, crateDark, 0, ch * 0.5, 0));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        crateG.add(makeBox(0.068, ch, 0.068, crateWood, sx * (cw * 0.5 - 0.03), ch * 0.5, sz * (cd * 0.5 - 0.03)));
      }
      for (let s = 0; s < 4; s++) {
        crateG.add(makeBox(0.022, 0.095, cd, crateWood, sx * (cw * 0.5 - 0.008), 0.08 + s * 0.12, 0));
      }
    }
    for (const sz of [-1, 1]) {
      for (let s = 0; s < 4; s++) {
        crateG.add(makeBox(cw, 0.095, 0.022, crateWood, 0, 0.08 + s * 0.12, sz * (cd * 0.5 - 0.008)));
      }
      const diag = makeBox(0.68, 0.062, 0.026, crateDark, 0, ch * 0.5, sz * (cd * 0.5 + 0.002));
      diag.rotation.z = 0.56;
      crateG.add(diag);
    }
    for (let s = 0; s < 5; s++) {
      crateG.add(makeBox(cw + 0.02, 0.026, 0.10, crateWood, 0, ch + 0.01, -0.23 + s * 0.115));
    }
    group.add(crateG);

    // Gathered pleated draped weighted cast net piled atop crate & cascading onto wet stones
    const netTex = H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#cfc2a2";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#6e5d40";
      ctx.lineWidth = 3;
      const step = 18;
      for (let i = -h; i < w + h; i += step) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(i, h); ctx.lineTo(i + h, 0); ctx.stroke();
      }
    }, 3, 3);
    const drapedMat = new THREE.MeshStandardMaterial({ map: netTex, roughness: 0.90, side: THREE.DoubleSide });
    const topY = GROUND_Y + ch + 0.025;
    const netGeo = raw(() => {
      const rSeg = 18, aSeg = 36;
      const pos = [], uvs = [], idx = [];
      for (let j = 0; j <= rSeg; j++) {
        const rv = j / rSeg;
        for (let i = 0; i <= aSeg; i++) {
          const av = i / aSeg;
          const a = av * Math.PI * 2;
          const spill = Math.max(0, Math.sin(a - 0.35)); // cascade boldly down front-right side of crate
          const rad = rv * (0.34 + spill * 0.24);
          const pleat = Math.sin(a * 11 + rv * 5) * 0.032 * rv;
          let y = topY + Math.cos(rv * Math.PI * 0.5) * 0.22 + pleat;
          if (rad > 0.30 && spill > 0.25) {
            const drop = Math.min(1, (rad - 0.30) / 0.24);
            y = THREE.MathUtils.lerp(y, GROUND_Y + 0.07 + pleat * 0.4, drop * drop * (3 - 2 * drop));
          }
          pos.push(cx + Math.cos(a) * rad, y, cz + Math.sin(a) * rad);
          uvs.push(av * 3, rv * 2);
        }
      }
      const stride = aSeg + 1;
      for (let j = 0; j < rSeg; j++) {
        for (let i = 0; i < aSeg; i++) {
          const p0 = j * stride + i, p1 = p0 + 1, p2 = p0 + stride + 1, p3 = p0 + stride;
          idx.push(p0, p2, p1, p0, p3, p2);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      setTypedIndex(g, new Uint16Array(idx));
      g.computeVertexNormals();
      return g;
    });
    group.add(new THREE.Mesh(netGeo, drapedMat));

    // Scalloped perimeter float-and-lead line studded with 18 warm cork floats & dark pinched lead sinkers
    const rimPts = [];
    const nCork = 18;
    const corkGeo = raw(() => new THREE.CapsuleGeometry(0.022, 0.036, 5, 10));
    const leadGeo = raw(() => new THREE.SphereGeometry(0.014, 6, 5));
    const corkInst = new THREE.InstancedMesh(corkGeo, corkMat, nCork);
    const leadInst = new THREE.InstancedMesh(leadGeo, leadMat, nCork);
    const dum = new THREE.Object3D();
    for (let i = 0; i < nCork; i++) {
      const a = (i / nCork) * Math.PI * 2;
      const spill = Math.max(0, Math.sin(a - 0.35));
      const rad = 0.34 + spill * 0.24;
      let y = topY + 0.02;
      if (rad > 0.30 && spill > 0.25) {
        const drop = Math.min(1, (rad - 0.30) / 0.24);
        y = THREE.MathUtils.lerp(y, GROUND_Y + 0.075, drop * drop * (3 - 2 * drop));
      }
      const p = new THREE.Vector3(cx + Math.cos(a) * rad, y, cz + Math.sin(a) * rad);
      rimPts.push(p);
      dum.position.copy(p);
      dum.rotation.set(Math.PI * 0.5, 0, a);
      dum.scale.set(1, 1, 1);
      dum.updateMatrix();
      corkInst.setMatrixAt(i, dum.matrix);

      const am = a + Math.PI / nCork;
      const sp2 = Math.max(0, Math.sin(am - 0.35));
      const r2 = 0.34 + sp2 * 0.24;
      let y2 = topY + 0.012;
      if (r2 > 0.30 && sp2 > 0.25) {
        const d2 = Math.min(1, (r2 - 0.30) / 0.24);
        y2 = THREE.MathUtils.lerp(y2, GROUND_Y + 0.068, d2 * d2 * (3 - 2 * d2));
      }
      dum.position.set(cx + Math.cos(am) * r2, y2, cz + Math.sin(am) * r2);
      dum.scale.set(1, 0.85, 1.25);
      dum.updateMatrix();
      leadInst.setMatrixAt(i, dum.matrix);
    }
    corkInst.instanceMatrix.needsUpdate = true;
    leadInst.instanceMatrix.needsUpdate = true;
    group.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts, true), 40, 0.008, 6, true)), meshTwine));
    group.add(corkInst, leadInst);

    // Coiled brass-swivel hand throwing line beside crate
    const throwCoil = makeCoiledRope(0.11, 3, 0.013, meshTwine);
    throwCoil.position.set(0.06, GROUND_Y + 0.015, 0.56);
    group.add(throwCoil);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 5. FISH TRAP (Woven Split-Willow Barrel Funnel Creel, Buoy & 2 Fish)
  // =========================================================================
  function buildFishTrap() {
    const group = new THREE.Group();
    const idleParts = [];
    const rng = H.mulberry32(4501);

    // Sandy pebbled shallow cove bed & translucent rippled aqua water surface
    group.add(H.createTerrainPad(1.68, 1.38, {
      topY: 0.02, skirtY: -0.09, bevel: 0.24, roundness: 0.72,
      mat: new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#84795c", { seed: 4502 }), roughness: 0.96 })
    }));
    const bank = H.createTerrainPad(0.98, 0.44, { topY: GROUND_Y + 0.14, skirtY: -0.06, bevel: 0.26, roundness: 0.74 });
    bank.position.set(-0.34, 0, -0.84);
    group.add(bank);
    addCattailClump(group, -0.92, GROUND_Y + 0.06, -0.68, 5, 4508);
    addCattailClump(group, 0.22, GROUND_Y + 0.04, -0.84, 3, 4512);

    const waterY = GROUND_Y + 0.05;
    group.add(makeRippledWaterPlane(1.54, 1.24, waterY, makeWaterMat("#2294a6", { seed: 4503, transparent: true, opacity: 0.28, depthWrite: false, doubleSide: true }), 42, 0.011, true, 9));

    const pebGeo = HP.createDisplacedRock(0.065, 2, 4520, 0.04, 0.09);
    const pebInst = new THREE.InstancedMesh(pebGeo, new THREE.MeshStandardMaterial({ color: 0x7c7a6e, roughness: 0.88 }), 24);
    const dum = new THREE.Object3D();
    for (let i = 0; i < 24; i++) {
      dum.position.set((rng() - 0.5) * 2.4, 0.032, (rng() - 0.5) * 1.8);
      dum.scale.set(1.25 + rng() * 0.5, 0.45, 0.9 + rng() * 0.4);
      dum.rotation.y = rng() * Math.PI * 2;
      dum.updateMatrix();
      pebInst.setMatrixAt(i, dum.matrix);
    }
    pebInst.instanceMatrix.needsUpdate = true;
    group.add(pebInst);

    const willowMat = new THREE.MeshStandardMaterial({ color: 0xb88b4a, roughness: 0.82 });
    const willowDark = new THREE.MeshStandardMaterial({ color: 0x855e2c, roughness: 0.86 });
    const bambooMat = new THREE.MeshStandardMaterial({ color: 0xcfa962, roughness: 0.72 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xcab07c, roughness: 0.92 });

    // Cylindrical barrel-shaped woven split-willow slatted funnel fish creel trap
    const trap = new THREE.Group();
    trap.position.set(-0.22, GROUND_Y + 0.24, 0.14);
    trap.rotation.set(0.06, -0.26, -0.09);
    const tLen = 1.44;
    const radAt = (t) => 0.28 + Math.sin(t * Math.PI) * 0.14;

    // 6 thick braided wooden willow reinforcement hoops
    for (let h = 0; h < 6; h++) {
      const f = h / 5;
      const x = (f - 0.5) * tLen;
      const hr = radAt(f);
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(hr, 0.017, 8, 32), h === 0 || h === 5 ? willowDark : willowMat);
      hoop.rotation.y = Math.PI * 0.5;
      hoop.position.x = x;
      trap.add(hoop);
    }

    // 24 slender spaced tapered longitudinal arched split-willow slats (HP.raw instanced)
    const slatPts = [];
    for (let s = 0; s <= 10; s++) {
      const f = s / 10;
      slatPts.push(new THREE.Vector3((f - 0.5) * tLen, radAt(f) - 0.004, 0));
    }
    const slatGeo = raw(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(slatPts), 16, 0.0085, 5, false));
    const slatInst = new THREE.InstancedMesh(slatGeo, instMat(willowMat), 24);
    for (let i = 0; i < 24; i++) {
      dum.position.set(0, 0, 0);
      dum.rotation.set((i / 24) * Math.PI * 2, 0, 0);
      dum.scale.set(1, 1, 1);
      dum.updateMatrix();
      slatInst.setMatrixAt(i, dum.matrix);
    }
    slatInst.instanceMatrix.needsUpdate = true;
    trap.add(slatInst);

    // Subtle secondary diagonal woven rib bands binding hoops
    for (const f of [0.22, 0.50, 0.78]) {
      const innerR = radAt(f) - 0.012;
      const band = new THREE.Mesh(raw(() => new THREE.TorusGeometry(innerR, 0.009, 6, 26)), willowDark);
      band.rotation.y = Math.PI * 0.5;
      band.position.x = (f - 0.5) * tLen;
      trap.add(band);
    }

    // Rear woven slatted latched cap door at -X
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI;
      const bar = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.007, 0.007, 0.54, 5)), willowDark);
      bar.position.set(-tLen * 0.5, 0, 0);
      bar.rotation.set(a, 0, 0);
      trap.add(bar);
    }
    const rearRing = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.14, 0.010, 6, 20)), ropeMat);
    rearRing.rotation.y = Math.PI * 0.5;
    rearRing.position.set(-tLen * 0.5, 0, 0);
    trap.add(rearRing);

    // Front inward-tapering conical bamboo entry throat funnel at +X
    const tineCount = 20;
    const tineGeo = raw(() => new THREE.ConeGeometry(0.0085, 0.54, 5));
    const tineInst = new THREE.InstancedMesh(tineGeo, instMat(bambooMat), tineCount);
    for (let i = 0; i < tineCount; i++) {
      const a = (i / tineCount) * Math.PI * 2;
      const p0 = new THREE.Vector3(tLen * 0.5, Math.cos(a) * 0.275, Math.sin(a) * 0.275);
      const p1 = new THREE.Vector3(tLen * 0.5 - 0.50, Math.cos(a) * 0.088, Math.sin(a) * 0.088);
      dum.position.lerpVectors(p0, p1, 0.5);
      dum.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3().subVectors(p1, p0).normalize());
      dum.scale.set(1, p0.distanceTo(p1) / 0.54, 1);
      dum.updateMatrix();
      tineInst.setMatrixAt(i, dum.matrix);
    }
    tineInst.instanceMatrix.needsUpdate = true;
    trap.add(tineInst);
    const throatRing = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.095, 0.008, 6, 18)), ropeMat);
    throatRing.rotation.y = Math.PI * 0.5;
    throatRing.position.x = tLen * 0.5 - 0.46;
    trap.add(throatRing);

    // 2 sleek little silvery fish peeking vividly inside the slatted willow chamber
    const f1 = makeSculptedFish({ len: 0.34, style: "mackerel", bend: 0.10 });
    f1.position.set(-0.24, -0.04, 0.09);
    f1.rotation.set(0.1, 0.28, 0.06);
    const f2 = makeSculptedFish({ len: 0.28, style: "mackerel", bend: -0.09 });
    f2.position.set(-0.08, 0.06, -0.10);
    f2.rotation.set(-0.08, 2.75, 0.05);
    trap.add(f1, f2);
    group.add(trap);

    // Tied hemp pull cord trailing cleanly to a floating painted wood spindle marker buoy
    const buoyX = 0.88, buoyZ = 0.38;
    const cordCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.06, GROUND_Y + 0.63, 0.08),
      new THREE.Vector3(0.32, waterY + 0.08, 0.32),
      new THREE.Vector3(0.62, waterY - 0.02, 0.44),
      new THREE.Vector3(buoyX, waterY + 0.02, buoyZ)
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(cordCurve, 26, 0.011, 6, false), ropeMat));

    const buoyPiv = new THREE.Group();
    buoyPiv.position.set(buoyX, waterY + 0.01, buoyZ);
    const bPts = [
      new THREE.Vector2(0.004, -0.08),
      new THREE.Vector2(0.095, 0.0),
      new THREE.Vector2(0.115, 0.08),
      new THREE.Vector2(0.072, 0.18),
      new THREE.Vector2(0.018, 0.27)
    ];
    buoyPiv.add(new THREE.Mesh(HP.createSmoothLathe(bPts, 24, 2), new THREE.MeshStandardMaterial({ color: 0xf4ece0, roughness: 0.44 })));
    const redBand = makeCyl(0.098, 0.112, 0.078, 24, new THREE.MeshStandardMaterial({ color: 0xd92c28, roughness: 0.42 }), 0, 0.108, 0);
    buoyPiv.add(redBand);
    buoyPiv.add(makeCyl(0.010, 0.010, 0.14, 6, willowDark, 0, 0.32, 0));
    group.add(buoyPiv);
    idleParts.push({ mesh: buoyPiv, axis: "z", base: 0.14, freq: 1.9, amp: 0.12, phase: 0.5 });

    const bRip = new THREE.Mesh(raw(() => new THREE.RingGeometry(0.14, 0.165, 28)), new THREE.MeshStandardMaterial({ color: 0xe6f9fc, transparent: true, opacity: 0.58, depthWrite: false, side: THREE.DoubleSide }));
    bRip.rotation.x = -Math.PI * 0.5;
    bRip.position.set(buoyX, waterY + 0.012, buoyZ);
    bRip.userData.noCastShadow = true;
    group.add(bRip);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 6. FISH POND (Sunken Emerald-Teal Koi Pond, Boulders, Cascade & 5 Koi)
  // =========================================================================
  function buildFishPond() {
    const group = new THREE.Group();
    const idleParts = [];
    const rng = H.mulberry32(4601);

    // Sculpted mossy beveled grass bank with a true sunken central pond basin crater
    const bankGeo = raw(() => {
      const seg = 58, rx = 2.02, rz = 1.88;
      const g = new THREE.PlaneGeometry(rx * 2, rz * 2, seg, seg);
      g.rotateX(-Math.PI * 0.5);
      const pos = g.attributes.position;
      const cols = new Float32Array(pos.count * 3);
      const cGrass = new THREE.Color(0x4b7c2f);
      const cMoss = new THREE.Color(0x3a6a2a);
      const cBed = new THREE.Color(0x145058);
      const cDeep = new THREE.Color(0x0c3840);
      const tc = new THREE.Color();

      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        const ang = Math.atan2(z, x);
        const pondR = 1.18 + Math.sin(ang * 2 + 0.5) * 0.12 + Math.cos(ang * 3 - 0.8) * 0.08;
        const dist = Math.hypot(x, z);
        const edgeD = Math.hypot(x / (rx - 0.28), z / (rz - 0.28));
        let y = GROUND_Y + 0.12;
        if (dist < pondR) {
          const t = dist / pondR; // 0 center -> 1 rim
          const s = t * t * (3 - 2 * t);
          y = THREE.MathUtils.lerp(-0.04, GROUND_Y + 0.11, s);
          tc.lerpColors(cDeep, cBed, Math.min(1, t * 1.15));
          if (t > 0.80) tc.lerp(cMoss, (t - 0.80) / 0.20);
        } else {
          tc.copy(cGrass);
          if (edgeD > 0.92) {
            const drop = Math.min(1, (edgeD - 0.92) / 0.22);
            y = THREE.MathUtils.lerp(GROUND_Y + 0.12, -0.10, drop * drop * (3 - 2 * drop));
          } else {
            y += Math.sin(x * 2.4) * Math.cos(z * 2.2) * 0.025;
          }
        }
        pos.setY(i, y);
        cols[i * 3] = tc.r; cols[i * 3 + 1] = tc.g; cols[i * 3 + 2] = tc.b;
      }
      g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
      g.computeVertexNormals();
      return g;
    });
    group.add(new THREE.Mesh(bankGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.90 })));

    // Instanced 3D river boulders ringing organic pond shoreline (seed is 3rd arg!)
    const rockProtos = [0, 1, 2, 3].map((k) => HP.createDisplacedRock(0.20, 2, 4610 + k * 17, 0.055, 0.11));
    const rTints = [0x868880, 0x999386, 0x6c7766, 0x797974, 0x8f8576];
    const buckets = [[], [], [], []];
    const dum = new THREE.Object3D();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + (rng() - 0.5) * 0.12;
      const pondR = 1.24 + Math.sin(a * 2 + 0.5) * 0.12 + Math.cos(a * 3 - 0.8) * 0.08;
      const sc = 0.72 + rng() * 0.62;
      dum.position.set(Math.cos(a) * pondR, GROUND_Y + 0.11 + sc * 0.04, Math.sin(a) * pondR);
      dum.rotation.set((rng() - 0.5) * 0.35, rng() * Math.PI * 2, (rng() - 0.5) * 0.35);
      dum.scale.set(sc * 1.25, sc * 0.62, sc * 0.95);
      dum.updateMatrix();
      buckets[i % 4].push({ m: dum.matrix.clone(), hex: rTints[i % rTints.length] });
    }
    const col = new THREE.Color();
    for (let b = 0; b < 4; b++) {
      const inst = new THREE.InstancedMesh(rockProtos[b], new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 }), buckets[b].length);
      buckets[b].forEach((it, idx) => {
        inst.setMatrixAt(idx, it.m);
        col.setHex(it.hex);
        inst.setColorAt(idx, col);
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      group.add(inst);
    }

    // Mini rustic stone trickle cascade spout on back-left bank
    const casG = new THREE.Group();
    casG.position.set(-0.92, GROUND_Y + 0.12, -0.82);
    casG.rotation.y = 0.72;
    const casStone = new THREE.MeshStandardMaterial({ color: 0x7b7e76, roughness: 0.78 });
    const rLow = new THREE.Mesh(HP.createDisplacedRock(0.32, 3, 4661, 0.11, 0.12), casStone);
    rLow.scale.set(1.35, 0.62, 1.05);
    rLow.position.y = 0.16;
    const rHigh = new THREE.Mesh(HP.createDisplacedRock(0.24, 3, 4667, 0.12, 0.12), casStone);
    rHigh.scale.set(1.25, 0.68, 0.96);
    rHigh.position.set(0, 0.38, -0.09);
    const spout = makeCyl(0.042, 0.046, 0.42, 12, new THREE.MeshStandardMaterial({ color: 0xa6894c, roughness: 0.55 }), 0, 0.40, 0.14);
    spout.rotation.x = Math.PI * 0.44;
    casG.add(rLow, rHigh, spout);
    const jetMat = new THREE.MeshPhysicalMaterial({ color: 0xdaf8fc, roughness: 0.08, clearcoat: 1.0, transparent: true, opacity: 0.84 });
    for (const ox of [-0.022, 0, 0.022]) {
      const jc = new THREE.CatmullRomCurve3([
        new THREE.Vector3(ox, 0.36, 0.32),
        new THREE.Vector3(ox * 1.4, 0.24, 0.48),
        new THREE.Vector3(ox * 1.8, -0.02, 0.56)
      ]);
      casG.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(jc, 12, 0.015, 6, false)), jetMat));
    }
    const splash = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.11, 0.020, 6, 22)), jetMat);
    splash.rotation.x = Math.PI * 0.5;
    splash.position.set(0, -0.02, 0.56);
    casG.add(splash);
    group.add(casG);

    // Tall shoreline brown-headed cattail tufts
    addCattailClump(group, 0.98, GROUND_Y + 0.09, -0.88, 5, 4675);
    addCattailClump(group, -1.32, GROUND_Y + 0.09, 0.32, 4, 4679);

    // Submerged river pebbles for crisp visual depth
    const subPeb = new THREE.InstancedMesh(raw(() => new THREE.SphereGeometry(0.055, 7, 5)), new THREE.MeshStandardMaterial({ color: 0x3b6c6a, roughness: 0.88 }), 32);
    for (let i = 0; i < 32; i++) {
      const a = rng() * Math.PI * 2;
      const rad = Math.sqrt(rng()) * 0.96;
      dum.position.set(Math.cos(a) * rad, -0.015 + (rad / 1.1) * 0.05, Math.sin(a) * rad);
      dum.scale.set(1.3, 0.4, 0.95);
      dum.rotation.y = rng() * 6;
      dum.updateMatrix();
      subPeb.setMatrixAt(i, dum.matrix);
    }
    subPeb.instanceMatrix.needsUpdate = true;
    group.add(subPeb);

    // 5 vibrant sculpted orange-white-gold 3D koi fish gliding visibly right beneath the glassy surface
    const waterY = GROUND_Y + 0.07;
    const orbitA = new THREE.Group();
    const orbitB = new THREE.Group();
    orbitA.position.y = waterY - 0.028;
    orbitB.position.y = waterY - 0.044;
    const koiSpecs = [
      { orb: orbitA, ang: 0.2, r: 0.52, len: 0.42, top: 0xf44612, mid: 0xfcfaf4, sanke: false, dir: 1 },
      { orb: orbitA, ang: 2.3, r: 0.62, len: 0.38, top: 0xf7b216, mid: 0xffe46b, sanke: false, dir: 1 },
      { orb: orbitA, ang: 4.4, r: 0.46, len: 0.36, top: 0xf25818, mid: 0xfaf6ee, sanke: true, dir: 1 },
      { orb: orbitB, ang: 1.1, r: 0.78, len: 0.37, top: 0xe63618, mid: 0xfcfbf6, sanke: false, dir: -1 },
      { orb: orbitB, ang: 3.9, r: 0.26, len: 0.32, top: 0xff8c18, mid: 0xffd272, sanke: false, dir: -1 }
    ];
    koiSpecs.forEach((ks, i) => {
      const koi = makeSculptedFish({
        len: ks.len, height: ks.len * 0.28, width: ks.len * 0.22,
        style: "koi", colorTop: ks.top, colorMid: ks.mid, finHex: 0xffd89c,
        sanke: ks.sanke, bend: 0.10 * ks.dir, seed: i * 2.1 + 1
      });
      koi.position.set(Math.cos(ks.ang) * ks.r, 0, Math.sin(ks.ang) * ks.r);
      koi.rotation.y = -ks.ang + (ks.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
      ks.orb.add(koi);
    });
    group.add(orbitA, orbitB);
    idleParts.push({ mesh: orbitA, axis: "y", base: 0, spin: 0.32 });
    idleParts.push({ mesh: orbitB, axis: "y", base: 0.5, spin: -0.24 });

    // Glassy translucent clearcoat emerald-teal water surface letting koi radiate right through
    const waterMesh = makeRippledWaterPlane(1.36, 1.32, waterY, makeWaterMat("#1c92a2", { seed: 4605, transparent: true, opacity: 0.28, depthWrite: false, doubleSide: true }), 46, 0.008, true, 17);
    group.add(waterMesh);

    // 6 floating notched lily pads, 3 crowned with cupped blush lotus flowers
    const padSpots = [
      { x: 0.58, z: 0.44, r: 0.24, rot: 0.5, lotus: true },
      { x: 0.82, z: 0.18, r: 0.17, rot: 2.1, lotus: false },
      { x: -0.56, z: 0.56, r: 0.22, rot: -1.1, lotus: true },
      { x: -0.32, z: 0.78, r: 0.15, rot: 1.4, lotus: false },
      { x: 0.38, z: -0.68, r: 0.23, rot: 2.9, lotus: true },
      { x: 0.08, z: -0.82, r: 0.16, rot: 0.1, lotus: false }
    ];
    padSpots.forEach((ps, i) => {
      const lp = makeLilyPadMesh(ps.r, { aSeg: 28, rSeg: 6, seed: 4680 + i * 5 });
      lp.position.set(ps.x, waterY + 0.014, ps.z);
      lp.rotation.y = ps.rot;
      group.add(lp);
      if (ps.lotus) {
        const fl = makeLotusBloom(0.46, [7, 6, 5, 4], 4, 3);
        fl.position.set(ps.x, waterY + 0.018, ps.z);
        group.add(fl);
      }
    });

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 7. FISH TANK (Rimless Clearcoat Glass Tank on Steel Stand & 5 3D Fish)
  // =========================================================================
  function buildFishTank() {
    const group = new THREE.Group();
    const windClusters = [];
    const idleParts = [];
    const rng = H.mulberry32(4701);

    // Sleek concrete gallery floor plinth pad
    group.add(H.createTerrainPad(1.66, 1.12, {
      topY: GROUND_Y, skirtY: -0.08, bevel: 0.18, roundness: 0.24,
      mat: new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#b8b4aa", { seed: 4702, rows: 4, cols: 5, mortar: "#969288" }), roughness: 0.82 })
    }));

    const steelMat = new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.38, metalness: 0.80 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd2dce4, roughness: 0.18, metalness: 0.94 });
    const shelfWood = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#6e5b48", { horizontal: true, boards: 4, seed: 4703 }), roughness: 0.78 });

    const tw = 1.56, td = 0.74, standH = 0.76, tankH = 0.86;
    const hw = tw * 0.5, hd = td * 0.5;
    const baseY = GROUND_Y;
    const tankY = baseY + standH + 0.02;

    // Matte-charcoal tubular angle-iron bench stand with lower shelf & rear X-braces
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        group.add(makeBox(0.056, standH, 0.056, steelMat, sx * (hw - 0.028), baseY + standH * 0.5, sz * (hd - 0.028)));
        group.add(makeCyl(0.042, 0.046, 0.022, 12, new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.9 }), sx * (hw - 0.028), baseY + 0.011, sz * (hd - 0.028)));
      }
      group.add(makeBox(0.046, 0.052, td, steelMat, sx * (hw - 0.023), baseY + standH - 0.026, 0));
      group.add(makeBox(0.040, 0.040, td, steelMat, sx * (hw - 0.020), baseY + 0.22, 0));
    }
    for (const sz of [-1, 1]) {
      group.add(makeBox(tw, 0.052, 0.046, steelMat, 0, baseY + standH - 0.026, sz * (hd - 0.023)));
      group.add(makeBox(tw, 0.040, 0.040, steelMat, 0, baseY + 0.22, sz * (hd - 0.020)));
    }
    group.add(makeBox(tw + 0.01, 0.022, td + 0.01, new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.85 }), 0, baseY + standH + 0.011, 0));
    group.add(makeBox(tw - 0.09, 0.026, td - 0.09, shelfWood, 0, baseY + 0.245, 0));
    // Rear diagonal steel tension cross-braces
    for (const dir of [-1, 1]) {
      const rod = makeCyl(0.010, 0.010, Math.hypot(tw - 0.14, standH - 0.26), 8, steelMat, 0, baseY + 0.48, -hd + 0.025);
      rod.rotation.z = dir * Math.atan2(tw - 0.14, standH - 0.26);
      group.add(rod);
    }
    // Fish food canister & conditioner bottle on lower rack
    group.add(makeCyl(0.068, 0.068, 0.18, 16, new THREE.MeshStandardMaterial({ color: 0x266cb0, roughness: 0.42 }), -0.44, baseY + 0.348, 0.04));
    group.add(makeCyl(0.072, 0.072, 0.032, 16, new THREE.MeshStandardMaterial({ color: 0xf4c022, roughness: 0.38 }), -0.44, baseY + 0.448, 0.04));
    group.add(makeCyl(0.050, 0.052, 0.22, 14, new THREE.MeshStandardMaterial({ color: 0xdde6ea, roughness: 0.36 }), -0.26, baseY + 0.368, -0.04));

    // Layered sculpted tan river-gravel bed & mossy accent stones
    const gravTex = H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#c2a578";
      ctx.fillRect(0, 0, w, h);
      const gr = H.mulberry32(4708);
      const cols = ["#d6be96", "#a6895e", "#826b4a", "#dfd0b2", "#695b49"];
      for (let i = 0; i < 1200; i++) {
        ctx.fillStyle = cols[Math.floor(gr() * cols.length)];
        ctx.beginPath();
        ctx.arc(gr() * w, gr() * h, 1.8 + gr() * 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }, 3, 2);
    const gravMat = new THREE.MeshStandardMaterial({ map: gravTex, roughness: 0.92 });
    const gravGeo = raw(() => {
      const g = new THREE.BoxGeometry(tw - 0.04, 0.12, td - 0.04, 18, 2, 10);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        if (pos.getY(i) > 0.02) {
          const x = pos.getX(i), z = pos.getZ(i);
          pos.setY(i, 0.06 + Math.sin(x * 3.8) * 0.018 + (-z) * 0.055);
        }
      }
      g.computeVertexNormals();
      return g;
    });
    group.add(new THREE.Mesh(gravGeo, gravMat).translateY(tankY + 0.06));

    // 4 mossy accent river rocks resting cleanly inside gravel
    const rSpots = [[-0.42, -0.10, 0.16], [-0.22, 0.04, 0.11], [0.36, -0.08, 0.15], [0.16, 0.12, 0.09]];
    rSpots.forEach(([rx, rz, rr], i) => {
      const rk = new THREE.Mesh(HP.createDisplacedRock(rr, 2, 4720 + i * 11, 0.08, 0.12), new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? 0x626b64 : 0x76746c, roughness: 0.80 }));
      rk.scale.set(1.25, 0.78, 0.92);
      rk.position.set(rx, tankY + 0.12 + rr * 0.35, rz);
      group.add(rk);
    });

    // Lush waving emerald aquatic kelp ribbons rising vertically inside water
    const kelpGrp = new THREE.Group();
    kelpGrp.position.y = tankY + 0.11;
    const kelpMat = new THREE.MeshStandardMaterial({ color: 0x26924a, roughness: 0.56, side: THREE.DoubleSide });
    const kelpClusters = [[-0.56, -0.16, 6], [-0.14, -0.20, 4], [0.48, -0.16, 6]];
    kelpClusters.forEach(([kx, kz, cnt], ci) => {
      for (let i = 0; i < cnt; i++) {
        const kh = 0.40 + rng() * 0.24;
        const kGeo = raw(() => {
          const g = new THREE.PlaneGeometry(0.052, kh, 2, 10);
          g.translate(0, kh * 0.5, 0);
          const p = g.attributes.position;
          for (let j = 0; j < p.count; j++) {
            const t = p.getY(j) / kh;
            p.setX(j, p.getX(j) * (1 - t * 0.65) + Math.sin(t * 7.5 + i + ci) * 0.028 * t);
            p.setZ(j, Math.cos(t * 6.0 + i) * 0.020 * t);
          }
          g.computeVertexNormals();
          return g;
        });
        const km = new THREE.Mesh(kGeo, kelpMat);
        km.position.set(kx + (rng() - 0.5) * 0.16, 0, kz + (rng() - 0.5) * 0.12);
        km.rotation.y = rng() * Math.PI;
        kelpGrp.add(km);
      }
    });
    group.add(kelpGrp);
    windClusters.push({ group: kelpGrp, baseQuat: kelpGrp.quaternion.clone(), amp: 0.028, phase: 0.3 });

    // Airstone diffuser & rising sparkling cluster of tiny translucent ascending air bubbles
    group.add(makeCyl(0.024, 0.028, 0.11, 10, new THREE.MeshStandardMaterial({ color: 0x4b7492, roughness: 0.9 }), 0.52, tankY + 0.12, -0.02).rotateZ(Math.PI * 0.5));
    const bubMat = new THREE.MeshPhysicalMaterial({ color: 0xe8fbff, roughness: 0.04, clearcoat: 1.0, transparent: true, opacity: 0.62 });
    bubMat.userData.noCastShadow = true;
    const bubGeo = raw(() => new THREE.SphereGeometry(0.015, 7, 6));
    const bubPiv = new THREE.Group();
    bubPiv.position.set(0.52, tankY + 0.15, -0.02);
    for (let i = 0; i < 26; i++) {
      const t = i / 25;
      const a = t * Math.PI * 6.5;
      const bm = new THREE.Mesh(bubGeo, bubMat);
      bm.position.set(Math.cos(a) * (0.018 + t * 0.055), t * 0.58, Math.sin(a) * (0.018 + t * 0.055));
      bm.scale.setScalar(0.48 + (i % 4) * 0.24);
      bm.userData.noCastShadow = true;
      bubPiv.add(bm);
    }
    group.add(bubPiv);
    idleParts.push({ mesh: bubPiv, axis: "y", base: 0, spin: 0.85 });

    // External black clip-on waterfall filter box & chrome submersible heater tube with glow LED
    const hob = new THREE.Group();
    hob.position.set(-0.42, tankY + tankH, -hd);
    hob.add(makeBox(0.32, 0.28, 0.16, steelMat, 0, -0.06, -0.09));
    hob.add(makeBox(0.24, 0.04, 0.14, steelMat, 0, 0.01, 0.02));
    // Translucent aqua spillway waterfall sheet
    const spill = new THREE.Mesh(raw(() => new THREE.BoxGeometry(0.19, 0.12, 0.014)), makeWaterMat("#7ce6f4", { seed: 4755, transparent: true, opacity: 0.62 }));
    spill.position.set(0, -0.055, 0.088);
    spill.rotation.x = 0.22;
    hob.add(spill);
    hob.add(makeCyl(0.016, 0.016, 0.56, 10, steelMat, -0.08, -0.28, 0.075));
    group.add(hob);
    // Chrome submersible heater mounted on right-rear inner glass
    group.add(makeCyl(0.017, 0.017, 0.44, 12, chromeMat, 0.34, tankY + 0.44, -hd + 0.055));
    group.add(makeCyl(0.021, 0.021, 0.06, 12, steelMat, 0.34, tankY + 0.66, -hd + 0.055));
    const heaterLed = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.019, 0.005, 6, 14)), new THREE.MeshStandardMaterial({ color: 0xff7818, emissive: 0xff5a08, emissiveIntensity: 1.9 }));
    heaterLed.rotation.x = Math.PI * 0.5;
    heaterLed.position.set(0.34, tankY + 0.56, -hd + 0.055);
    group.add(heaterLed);

    // 5 sleek colorful sculpted 3D fish swimming safely inside glass bounds (never clipping walls!)
    const fishSpecs = [
      { cx: -0.34, cy: 0.50, cz: 0.02, r: 0.14, len: 0.26, style: "gold", top: 0xf87212, mid: 0xffaa28, belly: 0xffe49c, fin: 0xffc864, spin: 0.42 },
      { cx: 0.06, cy: 0.38, cz: 0.04, r: 0.12, len: 0.24, style: "generic", top: 0x1a78e8, mid: 0x4ab2ff, belly: 0xd8f2ff, fin: 0x74caff, spin: -0.36 },
      { cx: 0.26, cy: 0.58, cz: -0.02, r: 0.11, len: 0.22, style: "generic", top: 0xf4c412, mid: 0xffe248, belly: 0xfff8be, fin: 0xffeb74, spin: 0.48 },
      { cx: -0.08, cy: 0.62, cz: 0.02, r: 0.12, len: 0.21, style: "generic", top: 0xe8323c, mid: 0xf86258, belly: 0xffcfc6, fin: 0xff8a7a, spin: -0.52 },
      { cx: -0.44, cy: 0.30, cz: 0.06, r: 0.10, len: 0.20, style: "neon", spin: 0.58 }
    ];
    fishSpecs.forEach((fs, idx) => {
      const piv = new THREE.Group();
      piv.position.set(fs.cx, tankY + fs.cy, fs.cz);
      const fish = makeSculptedFish({
        len: fs.len, style: fs.style, colorTop: fs.top, colorMid: fs.mid, colorBelly: fs.belly, finHex: fs.fin,
        bend: fs.spin > 0 ? 0.09 : -0.09
      });
      fish.position.set(fs.r, 0, 0);
      fish.rotation.y = fs.spin > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      piv.add(fish);
      group.add(piv);
      idleParts.push({ mesh: piv, axis: "y", base: idx * 1.1, spin: fs.spin });
    });

    // Rimless corner silicone strips & 4 crystal-clear outer glass panels (opacity 0.24, depthWrite: false, no shadow casting!)
    const glassMat = makeTankGlassMat(0xccf4fc, 0.24);
    const frameRim = new THREE.MeshStandardMaterial({ color: 0x1e252b, roughness: 0.35, metalness: 0.65 });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        group.add(new THREE.Mesh(raw(() => new THREE.BoxGeometry(0.016, tankH, 0.016)), frameRim).translateX(sx * hw).translateY(tankY + tankH * 0.5).translateZ(sz * hd));
      }
      const sidePane = new THREE.Mesh(raw(() => new THREE.PlaneGeometry(td, tankH)), glassMat);
      sidePane.rotation.y = Math.PI * 0.5;
      sidePane.position.set(sx * hw, tankY + tankH * 0.5, 0);
      sidePane.userData.noCastShadow = true;
      sidePane.userData.noReceiveShadow = true;
      group.add(sidePane);
    }
    for (const sz of [-1, 1]) {
      const fbPane = new THREE.Mesh(raw(() => new THREE.PlaneGeometry(tw, tankH)), glassMat);
      fbPane.position.set(0, tankY + tankH * 0.5, sz * hd);
      fbPane.userData.noCastShadow = true;
      fbPane.userData.noReceiveShadow = true;
      group.add(fbPane);
    }
    // Crisp slim black bottom trim & rippled aqua top water meniscus
    group.add(makeBox(tw + 0.015, 0.026, 0.020, frameRim, 0, tankY + 0.013, hd));
    group.add(makeBox(tw + 0.015, 0.026, 0.020, frameRim, 0, tankY + 0.013, -hd));
    const meniscus = makeRippledWaterPlane(hw - 0.012, hd - 0.012, tankY + tankH - 0.09, makeWaterMat("#3ec8dc", { seed: 4770, transparent: true, opacity: 0.26, depthWrite: false, doubleSide: true }), 26, 0.008, false, 3);
    group.add(meniscus);

    finalizeShadows(group);
    return { group, windClusters, windFruits: [], idleParts };
  }

  // =========================================================================
  // 8. FISH HATCHERY (Circular Turquoise Fiberglass Tank & Aerator Spray Bar)
  // =========================================================================
  function buildFishHatcheryTank() {
    const group = new THREE.Group();
    const idleParts = [];
    const rng = H.mulberry32(4801);

    // Drained concrete circular apron pad with wet gutter ring
    const concTex = H.makeStoneTexture("#b8b9b6", { seed: 4802, rows: 5, cols: 5, mortar: "#949692" });
    group.add(H.createTerrainPad(1.88, 1.88, {
      topY: GROUND_Y, skirtY: -0.09, bevel: 0.22, roundness: 0.86,
      mat: new THREE.MeshStandardMaterial({ map: concTex, roughness: 0.86 })
    }));
    const gutter = new THREE.Mesh(new THREE.TorusGeometry(1.44, 0.045, 8, 44), new THREE.MeshStandardMaterial({ color: 0x6f7576, roughness: 0.55 }));
    gutter.rotation.x = Math.PI * 0.5;
    gutter.scale.y = 0.28;
    gutter.position.y = GROUND_Y + 0.008;
    group.add(gutter);

    const fiberMat = new THREE.MeshPhysicalMaterial({ color: 0x1d96a6, roughness: 0.28, metalness: 0.06, clearcoat: 0.82, clearcoatRoughness: 0.14 });
    const galvMat = new THREE.MeshStandardMaterial({ map: H.makeMetalTexture("#a8b2b9", { seed: 4803, ribs: 10 }), roughness: 0.30, metalness: 0.86 });
    const pvcBlue = new THREE.MeshPhysicalMaterial({ color: 0x1b66c4, roughness: 0.28, clearcoat: 0.65 });
    const pvcWhite = new THREE.MeshStandardMaterial({ color: 0xeceee9, roughness: 0.40 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd6a63e, roughness: 0.28, metalness: 0.88 });
    const redValve = new THREE.MeshStandardMaterial({ color: 0xd42622, roughness: 0.38 });
    const foamMat = new THREE.MeshPhysicalMaterial({ color: 0xe8fbff, roughness: 0.12, clearcoat: 0.9, transparent: true, opacity: 0.86 });

    const rOut = 1.28, rIn = 1.18, tankH = 0.86;
    const baseY = GROUND_Y;
    // True hollow open-top turquoise fiberglass vat with thick rolled top flange rim
    const vatPts = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(rOut, 0),
      new THREE.Vector2(rOut, tankH - 0.05),
      new THREE.Vector2(rOut + 0.085, tankH - 0.04),
      new THREE.Vector2(rOut + 0.085, tankH + 0.02),
      new THREE.Vector2(rIn, tankH + 0.02),
      new THREE.Vector2(rIn, 0.12),
      new THREE.Vector2(0.01, 0.06)
    ];
    const vat = new THREE.Mesh(HP.createSmoothLathe(vatPts, 52, 2), fiberMat);
    vat.position.y = baseY;
    group.add(vat);

    // 2 heavy galvanized reinforcement tension bands with bolted lug flanges
    for (const by of [0.22, 0.60]) {
      const band = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(rOut + 0.014, rOut + 0.014, 0.056, 52, 1, true)), instMat(galvMat));
      band.material.side = THREE.DoubleSide;
      band.position.y = baseY + by;
      group.add(band);
      for (const ang of [0.2, Math.PI + 0.2]) {
        const lug = makeBox(0.09, 0.075, 0.085, galvMat, Math.cos(ang) * (rOut + 0.042), baseY + by, Math.sin(ang) * (rOut + 0.042));
        lug.rotation.y = -ang;
        group.add(lug);
      }
    }
    // Lower white PVC side discharge drain elbow & shut-off lever valve
    group.add(makeCyl(0.055, 0.055, 0.28, 14, pvcWhite, rOut + 0.10, baseY + 0.13, 0).rotateZ(Math.PI * 0.5));
    group.add(makeBox(0.045, 0.09, 0.045, brassMat, rOut + 0.20, baseY + 0.16, 0));
    group.add(makeBox(0.14, 0.022, 0.026, redValve, rOut + 0.25, baseY + 0.21, 0));

    // Central screened stainless mesh standpipe overflow drain
    const waterY = baseY + 0.72;
    group.add(makeCyl(0.11, 0.125, 0.12, 20, pvcWhite, 0, baseY + 0.11, 0));
    const meshTex = H.makeCanvasTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = "#5c6870";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#d0dae0";
      ctx.lineWidth = 3;
      for (let i = 0; i < w; i += 10) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
      }
    }, 3, 4);
    group.add(makeCyl(0.092, 0.092, 0.62, 22, new THREE.MeshStandardMaterial({ map: meshTex, roughness: 0.36, metalness: 0.78 }), 0, baseY + 0.45, 0));
    group.add(makeCyl(0.105, 0.10, 0.042, 20, pvcWhite, 0, baseY + 0.77, 0));

    // Elevated blue PVC perimeter radial aerator spray bar piping & brass flow gate valve
    const riserZ = -(rOut + 0.06);
    group.add(makeCyl(0.036, 0.036, 1.18, 14, pvcBlue, 0, baseY + 0.59, riserZ));
    // Brass inline gate valve + red wheel handle
    group.add(makeCyl(0.056, 0.056, 0.09, 14, brassMat, 0, baseY + 0.52, riserZ));
    group.add(makeCyl(0.012, 0.012, 0.11, 8, brassMat, 0, baseY + 0.52, riserZ - 0.065).rotateX(Math.PI * 0.5));
    const wheel = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.078, 0.014, 8, 20)), redValve);
    wheel.position.set(0, baseY + 0.52, riserZ - 0.12);
    group.add(wheel);
    // Overhead semicircular blue PVC manifold arching cleanly around rear half of rim
    const manY = baseY + tankH + 0.30;
    const manPts = [];
    for (let i = 0; i <= 20; i++) {
      const a = Math.PI + (i / 20) * Math.PI;
      manPts.push(new THREE.Vector3(Math.cos(a) * (rOut - 0.02), manY, Math.sin(a) * (rOut - 0.02)));
    }
    group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(manPts), 32, 0.030, 10, false), pvcBlue));
    for (const ang of [Math.PI * 1.15, Math.PI * 1.85]) {
      group.add(makeCyl(0.020, 0.020, 0.30, 8, galvMat, Math.cos(ang) * (rOut + 0.02), baseY + tankH + 0.15, Math.sin(ang) * (rOut + 0.02)));
    }

    // Twin radial cantilevered blue PVC spray bars with brass nozzles arcing delicate white foamy jets
    for (const barAng of [Math.PI * 1.24, Math.PI * 1.76]) {
      const pStart = new THREE.Vector3(Math.cos(barAng) * (rOut - 0.02), manY, Math.sin(barAng) * (rOut - 0.02));
      const pEnd = new THREE.Vector3(Math.cos(barAng) * 0.24, manY, Math.sin(barAng) * 0.24);
      const bar = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.022, 0.022, pStart.distanceTo(pEnd), 12)), pvcBlue);
      bar.position.lerpVectors(pStart, pEnd, 0.5);
      bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3().subVectors(pEnd, pStart).normalize());
      group.add(bar);
      const tan = new THREE.Vector3(-Math.sin(barAng), 0, Math.cos(barAng));
      for (let j = 1; j <= 5; j++) {
        const jp = new THREE.Vector3().lerpVectors(pStart, pEnd, j / 5.5);
        group.add(new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.008, 0.011, 0.035, 6)), brassMat).translateX(jp.x).translateY(jp.y - 0.02).translateZ(jp.z));
        const jetC = new THREE.CatmullRomCurve3([
          jp.clone().add(new THREE.Vector3(0, -0.028, 0)),
          jp.clone().addScaledVector(tan, 0.16).add(new THREE.Vector3(0, -0.14, 0)),
          new THREE.Vector3(jp.x + tan.x * 0.28, waterY, jp.z + tan.z * 0.28)
        ]);
        group.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(jetC, 10, 0.010, 5, false)), foamMat));
        const sp = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.048, 0.011, 5, 14)), foamMat);
        sp.rotation.x = Math.PI * 0.5;
        sp.position.set(jp.x + tan.x * 0.28, waterY + 0.012, jp.z + tan.z * 0.28);
        sp.userData.noCastShadow = true;
        group.add(sp);
      }
    }

    // Schools of 18 tiny darting fingerling fry orbiting in 2 swirling circular rings
    const fryGeo = raw(() => {
      const g = new THREE.ConeGeometry(0.026, 0.17, 7);
      g.rotateZ(-Math.PI * 0.5);
      g.scale(1.0, 0.85, 0.52);
      return g;
    });
    const tailGeo = raw(() => {
      const g = new THREE.ConeGeometry(0.026, 0.055, 3);
      g.rotateZ(Math.PI * 0.5);
      g.scale(1, 1, 0.22);
      return g;
    });
    const fryOrbit = new THREE.Group();
    fryOrbit.position.y = waterY - 0.06;
    const fryInst = new THREE.InstancedMesh(fryGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.24, metalness: 0.45 }), 18);
    const tInst = new THREE.InstancedMesh(tailGeo, new THREE.MeshStandardMaterial({ color: 0xcfe8f2, roughness: 0.35 }), 18);
    const dum = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + (rng() - 0.5) * 0.22;
      const rr = i % 2 === 0 ? 0.44 + rng() * 0.20 : 0.72 + rng() * 0.26;
      const fy = (rng() - 0.5) * 0.12;
      const sc = 0.78 + rng() * 0.48;
      dum.position.set(Math.cos(a) * rr, fy, Math.sin(a) * rr);
      dum.rotation.set(0, -a + Math.PI * 0.5, 0);
      dum.scale.setScalar(sc);
      dum.updateMatrix();
      fryInst.setMatrixAt(i, dum.matrix);
      const tailAng = a - 0.095 / rr * sc;
      dum.position.set(Math.cos(tailAng) * rr, fy, Math.sin(tailAng) * rr);
      dum.updateMatrix();
      tInst.setMatrixAt(i, dum.matrix);
      col.setHex(i % 4 === 0 ? 0xf6a828 : (i % 3 === 0 ? 0xdbeff6 : 0x7cd4e8));
      fryInst.setColorAt(i, col);
    }
    fryInst.instanceMatrix.needsUpdate = true;
    tInst.instanceMatrix.needsUpdate = true;
    if (fryInst.instanceColor) fryInst.instanceColor.needsUpdate = true;
    fryOrbit.add(fryInst, tInst);
    group.add(fryOrbit);
    idleParts.push({ mesh: fryOrbit, axis: "y", base: 0, spin: 0.55 });

    // Rippled spinning translucent aqua water surface with concentric swirl foam streaks
    const waterPiv = new THREE.Group();
    waterPiv.position.y = waterY;
    waterPiv.add(makeRippledWaterPlane(rIn - 0.008, rIn - 0.008, 0, makeWaterMat("#28b4c8", { seed: 4840, transparent: true, opacity: 0.28, depthWrite: false, doubleSide: true }), 42, 0.010, true, 12));
    for (let s = 0; s < 4; s++) {
      const arc = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.38 + s * 0.21, 0.008, 4, 24, Math.PI * 0.7)), foamMat);
      arc.rotation.set(Math.PI * 0.5, 0, s * 1.65);
      arc.position.y = 0.012;
      arc.userData.noCastShadow = true;
      waterPiv.add(arc);
    }
    group.add(waterPiv);
    idleParts.push({ mesh: waterPiv, axis: "y", base: 0, spin: 0.36 });

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 9. FISH FEEDING STATION (Cantilevered Dock, Solar Tripod Hopper & Fish)
  // =========================================================================
  function buildFishFeedingStation() {
    const group = new THREE.Group();
    const idleParts = [];
    const rng = H.mulberry32(4901);

    // Sandy shallow pond floor & rear mossy grass collar
    group.add(H.createTerrainPad(2.02, 1.82, {
      topY: 0.02, skirtY: -0.10, bevel: 0.24, roundness: 0.66,
      mat: new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#5c6c60", { seed: 4902 }), roughness: 0.96 })
    }));
    const bank = H.createTerrainPad(1.26, 0.50, { topY: GROUND_Y + 0.14, skirtY: -0.06, bevel: 0.26, roundness: 0.68 });
    bank.position.set(0, 0, -1.24);
    group.add(bank);
    addCattailClump(group, -1.06, GROUND_Y + 0.08, -1.02, 4, 4906);

    const waterY = GROUND_Y + 0.02;
    const dockWood = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#9e8362", { horizontal: true, boards: 4, seed: 4903 }), roughness: 0.84 });
    const pilingWood = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#6d573f", { horizontal: false, boards: 7, seed: 4904 }), roughness: 0.90 });
    const galvMat = new THREE.MeshStandardMaterial({ map: H.makeMetalTexture("#b2bcc4", { seed: 4905, ribs: 12 }), roughness: 0.28, metalness: 0.86 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x363c42, roughness: 0.42, metalness: 0.82 });
    const yellowMat = new THREE.MeshPhysicalMaterial({ color: 0xf0be1e, roughness: 0.30, clearcoat: 0.55 });

    // Cantilevered weathered plank dock platform jutting out over water
    const deckY = GROUND_Y + 0.44;
    for (const [px, pz] of [[-0.64, -1.16], [0.64, -1.16], [-0.64, -0.44], [0.64, -0.44]]) {
      const p = makeBarnaclePiling(0.088, 0.62, waterY, pilingWood, 4920 + Math.round((px + pz) * 10));
      p.position.set(px, 0, pz);
      group.add(p);
    }
    // Angled cantilevered front knee braces jutting toward +Z
    for (const sx of [-0.62, 0.62]) {
      group.add(makeBox(0.085, 0.105, 1.56, pilingWood, sx, deckY - 0.07, -0.48));
      const brace = makeBox(0.075, 0.62, 0.075, pilingWood, sx, deckY - 0.24, -0.22);
      brace.rotation.x = 0.82;
      group.add(brace);
    }
    for (let i = 0; i < 10; i++) {
      const pz = -1.24 + i * 0.168;
      const pl = new THREE.Mesh(raw(() => HP.createBeveledBox(1.52, 0.044, 0.144, 0.008, 1)), dockWood);
      pl.position.set(0, deckY, pz);
      group.add(pl);
    }
    // Pair of sealed blue plastic pellet feed buckets sitting neatly at rear-left corner
    const blueBkt = new THREE.MeshStandardMaterial({ color: 0x2268b2, roughness: 0.38 });
    const whiteLid = new THREE.MeshStandardMaterial({ color: 0xeeefe9, roughness: 0.42 });
    for (const [bx, bz] of [[-0.50, -0.96], [-0.18, -1.04]]) {
      group.add(makeCyl(0.14, 0.115, 0.30, 18, blueBkt, bx, deckY + 0.17, bz));
      group.add(makeCyl(0.148, 0.148, 0.032, 18, whiteLid, bx, deckY + 0.33, bz));
    }

    // Tall galvanized tripod automated conical pellet feeder hopper cantilevered toward front
    const fx = 0.08, fz = 0.04;
    const hopBotY = deckY + 0.72;
    const legAnks = [
      new THREE.Vector3(fx - 0.38, deckY + 0.022, fz - 0.24),
      new THREE.Vector3(fx + 0.38, deckY + 0.022, fz - 0.24),
      new THREE.Vector3(fx, deckY + 0.022, fz + 0.20)
    ];
    legAnks.forEach((p0) => {
      const p1 = new THREE.Vector3(fx + (p0.x - fx) * 0.62, hopBotY + 0.56, fz + (p0.z - fz) * 0.62);
      const leg = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.024, 0.028, p0.distanceTo(p1), 10)), galvMat);
      leg.position.lerpVectors(p0, p1, 0.5);
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3().subVectors(p1, p0).normalize());
      group.add(leg);
      group.add(makeBox(0.11, 0.018, 0.11, darkMetal, p0.x, p0.y + 0.009, p0.z));
    });

    // Conical-to-cylindrical galvanized feed hopper drum with pitched rain lid
    const hopPts = [
      new THREE.Vector2(0.065, 0),
      new THREE.Vector2(0.32, 0.42),
      new THREE.Vector2(0.33, 0.92),
      new THREE.Vector2(0.35, 0.94)
    ];
    const hopper = new THREE.Mesh(HP.createSmoothLathe(hopPts, 36, 2), galvMat);
    hopper.position.set(fx, hopBotY, fz);
    group.add(hopper);
    const rainLid = new THREE.Mesh(new THREE.ConeGeometry(0.41, 0.22, 32), galvMat);
    rainLid.position.set(fx, hopBotY + 1.05, fz);
    group.add(rainLid);
    group.add(new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), darkMetal).translateX(fx).translateY(hopBotY + 1.18).translateZ(fz));

    // Tilted solar panel plate with crisp blue photovoltaic gridded canvas texture
    const solarTex = H.makeCanvasTex(512, 384, (ctx, w, h) => {
      ctx.fillStyle = "#143874";
      ctx.fillRect(0, 0, w, h);
      const cols = 6, rows = 4;
      const cw = (w - 28) / cols, ch = (h - 28) / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = 14 + c * cw, y = 14 + r * ch;
          const g = ctx.createLinearGradient(x, y, x + cw, y + ch);
          g.addColorStop(0, "#1c4ea0");
          g.addColorStop(1, "#0f2e64");
          ctx.fillStyle = g;
          ctx.fillRect(x + 3, y + 3, cw - 6, ch - 6);
          ctx.strokeStyle = "rgba(198,224,250,0.45)";
          ctx.lineWidth = 1.5;
          for (let b = 1; b <= 3; b++) {
            ctx.beginPath();
            ctx.moveTo(x + 3, y + (ch * b) / 4);
            ctx.lineTo(x + cw - 3, y + (ch * b) / 4);
            ctx.stroke();
          }
        }
      }
      ctx.strokeStyle = "#dce6f2";
      ctx.lineWidth = 4;
      ctx.strokeRect(12, 12, w - 24, h - 24);
    });
    const solarG = new THREE.Group();
    solarG.position.set(fx + 0.04, hopBotY + 1.34, fz - 0.06);
    solarG.rotation.set(0.54, 0.22, 0);
    group.add(makeCyl(0.018, 0.018, 0.24, 10, darkMetal, fx + 0.04, hopBotY + 1.22, fz - 0.06));
    solarG.add(makeBox(0.56, 0.028, 0.42, galvMat, 0, 0, 0));
    const panelFace = new THREE.Mesh(raw(() => new THREE.PlaneGeometry(0.52, 0.38)), new THREE.MeshPhysicalMaterial({ map: solarTex, roughness: 0.12, metalness: 0.22, clearcoat: 1.0 }));
    panelFace.rotation.x = -Math.PI * 0.5;
    panelFace.position.y = 0.016;
    solarG.add(panelFace);
    group.add(solarG);

    // Bright yellow digital timer control box with crisp LCD screen readout
    const lcdTex = H.makeCanvasTex(128, 64, (ctx, w, h) => {
      ctx.fillStyle = "#8aa884";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#1c281c";
      ctx.font = "bold 34px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("07:30", w * 0.5, h * 0.52);
    });
    const timerG = new THREE.Group();
    timerG.position.set(fx, hopBotY + 0.52, fz + 0.34);
    timerG.add(makeBox(0.20, 0.24, 0.095, yellowMat, 0, 0, 0));
    timerG.add(new THREE.Mesh(raw(() => new THREE.PlaneGeometry(0.14, 0.072)), new THREE.MeshStandardMaterial({ map: lcdTex, roughness: 0.3 })).translateY(0.04).translateZ(0.05));
    timerG.add(new THREE.Mesh(raw(() => new THREE.CircleGeometry(0.012, 10)), new THREE.MeshStandardMaterial({ color: 0x26e854, emissive: 0x18c440, emissiveIntensity: 1.4 })).translateX(-0.04).translateY(-0.05).translateZ(0.05));
    group.add(timerG);

    // Underslung motor housing, spinning rotary scatter plate & falling feed pellets
    group.add(makeCyl(0.058, 0.052, 0.13, 14, darkMetal, fx, hopBotY - 0.07, fz));
    const spinner = new THREE.Group();
    spinner.position.set(fx, hopBotY - 0.145, fz);
    spinner.add(makeCyl(0.115, 0.115, 0.014, 18, galvMat));
    spinner.add(makeBox(0.21, 0.022, 0.014, darkMetal, 0, 0.012, 0));
    spinner.add(makeBox(0.014, 0.022, 0.21, darkMetal, 0, 0.012, 0));
    group.add(spinner);
    idleParts.push({ mesh: spinner, axis: "y", base: 0, spin: 3.4 });

    // Tiny tumbling golden-brown fish food pellets spraying toward eager fish
    const zoneX = 0.08, zoneZ = 0.92;
    const pelGeo = raw(() => new THREE.SphereGeometry(0.012, 5, 4));
    const pelInst = new THREE.InstancedMesh(pelGeo, new THREE.MeshStandardMaterial({ color: 0x9b662e, roughness: 0.85 }), 34);
    const dum = new THREE.Object3D();
    for (let i = 0; i < 34; i++) {
      const t = rng();
      const spread = (rng() - 0.5) * 0.72 * t;
      dum.position.set(fx + spread, THREE.MathUtils.lerp(hopBotY - 0.15, waterY + 0.02, t * t), THREE.MathUtils.lerp(fz + 0.08, zoneZ + (rng() - 0.5) * 0.45, t));
      dum.scale.setScalar(0.75 + rng() * 0.55);
      dum.updateMatrix();
      pelInst.setMatrixAt(i, dum.matrix);
    }
    pelInst.instanceMatrix.needsUpdate = true;
    group.add(pelInst);

    // Clustered eager orange koi/carp gathering right beneath ripples + 2 dynamic leaping orange fish!
    const fishOrbit = new THREE.Group();
    fishOrbit.position.set(zoneX, waterY - 0.032, zoneZ);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.3;
      const rr = 0.24 + (i % 2) * 0.14;
      const f = makeSculptedFish({ len: 0.34, style: "gold", colorTop: 0xf45614, colorMid: 0xff9a20, colorBelly: 0xffe494, bend: 0.11 });
      f.position.set(Math.cos(a) * rr, 0, Math.sin(a) * rr);
      f.rotation.y = -a + Math.PI * 0.5;
      fishOrbit.add(f);
    }
    group.add(fishOrbit);
    idleParts.push({ mesh: fishOrbit, axis: "y", base: 0, spin: 0.65 });

    // 2 arched mid-splash leaping orange fish curving energetically right out of the surface
    const leap1 = makeSculptedFish({ len: 0.34, style: "gold", colorTop: 0xf85e10, colorMid: 0xffa622, colorBelly: 0xffe8a0, bend: 0.12 });
    leap1.position.set(zoneX - 0.10, waterY + 0.16, zoneZ - 0.04);
    leap1.rotation.set(0.22, 0.55, 0.62);
    const leap2 = makeSculptedFish({ len: 0.29, style: "koi", colorTop: 0xf24212, colorMid: 0xfbf8f0, bend: -0.11 });
    leap2.position.set(zoneX + 0.22, waterY + 0.12, zoneZ + 0.12);
    leap2.rotation.set(-0.18, 2.35, 0.56);
    group.add(leap1, leap2);

    // Sparkling translucent glossy blue water surface + 4 expanding concentric white ripple rings
    group.add(makeRippledWaterPlane(1.88, 1.68, waterY, makeWaterMat("#1e82a8", { seed: 4940, transparent: true, opacity: 0.28, depthWrite: false, doubleSide: true }), 46, 0.011, true, 7));
    for (const [rr, op] of [[0.18, 0.78], [0.34, 0.60], [0.50, 0.42], [0.68, 0.26]]) {
      const ring = new THREE.Mesh(raw(() => new THREE.RingGeometry(rr, rr + 0.022, 36)), new THREE.MeshStandardMaterial({ color: 0xedfbfd, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI * 0.5;
      ring.position.set(zoneX, waterY + 0.016, zoneZ);
      ring.userData.noCastShadow = true;
      group.add(ring);
    }

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }


  // =========================================================================
  // 10. WOODEN PIER (Grand Coastal Promenade Boardwalk, 24 Planks & Lifebuoy)
  // =========================================================================
  function buildWoodenPier() {
    const group = new THREE.Group();
    const rng = H.mulberry32(5001);

    // Deeper sparkling cerulean coastal rippled water pad
    const waterY = GROUND_Y;
    const waterPad = H.createTerrainPad(1.66, 2.46, {
      topY: waterY,
      skirtY: -0.10,
      bevel: 0.24,
      roundness: 0.42,
      bumpAmp: 0.016,
      mat: makeWaterMat("#186b92", { seed: 5002, repX: 2, repY: 3 })
    });
    group.add(waterPad);

    const deckMat1 = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#aa967a", { horizontal: true, boards: 4, seed: 5003 }), roughness: 0.84 });
    const deckMat2 = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#948269", { horizontal: true, boards: 4, seed: 5004 }), roughness: 0.88 });
    const pilingMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#685745", { horizontal: false, boards: 8, seed: 5005 }), roughness: 0.90 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x26292d, roughness: 0.46, metalness: 0.80 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xcab07e, roughness: 0.92 });
    const foamMat = new THREE.MeshStandardMaterial({ color: 0xdff6fc, transparent: true, opacity: 0.56, depthWrite: false, side: THREE.DoubleSide });
    foamMat.userData.noCastShadow = true;

    const deckY = GROUND_Y + 0.58;
    const pierW = 1.44, pierL = 3.92;
    const bentZs = [-1.72, -0.86, 0.0, 0.86, 1.72];

    // 5 paired double cross-braced barnacle-stained log piling bents (10 pilings)
    bentZs.forEach((bz, bi) => {
      for (const sx of [-1, 1]) {
        const px = sx * 0.60;
        const pile = makeBarnaclePiling(0.092, 0.62, waterY, pilingMat, 5020 + bi * 11 + (sx > 0 ? 3 : 0));
        pile.position.set(px, -0.02, bz);
        group.add(pile);
        // Subtle tidal surf foam collar lapping each piling
        const fc = new THREE.Mesh(raw(() => new THREE.RingGeometry(0.10, 0.165, 22)), foamMat);
        fc.rotation.x = -Math.PI * 0.5;
        fc.position.set(px, waterY + 0.018, bz);
        fc.userData.noCastShadow = true;
        group.add(fc);
      }
      // Transverse heavy timber bent cross-cap & diagonal X-bracing struts
      group.add(makeBox(1.42, 0.11, 0.11, pilingMat, 0, deckY - 0.14, bz));
      for (const dir of [-1, 1]) {
        const xb = makeBox(1.24, 0.056, 0.044, pilingMat, 0, waterY + 0.22, bz + dir * 0.04);
        xb.rotation.z = dir * 0.34;
        group.add(xb);
      }
    });

    // Continuous longitudinal heavy stringer beams
    for (const sx of [-0.56, 0.0, 0.56]) {
      group.add(makeBox(0.095, 0.105, pierL, pilingMat, sx, deckY - 0.068, 0));
    }

    // 24 distinct spaced weathered horizontal promenade deck boards + recessed spike bolts
    const boltPositions = [];
    for (let i = 0; i < 24; i++) {
      const pz = -pierL * 0.5 + 0.082 + i * (pierL / 24);
      const pm = i % 3 === 0 ? deckMat2 : deckMat1;
      const plank = new THREE.Mesh(raw(() => HP.createBeveledBox(pierW, 0.044, 0.136, 0.008, 1)), pm);
      plank.position.set((rng() - 0.5) * 0.016, deckY + (rng() - 0.5) * 0.004, pz);
      plank.rotation.y = (rng() - 0.5) * 0.01;
      group.add(plank);
      boltPositions.push([-0.56, deckY + 0.024, pz], [0.56, deckY + 0.024, pz]);
    }
    const boltGeo = raw(() => new THREE.CylinderGeometry(0.0085, 0.0085, 0.006, 5));
    const boltInst = new THREE.InstancedMesh(boltGeo, instMat(ironMat), boltPositions.length);
    const dum = new THREE.Object3D();
    boltPositions.forEach((bp, i) => {
      dum.position.set(bp[0], bp[1], bp[2]);
      dum.updateMatrix();
      boltInst.setMatrixAt(i, dum.matrix);
    });
    boltInst.instanceMatrix.needsUpdate = true;
    group.add(boltInst);

    // Side deck curb rails
    for (const sx of [-1, 1]) {
      group.add(makeBox(0.065, 0.052, pierL, pilingMat, sx * (pierW * 0.5 - 0.032), deckY + 0.044, 0));
    }

    // 10 stout waist-high rope-strung mooring railing posts connected by heavy sagging hemp catenary ropes
    const railH = 0.78;
    for (const sx of [-1, 1]) {
      const rx = sx * (pierW * 0.5 - 0.06);
      bentZs.forEach((bz) => {
        group.add(makeCyl(0.062, 0.068, railH, 14, pilingMat, rx, deckY + railH * 0.5, bz));
        const cap = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.064, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5)), deckMat2);
        cap.position.set(rx, deckY + railH, bz);
        group.add(cap);
        for (const dy of [railH - 0.14, railH * 0.48]) {
          const wrap = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.072, 0.013, 6, 16)), ropeMat);
          wrap.rotation.x = Math.PI * 0.5;
          wrap.position.set(rx, deckY + dy, bz);
          group.add(wrap);
        }
      });
      for (let i = 0; i < bentZs.length - 1; i++) {
        const z0 = bentZs[i], z1 = bentZs[i + 1];
        for (const [hOff, sag] of [[railH - 0.14, 0.14], [railH * 0.48, 0.10]]) {
          const pts = [];
          for (let s = 0; s <= 10; s++) {
            const t = s / 10;
            pts.push(new THREE.Vector3(rx, deckY + hOff - Math.sin(t * Math.PI) * sag, THREE.MathUtils.lerp(z0, z1, t)));
          }
          group.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.020, 7, false)), ropeMat));
        }
      }
    }

    // Twin cast-iron harbor bollards near seaward pier head + coiled thick hawser rope
    for (const sx of [-0.46, 0.46]) {
      const bg = new THREE.Group();
      bg.position.set(sx, deckY + 0.022, 1.50);
      bg.add(makeBox(0.20, 0.028, 0.20, ironMat, 0, 0.014, 0));
      bg.add(makeCyl(0.056, 0.072, 0.20, 16, ironMat, 0, 0.12, 0));
      bg.add(makeCyl(0.078, 0.070, 0.042, 16, ironMat, 0, 0.22, 0));
      bg.add(makeCyl(0.020, 0.020, 0.24, 10, ironMat, 0, 0.18, 0).rotateZ(Math.PI * 0.5));
      group.add(bg);
    }
    const hawser = makeCoiledRope(0.16, 4, 0.020, ropeMat);
    hawser.position.set(-0.34, deckY + 0.022, 1.14);
    group.add(hawser);

    // Wooden side rescue ladder fastened down right seaward flank dipping into cerulean water
    const ladX = pierW * 0.5 + 0.04, ladZ = 1.28;
    for (const sz of [-0.19, 0.19]) {
      group.add(makeBox(0.036, 1.04, 0.052, deckMat2, ladX, deckY - 0.16, ladZ + sz));
    }
    for (let r = 0; r < 6; r++) {
      group.add(makeCyl(0.015, 0.015, 0.38, 8, deckMat1, ladX, waterY + 0.04 + r * 0.155, ladZ).rotateX(Math.PI * 0.5));
    }

    // Mounted red-and-white quarter-striped lifebuoy ring hung prominently on front-right railing post
    const buoyG = new THREE.Group();
    buoyG.position.set(pierW * 0.5 + 0.04, deckY + 0.48, 0.86);
    buoyG.rotation.y = Math.PI * 0.5;
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xfaf7f0, roughness: 0.42 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xd92424, roughness: 0.42 });
    buoyG.add(new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.056, 12, 28), whiteMat));
    for (let q = 0; q < 4; q++) {
      const band = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.19, 0.059, 10, 12, 0.48)), redMat);
      band.rotation.z = q * Math.PI * 0.5 - 0.24;
      buoyG.add(band);
    }
    // Perimeter looped white grab-line rope
    const grabPts = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const rr = i % 4 === 0 ? 0.242 : 0.278;
      grabPts.push(new THREE.Vector3(Math.cos(a) * rr, Math.sin(a) * rr, 0));
    }
    buoyG.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(grabPts, true), 32, 0.0085, 6, true)), ropeMat));
    group.add(buoyG);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 11. WATER LILY (Macro Blooming 28-Petal Sacred Pink-Ivory Lotus Flower)
  // =========================================================================
  function buildWaterLily() {
    const group = new THREE.Group();

    // High-resolution glassy rippled dark-teal mirror pond disc
    const pondPad = H.createTerrainPad(1.48, 1.48, {
      topY: GROUND_Y,
      skirtY: -0.09,
      bevel: 0.20,
      roundness: 0.94,
      segsX: 68,
      segsZ: 68,
      bumpAmp: 0.006,
      mat: makeWaterMat("#124e59", { seed: 5101, repX: 2, repY: 2, roughness: 0.04, metalness: 0.18 })
    });
    group.add(pondPad);

    // Subtle concentric mirror ripple skim rings around hero bloom
    const wY = GROUND_Y + 0.012;
    const mirrorSkin = makeRippledWaterPlane(1.28, 1.28, wY, makeWaterMat("#1a6674", { seed: 5105, transparent: true, opacity: 0.30, depthWrite: false }), 58, 0.007, true, 21);
    group.add(mirrorSkin);

    // 2 large overlapping macro glossy ribbed notched emerald floating lily pads
    const padA = makeLilyPadMesh(0.76, { aSeg: 96, rSeg: 18, veins: 18, cupRim: 0.062, veinAmp: 0.014, seed: 5111, centerHex: 0x56a438, midHex: 0x26742b, edgeHex: 0x3b5c28 });
    padA.position.set(-0.20, wY + 0.016, 0.14);
    padA.rotation.y = 0.72;
    const padB = makeLilyPadMesh(0.60, { aSeg: 84, rSeg: 16, veins: 16, cupRim: 0.050, veinAmp: 0.012, seed: 5123, centerHex: 0x5ea83e, midHex: 0x2b7d30, edgeHex: 0x52642a });
    padB.position.set(0.46, wY + 0.008, -0.24);
    padB.rotation.y = -2.18;
    group.add(padA, padB);

    // Lush 4-tier radiating 28-petal (8+8+7+5) cupped gradient blush-rose-to-pearl lotus flower
    const bloom = makeLotusBloom(1.88, [8, 8, 7, 5], 12, 8);
    bloom.position.set(-0.08, wY + 0.028, 0.08);
    group.add(bloom);

    // Unopened pointed rosy side bud rising on a gracefully curved reddish-emerald stalk
    const budCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.18, wY - 0.02, -0.02),
      new THREE.Vector3(0.42, wY + 0.16, 0.18),
      new THREE.Vector3(0.48, wY + 0.34, 0.24)
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(budCurve, 18, 0.024, 10, false), new THREE.MeshStandardMaterial({ color: 0x4c622e, roughness: 0.62 })));
    const budG = new THREE.Group();
    budG.position.set(0.48, wY + 0.34, 0.24);
    budG.rotation.set(0.18, 0.4, -0.22);
    const budPetGeo = raw(() => HP.createSculptedPetalGeo(0.28, 0.14, 0.056, -0.018, 10, 6));
    const budPetMat = new THREE.MeshPhysicalMaterial({ color: 0xeb7896, roughness: 0.36, clearcoat: 0.32, side: THREE.DoubleSide });
    const budSepMat = new THREE.MeshStandardMaterial({ color: 0x4b6a32, roughness: 0.56, side: THREE.DoubleSide });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const bp = new THREE.Mesh(budPetGeo, budPetMat);
      bp.rotation.order = "YXZ";
      bp.rotation.set(0.18, a, 0);
      bp.position.set(Math.sin(a) * 0.022, 0.02, Math.cos(a) * 0.022);
      budG.add(bp);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const bs = new THREE.Mesh(budPetGeo, budSepMat);
      bs.scale.set(0.88, 0.90, 0.9);
      bs.rotation.order = "YXZ";
      bs.rotation.set(0.32, a, 0);
      bs.position.set(Math.sin(a) * 0.032, 0.0, Math.cos(a) * 0.032);
      budG.add(bs);
    }
    group.add(budG);

    // Sparkling crystalline dewdrops resting gently along the foreground pad rim
    const dewMat = new THREE.MeshPhysicalMaterial({ color: 0xecfbff, roughness: 0.02, metalness: 0.08, clearcoat: 1.0, clearcoatRoughness: 0.02, transparent: true, opacity: 0.78 });
    for (const [dx, dz, dr] of [[-0.58, 0.36, 0.032], [-0.46, 0.50, 0.022], [0.64, -0.10, 0.028]]) {
      const dw = new THREE.Mesh(new THREE.SphereGeometry(dr, 16, 12), dewMat);
      dw.scale.set(1.12, 0.68, 1.08);
      dw.position.set(dx, wY + 0.044, dz);
      group.add(dw);
    }

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 12. LILY PAD (Macro Cluster of 5 Notched Emerald/Bronze Pads & Dewdrops)
  // =========================================================================
  function buildLilyPad() {
    const group = new THREE.Group();
    const idleParts = [];
    const rng = H.mulberry32(5201);

    // Smooth glossy rippled teal mirror pond disc
    group.add(H.createTerrainPad(1.65, 1.56, {
      topY: GROUND_Y,
      skirtY: -0.09,
      bevel: 0.22,
      roundness: 0.92,
      segsX: 68,
      segsZ: 68,
      bumpAmp: 0.008,
      mat: makeWaterMat("#196c7a", { seed: 5202, repX: 2, repY: 2, roughness: 0.05, metalness: 0.16 })
    }));
    const wY = GROUND_Y + 0.012;
    group.add(makeRippledWaterPlane(1.42, 1.36, wY, makeWaterMat("#228898", { seed: 5204, transparent: true, opacity: 0.28, depthWrite: false }), 58, 0.008, true, 31));

    // 5 varied-size sculpted organic notched emerald & bronze-edged lily pads with rolled lip edges
    const specs = [
      { x: -0.18, z: 0.08, r: 0.68, y: 0.028, rot: 0.62, veins: 18, cMid: 0x2d802e, cEdge: 0x7b4c24 },
      { x: 0.58, z: -0.22, r: 0.50, y: 0.020, rot: 2.48, veins: 16, cMid: 0x348c32, cEdge: 0x6f4a24 },
      { x: -0.68, z: -0.52, r: 0.40, y: 0.015, rot: -1.18, veins: 14, cMid: 0x26742b, cEdge: 0x6a4f28 },
      { x: 0.36, z: 0.56, r: 0.33, y: 0.017, rot: -0.28, veins: 14, cMid: 0x3b9436, cEdge: 0x7c5428 },
      { x: -0.78, z: 0.48, r: 0.25, y: 0.013, rot: 1.72, veins: 12, cMid: 0x439c3a, cEdge: 0x6d5628 }
    ];
    const dewMat = new THREE.MeshPhysicalMaterial({ color: 0xeafcff, roughness: 0.02, metalness: 0.08, clearcoat: 1.0, clearcoatRoughness: 0.01, transparent: true, opacity: 0.78 });

    specs.forEach((sp, i) => {
      const piv = new THREE.Group();
      piv.position.set(sp.x, wY + sp.y, sp.z);
      const pad = makeLilyPadMesh(sp.r, {
        aSeg: 92, rSeg: 18, veins: sp.veins,
        cupRim: sp.r * 0.082, veinAmp: sp.r * 0.022,
        seed: 5210 + i * 13,
        centerHex: 0x67b442, midHex: sp.cMid, edgeHex: sp.cEdge
      });
      pad.rotation.y = sp.rot;
      piv.add(pad);

      // Sparkling beaded clearcoat translucent dewdrop spheres glimmering atop the hero pads
      if (i === 0) {
        const drops = [
          [-0.18, -0.12, 0.048], [0.06, -0.22, 0.036], [-0.30, 0.16, 0.040],
          [0.18, 0.14, 0.030], [-0.04, 0.08, 0.026], [-0.38, -0.06, 0.024],
          [0.24, -0.04, 0.020], [-0.14, 0.32, 0.028]
        ];
        for (const [dx, dz, dr] of drops) {
          const d = new THREE.Mesh(new THREE.SphereGeometry(dr, 18, 14), dewMat);
          d.scale.set(1.16, 0.64, 1.08);
          d.position.set(dx, sp.r * 0.044 + dr * 0.42, dz);
          piv.add(d);
        }
      } else if (i === 1) {
        for (const [dx, dz, dr] of [[-0.12, 0.10, 0.034], [0.14, -0.08, 0.026], [0.02, -0.18, 0.020]]) {
          const d = new THREE.Mesh(new THREE.SphereGeometry(dr, 14, 10), dewMat);
          d.scale.set(1.15, 0.64, 1.06);
          d.position.set(dx, sp.r * 0.044 + dr * 0.42, dz);
          piv.add(d);
        }
      }
      group.add(piv);
      idleParts.push({ mesh: piv, axis: "y", base: 0, freq: 0.72 + i * 0.14, amp: 0.045, phase: i * 1.2 });
    });

    // ~72 tiny vibrant chartreuse & lime-green floating organic duckweed dots
    const dwGeo = raw(() => new THREE.CylinderGeometry(0.024, 0.024, 0.005, 8));
    const dwInst = new THREE.InstancedMesh(dwGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.48 }), 72);
    const dum = new THREE.Object3D();
    const col = new THREE.Color();
    const dwCols = [0x76c238, 0x90d642, 0x5ea82e, 0xa2de52];
    let placed = 0, tries = 0;
    while (placed < 72 && tries < 600) {
      tries++;
      const a = rng() * Math.PI * 2;
      const rad = 0.15 + Math.sqrt(rng()) * 1.18;
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      let hit = false;
      for (const sp of specs) {
        if (Math.hypot(x - sp.x, z - sp.z) < sp.r + 0.04) { hit = true; break; }
      }
      if (hit) continue;
      dum.position.set(x, wY + 0.016, z);
      dum.rotation.set(0, rng() * Math.PI, 0);
      const sx = 0.55 + rng() * 0.95;
      dum.scale.set(sx, 1, sx * (0.75 + rng() * 0.45));
      dum.updateMatrix();
      dwInst.setMatrixAt(placed, dum.matrix);
      col.setHex(dwCols[placed % dwCols.length]);
      dwInst.setColorAt(placed, col);
      placed++;
    }
    dwInst.count = placed;
    dwInst.instanceMatrix.needsUpdate = true;
    if (dwInst.instanceColor) dwInst.instanceColor.needsUpdate = true;
    group.add(dwInst);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 13. AQUARIUM (Ornate Warm Walnut Cabinet Tank, Driftwood & 7 Tropical Fish)
  // =========================================================================
  function buildAquarium() {
    const group = new THREE.Group();
    const windClusters = [];
    const idleParts = [];
    const rng = H.mulberry32(5301);

    // Refined beveled gallery oak floor plinth
    group.add(H.createTerrainPad(1.88, 1.18, {
      topY: GROUND_Y, skirtY: -0.08, bevel: 0.18, roundness: 0.22,
      mat: new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#ccb99b", { horizontal: true, boards: 7, seed: 5302 }), roughness: 0.68 })
    }));

    const walnutMat = new THREE.MeshPhysicalMaterial({ map: H.makePlankTexture("#52321c", { horizontal: true, boards: 6, seed: 5303 }), roughness: 0.36, clearcoat: 0.48, clearcoatRoughness: 0.24 });
    const walnutDark = new THREE.MeshPhysicalMaterial({ map: H.makePlankTexture("#3b2212", { horizontal: false, boards: 4, seed: 5304 }), roughness: 0.40, clearcoat: 0.42 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xdfb44c, roughness: 0.24, metalness: 0.90 });

    const cabW = 1.84, cabD = 0.80, cabH = 0.84;
    const baseY = GROUND_Y;
    // Paneled double-door ornate warm walnut timber stand pedestal
    group.add(makeBox(cabW + 0.09, 0.08, cabD + 0.08, walnutDark, 0, baseY + 0.04, 0));
    group.add(makeBox(cabW, cabH - 0.14, cabD, walnutMat, 0, baseY + 0.08 + (cabH - 0.14) * 0.5, 0));
    group.add(makeBox(cabW + 0.10, 0.068, cabD + 0.09, walnutDark, 0, baseY + cabH - 0.026, 0));

    // Fluted corner pilasters + 2 inset shaker-beveled cabinet doors with turned brass knobs
    for (const sx of [-1, 0, 1]) {
      group.add(makeBox(sx === 0 ? 0.075 : 0.10, cabH - 0.15, 0.04, walnutDark, sx * (cabW * 0.5 - (sx === 0 ? 0.5 * cabW : 0.05)), baseY + cabH * 0.5, cabD * 0.5 + 0.01));
    }
    for (const sx of [-1, 1]) {
      const dx = sx * 0.43;
      const dw = 0.72, dh = 0.58, dy = baseY + cabH * 0.5 + 0.005;
      const dz = cabD * 0.5 + 0.015;
      group.add(makeBox(dw, dh, 0.028, walnutDark, dx, dy, dz));
      group.add(makeBox(dw - 0.11, dh - 0.11, 0.036, walnutMat, dx, dy, dz + 0.002));
      // Turned brass cabinet knob
      group.add(makeCyl(0.010, 0.012, 0.028, 8, brassMat, dx - sx * 0.25, dy + 0.02, dz + 0.026).rotateX(Math.PI * 0.5));
      group.add(new THREE.Mesh(new THREE.SphereGeometry(0.026, 14, 12), brassMat).translateX(dx - sx * 0.25).translateY(dy + 0.02).translateZ(dz + 0.044));
    }

    const tw = 1.72, td = 0.68, tankH = 0.90;
    const hw = tw * 0.5, hd = td * 0.5;
    const tankY = baseY + cabH + 0.008;

    // 4 vertical walnut-and-bronze glass corner frame mullions grounding the upper canopy hood
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        group.add(makeBox(0.036, tankH + 0.02, 0.036, walnutDark, sx * (hw - 0.008), tankY + tankH * 0.5, sz * (hd - 0.008)));
        group.add(makeBox(0.042, 0.032, 0.042, brassMat, sx * (hw - 0.008), tankY + 0.016, sz * (hd - 0.008)));
        group.add(makeBox(0.042, 0.032, 0.042, brassMat, sx * (hw - 0.008), tankY + tankH - 0.016, sz * (hd - 0.008)));
      }
    }

    // Terraced golden-sand & dark aquasoil substrate bed
    const sandTex = H.makeSoilTexture("#d2b886", { seed: 5308 });
    const subGeo = raw(() => {
      const g = new THREE.BoxGeometry(tw - 0.04, 0.12, td - 0.04, 20, 2, 10);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        if (pos.getY(i) > 0.02) {
          const x = pos.getX(i), z = pos.getZ(i);
          pos.setY(i, 0.06 + (-z) * 0.075 + Math.cos(x * 3.1) * 0.022);
        }
      }
      g.computeVertexNormals();
      return g;
    });
    group.add(new THREE.Mesh(subGeo, new THREE.MeshStandardMaterial({ map: sandTex, roughness: 0.92 })).translateY(tankY + 0.06));

    // Dramatic sunken sculpted gnarled driftwood root branch
    const driftMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#4e311d", { horizontal: true, boards: 5, seed: 5310 }), roughness: 0.78 });
    const branches = [
      { r: 0.056, pts: [[-0.64, 0.10, -0.06], [-0.32, 0.30, -0.04], [0.06, 0.44, -0.10], [0.46, 0.58, -0.14]] },
      { r: 0.032, pts: [[-0.22, 0.34, -0.05], [-0.04, 0.56, 0.04], [0.16, 0.69, 0.02]] },
      { r: 0.036, pts: [[-0.36, 0.26, -0.04], [-0.46, 0.12, 0.18]] },
      { r: 0.028, pts: [[-0.14, 0.38, -0.07], [0.02, 0.14, 0.14]] },
      { r: 0.024, pts: [[0.18, 0.48, -0.11], [0.44, 0.38, 0.08]] }
    ];
    for (const br of branches) {
      const curve = new THREE.CatmullRomCurve3(br.pts.map(([x, y, z]) => new THREE.Vector3(x, tankY + y, z)));
      group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 22, br.r, 9, false), driftMat));
    }

    // 5 mossy stratified slate aquascaping rocks (seed is 3rd arg!)
    const slateMat = new THREE.MeshStandardMaterial({ color: 0x4b5358, roughness: 0.72 });
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x348238, roughness: 0.88 });
    for (const [rx, rz, rr, sy, sd] of [[-0.56, -0.12, 0.18, 1.15, 5321], [-0.26, -0.16, 0.14, 0.85, 5327], [0.36, -0.12, 0.19, 1.05, 5333], [0.60, -0.04, 0.13, 0.78, 5339], [0.06, -0.18, 0.12, 0.72, 5347]]) {
      const rk = new THREE.Mesh(HP.createDisplacedRock(rr, 2, sd, 0.14, 0.16), slateMat);
      rk.scale.set(1.22, sy, 0.78);
      rk.position.set(rx, tankY + 0.12 + rr * sy * 0.44, rz);
      group.add(rk);
      const ms = new THREE.Mesh(raw(() => new THREE.SphereGeometry(rr * 0.62, 10, 7)), mossMat);
      ms.scale.set(1.05, 0.28, 0.72);
      ms.position.set(rx, tankY + 0.12 + rr * sy * 0.96, rz);
      group.add(ms);
    }

    // Vibrant layered coral-red & emerald-green aquatic stem plants
    const plantGrp = new THREE.Group();
    plantGrp.position.y = tankY + 0.11;
    const leafCols = [0x269848, 0x3ab856, 0xe85a58, 0xf27c62, 0x66cc44];
    const leafGeo = raw(() => HP.createSculptedPetalGeo(0.11, 0.048, 0.014, 0.022, 4, 2));
    const stemSpecs = [
      [-0.72, -0.18, 0.62, 0], [-0.62, -0.22, 0.56, 1], [-0.46, -0.20, 0.54, 2],
      [-0.36, -0.22, 0.46, 3], [0.20, -0.20, 0.58, 0], [0.30, -0.22, 0.50, 2],
      [0.64, -0.18, 0.60, 1], [0.72, -0.14, 0.48, 3], [-0.18, 0.16, 0.18, 4], [0.28, 0.16, 0.16, 4]
    ];
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x2a6e34, roughness: 0.72 });
    const lMats = [];
    const dum = new THREE.Object3D();
    for (const [sx, sz, sh, ci] of stemSpecs) {
      plantGrp.add(new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.006, 0.008, sh, 5)), stemMat).translateX(sx).translateY(sh * 0.5).translateZ(sz));
      const pairs = Math.max(4, Math.round(sh * 14));
      for (let k = 1; k <= pairs; k++) {
        const f = k / pairs;
        const a = k * 2.2;
        dum.position.set(sx, f * sh, sz);
        dum.rotation.order = "YXZ";
        dum.rotation.set(0.88 - f * 0.25, a, 0);
        dum.scale.setScalar(0.65 + (1 - f * 0.35) * 0.6);
        dum.updateMatrix();
        lMats.push({ m: dum.matrix.clone(), hex: leafCols[ci] });
      }
    }
    const lInst = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.54, side: THREE.DoubleSide }), lMats.length);
    const col = new THREE.Color();
    lMats.forEach((it, i) => {
      lInst.setMatrixAt(i, it.m);
      col.setHex(it.hex);
      lInst.setColorAt(i, col);
    });
    lInst.instanceMatrix.needsUpdate = true;
    if (lInst.instanceColor) lInst.instanceColor.needsUpdate = true;
    plantGrp.add(lInst);
    group.add(plantGrp);
    windClusters.push({ group: plantGrp, baseQuat: plantGrp.quaternion.clone(), amp: 0.024, phase: 0.7 });

    // Miniature sunken bubbling airstone treasure chest accent near right foreground
    const chest = new THREE.Group();
    chest.position.set(0.54, tankY + 0.12, 0.10);
    chest.rotation.y = -0.45;
    chest.add(makeBox(0.18, 0.095, 0.11, walnutDark, 0, 0.048, 0));
    const cLid = makeBox(0.185, 0.042, 0.112, walnutMat, 0, 0.115, -0.042);
    cLid.rotation.x = -0.68;
    chest.add(cLid);
    chest.add(makeBox(0.14, 0.025, 0.075, new THREE.MeshStandardMaterial({ color: 0xfad23c, emissive: 0xc28a10, emissiveIntensity: 0.45, metalness: 0.88, roughness: 0.22 }), 0, 0.095, 0));
    group.add(chest);
    const bubPiv = new THREE.Group();
    bubPiv.position.set(0.54, tankY + 0.22, 0.10);
    const bubMat = new THREE.MeshPhysicalMaterial({ color: 0xe8fbff, roughness: 0.04, clearcoat: 1.0, transparent: true, opacity: 0.64 });
    bubMat.userData.noCastShadow = true;
    const bubGeo = raw(() => new THREE.SphereGeometry(0.015, 7, 5));
    for (let i = 0; i < 24; i++) {
      const t = i / 23;
      const a = t * Math.PI * 6;
      const bm = new THREE.Mesh(bubGeo, bubMat);
      bm.position.set(Math.cos(a) * (0.014 + t * 0.048), t * 0.56, Math.sin(a) * (0.014 + t * 0.048));
      bm.scale.setScalar(0.5 + (i % 3) * 0.26);
      bm.userData.noCastShadow = true;
      bubPiv.add(bm);
    }
    group.add(bubPiv);
    idleParts.push({ mesh: bubPiv, axis: "y", base: 0, spin: 0.92 });

    // 7 graceful sculpted 3D tropical fish (2 angelfish, 3 neon-blue tetras, 2 tangerine goldfish)
    const fishes = [
      { cx: -0.34, cy: 0.54, cz: 0.04, r: 0.12, len: 0.24, h: 0.24, w: 0.04, style: "angel", top: 0x1b1e24, mid: 0xf6f2e8, spin: 0.30 },
      { cx: 0.22, cy: 0.52, cz: 0.02, r: 0.11, len: 0.22, h: 0.22, w: 0.038, style: "angel", top: 0x1f2228, mid: 0xf4e4a8, spin: -0.28 },
      { cx: -0.06, cy: 0.66, cz: 0.06, r: 0.12, len: 0.16, style: "neon", spin: 0.56 },
      { cx: 0.04, cy: 0.60, cz: 0.04, r: 0.14, len: 0.15, style: "neon", spin: 0.52 },
      { cx: -0.14, cy: 0.58, cz: 0.08, r: 0.10, len: 0.15, style: "neon", spin: -0.48 },
      { cx: -0.42, cy: 0.34, cz: 0.08, r: 0.11, len: 0.25, style: "gold", top: 0xf86210, mid: 0xff9e20, belly: 0xffe698, spin: -0.38 },
      { cx: 0.24, cy: 0.32, cz: 0.08, r: 0.12, len: 0.24, style: "gold", top: 0xf47a14, mid: 0xffb832, belly: 0xfff0b2, spin: 0.42 }
    ];
    fishes.forEach((fs, idx) => {
      const piv = new THREE.Group();
      piv.position.set(fs.cx, tankY + fs.cy, fs.cz);
      const fish = makeSculptedFish({
        len: fs.len, height: fs.h, width: fs.w,
        style: fs.style, colorTop: fs.top, colorMid: fs.mid, colorBelly: fs.belly,
        bend: fs.spin > 0 ? 0.08 : -0.08
      });
      fish.position.set(fs.r, 0, 0);
      fish.rotation.y = fs.spin > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      piv.add(fish);
      group.add(piv);
      idleParts.push({ mesh: piv, axis: "y", base: idx * 0.95, spin: fs.spin });
    });

    // Crystal-clear outer glass walls (opacity 0.24, depthWrite: false, NO shadow casting so aquascape glows!)
    const glassMat = makeTankGlassMat(0xcaf4fc, 0.24);
    for (const sx of [-1, 1]) {
      const sp = new THREE.Mesh(raw(() => new THREE.PlaneGeometry(td, tankH)), glassMat);
      sp.rotation.y = Math.PI * 0.5;
      sp.position.set(sx * hw, tankY + tankH * 0.5, 0);
      sp.userData.noCastShadow = true;
      sp.userData.noReceiveShadow = true;
      group.add(sp);
    }
    for (const sz of [-1, 1]) {
      const fp = new THREE.Mesh(raw(() => new THREE.PlaneGeometry(tw, tankH)), glassMat);
      fp.position.set(0, tankY + tankH * 0.5, sz * hd);
      fp.userData.noCastShadow = true;
      fp.userData.noReceiveShadow = true;
      group.add(fp);
    }
    // Delicate aqua rippled top water surface
    group.add(makeRippledWaterPlane(hw - 0.012, hd - 0.012, tankY + tankH - 0.08, makeWaterMat("#4ad2e4", { seed: 5365, transparent: true, opacity: 0.26, depthWrite: false, doubleSide: true }), 26, 0.007, false, 19));

    // Matching ornate hinged warm walnut lighting canopy hood with glowing cool-aqua LED strip
    const hoodY = tankY + tankH;
    group.add(makeBox(cabW + 0.04, 0.055, cabD - 0.02, walnutDark, 0, hoodY + 0.02, 0));
    group.add(makeBox(cabW - 0.02, 0.145, cabD - 0.06, walnutMat, 0, hoodY + 0.115, 0));
    group.add(makeBox(cabW + 0.08, 0.052, cabD + 0.02, walnutDark, 0, hoodY + 0.205, 0));
    const ledBar = new THREE.Mesh(raw(() => new THREE.BoxGeometry(tw - 0.16, 0.020, 0.16)), new THREE.MeshStandardMaterial({ color: 0xe2fcff, emissive: 0x6ceeff, emissiveIntensity: 1.65 }));
    ledBar.position.set(0, hoodY - 0.006, 0);
    ledBar.userData.noCastShadow = true;
    group.add(ledBar);

    finalizeShadows(group);
    return { group, windClusters, windFruits: [], idleParts };
  }

  // =========================================================================
  // 14. FISH STORAGE BARREL (Pair of Wet Salt-Fish Brine Casks, Ice & 7 Fish)
  // =========================================================================
  function buildFishStorageBarrel() {
    const group = new THREE.Group();
    const rng = H.mulberry32(5401);

    // Damp weathered wharf dock planking pad
    group.add(H.createTerrainPad(1.56, 1.32, {
      topY: GROUND_Y, skirtY: -0.09, bevel: 0.22, roundness: 0.30,
      mat: new THREE.MeshPhysicalMaterial({ map: H.makePlankTexture("#6a5844", { horizontal: true, boards: 9, seed: 5402 }), roughness: 0.44, clearcoat: 0.36 })
    }));
    const wetPlank = new THREE.MeshPhysicalMaterial({ map: H.makePlankTexture("#75614a", { horizontal: true, boards: 4, seed: 5403 }), roughness: 0.40, clearcoat: 0.42 });
    const dockY = GROUND_Y + 0.022;
    for (let i = 0; i < 9; i++) {
      const pz = -0.96 + i * 0.24;
      group.add(new THREE.Mesh(raw(() => HP.createBeveledBox(2.58, 0.036, 0.215, 0.008, 1)), wetPlank).translateY(dockY).translateZ(pz));
    }
    const baseY = dockY + 0.018;

    const ironMat = new THREE.MeshStandardMaterial({ color: 0x26282c, roughness: 0.42, metalness: 0.80 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xc2a878, roughness: 0.92 });
    const saltMat = new THREE.MeshStandardMaterial({ color: 0xf4f5f0, roughness: 0.78 });
    const scoopMat = new THREE.MeshStandardMaterial({ color: 0xb2bcc2, roughness: 0.30, metalness: 0.86 });

    function makeBrineCask(rMid, rEnd, height, openTop, woodHex, seed) {
      const cg = new THREE.Group();
      const oakMat = new THREE.MeshPhysicalMaterial({ map: H.makePlankTexture(woodHex, { horizontal: false, boards: 16, seed }), roughness: 0.48, clearcoat: 0.32 });
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        const rad = THREE.MathUtils.lerp(rEnd, rMid, Math.pow(Math.sin(t * Math.PI), 0.72));
        pts.push(new THREE.Vector2(rad, t * height));
      }
      if (openTop) {
        pts.push(new THREE.Vector2(rEnd - 0.028, height));
        pts.push(new THREE.Vector2(rEnd - 0.028, height - 0.14));
      }
      cg.add(new THREE.Mesh(HP.createSmoothLathe(pts, 40, 2), oakMat));
      // Raised dark vertical stave seams
      const sPts = [];
      for (let i = 0; i <= 6; i++) {
        const t = i / 6;
        sPts.push(new THREE.Vector3(THREE.MathUtils.lerp(rEnd, rMid, Math.pow(Math.sin(t * Math.PI), 0.72)) + 0.004, t * height, 0));
      }
      const sGeo = raw(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sPts), 10, 0.006, 5, false));
      const sInst = new THREE.InstancedMesh(sGeo, new THREE.MeshStandardMaterial({ color: 0x28190d, roughness: 0.92 }), 18);
      const dum = new THREE.Object3D();
      for (let i = 0; i < 18; i++) {
        dum.position.set(0, 0, 0);
        dum.rotation.set(0, (i / 18) * Math.PI * 2, 0);
        dum.updateMatrix();
        sInst.setMatrixAt(i, dum.matrix);
      }
      sInst.instanceMatrix.needsUpdate = true;
      cg.add(sInst);

      if (!openTop) {
        cg.add(new THREE.Mesh(raw(() => new THREE.CylinderGeometry(rEnd - 0.018, rEnd - 0.018, 0.032, 30)), oakMat).translateY(height - 0.025));
      }
      // 4 riveted flat matte-black iron tension bands
      const fracs = [0.10, 0.32, 0.68, 0.90];
      const rivGeo = raw(() => new THREE.SphereGeometry(0.009, 6, 4));
      const rivInst = new THREE.InstancedMesh(rivGeo, instMat(ironMat), fracs.length * 12);
      let ri = 0;
      for (const f of fracs) {
        const br = THREE.MathUtils.lerp(rEnd, rMid, Math.pow(Math.sin(f * Math.PI), 0.72)) + 0.009;
        const hoop = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(br, br, 0.040, 40, 1, true)), instMat(ironMat));
        hoop.material.side = THREE.DoubleSide;
        hoop.position.y = f * height;
        cg.add(hoop);
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2 + f;
          dum.position.set(Math.cos(a) * (br + 0.004), f * height, Math.sin(a) * (br + 0.004));
          dum.rotation.set(0, 0, 0);
          dum.updateMatrix();
          rivInst.setMatrixAt(ri++, dum.matrix);
        }
      }
      rivInst.instanceMatrix.needsUpdate = true;
      cg.add(rivInst);
      return cg;
    }

    // 1. Rear closed standing oak brine cask topped with coarse sea-salt mound & metal scoop
    const rearCask = makeBrineCask(0.36, 0.30, 0.94, false, "#6d4829", 5410);
    rearCask.position.set(-0.42, baseY, -0.26);
    group.add(rearCask);
    const saltMound = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.16, 16, 10)), saltMat);
    saltMound.scale.set(1.1, 0.38, 0.95);
    saltMound.position.set(-0.46, baseY + 0.94, -0.28);
    group.add(saltMound);
    const scoop = new THREE.Group();
    scoop.position.set(-0.34, baseY + 0.97, -0.18);
    scoop.rotation.set(0.18, 0.58, -0.25);
    scoop.add(makeCyl(0.036, 0.032, 0.13, 12, scoopMat, 0, 0, 0).rotateZ(Math.PI * 0.5));
    scoop.add(makeCyl(0.012, 0.014, 0.10, 8, new THREE.MeshStandardMaterial({ color: 0x8e5c32, roughness: 0.78 }), 0.11, 0.01, 0).rotateZ(Math.PI * 0.5));
    group.add(scoop);

    // 2. Hero open foreground brine barrel packed brim-high with glistening faceted crushed ice & 7 gleaming fish
    const fx = 0.24, fz = 0.08, fh = 0.84;
    const openCask = makeBrineCask(0.39, 0.33, fh, true, "#79502d", 5420);
    openCask.position.set(fx, baseY, fz);
    group.add(openCask);

    const iceBase = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.315, 22, 12)), new THREE.MeshPhysicalMaterial({ color: 0xcdf4fc, roughness: 0.16, clearcoat: 1.0 }));
    iceBase.scale.y = 0.36;
    iceBase.position.set(fx, baseY + fh - 0.04, fz);
    group.add(iceBase);

    // ~62 crisp faceted glistening pale-cyan crushed-ice cubes piled high (HP.raw instanced)
    const iceGeo = raw(() => new THREE.BoxGeometry(0.068, 0.056, 0.064));
    const iceMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.08, metalness: 0.05, clearcoat: 1.0, clearcoatRoughness: 0.03, transparent: true, opacity: 0.90 });
    const iceInst = new THREE.InstancedMesh(iceGeo, iceMat, 62);
    const dum = new THREE.Object3D();
    const col = new THREE.Color();
    const iceTints = [0xc2f2ff, 0xe8fbff, 0x9ce4fa, 0xd8f8ff];
    for (let i = 0; i < 62; i++) {
      const a = rng() * Math.PI * 2;
      const rad = Math.sqrt(rng()) * 0.295;
      const dome = (1 - (rad / 0.32) ** 2) * 0.125;
      dum.position.set(fx + Math.cos(a) * rad, baseY + fh - 0.01 + dome + rng() * 0.04, fz + Math.sin(a) * rad);
      dum.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
      dum.scale.set(0.68 + rng() * 0.72, 0.62 + rng() * 0.68, 0.68 + rng() * 0.72);
      dum.updateMatrix();
      iceInst.setMatrixAt(i, dum.matrix);
      col.setHex(iceTints[i % iceTints.length]);
      iceInst.setColorAt(i, col);
    }
    iceInst.instanceMatrix.needsUpdate = true;
    if (iceInst.instanceColor) iceInst.instanceColor.needsUpdate = true;
    group.add(iceInst);

    // 7 gleaming sculpted curved metallic-silver-blue mackerel/trout fish jutting dramatically upward out of ice!
    const catchSpecs = [
      { ox: 0.0, oz: 0.0, dy: 0.20, len: 0.56, rx: 0.14, ry: 0.25, rz: 1.42, flip: 1 },
      { ox: 0.14, oz: 0.10, dy: 0.16, len: 0.50, rx: 0.36, ry: -0.55, rz: 1.08, flip: 1 },
      { ox: -0.15, oz: 0.12, dy: 0.15, len: 0.48, rx: 0.38, ry: 2.45, rz: 1.04, flip: -1 },
      { ox: 0.15, oz: -0.12, dy: 0.17, len: 0.52, rx: -0.35, ry: 0.85, rz: 1.12, flip: 1 },
      { ox: -0.14, oz: -0.11, dy: 0.16, len: 0.49, rx: -0.32, ry: -2.25, rz: 1.06, flip: -1 },
      { ox: 0.02, oz: 0.19, dy: 0.12, len: 0.46, rx: 0.48, ry: -1.48, rz: 0.96, flip: 1 },
      { ox: -0.04, oz: -0.18, dy: 0.13, len: 0.47, rx: -0.46, ry: 1.62, rz: 1.00, flip: -1 }
    ];
    for (const cs of catchSpecs) {
      const fish = makeSculptedFish({
        len: cs.len, height: cs.len * 0.25, width: cs.len * 0.15,
        style: "mackerel", bend: 0.10 * cs.flip, uSeg: 20, vSeg: 14
      });
      fish.position.set(fx + cs.ox, baseY + fh + cs.dy, fz + cs.oz);
      fish.rotation.order = "YXZ";
      fish.rotation.set(cs.rx, cs.ry, cs.rz);
      group.add(fish);
    }

    // Tilted circular wooden barrel lid stamped "FRESH CATCH" leaning against foreground barrel
    const lidTex = H.makeCanvasTex(512, 512, (ctx, w, h) => {
      ctx.fillStyle = "#8d6239";
      ctx.fillRect(0, 0, w, h);
      const sr = H.mulberry32(5444);
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = "rgba(38,22,10,0.34)";
        ctx.fillRect(0, (i * h) / 6, w, 4);
      }
      for (let i = 0; i < 360; i++) {
        ctx.fillStyle = sr() < 0.5 ? "rgba(0,0,0,0.08)" : "rgba(255,240,210,0.06)";
        ctx.fillRect(sr() * w, sr() * h, 24 + sr() * 48, 2);
      }
      const cx = w * 0.5, cy = h * 0.5;
      ctx.strokeStyle = "#1c334a";
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(cx, cy, 224, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, 204, 0, Math.PI * 2);
      ctx.stroke();
      // Simple stenciled fish emblem in center
      ctx.fillStyle = "#1c334a";
      ctx.beginPath();
      ctx.ellipse(cx - 12, cy, 56, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx + 38, cy);
      ctx.lineTo(cx + 76, cy - 26);
      ctx.lineTo(cx + 68, cy);
      ctx.lineTo(cx + 76, cy + 26);
      ctx.closePath();
      ctx.fill();
      // Crisp stamped "FRESH CATCH" lettering
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#f4ebd6";
      ctx.font = "bold 64px Georgia, serif";
      ctx.fillText("FRESH", cx + 2, 168);
      ctx.fillText("CATCH", cx + 2, 348);
      ctx.fillStyle = "#182d42";
      ctx.fillText("FRESH", cx, 165);
      ctx.fillText("CATCH", cx, 345);
    });
    const lidSideMat = new THREE.MeshStandardMaterial({ color: 0x6b4728, roughness: 0.78 });
    const lidFaceMat = new THREE.MeshStandardMaterial({ map: lidTex, roughness: 0.72 });
    const lid = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.325, 0.325, 0.036, 36)), [lidSideMat, lidFaceMat, lidSideMat]);
    lid.position.set(-0.24, baseY + 0.30, 0.44);
    lid.rotation.set(1.22, -0.34, 0.12);
    group.add(lid);

    // Tied slouched tan burlap coarse-salt sack & coiled wharf rope flanking casks
    const burlapMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#bfa478", { seed: 5460 }), roughness: 0.94 });
    const sackPts = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.24, 0.03),
      new THREE.Vector2(0.27, 0.16),
      new THREE.Vector2(0.22, 0.34),
      new THREE.Vector2(0.095, 0.44),
      new THREE.Vector2(0.145, 0.54)
    ];
    const sackGeo = HP.createSmoothLathe(sackPts, 28, 2);
    const sPos = sackGeo.attributes.position;
    for (let i = 0; i < sPos.count; i++) {
      const vx = sPos.getX(i), vy = sPos.getY(i), vz = sPos.getZ(i);
      const a = Math.atan2(vz, vx);
      const n = 1 + Math.sin(a * 5 + vy * 7) * 0.055;
      sPos.setXYZ(i, vx * n, vy, vz * 0.86 * n);
    }
    sackGeo.computeVertexNormals();
    const sack = new THREE.Mesh(sackGeo, burlapMat);
    sack.position.set(-0.84, baseY, 0.18);
    sack.rotation.y = 0.45;
    group.add(sack);
    const neckTie = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.098, 0.016, 7, 22)), new THREE.MeshStandardMaterial({ color: 0x8e3226, roughness: 0.88 }));
    neckTie.rotation.x = Math.PI * 0.5;
    neckTie.position.set(-0.84, baseY + 0.44, 0.18);
    group.add(neckTie);

    const wharfCoil = makeCoiledRope(0.155, 3, 0.020, ropeMat);
    wharfCoil.position.set(0.76, baseY, 0.42);
    group.add(wharfCoil);

    // Subtle dark wet brine spill reflection patch beside open barrel
    const puddle = new THREE.Mesh(raw(() => new THREE.CircleGeometry(0.32, 26)), new THREE.MeshPhysicalMaterial({ color: 0x1e424c, roughness: 0.05, clearcoat: 1.0, transparent: true, opacity: 0.52, depthWrite: false }));
    puddle.rotation.x = -Math.PI * 0.5;
    puddle.scale.set(1.35, 0.85, 1);
    puddle.position.set(0.46, baseY + 0.004, 0.52);
    puddle.userData.noCastShadow = true;
    group.add(puddle);

    finalizeShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // REGISTER 14 NEW SPECIES ON window.FISHING_SPECIES
  // =========================================================================
  Object.assign(window.FISHING_SPECIES, {
    fishing_boat: {
      name: "Fishing Boat",
      latin: "Clinker-Planked Wooden Rowboat",
      color: "#8f5932",
      sub: "Watercraft · Curved Skiff, Oars & Anchor",
      camera: { theta: 0.52, phi: 1.16, radius: 4.5, target: [0, 0.42, 0] },
      build: buildFishingBoat
    },
    fishing_dock: {
      name: "Fishing Dock",
      latin: "Weathered Timber L-Shaped Dock",
      color: "#b09c80",
      sub: "Lakeside · Pilings, Lantern & Tackle Box",
      camera: { theta: 0.52, phi: 1.16, radius: 5.2, target: [0.05, 0.52, 0] },
      build: buildFishingDock
    },
    fishing_rod: {
      name: "Fishing Rod",
      latin: "Freshwater Spinning Rod & Reel",
      color: "#165e4c",
      sub: "Angling Gear · Cork Grip, Bobber & Spoon",
      camera: { theta: 0.30, phi: 1.22, radius: 4.1, target: [0, 0.96, 0] },
      build: buildFishingRod
    },
    fishing_net_gear: {
      name: "Fishing Net",
      latin: "Bent-Ash Dip Net & Cast Net",
      color: "#cca46e",
      sub: "Angling Gear · Landing & Weighted Nets",
      camera: { theta: 0.36, phi: 1.20, radius: 3.9, target: [0, 0.84, 0] },
      build: buildFishingNetGear
    },
    fish_trap: {
      name: "Fish Trap",
      latin: "Split-Willow Slatted Funnel Creel",
      color: "#b88b4a",
      sub: "Artisan Trap · Willow Cage, Buoy & Catch",
      camera: { theta: 0.44, phi: 1.14, radius: 3.7, target: [0.05, 0.42, 0] },
      build: buildFishTrap
    },
    fish_pond: {
      name: "Fish Pond",
      latin: "Sunken Emerald Koi & Carp Pond",
      color: "#1c92a2",
      sub: "Aquascape · Boulders, Cascade & Five Koi",
      camera: { theta: 0.46, phi: 1.08, radius: 4.9, target: [0, 0.34, 0] },
      build: buildFishPond
    },
    fish_tank: {
      name: "Fish Tank",
      latin: "Rimless Glass Aquaculture Tank",
      color: "#3ec8dc",
      sub: "Aquaculture · Steel Stand, Filter & Fish",
      camera: { theta: 0.34, phi: 1.24, radius: 4.4, target: [0, 1.02, 0] },
      build: buildFishTank
    },
    fish_hatchery_tank: {
      name: "Fish Hatchery",
      latin: "Circular Fiberglass Rearing Tank",
      color: "#1d96a6",
      sub: "Aquaculture · Aerator Spray Bar & Fry",
      camera: { theta: 0.42, phi: 1.06, radius: 4.8, target: [0, 0.56, 0] },
      build: buildFishHatcheryTank
    },
    fish_feeding_station: {
      name: "Fish Feeding Station",
      latin: "Solar Automated Pellet Hopper",
      color: "#f0be1e",
      sub: "Aquaculture · Tripod Feeder & Rising Koi",
      camera: { theta: 0.48, phi: 1.16, radius: 5.2, target: [0, 0.88, 0.12] },
      build: buildFishFeedingStation
    },
    wooden_pier: {
      name: "Wooden Pier",
      latin: "Coastal Promenade Boardwalk",
      color: "#186b92",
      sub: "Harbor · Cross-Braced Pier & Lifebuoy",
      camera: { theta: 0.56, phi: 1.18, radius: 6.2, target: [0, 0.62, 0] },
      build: buildWoodenPier
    },
    water_lily: {
      name: "Water Lily",
      latin: "Nymphaea Sacred Pink-Ivory Lotus",
      color: "#ef8ea6",
      sub: "Botanical · 28-Petal Blooming Lotus",
      camera: { theta: 0.42, phi: 1.02, radius: 3.1, target: [0, 0.34, 0] },
      build: buildWaterLily
    },
    lily_pad: {
      name: "Lily Pad",
      latin: "Nymphaea Floating Leaf Cluster",
      color: "#2d802e",
      sub: "Botanical · Five Veined Pads & Dewdrops",
      camera: { theta: 0.44, phi: 0.96, radius: 3.5, target: [0, 0.24, 0] },
      build: buildLilyPad
    },
    aquarium: {
      name: "Aquarium",
      latin: "Walnut Cabinet Panoramic Tank",
      color: "#52321c",
      sub: "Display · Driftwood & Seven Tropical Fish",
      camera: { theta: 0.30, phi: 1.24, radius: 4.9, target: [0, 1.18, 0] },
      build: buildAquarium
    },
    fish_storage_barrel: {
      name: "Fish Storage Barrel",
      latin: "Wet Oak Salt-Fish Brine Casks",
      color: "#6ea8c8",
      sub: "Wharfside · Crushed Ice & Fresh Catch",
      camera: { theta: 0.36, phi: 1.18, radius: 3.9, target: [0, 0.68, 0] },
      build: buildFishStorageBarrel
    }
  });
})();

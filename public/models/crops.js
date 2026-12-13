(() => {
  "use strict";

  const raw = (fn) => (window.HP && window.HP.raw ? window.HP.raw(fn) : fn());

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      let t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function setGeoIndex(geo, indices) {
    const arr = indices.length > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
    geo.setIndex(new THREE.BufferAttribute(arr, 1));
    return geo;
  }

  function makeTex(w, h, drawFn, repX = 1, repY = 1, isColor = true) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, w, h);
    drawFn(ctx, w, h);
    const tex = new THREE.CanvasTexture(c);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    if (repX !== 1 || repY !== 1) {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repX, repY);
    }
    return tex;
  }

  function makeSoilPadMat(baseHex, opts = {}) {
    if (window.PLACE_HELPERS && window.PLACE_HELPERS.makeSoilTexture) {
      return new THREE.MeshStandardMaterial({
        map: window.PLACE_HELPERS.makeSoilTexture(baseHex, opts),
        roughness: opts.roughness ?? 0.95,
        metalness: 0
      });
    }
    const r = mulberry32(opts.seed || 801);
    const tex = makeTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1200; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.18)" : "rgba(255,255,255,0.10)";
        ctx.fillRect(r() * w, r() * h, 2, 2);
      }
    }, opts.repX || 1.6, opts.repY || 1.6);
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0 });
  }

  let cropClodGeo = null;
  function addCropPad(group, rx = 2.08, rz = 2.08, opts = {}) {
    const mat = opts.mat || makeSoilPadMat(opts.soilHex || "#593f27", {
      furrows: opts.furrows ?? 10,
      repX: opts.repX || 1.2,
      repY: opts.repY || 1.2,
      seed: opts.seed || 701
    });
    const padOpts = {
      topY: 0.16,
      skirtY: -0.10,
      bevel: opts.bevel ?? 0.28,
      roundness: opts.roundness ?? 0.22,
      segsX: opts.segsX || 36,
      segsZ: opts.segsZ || 36,
      bumpAmp: opts.bumpAmp ?? 0.008,
      seed: opts.seed || 701,
      mat
    };
    const pad = window.PLACE_HELPERS && window.PLACE_HELPERS.createTerrainPad
      ? window.PLACE_HELPERS.createTerrainPad(rx, rz, padOpts)
      : (() => {
        const g = raw(() => new THREE.BoxGeometry(rx * 2, 0.26, rz * 2));
        const m = new THREE.Mesh(g, mat);
        m.position.y = 0.03;
        m.receiveShadow = true;
        return m;
      })();
    pad.receiveShadow = true;
    pad.castShadow = true;
    group.add(pad);

    // Optional raised agricultural soil furrow ridges running along Z
    const ridgeCount = opts.ridges || 0;
    if (ridgeCount > 0) {
      const rGeo = raw(() => {
        const g = new THREE.CylinderGeometry(0.16, 0.28, rz * 1.56, 10, 4);
        g.rotateX(Math.PI * 0.5);
        g.scale(1.0, 0.42, 1.0);
        return g;
      });
      for (let i = 0; i < ridgeCount; i++) {
        const frac = ridgeCount === 1 ? 0 : (i / (ridgeCount - 1)) * 2 - 1;
        const rm = new THREE.Mesh(rGeo, mat);
        rm.position.set(frac * (rx - 0.62), 0.18, 0);
        rm.receiveShadow = true;
        group.add(rm);
      }
    }

    // Scattered 3D soil clods & pebbles framing the beveled pad border
    const clodCnt = opts.clods ?? 95;
    if (clodCnt > 0) {
      if (!cropClodGeo) {
        cropClodGeo = window.HP
          ? window.HP.createDisplacedRock(0.032, 2, 641, 0.08, 0.14)
          : raw(() => new THREE.DodecahedronGeometry(0.032, 1));
      }
      const r = mulberry32((opts.seed || 701) + 99);
      const inst = new THREE.InstancedMesh(cropClodGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }), clodCnt);
      inst.receiveShadow = true;
      const dum = new THREE.Object3D(), col = new THREE.Color();
      const colors = opts.clodColors || [0x4c3521, 0x62462d, 0x74563a, 0x898379];
      for (let i = 0; i < clodCnt; i++) {
        const isEdge = i < clodCnt * 0.58;
        let px, pz;
        if (isEdge) {
          const side = i % 4;
          const u = (r() * 2 - 1) * (rx - 0.34);
          const band = (rx - 0.32) + (r() - 0.5) * 0.18;
          px = side < 2 ? u : (side === 2 ? band : -band);
          pz = side < 2 ? (side === 0 ? band : -band) : u;
        } else {
          px = (r() * 2 - 1) * (rx - 0.42);
          pz = (r() * 2 - 1) * (rz - 0.42);
        }
        dum.position.set(px, 0.164, pz);
        dum.rotation.set(r() * 3.1, r() * 6.28, r() * 3.1);
        const sz = 0.58 + r() * 1.12;
        dum.scale.set(sz, sz * (0.38 + r() * 0.34), sz * (0.72 + r() * 0.48));
        dum.updateMatrix();
        inst.setMatrixAt(i, dum.matrix);
        col.setHex(colors[i % colors.length]);
        inst.setColorAt(i, col);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.instanceColor.needsUpdate = true;
      group.add(inst);
    }

    return 0.16;
  }

  function makeArchedStalkGeo(h = 1.15, bend = 0.24, r0 = 0.0085, r1 = 0.0038, segV = 8, segR = 5) {
    const pts = [];
    for (let i = 0; i <= 5; i++) {
      const t = i / 5;
      pts.push(new THREE.Vector3(Math.pow(t, 2.05) * bend, t * h, 0));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = raw(() => new THREE.TubeGeometry(curve, segV, r0, segR, false));
    const pos = geo.attributes.position;
    for (let i = 0; i <= segV; i++) {
      const t = i / segV;
      const c = curve.getPoint(t);
      const scale = THREE.MathUtils.lerp(1.0, r1 / r0, t);
      for (let j = 0; j <= segR; j++) {
        const idx = i * (segR + 1) + j;
        pos.setXYZ(
          idx,
          c.x + (pos.getX(idx) - c.x) * scale,
          c.y + (pos.getY(idx) - c.y) * scale,
          c.z + (pos.getZ(idx) - c.z) * scale
        );
      }
    }
    geo.computeVertexNormals();
    return { geo, tip: curve.getPoint(1.0), tipTan: curve.getTangent(1.0).normalize() };
  }

  function makeBladeGeo(len = 0.56, wid = 0.044, arch = 0.18, droop = 0.28, segL = 7) {
    const pos = [], uvs = [], indices = [];
    for (let i = 0; i <= segL; i++) {
      const t = i / segL;
      const w = wid * 0.5 * Math.pow(Math.max(0, 1 - t), 0.72) * (0.45 + 0.55 * Math.sin(Math.pow(t, 0.35) * Math.PI * 0.65));
      const x = t * len;
      const y = Math.sin(t * Math.PI * 0.80) * arch - Math.pow(t, 2.1) * droop;
      const fold = w * 0.42;
      pos.push(x, y + fold, -w, x, y, 0, x, y + fold, w);
      uvs.push(t, 0, t, 0.5, t, 1);
      if (i < segL) {
        const a = i * 3, b = a + 3;
        indices.push(a, a + 1, b, a + 1, b + 1, b, a + 1, a + 2, b + 1, a + 2, b + 2, b + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    setGeoIndex(geo, indices);
    geo.computeVertexNormals();
    return geo;
  }

  function makeOvalLeafGeo(len, wid, arch = 0.04, droop = 0.07, cup = 0.20, ripple = 0.008, segL = 7, segW = 4) {
    const geo = raw(() => new THREE.PlaneGeometry(len, wid, segL, segW));
    geo.translate(len * 0.5, 0, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      const t = THREE.MathUtils.clamp(x / Math.max(1e-4, len), 0, 1);
      const s = y / Math.max(1e-4, wid * 0.5);
      const env = Math.sin(Math.pow(t, 0.62) * Math.PI);
      const z = y * env;
      const ay = Math.sin(t * Math.PI * 0.85) * arch - t * t * droop;
      const cy = s * s * wid * cup * env;
      const wv = ripple * Math.sin(t * Math.PI * 6.0 + Math.sign(s) * 0.5) * Math.abs(s) * env;
      pos.setXYZ(i, x, ay + cy + wv, z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  function makeBraidedHeadGeo(len = 0.24, rad = 0.026, tiers = 9) {
    const pos = [], uvs = [], indices = [];
    const segR = 8;
    for (let i = 0; i <= tiers * 2; i++) {
      const t = i / (tiers * 2);
      const env = Math.sin(Math.pow(t, 0.62) * Math.PI);
      const bump = 1 + 0.30 * Math.abs(Math.sin(t * Math.PI * tiers));
      for (let j = 0; j <= segR; j++) {
        const u = j / segR;
        const th = u * Math.PI * 2;
        const braid = 1 + 0.24 * Math.cos(th * 4 + (i % 2) * Math.PI * 0.5);
        const rr = Math.max(0.001, rad * env * bump * braid);
        pos.push(Math.cos(th) * rr, t * len, Math.sin(th) * rr);
        uvs.push(u, t);
      }
    }
    const stride = segR + 1;
    for (let i = 0; i < tiers * 2; i++) {
      for (let j = 0; j < segR; j++) {
        const a = i * stride + j, b = (i + 1) * stride + j;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    setGeoIndex(geo, indices);
    geo.computeVertexNormals();
    return geo;
  }

  function makeAwnFanGeo(count = 6, len = 0.20, spread = 0.065, droop = 0.0) {
    const pos = [], indices = [];
    let v = 0;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const dx = Math.cos(a) * spread, dz = Math.sin(a) * spread;
      const by = (i % 3) * 0.045;
      const w = 0.0028;
      const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
      pos.push(
        dx * 0.2 - px, by, dz * 0.2 - pz,
        dx * 0.2 + px, by, dz * 0.2 + pz,
        dx * 0.65, by + len * 0.56 - droop * 0.25, dz * 0.65,
        dx, by + len - droop, dz
      );
      indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      v += 4;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    setGeoIndex(geo, indices);
    geo.computeVertexNormals();
    return geo;
  }

  function makeRawLathe(profileFn, segR = 16, steps = 12) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const [r, y] = profileFn(t);
      pts.push(new THREE.Vector2(Math.max(0.0008, r), y));
    }
    return raw(() => new THREE.LatheGeometry(pts, segR));
  }

  // =========================================================================
  // 1, 2, 3. CEREAL GRAINS: WHEAT, BARLEY, OATS
  // =========================================================================
  function buildCerealPlot(kind) {
    const seed = kind === "wheat" ? 5101 : (kind === "barley" ? 5102 : 5103);
    const r = mulberry32(seed);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];

    const soilHex = kind === "wheat" ? "#6d502d" : (kind === "barley" ? "#785d3b" : "#615133");
    const baseY = addCropPad(group, 2.08, 2.08, { soilHex, furrows: 12, seed, clods: 80 });

    const count = kind === "wheat" ? 270 : (kind === "barley" ? 245 : 220);
    const { geo: stalkGeo, tip } = makeArchedStalkGeo(
      kind === "wheat" ? 1.24 : (kind === "barley" ? 1.08 : 1.28),
      kind === "barley" ? 0.36 : 0.24,
      0.009, 0.004, 7, 5
    );
    const leafGeo = makeBladeGeo(0.42, 0.028, 0.14, 0.20, 5);
    const headGeo = kind === "wheat"
      ? makeBraidedHeadGeo(0.25, 0.029, 8)
      : (kind === "barley" ? makeBraidedHeadGeo(0.27, 0.022, 9) : raw(() => {
        const g = new THREE.SphereGeometry(0.014, 6, 5);
        g.scale(0.62, 1.9, 0.62);
        return g;
      }));
    const awnGeo = kind === "wheat"
      ? makeAwnFanGeo(8, 0.20, 0.068, 0.01)
      : makeAwnFanGeo(10, 0.34, 0.125, 0.22);

    const stalkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.70, side: THREE.DoubleSide });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.66 });
    const awnMat = new THREE.MeshStandardMaterial({
      color: kind === "barley" ? 0xefe0ab : 0xe4be62,
      roughness: 0.78,
      side: THREE.DoubleSide
    });

    const swGrp = new THREE.Group();
    swGrp.position.y = baseY;
    const sInst = new THREE.InstancedMesh(stalkGeo, stalkMat, count);
    const lInst = new THREE.InstancedMesh(leafGeo, leafMat, count * 2);
    const hInst = new THREE.InstancedMesh(headGeo, headMat, kind === "oats" ? count * 5 : count);
    const aInst = kind !== "oats" ? new THREE.InstancedMesh(awnGeo, awnMat, count) : null;
    sInst.castShadow = hInst.castShadow = true;

    const dum = new THREE.Object3D(), col = new THREE.Color();
    const stalkPal = kind === "wheat" ? [0xdba83e, 0xcf982f, 0xe6b951] : (kind === "barley" ? [0xdcc984, 0xe7d698, 0xcbb672] : [0x9f9b5a, 0xb6a966, 0x898d4e]);
    const headPal = kind === "wheat" ? [0xeab338, 0xd89b24, 0xf2c44e] : (kind === "barley" ? [0xf0df9e, 0xe2ce86, 0xf6e8b2] : [0xd2be74, 0xc3ad64, 0xdfd08b]);

    let li = 0, hi = 0;
    const span = 1.66;
    for (let i = 0; i < count; i++) {
      const gx = (i % 16) / 15;
      const gz = Math.floor(i / 16) / Math.max(1, Math.ceil(count / 16) - 1);
      const px = (gx * 2 - 1) * span + rr(-0.12, 0.12);
      const pz = (gz * 2 - 1) * span + rr(-0.12, 0.12);
      const yaw = 0.35 + rr(-0.48, 0.48);
      const scY = rr(0.84, 1.18);
      const tilt = rr(-0.08, 0.12);

      dum.position.set(px, -0.01, pz);
      dum.rotation.set(tilt, yaw, rr(-0.08, 0.08));
      dum.scale.set(1.0, scY, 1.0);
      dum.updateMatrix();
      sInst.setMatrixAt(i, dum.matrix);
      col.setHex(stalkPal[i % stalkPal.length]);
      sInst.setColorAt(i, col);

      const tx = px + Math.cos(yaw) * tip.x;
      const ty = tip.y * scY;
      const tz = pz - Math.sin(yaw) * tip.x;

      if (kind === "oats") {
        // Loose airy nodding pendant spikelet panicle
        for (let k = 0; k < 5; k++) {
          const ka = yaw + (k / 5) * Math.PI * 2 + r() * 0.4;
          const kr = 0.055 + (k % 3) * 0.042;
          const ky = ty + 0.09 - k * 0.044;
          dum.position.set(tx + Math.cos(ka) * kr, ky, tz + Math.sin(ka) * kr);
          dum.rotation.set(0.32, ka, 0.25);
          dum.scale.setScalar(rr(0.85, 1.24));
          dum.updateMatrix();
          hInst.setMatrixAt(hi, dum.matrix);
          col.setHex(headPal[(i + k) % headPal.length]);
          hInst.setColorAt(hi, col);
          hi++;
        }
      } else {
        const pitch = kind === "barley" ? -1.48 + rr(-0.28, 0.18) : -0.52 + rr(-0.22, 0.22);
        dum.position.set(tx, ty - 0.02, tz);
        dum.rotation.set(0, yaw, pitch);
        dum.scale.setScalar(rr(0.88, 1.22));
        dum.updateMatrix();
        hInst.setMatrixAt(hi, dum.matrix);
        col.setHex(headPal[i % headPal.length]);
        hInst.setColorAt(hi, col);
        hi++;

        if (aInst) {
          dum.position.set(tx, ty + (kind === "barley" ? -0.02 : 0.02), tz);
          dum.rotation.set(0, yaw, pitch);
          dum.scale.setScalar(rr(0.88, 1.18));
          dum.updateMatrix();
          aInst.setMatrixAt(i, dum.matrix);
        }
      }

      for (let b = 0; b < 2; b++) {
        const bh = (0.34 + b * 0.30) * scY;
        const bx = px + Math.cos(yaw) * tip.x * (0.16 + b * 0.32);
        const bz = pz - Math.sin(yaw) * tip.x * (0.16 + b * 0.32);
        dum.position.set(bx, bh, bz);
        dum.rotation.set(0, yaw + (b === 0 ? 1.45 : -1.45) + rr(-0.3, 0.3), 0.56);
        dum.scale.setScalar(rr(0.75, 1.12));
        dum.updateMatrix();
        lInst.setMatrixAt(li, dum.matrix);
        col.setHex(stalkPal[(i + b) % stalkPal.length]);
        lInst.setColorAt(li, col);
        li++;
      }
    }
    sInst.instanceMatrix.needsUpdate = true;
    sInst.instanceColor.needsUpdate = true;
    lInst.instanceMatrix.needsUpdate = true;
    lInst.instanceColor.needsUpdate = true;
    hInst.instanceMatrix.needsUpdate = true;
    hInst.instanceColor.needsUpdate = true;
    swGrp.add(sInst, lInst, hInst);
    if (aInst) {
      aInst.instanceMatrix.needsUpdate = true;
      swGrp.add(aInst);
    }
    group.add(swGrp);
    windClusters.push({ group: swGrp, baseQuat: swGrp.quaternion.clone(), phase: 0.4, amp: 0.022 });

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 4. RICE (Oryza sativa) — Low earthen-bunded glossy blue-teal flooded paddy
  // =========================================================================
  function buildRice() {
    const r = mulberry32(5104);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];

    const mudMat = makeSoilPadMat("#5c4a34", { furrows: 0, repX: 2, repY: 2, seed: 514 });
    const baseY = addCropPad(group, 2.25, 2.25, { mat: mudMat, bevel: 0.30, seed: 514, clods: 85, clodColors: [0x584833, 0x6c5940, 0x4b5c34, 0x7f796f] });

    // 4 raised earthen paddy bund walls around perimeter
    const bundLen = 3.86;
    const bundGeo = raw(() => {
      const g = new THREE.CylinderGeometry(0.14, 0.24, bundLen, 8, 2);
      g.scale(1.0, 1.0, 0.58);
      return g;
    });
    const bundPos = [
      [0, -1.82, Math.PI * 0.5, 0],
      [0, 1.82, Math.PI * 0.5, 0],
      [-1.82, 0, Math.PI * 0.5, Math.PI * 0.5],
      [1.82, 0, Math.PI * 0.5, Math.PI * 0.5]
    ];
    bundPos.forEach(([bx, bz, rz, ry]) => {
      const bm = new THREE.Mesh(bundGeo, mudMat);
      bm.position.set(bx, baseY + 0.08, bz);
      bm.rotation.set(0, ry, rz);
      bm.castShadow = bm.receiveShadow = true;
      group.add(bm);
    });

    // Glossy reflective blue-teal flooded paddy water plane
    const waterTex = window.PLACE_HELPERS && window.PLACE_HELPERS.makeWaterTexture
      ? window.PLACE_HELPERS.makeWaterTexture("#2b7d8e", { repX: 2.2, repY: 2.2, seed: 515 })
      : null;
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x3b96a6,
      map: waterTex,
      roughness: 0.08,
      metalness: 0.08,
      clearcoat: 0.98,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.92
    });
    const water = new THREE.Mesh(raw(() => new THREE.PlaneGeometry(3.48, 3.48, 12, 12)), waterMat);
    water.rotation.x = -Math.PI * 0.5;
    water.position.y = baseY + 0.095;
    water.receiveShadow = true;
    group.add(water);

    // Orderly 7×7 grid of lush emerald-gold heavily drooping rice tufts
    const grid = 7;
    const stalksPerTuft = 6;
    const total = grid * grid * stalksPerTuft;
    const { geo: stalkGeo, tip } = makeArchedStalkGeo(0.98, 0.42, 0.0075, 0.0032, 8, 5);
    const bladeGeo = makeBladeGeo(0.56, 0.024, 0.24, 0.34, 6);
    const grainGeo = makeBraidedHeadGeo(0.24, 0.020, 7);

    const sInst = new THREE.InstancedMesh(stalkGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.58 }), total);
    const bInst = new THREE.InstancedMesh(bladeGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.52, side: THREE.DoubleSide }), total);
    const gInst = new THREE.InstancedMesh(grainGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62 }), total);
    sInst.castShadow = gInst.castShadow = true;

    const swGrp = new THREE.Group();
    swGrp.position.y = baseY + 0.05;
    const dum = new THREE.Object3D(), col = new THREE.Color();
    let idx = 0;
    for (let gx = 0; gx < grid; gx++) {
      for (let gz = 0; gz < grid; gz++) {
        const cx = ((gx / (grid - 1)) * 2 - 1) * 1.44 + rr(-0.03, 0.03);
        const cz = ((gz / (grid - 1)) * 2 - 1) * 1.44 + rr(-0.03, 0.03);
        for (let k = 0; k < stalksPerTuft; k++) {
          const a = (k / stalksPerTuft) * Math.PI * 2 + (gx + gz) * 0.4 + rr(-0.22, 0.22);
          const scY = rr(0.84, 1.16);
          dum.position.set(cx + Math.cos(a) * 0.028, 0, cz + Math.sin(a) * 0.028);
          dum.rotation.set(0, a, -0.14);
          dum.scale.set(1, scY, 1);
          dum.updateMatrix();
          sInst.setMatrixAt(idx, dum.matrix);
          col.setHex(k % 2 === 0 ? 0x4b8f2e : 0x6ea334);
          sInst.setColorAt(idx, col);

          const tx = cx + Math.cos(a) * (0.028 + tip.x * 1.12);
          const tz = cz - Math.sin(a) * (tip.x * 1.12);
          // Match rotation.y = a mapping (x -> x cos a, z -> -x sin a)
          dum.position.set(cx + Math.cos(a) * 0.028 + Math.cos(a) * tip.x, tip.y * scY - 0.05, cz + Math.sin(a) * 0.028 - Math.sin(a) * tip.x);
          dum.rotation.set(0, a, -2.05 + rr(-0.22, 0.22));
          dum.scale.setScalar(rr(0.88, 1.18));
          dum.updateMatrix();
          gInst.setMatrixAt(idx, dum.matrix);
          col.setHex(k % 3 === 0 ? 0xe5be4a : (k % 3 === 1 ? 0xd2b044 : 0xbbc14a));
          gInst.setColorAt(idx, col);

          dum.position.set(cx + Math.cos(a) * 0.02, 0.14, cz + Math.sin(a) * 0.02);
          dum.rotation.set(0, a + 0.35, 0.88 + rr(-0.18, 0.18));
          dum.scale.setScalar(rr(0.82, 1.15));
          dum.updateMatrix();
          bInst.setMatrixAt(idx, dum.matrix);
          col.setHex(k % 2 === 0 ? 0x357d29 : 0x4c9a32);
          bInst.setColorAt(idx, col);
          idx++;
        }
      }
    }
    [sInst, bInst, gInst].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
      swGrp.add(m);
    });
    group.add(swGrp);
    windClusters.push({ group: swGrp, baseQuat: swGrp.quaternion.clone(), phase: 1.0, amp: 0.020 });
    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 5. SUGARCANE (Saccharum officinarum)
  // =========================================================================
  function buildSugarcane() {
    const r = mulberry32(5105);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const baseY = addCropPad(group, 2.05, 2.05, { soilHex: "#4b3522", furrows: 8, ridges: 3, seed: 515, clods: 100 });

    const caneTex = makeTex(64, 256, (ctx, w, h) => {
      ctx.fillStyle = "#98a846";
      ctx.fillRect(0, 0, w, h);
      const segs = 10;
      for (let i = 0; i < segs; i++) {
        const y = (i / segs) * h;
        const g = ctx.createLinearGradient(0, y, 0, y + h / segs);
        g.addColorStop(0, i % 3 === 0 ? "#8e6c6a" : "#899e3e");
        g.addColorStop(0.55, "#b3bf58");
        g.addColorStop(0.90, "#7f8f37");
        g.addColorStop(1, "#e0ddb0");
        ctx.fillStyle = g;
        ctx.fillRect(0, y, w, h / segs);
      }
    });
    const caneGeo = raw(() => new THREE.CylinderGeometry(0.036, 0.044, 1.0, 12, 16));
    const cp = caneGeo.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      const y = cp.getY(i) + 0.5;
      const node = Math.exp(-Math.pow(Math.sin(y * Math.PI * 10) * 5.2, 2)) * 0.19;
      cp.setX(i, cp.getX(i) * (1 + node));
      cp.setZ(i, cp.getZ(i) * (1 + node));
      cp.setY(i, y);
    }
    caneGeo.computeVertexNormals();
    const caneMat = new THREE.MeshStandardMaterial({ map: caneTex, color: 0xffffff, roughness: 0.44 });
    const bladeGeo = makeBladeGeo(1.18, 0.088, 0.44, 0.72, 9);
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.46, side: THREE.DoubleSide });

    const canes = [];
    for (let row = -1; row <= 1; row++) {
      for (let k = 0; k < 12; k++) {
        const cx = row * 1.18 + rr(-0.22, 0.22);
        const cz = ((k / 11) * 2 - 1) * 1.38 + rr(-0.14, 0.14);
        canes.push({ x: cx, z: cz, h: rr(2.45, 3.35), rx: rr(-0.11, 0.11), rz: rr(-0.11, 0.11) + row * 0.05 });
      }
    }
    const cInst = new THREE.InstancedMesh(caneGeo, caneMat, canes.length);
    const bPerCane = 10;
    const bInst = new THREE.InstancedMesh(bladeGeo, bladeMat, canes.length * bPerCane);
    cInst.castShadow = cInst.receiveShadow = bInst.castShadow = true;

    const dum = new THREE.Object3D(), col = new THREE.Color();
    let bi = 0;
    canes.forEach((cn, i) => {
      dum.position.set(cn.x, baseY, cn.z);
      dum.rotation.set(cn.rx, r() * 6.28, cn.rz);
      dum.scale.set(1, cn.h, 1);
      dum.updateMatrix();
      cInst.setMatrixAt(i, dum.matrix);
      col.setHex(i % 4 === 0 ? 0xd9bfc4 : (i % 2 === 0 ? 0xf2f6cf : 0xe4ecaa));
      cInst.setColorAt(i, col);

      for (let b = 0; b < bPerCane; b++) {
        const bt = 0.64 + (b / (bPerCane - 1)) * 0.36;
        const bx = cn.x - Math.sin(cn.rz) * cn.h * bt;
        const bz = cn.z + Math.sin(cn.rx) * cn.h * bt;
        const by = baseY + cn.h * bt;
        const ba = i * 1.3 + b * 2.18 + rr(-0.2, 0.2);
        dum.position.set(bx, by, bz);
        dum.rotation.set(0, ba, 0.38 + (b / bPerCane) * 0.68);
        dum.scale.setScalar(rr(0.78, 1.18));
        dum.updateMatrix();
        bInst.setMatrixAt(bi, dum.matrix);
        col.setHex(b % 3 === 0 ? 0x3b7f27 : (b % 3 === 1 ? 0x4f9931 : 0x66ad3a));
        bInst.setColorAt(bi, col);
        bi++;
      }
    });
    cInst.instanceMatrix.needsUpdate = true;
    cInst.instanceColor.needsUpdate = true;
    bInst.instanceMatrix.needsUpdate = true;
    bInst.instanceColor.needsUpdate = true;
    group.add(cInst, bInst);

    const topSw = new THREE.Group();
    topSw.position.y = baseY;
    group.add(topSw);
    windClusters.push({ group: topSw, baseQuat: topSw.quaternion.clone(), phase: 0.7, amp: 0.015 });
    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 6. COTTON (Gossypium hirsutum) — Fluffy bursting snow-white 3D cotton bolls
  // =========================================================================
  function buildCotton() {
    const r = mulberry32(5106);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const baseY = addCropPad(group, 2.15, 2.15, { soilHex: "#493424", furrows: 10, ridges: 4, seed: 516, clods: 96 });

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x4c3627, roughness: 0.90 });
    const leafGeo = makeOvalLeafGeo(0.20, 0.17, 0.025, 0.045, 0.18, 0.012, 6, 4);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, side: THREE.DoubleSide });
    const puffGeo = raw(() => new THREE.SphereGeometry(0.052, 9, 7)); // 108 tris per lobe
    const puffMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0 });
    const bractGeo = raw(() => new THREE.ConeGeometry(0.058, 0.068, 4, 1, true));
    const bractMat = new THREE.MeshStandardMaterial({ color: 0x4b331f, roughness: 0.92, side: THREE.DoubleSide });

    const leaves = [];
    const bolls = [];
    const rows = 4, cols = 4;
    for (let rx = 0; rx < rows; rx++) {
      for (let cz = 0; cz < cols; cz++) {
        const px = ((rx / (rows - 1)) * 2 - 1) * 1.48;
        const pz = ((cz / (cols - 1)) * 2 - 1) * 1.40 + rr(-0.08, 0.08);
        const h = rr(0.76, 1.06);
        const main = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.014, 0.028, h, 7)), woodMat);
        main.position.set(px, baseY + h * 0.5, pz);
        main.rotation.set(rr(-0.08, 0.08), 0, rr(-0.08, 0.08));
        main.castShadow = true;
        group.add(main);

        for (let b = 0; b < 5; b++) {
          const ba = (b / 5) * Math.PI * 2 + rx * 0.9 + cz * 0.5;
          const bh = baseY + h * rr(0.38, 0.88);
          const blen = rr(0.24, 0.42);
          const br = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.006, 0.013, blen, 5)), woodMat);
          br.position.set(px + Math.cos(ba) * blen * 0.42, bh + blen * 0.22, pz + Math.sin(ba) * blen * 0.42);
          br.rotation.set(0, -ba, -0.96);
          group.add(br);
          const tip = new THREE.Vector3(px + Math.cos(ba) * blen * 0.84, bh + blen * 0.44, pz + Math.sin(ba) * blen * 0.84);
          bolls.push({ pos: tip, sc: rr(0.88, 1.24) });
          for (let l = 0; l < 4; l++) {
            const la = ba + (l - 1.5) * 0.9;
            leaves.push({
              pos: tip.clone().add(new THREE.Vector3(Math.cos(la) * 0.08, rr(-0.14, 0.04), Math.sin(la) * 0.08)),
              rot: [rr(-0.4, 0.4), la, rr(-0.5, 0.2)],
              sc: rr(0.75, 1.15)
            });
          }
        }
        bolls.push({ pos: new THREE.Vector3(px, baseY + h + 0.04, pz), sc: rr(1.0, 1.28) });
      }
    }

    const dum = new THREE.Object3D(), col = new THREE.Color();
    const lInst = new THREE.InstancedMesh(leafGeo, leafMat, leaves.length);
    lInst.castShadow = lInst.receiveShadow = true;
    leaves.forEach((lf, i) => {
      dum.position.copy(lf.pos);
      dum.rotation.set(lf.rot[0], lf.rot[1], lf.rot[2]);
      dum.scale.setScalar(lf.sc);
      dum.updateMatrix();
      lInst.setMatrixAt(i, dum.matrix);
      col.setHex(i % 3 === 0 ? 0x3b592c : (i % 3 === 1 ? 0x4c6b36 : 0x5f6234));
      lInst.setColorAt(i, col);
    });
    lInst.instanceMatrix.needsUpdate = true;
    lInst.instanceColor.needsUpdate = true;

    const pInst = new THREE.InstancedMesh(puffGeo, puffMat, bolls.length * 5);
    const brInst = new THREE.InstancedMesh(bractGeo, bractMat, bolls.length);
    pInst.castShadow = pInst.receiveShadow = true;
    const lobeOffs = [[0.036, 0.020, 0], [-0.036, 0.020, 0], [0, 0.020, 0.036], [0, 0.020, -0.036], [0, 0.048, 0]];
    let pi = 0;
    bolls.forEach((bl, i) => {
      dum.position.set(bl.pos.x, bl.pos.y - 0.015 * bl.sc, bl.pos.z);
      dum.rotation.set(Math.PI, i * 0.7, 0);
      dum.scale.setScalar(bl.sc * 1.2);
      dum.updateMatrix();
      brInst.setMatrixAt(i, dum.matrix);
      lobeOffs.forEach(([ox, oy, oz], li) => {
        dum.position.set(bl.pos.x + ox * bl.sc, bl.pos.y + oy * bl.sc, bl.pos.z + oz * bl.sc);
        dum.rotation.set(r() * 3, r() * 6, r() * 3);
        dum.scale.set(bl.sc * (li === 4 ? 0.92 : 1.0), bl.sc * 0.88, bl.sc * 0.96);
        dum.updateMatrix();
        pInst.setMatrixAt(pi, dum.matrix);
        col.setHex(li === 4 ? 0xffffff : 0xf7f5ef);
        pInst.setColorAt(pi, col);
        pi++;
      });
    });
    pInst.instanceMatrix.needsUpdate = true;
    pInst.instanceColor.needsUpdate = true;
    brInst.instanceMatrix.needsUpdate = true;
    group.add(lInst, pInst, brInst);

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 7. SUNFLOWER CROP (Helianthus annuus) — Orderly 3×3 golden sunflower plot
  // =========================================================================
  function buildSunflowerCrop() {
    const r = mulberry32(5107);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const baseY = addCropPad(group, 2.15, 2.15, { soilHex: "#513a25", furrows: 10, ridges: 3, seed: 517, clods: 110 });

    const stemMat = new THREE.MeshStandardMaterial({ color: 0x4b7f2b, roughness: 0.78 });
    const leafTex = makeTex(192, 192, (ctx) => {
      ctx.fillStyle = "#3c7a26";
      ctx.beginPath();
      ctx.moveTo(96, 42);
      ctx.bezierCurveTo(22, -6, -6, 78, 96, 184);
      ctx.bezierCurveTo(198, 78, 170, -6, 96, 42);
      ctx.fill();
      ctx.strokeStyle = "#8bc25f";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(96, 44);
      ctx.lineTo(96, 168);
      ctx.moveTo(96, 76);
      ctx.lineTo(38, 66);
      ctx.moveTo(96, 76);
      ctx.lineTo(154, 66);
      ctx.moveTo(96, 114);
      ctx.lineTo(52, 110);
      ctx.moveTo(96, 114);
      ctx.lineTo(140, 110);
      ctx.stroke();
    });
    const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.44, side: THREE.DoubleSide, roughness: 0.68 });
    const leafGeo = raw(() => {
      const g = new THREE.PlaneGeometry(0.42, 0.44, 6, 6);
      g.rotateX(-Math.PI * 0.5);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const z = p.getZ(i);
        p.setY(i, -z * z * 1.4);
      }
      g.translate(0, 0, 0.19);
      g.computeVertexNormals();
      return g;
    });

    const discTex = makeTex(256, 256, (ctx, w, h) => {
      const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
      g.addColorStop(0, "#2c170b");
      g.addColorStop(0.68, "#472512");
      g.addColorStop(0.92, "#9c6216");
      g.addColorStop(1, "#5c3410");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      const golden = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < 420; i++) {
        const rad = Math.sqrt(i / 420) * 116;
        const a = i * golden;
        ctx.fillStyle = i > 320 ? "#d9981e" : (i % 2 === 0 ? "#1f0f06" : "#613518");
        ctx.beginPath();
        ctx.arc(128 + Math.cos(a) * rad, 128 + Math.sin(a) * rad, 3.1, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    const discMat = new THREE.MeshStandardMaterial({ map: discTex, roughness: 0.88 });
    const discGeo = raw(() => {
      const g = new THREE.CylinderGeometry(0.195, 0.17, 0.068, 24);
      g.rotateX(Math.PI * 0.5);
      return g;
    });
    const petGeo = window.HP && window.HP.createSculptedPetalGeo
      ? window.HP.createSculptedPetalGeo(0.21, 0.058, 0.010, 0.022, 6, 4)
      : raw(() => new THREE.PlaneGeometry(0.055, 0.21));
    const petMatA = new THREE.MeshStandardMaterial({ color: 0xfac81e, roughness: 0.46, side: THREE.DoubleSide });
    const petMatB = new THREE.MeshStandardMaterial({ color: 0xefa610, roughness: 0.48, side: THREE.DoubleSide });

    for (let gx = -1; gx <= 1; gx++) {
      for (let gz = -1; gz <= 1; gz++) {
        const px = gx * 1.18 + rr(-0.08, 0.08);
        const pz = gz * 1.12 + rr(-0.08, 0.08);
        const h = rr(1.88, 2.38);
        const sg = new THREE.Group();
        sg.position.set(px, baseY, pz);
        const stalk = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.026, 0.044, h, 10, 4)), stemMat);
        stalk.position.y = h * 0.5;
        stalk.castShadow = stalk.receiveShadow = true;
        sg.add(stalk);

        for (let l = 0; l < 7; l++) {
          const ly = 0.34 + (l / 6) * (h - 0.62);
          const la = l * 2.38 + gx * 0.8 + gz;
          const lm = new THREE.Mesh(leafGeo, leafMat);
          lm.position.set(0, ly, 0);
          lm.rotation.set(0.22, la, 0);
          lm.scale.setScalar(THREE.MathUtils.lerp(1.16, 0.62, l / 6));
          lm.castShadow = lm.receiveShadow = true;
          sg.add(lm);
        }

        // Radiant inclined multi-petal golden head angled warmly toward sun (+Z, slightly +X)
        const head = new THREE.Group();
        head.position.set(0, h + 0.04, 0.06);
        head.rotation.set(-0.24 + rr(-0.08, 0.08), 0.22 + rr(-0.14, 0.14), 0);
        head.scale.setScalar(rr(0.92, 1.16));
        const back = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.20, 16, 10, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5)), stemMat);
        back.rotation.x = Math.PI * 0.5;
        back.scale.set(1, 0.48, 1);
        back.position.z = -0.02;
        head.add(back);

        const disc = new THREE.Mesh(discGeo, discMat);
        disc.castShadow = true;
        head.add(disc);
        for (let ring = 0; ring < 2; ring++) {
          const np = 20;
          for (let p = 0; p < np; p++) {
            const pa = (p / np) * Math.PI * 2 + ring * (Math.PI / np);
            const pm = new THREE.Mesh(petGeo, ring === 0 ? petMatA : petMatB);
            pm.position.set(Math.cos(pa) * 0.168, Math.sin(pa) * 0.168, ring === 0 ? 0.016 : -0.004);
            pm.rotation.set(ring === 0 ? 0.14 : -0.08, 0, pa - Math.PI * 0.5);
            pm.castShadow = true;
            head.add(pm);
          }
        }
        sg.add(head);
        group.add(sg);
        windClusters.push({ group: sg, baseQuat: sg.quaternion.clone(), phase: (gx + 2) * 0.9 + gz, amp: 0.018 });
      }
    }
    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 8. SOYBEAN (Glycine max) — Lush emerald trifoliate rows + dangling 3-bump pods
  // =========================================================================
  function buildSoybean() {
    const r = mulberry32(5108);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const baseY = addCropPad(group, 2.08, 2.08, { soilHex: "#4b3523", furrows: 10, ridges: 4, seed: 518, clods: 102 });

    const stemMat = new THREE.MeshStandardMaterial({ color: 0x4e7c2d, roughness: 0.78 });
    const leafGeo = makeOvalLeafGeo(0.16, 0.11, 0.018, 0.036, 0.20, 0.005, 6, 3);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.58, side: THREE.DoubleSide });
    // Sculpted 3-bump velvety pale-sage soybean pod
    const podGeo = makeRawLathe((t) => {
      const env = Math.sin(t * Math.PI);
      const bumps = 0.72 + 0.34 * Math.abs(Math.sin(t * Math.PI * 3));
      return [0.017 * env * bumps, (t - 1) * 0.115];
    }, 10, 12);
    podGeo.scale(0.68, 1.0, 1.0);
    const podMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 });

    const leaves = [], pods = [];
    for (let rx = 0; rx < 4; rx++) {
      for (let cz = 0; cz < 4; cz++) {
        const px = ((rx / 3) * 2 - 1) * 1.42;
        const pz = ((cz / 3) * 2 - 1) * 1.38 + rr(-0.08, 0.08);
        const h = rr(0.66, 0.88);
        const st = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.011, 0.020, h, 6)), stemMat);
        st.position.set(px, baseY + h * 0.5, pz);
        st.castShadow = true;
        group.add(st);

        // Exposed mid/lower stem dangling 3-bump pale-sage pod clusters
        for (let p = 0; p < 10; p++) {
          const pa = (p / 10) * Math.PI * 2 + rx + cz;
          const py = baseY + h * rr(0.28, 0.68);
          pods.push({
            pos: new THREE.Vector3(px + Math.cos(pa) * rr(0.05, 0.14), py, pz + Math.sin(pa) * rr(0.05, 0.14)),
            rot: [rr(-0.35, 0.35), pa, rr(-0.4, 0.4)],
            sc: rr(0.92, 1.28)
          });
        }
        // Upper trifoliate emerald leaf sprays
        for (let t = 0; t < 8; t++) {
          const ta = (t / 8) * Math.PI * 2 + cz * 0.7;
          const ty = baseY + h * rr(0.56, 1.0);
          const ox = px + Math.cos(ta) * rr(0.10, 0.26);
          const oz = pz + Math.sin(ta) * rr(0.10, 0.26);
          [-0.95, 0, 0.95].forEach((off) => {
            leaves.push({ pos: [ox, ty, oz], rot: [rr(-0.22, 0.22), -ta + off, -0.18], sc: rr(0.78, 1.15) });
          });
        }
      }
    }
    const dum = new THREE.Object3D(), col = new THREE.Color();
    const lInst = new THREE.InstancedMesh(leafGeo, leafMat, leaves.length);
    lInst.castShadow = lInst.receiveShadow = true;
    leaves.forEach((lf, i) => {
      dum.position.set(lf.pos[0], lf.pos[1], lf.pos[2]);
      dum.rotation.set(lf.rot[0], lf.rot[1], lf.rot[2]);
      dum.scale.setScalar(lf.sc);
      dum.updateMatrix();
      lInst.setMatrixAt(i, dum.matrix);
      col.setHex(i % 3 === 0 ? 0x2f7524 : (i % 3 === 1 ? 0x428f2e : 0x56a33a));
      lInst.setColorAt(i, col);
    });
    const pInst = new THREE.InstancedMesh(podGeo, podMat, pods.length);
    pInst.castShadow = true;
    pods.forEach((pd, i) => {
      dum.position.copy(pd.pos);
      dum.rotation.set(pd.rot[0], pd.rot[1], pd.rot[2]);
      dum.scale.setScalar(pd.sc);
      dum.updateMatrix();
      pInst.setMatrixAt(i, dum.matrix);
      col.setHex(i % 2 === 0 ? 0xa3bd68 : 0xb8cb7c);
      pInst.setColorAt(i, col);
    });
    lInst.instanceMatrix.needsUpdate = lInst.instanceColor.needsUpdate = true;
    pInst.instanceMatrix.needsUpdate = pInst.instanceColor.needsUpdate = true;
    group.add(lInst, pInst);
    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 9. FLAX (Linum usitatissimum) — Airy slender stand + sky-cerulean 5-petal blooms
  // =========================================================================
  function buildFlax() {
    const r = mulberry32(5109);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const baseY = addCropPad(group, 2.02, 2.02, { soilHex: "#5d4834", furrows: 10, seed: 519, clods: 85 });

    const count = 230;
    const { geo: stemGeo, tip } = makeArchedStalkGeo(1.06, 0.14, 0.0052, 0.0024, 6, 4);
    const lGeo = makeBladeGeo(0.11, 0.015, 0.03, 0.02, 3);
    // 5-petal cupped sky-cerulean flax flower unit geometry
    const flGeo = (() => {
      const pos = [], indices = [];
      let v = 0;
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        const aL = a - 0.50, aR = a + 0.50;
        const r1 = 0.012, r2 = 0.048, r3 = 0.056;
        pos.push(
          Math.cos(a) * r1, 0, Math.sin(a) * r1,
          Math.cos(aL) * r2, 0.016, Math.sin(aL) * r2,
          Math.cos(a) * r3, 0.020, Math.sin(a) * r3,
          Math.cos(aR) * r2, 0.016, Math.sin(aR) * r2
        );
        indices.push(v, v + 1, v + 2, v, v + 2, v + 3);
        v += 4;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      setGeoIndex(g, indices);
      g.computeVertexNormals();
      return g;
    })();
    const ctrGeo = raw(() => new THREE.SphereGeometry(0.011, 6, 4));

    const swGrp = new THREE.Group();
    swGrp.position.y = baseY;
    const sInst = new THREE.InstancedMesh(stemGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.66 }), count);
    const lInst = new THREE.InstancedMesh(lGeo, new THREE.MeshStandardMaterial({ color: 0x6ea052, roughness: 0.64, side: THREE.DoubleSide }), count * 4);
    const fInst = new THREE.InstancedMesh(flGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.44, side: THREE.DoubleSide }), count);
    const cInst = new THREE.InstancedMesh(ctrGeo, new THREE.MeshStandardMaterial({ color: 0xf7f1cb, roughness: 0.52 }), count);
    sInst.castShadow = fInst.castShadow = true;

    const dum = new THREE.Object3D(), col = new THREE.Color();
    let li = 0;
    for (let i = 0; i < count; i++) {
      const px = rr(-1.62, 1.62);
      const pz = rr(-1.62, 1.62);
      const yaw = r() * Math.PI * 2;
      const scY = rr(0.78, 1.18);
      dum.position.set(px, -0.01, pz);
      dum.rotation.set(rr(-0.08, 0.08), yaw, rr(-0.08, 0.08));
      dum.scale.set(1, scY, 1);
      dum.updateMatrix();
      sInst.setMatrixAt(i, dum.matrix);
      col.setHex(i % 2 === 0 ? 0x63984a : 0x7aad5c);
      sInst.setColorAt(i, col);

      const tx = px + Math.cos(yaw) * tip.x;
      const ty = tip.y * scY;
      const tz = pz - Math.sin(yaw) * tip.x;
      dum.position.set(tx, ty, tz);
      dum.rotation.set(rr(-0.32, 0.32), r() * 6.28, rr(-0.32, 0.32));
      dum.scale.setScalar(rr(0.84, 1.28));
      dum.updateMatrix();
      fInst.setMatrixAt(i, dum.matrix);
      col.setHex(i % 3 === 0 ? 0x4ca6e8 : (i % 3 === 1 ? 0x66bcf5 : 0x3a8fd6));
      fInst.setColorAt(i, col);
      cInst.setMatrixAt(i, dum.matrix);

      for (let k = 0; k < 4; k++) {
        const kt = 0.28 + k * 0.17;
        dum.position.set(px + Math.cos(yaw) * tip.x * kt * kt, tip.y * scY * kt, pz - Math.sin(yaw) * tip.x * kt * kt);
        dum.rotation.set(0, yaw + k * 1.9, 0.92);
        dum.scale.setScalar(1);
        dum.updateMatrix();
        lInst.setMatrixAt(li++, dum.matrix);
      }
    }
    sInst.instanceMatrix.needsUpdate = sInst.instanceColor.needsUpdate = true;
    fInst.instanceMatrix.needsUpdate = fInst.instanceColor.needsUpdate = true;
    cInst.instanceMatrix.needsUpdate = lInst.instanceMatrix.needsUpdate = true;
    swGrp.add(sInst, lInst, fInst, cInst);
    group.add(swGrp);
    windClusters.push({ group: swGrp, baseQuat: swGrp.quaternion.clone(), phase: 1.3, amp: 0.026 });
    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 10. SORGHUM (Sorghum bicolor) — Stout canes + dense burgundy-russet grain plumes
  // =========================================================================
  function buildSorghum() {
    const r = mulberry32(5110);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const baseY = addCropPad(group, 2.08, 2.08, { soilHex: "#6a442d", furrows: 10, ridges: 4, seed: 520, clods: 80 });

    const count = 28;
    const caneGeo = raw(() => new THREE.CylinderGeometry(0.020, 0.036, 1.0, 10, 4));
    caneGeo.translate(0, 0.5, 0);
    const leafGeo = makeBladeGeo(0.86, 0.092, 0.24, 0.44, 7);
    const berryGeo = raw(() => new THREE.IcosahedronGeometry(0.026, 0)); // 20 tris × 52 × 28 = ~29k tris!
    const coreGeo = raw(() => new THREE.ConeGeometry(0.056, 0.36, 10));

    const cInst = new THREE.InstancedMesh(caneGeo, new THREE.MeshStandardMaterial({ color: 0x5c8f32, roughness: 0.62 }), count);
    const lInst = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.50, side: THREE.DoubleSide }), count * 6);
    const coreInst = new THREE.InstancedMesh(coreGeo, new THREE.MeshStandardMaterial({ color: 0x5a1c1a, roughness: 0.84 }), count);
    const perHead = 56;
    const bInst = new THREE.InstancedMesh(berryGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.52 }), count * perHead);
    cInst.castShadow = lInst.castShadow = bInst.castShadow = true;

    const dum = new THREE.Object3D(), col = new THREE.Color();
    const golden = Math.PI * (3 - Math.sqrt(5));
    let li = 0, bi = 0;
    for (let i = 0; i < count; i++) {
      const row = i % 4, cIdx = Math.floor(i / 4);
      const px = ((row / 3) * 2 - 1) * 1.38 + rr(-0.08, 0.08);
      const pz = ((cIdx / 6) * 2 - 1) * 1.46 + rr(-0.10, 0.10);
      const h = rr(1.78, 2.28);
      dum.position.set(px, baseY, pz);
      dum.rotation.set(rr(-0.06, 0.06), r() * 6.28, rr(-0.06, 0.06));
      dum.scale.set(1, h, 1);
      dum.updateMatrix();
      cInst.setMatrixAt(i, dum.matrix);

      const hy = baseY + h + 0.14;
      dum.position.set(px, hy, pz);
      dum.rotation.set(0, i, 0);
      dum.scale.setScalar(rr(0.92, 1.22));
      dum.updateMatrix();
      coreInst.setMatrixAt(i, dum.matrix);

      for (let k = 0; k < perHead; k++) {
        const f = k / (perHead - 1);
        const rad = Math.sin(Math.pow(f, 0.65) * Math.PI) * 0.082 * (1 - f * 0.25);
        const a = k * golden + i;
        dum.position.set(px + Math.cos(a) * rad, baseY + h - 0.02 + f * 0.37, pz + Math.sin(a) * rad);
        dum.rotation.set(r() * 3, a, r() * 3);
        dum.scale.setScalar(rr(0.82, 1.26));
        dum.updateMatrix();
        bInst.setMatrixAt(bi, dum.matrix);
        col.setHex(k % 3 === 0 ? 0x7c201d : (k % 3 === 1 ? 0x9e3522 : 0xb85826));
        bInst.setColorAt(bi, col);
        bi++;
      }

      for (let l = 0; l < 6; l++) {
        const lt = 0.24 + (l / 5) * 0.64;
        dum.position.set(px, baseY + h * lt, pz);
        dum.rotation.set(0, i * 0.9 + l * 2.55, 0.44);
        dum.scale.setScalar(THREE.MathUtils.lerp(1.08, 0.68, lt));
        dum.updateMatrix();
        lInst.setMatrixAt(li, dum.matrix);
        col.setHex(l % 2 === 0 ? 0x3e7d26 : 0x529232);
        lInst.setColorAt(li, col);
        li++;
      }
    }
    [cInst, lInst, coreInst, bInst].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      group.add(m);
    });
    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 11. MILLET (Setaria italica) — Fuzzy drooping cylindrical foxtail ochre heads
  // =========================================================================
  function buildMillet() {
    const r = mulberry32(5111);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const baseY = addCropPad(group, 2.04, 2.04, { soilHex: "#72593a", furrows: 10, seed: 521, clods: 85 });

    const count = 160;
    const { geo: stalkGeo, tip } = makeArchedStalkGeo(1.22, 0.28, 0.009, 0.004, 7, 5);
    const bladeGeo = makeBladeGeo(0.52, 0.032, 0.18, 0.28, 5);

    // Drooping curving fuzzy bumpy cylindrical foxtail seed head
    const foxPts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.08, 0.09, 0),
      new THREE.Vector3(0.18, 0.08, 0),
      new THREE.Vector3(0.27, -0.04, 0),
      new THREE.Vector3(0.32, -0.18, 0)
    ];
    const foxCurve = new THREE.CatmullRomCurve3(foxPts);
    const foxGeo = raw(() => new THREE.TubeGeometry(foxCurve, 14, 0.040, 9, false));
    const fp = foxGeo.attributes.position;
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const c = foxCurve.getPoint(t);
      const env = Math.sin(Math.pow(t, 0.56) * Math.PI) * (0.86 + 0.28 * Math.sin(t * Math.PI * 12));
      for (let j = 0; j <= 9; j++) {
        const idx = i * 10 + j;
        const lobe = 1 + 0.18 * Math.cos(j * 3.14 + i * 1.4);
        fp.setXYZ(idx, c.x + (fp.getX(idx) - c.x) * env * lobe, c.y + (fp.getY(idx) - c.y) * env * lobe, c.z + (fp.getZ(idx) - c.z) * env * lobe);
      }
    }
    foxGeo.computeVertexNormals();

    const swGrp = new THREE.Group();
    swGrp.position.y = baseY;
    const sInst = new THREE.InstancedMesh(stalkGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68 }), count);
    const bInst = new THREE.InstancedMesh(bladeGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.66, side: THREE.DoubleSide }), count * 2);
    const fInst = new THREE.InstancedMesh(foxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 }), count);
    sInst.castShadow = fInst.castShadow = true;

    const dum = new THREE.Object3D(), col = new THREE.Color();
    let bi = 0;
    for (let i = 0; i < count; i++) {
      const px = rr(-1.60, 1.60), pz = rr(-1.60, 1.60);
      const yaw = 0.25 + rr(-0.65, 0.65);
      const scY = rr(0.82, 1.18);
      dum.position.set(px, -0.01, pz);
      dum.rotation.set(rr(-0.08, 0.08), yaw, rr(-0.08, 0.08));
      dum.scale.set(1, scY, 1);
      dum.updateMatrix();
      sInst.setMatrixAt(i, dum.matrix);
      col.setHex(i % 2 === 0 ? 0x7e923c : 0x99a346);
      sInst.setColorAt(i, col);

      dum.position.set(px + Math.cos(yaw) * tip.x, tip.y * scY, pz - Math.sin(yaw) * tip.x);
      dum.rotation.set(0, yaw, rr(-0.18, 0.18));
      dum.scale.setScalar(rr(0.86, 1.24));
      dum.updateMatrix();
      fInst.setMatrixAt(i, dum.matrix);
      col.setHex(i % 3 === 0 ? 0xdca432 : (i % 3 === 1 ? 0xc88d26 : 0xeab949));
      fInst.setColorAt(i, col);

      for (let b = 0; b < 2; b++) {
        dum.position.set(px, (0.28 + b * 0.34) * scY, pz);
        dum.rotation.set(0, yaw + (b === 0 ? 1.5 : -1.5), 0.65);
        dum.scale.setScalar(rr(0.76, 1.15));
        dum.updateMatrix();
        bInst.setMatrixAt(bi, dum.matrix);
        col.setHex(b === 0 ? 0x6f8b36 : 0x899b42);
        bInst.setColorAt(bi, col);
        bi++;
      }
    }
    [sInst, bInst, fInst].forEach((m) => {
      m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
      swGrp.add(m);
    });
    group.add(swGrp);
    windClusters.push({ group: swGrp, baseQuat: swGrp.quaternion.clone(), phase: 1.8, amp: 0.022 });
    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 12. TOBACCO (Nicotiana tabacum) — Huge undulating broad emerald veined leaves
  // =========================================================================
  function buildTobacco() {
    const r = mulberry32(5112);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const baseY = addCropPad(group, 2.22, 2.22, { soilHex: "#5b3826", furrows: 8, ridges: 3, seed: 522, clods: 112 });

    const leafTex = makeTex(256, 160, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, "#4a842c");
      g.addColorStop(0.5, "#3a7824");
      g.addColorStop(1, "#5e9c35");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#cde29c";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.5);
      ctx.lineTo(w * 0.96, h * 0.5);
      ctx.lineWidth = 2.6;
      for (let i = 1; i <= 10; i++) {
        const vx = (i / 11) * w;
        ctx.moveTo(vx, h * 0.5);
        ctx.quadraticCurveTo(vx + 14, h * 0.22, vx + 30, 4);
        ctx.moveTo(vx, h * 0.5);
        ctx.quadraticCurveTo(vx + 14, h * 0.78, vx + 30, h - 4);
      }
      ctx.stroke();
    });
    const bigLeafGeo = makeOvalLeafGeo(0.76, 0.44, 0.14, 0.30, 0.20, 0.028, 12, 7);
    const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, roughness: 0.54, side: THREE.DoubleSide });
    const stalkMat = new THREE.MeshStandardMaterial({ color: 0x67973c, roughness: 0.68 });
    const tubeGeo = raw(() => new THREE.ConeGeometry(0.026, 0.085, 5, 1, true));
    const pinkMat = new THREE.MeshStandardMaterial({ color: 0xf4a4ba, roughness: 0.52, side: THREE.DoubleSide });

    for (let gx = -1; gx <= 1; gx++) {
      for (let gz = 0; gz < 4; gz++) {
        const px = gx * 1.24 + rr(-0.06, 0.06);
        const pz = ((gz / 3) * 2 - 1) * 1.38 + rr(-0.06, 0.06);
        const h = rr(1.24, 1.62);
        const pg = new THREE.Group();
        pg.position.set(px, baseY, pz);
        const st = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.022, 0.042, h, 9)), stalkMat);
        st.position.y = h * 0.5;
        st.castShadow = true;
        pg.add(st);

        const leafCount = 11;
        for (let l = 0; l < leafCount; l++) {
          const lt = l / (leafCount - 1);
          const a = l * 2.38 + gx + gz * 0.7;
          const lm = new THREE.Mesh(bigLeafGeo, leafMat);
          lm.position.set(0, 0.16 + lt * (h - 0.24), 0);
          lm.rotation.set(rr(-0.08, 0.08), a, THREE.MathUtils.lerp(0.18, 0.66, lt));
          lm.scale.setScalar(THREE.MathUtils.lerp(1.16, 0.56, lt));
          lm.castShadow = lm.receiveShadow = true;
          pg.add(lm);
        }
        // Occasional blush-pink tubular flower crown tips
        if ((gx + gz) % 2 === 0) {
          for (let f = 0; f < 7; f++) {
            const fa = (f / 7) * Math.PI * 2;
            const fl = new THREE.Mesh(tubeGeo, pinkMat);
            fl.position.set(Math.cos(fa) * 0.06, h + 0.06 + (f === 0 ? 0.04 : 0), Math.sin(fa) * 0.06);
            fl.rotation.set(Math.sin(fa) * 0.45 + Math.PI, 0, -Math.cos(fa) * 0.45);
            pg.add(fl);
          }
        }
        group.add(pg);
        windClusters.push({ group: pg, baseQuat: pg.quaternion.clone(), phase: gx + gz * 1.1, amp: 0.018 });
      }
    }
    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 13. SESAME (Sesamum indicum) — Upright stalks ringed with tubular seed capsules
  // =========================================================================
  function buildSesame() {
    const r = mulberry32(5113);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const baseY = addCropPad(group, 2.02, 2.02, { soilHex: "#6e5437", furrows: 10, ridges: 4, seed: 523, clods: 100 });

    const stalkMat = new THREE.MeshStandardMaterial({ color: 0x628e3c, roughness: 0.68 });
    const leafGeo = makeOvalLeafGeo(0.22, 0.072, 0.025, 0.055, 0.16, 0.004, 6, 3);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.58, side: THREE.DoubleSide });
    const capGeo = raw(() => new THREE.CylinderGeometry(0.011, 0.017, 0.072, 6));
    const capMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
    const bellGeo = raw(() => new THREE.ConeGeometry(0.024, 0.058, 7, 1, true));
    const bellMat = new THREE.MeshStandardMaterial({ color: 0xfbe3ea, roughness: 0.48, side: THREE.DoubleSide });

    const leaves = [], caps = [], bells = [];
    for (let rx = 0; rx < 4; rx++) {
      for (let cz = 0; cz < 5; cz++) {
        const px = ((rx / 3) * 2 - 1) * 1.38;
        const pz = ((cz / 4) * 2 - 1) * 1.44 + rr(-0.06, 0.06);
        const h = rr(1.24, 1.56);
        const st = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.011, 0.021, h, 6)), stalkMat);
        st.position.set(px, baseY + h * 0.5, pz);
        st.castShadow = true;
        group.add(st);

        for (let t = 0; t < 8; t++) {
          const ty = baseY + h * (0.28 + (t / 7) * 0.66);
          const rotO = (t % 2) * Math.PI * 0.5 + rx * 0.3;
          for (let s = 0; s < 2; s++) {
            const a = rotO + s * Math.PI;
            leaves.push({ pos: [px, ty, pz], rot: [0, a, -0.18], sc: THREE.MathUtils.lerp(1.12, 0.56, t / 7) });
            if (t < 6) {
              // Tiered vertical rows of pale-cream tubular sesame seed capsules hugging upper stem
              caps.push({ pos: [px + Math.cos(a) * 0.026, ty + 0.032, pz + Math.sin(a) * 0.026], rot: [0, -a, -0.18], dry: t < 3 });
            } else {
              // Dainty nodding blush-white bell blooms at upper tips
              bells.push({ pos: [px + Math.cos(a) * 0.038, ty + 0.01, pz + Math.sin(a) * 0.038], rot: [0, -a, 2.25] });
            }
          }
        }
      }
    }
    const dum = new THREE.Object3D(), col = new THREE.Color();
    const lInst = new THREE.InstancedMesh(leafGeo, leafMat, leaves.length);
    leaves.forEach((lf, i) => {
      dum.position.set(lf.pos[0], lf.pos[1], lf.pos[2]);
      dum.rotation.set(lf.rot[0], lf.rot[1], lf.rot[2]);
      dum.scale.setScalar(lf.sc);
      dum.updateMatrix();
      lInst.setMatrixAt(i, dum.matrix);
      col.setHex(i % 2 === 0 ? 0x4b7d2e : 0x62943a);
      lInst.setColorAt(i, col);
    });
    const cInst = new THREE.InstancedMesh(capGeo, capMat, caps.length);
    cInst.castShadow = true;
    caps.forEach((cp, i) => {
      dum.position.set(cp.pos[0], cp.pos[1], cp.pos[2]);
      dum.rotation.set(cp.rot[0], cp.rot[1], cp.rot[2]);
      dum.scale.setScalar(1);
      dum.updateMatrix();
      cInst.setMatrixAt(i, dum.matrix);
      col.setHex(cp.dry ? 0xe5d6a7 : 0xcbd18e);
      cInst.setColorAt(i, col);
    });
    const bInst = new THREE.InstancedMesh(bellGeo, bellMat, bells.length);
    bells.forEach((bl, i) => {
      dum.position.set(bl.pos[0], bl.pos[1], bl.pos[2]);
      dum.rotation.set(bl.rot[0], bl.rot[1], bl.rot[2]);
      dum.scale.setScalar(1);
      dum.updateMatrix();
      bInst.setMatrixAt(i, dum.matrix);
    });
    lInst.instanceMatrix.needsUpdate = lInst.instanceColor.needsUpdate = true;
    cInst.instanceMatrix.needsUpdate = cInst.instanceColor.needsUpdate = true;
    bInst.instanceMatrix.needsUpdate = true;
    group.add(lInst, cInst, bInst);
    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 14. ALFALFA (Medicago sativa) — Thick bushy blue-green forage + violet-lavender spikes
  // =========================================================================
  function buildAlfalfa() {
    const r = mulberry32(5114);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const baseY = addCropPad(group, 2.02, 2.02, { soilHex: "#483a28", furrows: 8, seed: 524, clods: 85 });

    // 3-leaflet blue-green trifoliate spray geometry
    const triGeo = (() => {
      const pos = [], indices = [];
      let v = 0;
      [-1.05, 0, 1.05].forEach((ang, idx) => {
        const len = idx === 1 ? 0.11 : 0.095, wid = 0.044;
        const c = Math.cos(ang), s = Math.sin(ang);
        const pts = [[0, 0, 0], [len * 0.48, 0.014, -wid], [len, 0.004, 0], [len * 0.48, 0.014, wid]];
        pts.forEach(([x, y, z]) => pos.push(x * c - z * s, y, x * s + z * c));
        indices.push(v, v + 1, v + 2, v, v + 2, v + 3);
        v += 4;
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      setGeoIndex(g, indices);
      g.computeVertexNormals();
      return g;
    })();
    const stemCount = 135;
    const { geo: stemGeo, tip } = makeArchedStalkGeo(0.76, 0.18, 0.007, 0.003, 5, 4);
    const spikeGeo = makeBraidedHeadGeo(0.145, 0.036, 6);

    const swGrp = new THREE.Group();
    swGrp.position.y = baseY;
    const sInst = new THREE.InstancedMesh(stemGeo, new THREE.MeshStandardMaterial({ color: 0x3b7b56, roughness: 0.68 }), stemCount);
    const tInst = new THREE.InstancedMesh(triGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.58, side: THREE.DoubleSide }), stemCount * 8);
    const fInst = new THREE.InstancedMesh(spikeGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62 }), stemCount);
    tInst.castShadow = fInst.castShadow = true;

    const dum = new THREE.Object3D(), col = new THREE.Color();
    let ti = 0;
    for (let i = 0; i < stemCount; i++) {
      const px = rr(-1.60, 1.60), pz = rr(-1.60, 1.60);
      const yaw = r() * Math.PI * 2, scY = rr(0.78, 1.20);
      dum.position.set(px, -0.01, pz);
      dum.rotation.set(rr(-0.14, 0.14), yaw, rr(-0.14, 0.14));
      dum.scale.set(1, scY, 1);
      dum.updateMatrix();
      sInst.setMatrixAt(i, dum.matrix);

      dum.position.set(px + Math.cos(yaw) * tip.x, tip.y * scY - 0.02, pz - Math.sin(yaw) * tip.x);
      dum.rotation.set(rr(-0.22, 0.22), yaw, rr(-0.28, 0.28));
      dum.scale.setScalar(rr(0.85, 1.28));
      dum.updateMatrix();
      fInst.setMatrixAt(i, dum.matrix);
      col.setHex(i % 3 === 0 ? 0x8958c4 : (i % 3 === 1 ? 0xa378dc : 0x7142ad));
      fInst.setColorAt(i, col);

      for (let k = 0; k < 8; k++) {
        const kt = 0.22 + (k / 7) * 0.72;
        dum.position.set(px + Math.cos(yaw) * tip.x * kt + rr(-0.08, 0.08), tip.y * scY * kt, pz - Math.sin(yaw) * tip.x * kt + rr(-0.08, 0.08));
        dum.rotation.set(rr(-0.4, 0.4), r() * 6.28, rr(-0.35, 0.35));
        dum.scale.setScalar(rr(0.88, 1.38));
        dum.updateMatrix();
        tInst.setMatrixAt(ti, dum.matrix);
        col.setHex(k % 3 === 0 ? 0x2d7652 : (k % 3 === 1 ? 0x3d8b61 : 0x4f9c70));
        tInst.setColorAt(ti, col);
        ti++;
      }
    }
    sInst.instanceMatrix.needsUpdate = true;
    tInst.instanceMatrix.needsUpdate = tInst.instanceColor.needsUpdate = true;
    fInst.instanceMatrix.needsUpdate = fInst.instanceColor.needsUpdate = true;
    swGrp.add(sInst, tInst, fInst);
    group.add(swGrp);
    windClusters.push({ group: swGrp, baseQuat: swGrp.quaternion.clone(), phase: 0.5, amp: 0.020 });
    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 15. HAY GRASS (Phleum pratense) — Wind-swept golden-olive & straw meadow + timothy spikes
  // =========================================================================
  function buildHayGrass() {
    const r = mulberry32(5115);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const baseY = addCropPad(group, 2.08, 2.08, { soilHex: "#6f6138", furrows: 4, seed: 525, clods: 85 });

    const bladeCount = 480;
    const bladeGeo = makeBladeGeo(1.06, 0.044, 0.56, 0.54, 7);
    const culmCount = 120;
    const { geo: culmGeo, tip } = makeArchedStalkGeo(1.18, 0.28, 0.006, 0.003, 6, 4);
    const spikeGeo = raw(() => new THREE.CylinderGeometry(0.015, 0.015, 0.24, 8, 4));
    spikeGeo.translate(0, 0.12, 0);

    const swGrp = new THREE.Group();
    swGrp.position.y = baseY;
    const bInst = new THREE.InstancedMesh(bladeGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68, side: THREE.DoubleSide }), bladeCount);
    const cInst = new THREE.InstancedMesh(culmGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 }), culmCount);
    const sInst = new THREE.InstancedMesh(spikeGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 }), culmCount);
    bInst.castShadow = sInst.castShadow = true;

    const dum = new THREE.Object3D(), col = new THREE.Color();
    const hayCols = [0x929b42, 0xb8af52, 0xd4c268, 0x7b8d39, 0xe0cf7d];
    for (let i = 0; i < bladeCount; i++) {
      dum.position.set(rr(-1.66, 1.66), -0.01, rr(-1.66, 1.66));
      // Coherent wind-swept diagonal meadow sway
      dum.rotation.set(rr(-0.18, 0.18), 0.38 + rr(-0.42, 0.42), 0.86 + rr(-0.24, 0.24));
      dum.scale.set(rr(0.68, 1.24), rr(0.75, 1.22), rr(0.85, 1.25));
      dum.updateMatrix();
      bInst.setMatrixAt(i, dum.matrix);
      col.setHex(hayCols[i % hayCols.length]);
      bInst.setColorAt(i, col);
    }
    for (let i = 0; i < culmCount; i++) {
      const px = rr(-1.58, 1.58), pz = rr(-1.58, 1.58);
      const yaw = 0.38 + rr(-0.34, 0.34), scY = rr(0.82, 1.22);
      dum.position.set(px, -0.01, pz);
      dum.rotation.set(0, yaw, -0.10);
      dum.scale.set(1, scY, 1);
      dum.updateMatrix();
      cInst.setMatrixAt(i, dum.matrix);
      col.setHex(i % 2 === 0 ? 0xb5ae54 : 0xcbbd64);
      cInst.setColorAt(i, col);

      dum.position.set(px + Math.cos(yaw) * tip.x, tip.y * scY - 0.02, pz - Math.sin(yaw) * tip.x);
      dum.rotation.set(0, yaw, -0.42);
      dum.scale.setScalar(rr(0.82, 1.22));
      dum.updateMatrix();
      sInst.setMatrixAt(i, dum.matrix);
      col.setHex(i % 2 === 0 ? 0xd9ca8c : 0xc6bd7c);
      sInst.setColorAt(i, col);
    }
    [bInst, cInst, sInst].forEach((m) => {
      m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
      swGrp.add(m);
    });
    group.add(swGrp);
    windClusters.push({ group: swGrp, baseQuat: swGrp.quaternion.clone(), phase: 0.9, amp: 0.028 });
    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 16. CLOVER (Trifolium pratense) — Velvety emerald heart trifoliates + rosy pom-poms
  // =========================================================================
  function buildClover() {
    const r = mulberry32(5116);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];

    const turfMat = makeSoilPadMat("#2e5824", { furrows: 0, repX: 2.2, repY: 2.2, seed: 526 });
    const baseY = addCropPad(group, 2.02, 2.02, { mat: turfMat, seed: 526, clods: 75, clodColors: [0x4c3a28, 0x5c4832, 0x3a622a, 0x807b72] });

    // 3-lobed heart-shaped trifoliate clover spray unit with center petiole
    const cloverGeo = (() => {
      const pos = [], uvs = [], indices = [];
      let v = 0;
      const pts2 = [
        [0, 0], [0.032, -0.038], [0.068, -0.044], [0.088, -0.020],
        [0.072, 0], // subtle heart notch!
        [0.088, 0.020], [0.068, 0.044], [0.032, 0.038]
      ];
      for (let l = 0; l < 3; l++) {
        const a = (l / 3) * Math.PI * 2;
        const c = Math.cos(a), s = Math.sin(a);
        const baseV = v;
        pos.push(Math.cos(a) * 0.044, 0.008, Math.sin(a) * 0.044);
        uvs.push(0.5, 0.5);
        v++;
        pts2.forEach(([x, z]) => {
          const lift = Math.abs(z) * 0.34;
          pos.push(x * c - z * s, lift, x * s + z * c);
          uvs.push(x / 0.09, 0.5 + z / 0.09);
          v++;
        });
        for (let k = 0; k < pts2.length; k++) {
          indices.push(baseV, baseV + 1 + ((k + 1) % pts2.length), baseV + 1 + k);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      setGeoIndex(g, indices);
      g.computeVertexNormals();
      return g;
    })();
    const chevTex = makeTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = "#2d7f32";
      ctx.fillRect(0, 0, w, h);
      // Iconic pale silvery-mint chevron watermark arc
      ctx.strokeStyle = "rgba(196, 236, 186, 0.58)";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(w * 0.16, h * 0.5, 42, -0.85, 0.85);
      ctx.stroke();
    });
    const cloverCount = 460;
    const cInst = new THREE.InstancedMesh(cloverGeo, new THREE.MeshStandardMaterial({ map: chevTex, color: 0xffffff, roughness: 0.56, side: THREE.DoubleSide }), cloverCount);
    const stemGeo = raw(() => new THREE.CylinderGeometry(0.0038, 0.0046, 0.24, 4));
    stemGeo.translate(0, 0.12, 0);
    const stInst = new THREE.InstancedMesh(stemGeo, new THREE.MeshStandardMaterial({ color: 0x3b7d2b, roughness: 0.68 }), cloverCount);
    cInst.castShadow = cInst.receiveShadow = true;

    const dum = new THREE.Object3D(), col = new THREE.Color();
    for (let i = 0; i < cloverCount; i++) {
      const px = rr(-1.66, 1.66), pz = rr(-1.66, 1.66);
      const h = rr(0.14, 0.30);
      dum.position.set(px, baseY, pz);
      dum.rotation.set(rr(-0.18, 0.18), r() * 6.28, rr(-0.18, 0.18));
      dum.scale.set(1, h / 0.24, 1);
      dum.updateMatrix();
      stInst.setMatrixAt(i, dum.matrix);

      dum.position.set(px, baseY + h, pz);
      dum.rotation.set(rr(-0.34, 0.34), r() * 6.28, rr(-0.34, 0.34));
      dum.scale.setScalar(rr(0.95, 1.68));
      dum.updateMatrix();
      cInst.setMatrixAt(i, dum.matrix);
      col.setHex(i % 3 === 0 ? 0xffffff : (i % 3 === 1 ? 0xdff5d8 : 0xbce6b2));
      cInst.setColorAt(i, col);
    }

    // Rosy-magenta & warm cream spiky pom-pom clover blossoms
    const pomGeo = raw(() => new THREE.IcosahedronGeometry(0.056, 1)); // spiky displaced pom-pom
    const pp = pomGeo.attributes.position;
    for (let i = 0; i < pp.count; i++) {
      const m = i % 2 === 0 ? 1.24 : 0.82;
      pp.setXYZ(i, pp.getX(i) * m, pp.getY(i) * m * 0.92, pp.getZ(i) * m);
    }
    pomGeo.computeVertexNormals();
    const bloomCount = 72;
    const bInst = new THREE.InstancedMesh(pomGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 }), bloomCount);
    const bstInst = new THREE.InstancedMesh(stemGeo, new THREE.MeshStandardMaterial({ color: 0x458832, roughness: 0.66 }), bloomCount);
    bInst.castShadow = true;
    for (let i = 0; i < bloomCount; i++) {
      const px = rr(-1.54, 1.54), pz = rr(-1.54, 1.54);
      const h = rr(0.28, 0.42);
      dum.position.set(px, baseY, pz);
      dum.rotation.set(rr(-0.12, 0.12), r() * 6.28, rr(-0.12, 0.12));
      dum.scale.set(1.2, h / 0.24, 1.2);
      dum.updateMatrix();
      bstInst.setMatrixAt(i, dum.matrix);

      dum.position.set(px, baseY + h, pz);
      dum.rotation.set(r() * 3, r() * 6, r() * 3);
      dum.scale.setScalar(rr(0.84, 1.28));
      dum.updateMatrix();
      bInst.setMatrixAt(i, dum.matrix);
      col.setHex(i % 4 === 0 ? 0xfbf4e4 : (i % 4 === 1 ? 0xd84688 : (i % 4 === 2 ? 0xe86aa3 : 0xc23273)));
      bInst.setColorAt(i, col);
    }
    stInst.instanceMatrix.needsUpdate = bstInst.instanceMatrix.needsUpdate = true;
    cInst.instanceMatrix.needsUpdate = cInst.instanceColor.needsUpdate = true;
    bInst.instanceMatrix.needsUpdate = bInst.instanceColor.needsUpdate = true;
    group.add(stInst, cInst, bstInst, bInst);
    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 17. PEANUTS (Arachis hypogaea) — Sandy-tan mounded rows + figure-8 tan pods
  // =========================================================================
  function buildPeanuts() {
    const r = mulberry32(5117);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];

    const baseY = addCropPad(group, 2.08, 2.08, {
      soilHex: "#a8885c",
      furrows: 10,
      ridges: 3,
      seed: 527,
      clods: 105,
      clodColors: [0x9c7d52, 0xb89a6e, 0xcab086, 0x8f8778]
    });

    const leafGeo = makeOvalLeafGeo(0.115, 0.068, 0.014, 0.022, 0.24, 0.002, 5, 3);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.56, side: THREE.DoubleSide });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x52882f, roughness: 0.72 });
    const flGeo = raw(() => new THREE.CircleGeometry(0.028, 6));
    const flMat = new THREE.MeshStandardMaterial({ color: 0xfac71e, roughness: 0.48, side: THREE.DoubleSide });

    const leaves = [], flowers = [];
    for (let gx = -1; gx <= 1; gx++) {
      for (let gz = 0; gz < 3; gz++) {
        const px = gx * 1.18 + rr(-0.08, 0.08);
        const pz = -0.34 + (gz - 1) * 0.96 + rr(-0.08, 0.08);
        for (let b = 0; b < 8; b++) {
          const ba = (b / 8) * Math.PI * 2 + gx + gz;
          const reach = rr(0.24, 0.42), h = rr(0.28, 0.48);
          const br = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.006, 0.011, reach, 5)), stemMat);
          br.position.set(px + Math.cos(ba) * reach * 0.45, baseY + h * 0.5, pz + Math.sin(ba) * reach * 0.45);
          br.rotation.set(0, -ba, -0.82);
          group.add(br);
          for (let k = 0; k < 4; k++) {
            const kt = 0.45 + k * 0.17;
            const lx = px + Math.cos(ba) * reach * kt;
            const ly = baseY + h * kt + 0.04;
            const lz = pz + Math.sin(ba) * reach * kt;
            [-1.1, 1.1].forEach((sd) => {
              leaves.push({ pos: [lx, ly, lz], rot: [sd * 0.24, -ba + sd, -0.14], sc: rr(0.85, 1.24) });
            });
          }
          if (b % 2 === 0) {
            flowers.push([px + Math.cos(ba) * 0.26, baseY + 0.16 + rr(0, 0.12), pz + Math.sin(ba) * 0.26]);
          }
        }
      }
    }
    const dum = new THREE.Object3D(), col = new THREE.Color();
    const lInst = new THREE.InstancedMesh(leafGeo, leafMat, leaves.length);
    lInst.castShadow = lInst.receiveShadow = true;
    leaves.forEach((lf, i) => {
      dum.position.set(lf.pos[0], lf.pos[1], lf.pos[2]);
      dum.rotation.set(lf.rot[0], lf.rot[1], lf.rot[2]);
      dum.scale.setScalar(lf.sc);
      dum.updateMatrix();
      lInst.setMatrixAt(i, dum.matrix);
      col.setHex(i % 3 === 0 ? 0x2f7529 : (i % 3 === 1 ? 0x428f33 : 0x56a33e));
      lInst.setColorAt(i, col);
    });
    const fInst = new THREE.InstancedMesh(flGeo, flMat, flowers.length);
    flowers.forEach(([fx, fy, fz], i) => {
      dum.position.set(fx, fy, fz);
      dum.rotation.set(-Math.PI * 0.35 + rr(-0.3, 0.3), i * 1.1, 0);
      dum.scale.setScalar(rr(0.85, 1.25));
      dum.updateMatrix();
      fInst.setMatrixAt(i, dum.matrix);
    });

    // Plump sculpted figure-8 waisted tan reticulated peanut pods peeking around the disturbed front mound edge!
    const podTex = makeTex(192, 128, (ctx, w, h) => {
      ctx.fillStyle = "#d4b07a";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(132,96,50,0.52)";
      ctx.lineWidth = 2.2;
      for (let x = 0; x < w; x += 12) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      }
      for (let y = 0; y < h; y += 10) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }
      ctx.strokeStyle = "rgba(244,224,186,0.38)";
      ctx.lineWidth = 1.2;
      for (let x = 6; x < w; x += 12) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      }
    });
    const podBump = makeTex(192, 128, (ctx, w, h) => {
      ctx.fillStyle = "#4c4c4c";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#e0e0e0";
      ctx.lineWidth = 2.6;
      for (let x = 0; x < w; x += 12) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      }
      for (let y = 0; y < h; y += 10) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }
    }, 1, 1, false);
    const podGeo = makeRawLathe((t) => {
      const a = t * Math.PI;
      const fig8 = 0.62 + 0.44 * Math.pow(Math.abs(Math.sin(t * Math.PI * 2)), 0.72);
      return [0.056 * Math.sin(a) * fig8, (t - 0.5) * 0.225];
    }, 18, 16);
    const podMat = new THREE.MeshStandardMaterial({ map: podTex, bumpMap: podBump, bumpScale: 0.016, roughness: 0.86 });

    for (let p = 0; p < 28; p++) {
      const px = -1.46 + (p / 27) * 2.92 + rr(-0.10, 0.10);
      const pz = 1.08 + (p % 3) * 0.22 + rr(-0.08, 0.08);
      const pm = new THREE.Mesh(podGeo, podMat);
      pm.position.set(px, baseY + 0.044 + (p % 4 === 0 ? 0.025 : 0), pz);
      pm.rotation.set(Math.PI * 0.5 + rr(-0.22, 0.22), rr(0, Math.PI * 2), rr(-0.2, 0.2));
      pm.scale.setScalar(rr(0.84, 1.24));
      pm.castShadow = pm.receiveShadow = true;
      group.add(pm);
    }
    lInst.instanceMatrix.needsUpdate = lInst.instanceColor.needsUpdate = true;
    fInst.instanceMatrix.needsUpdate = true;
    group.add(lInst, fInst);
    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // REGISTER 17 CROP SPECIES
  // =========================================================================
  window.CROP_SPECIES = window.CROP_SPECIES || {};
  Object.assign(window.CROP_SPECIES, {
    wheat: {
      name: "Wheat",
      latin: "Triticum aestivum",
      color: "#e2ad38",
      camera: { theta: 0.52, phi: 1.20, radius: 5.5, target: [0, 0.68, 0] },
      build: () => buildCerealPlot("wheat")
    },
    barley: {
      name: "Barley",
      latin: "Hordeum vulgare",
      color: "#e6d28e",
      camera: { theta: 0.52, phi: 1.20, radius: 5.4, target: [0, 0.62, 0] },
      build: () => buildCerealPlot("barley")
    },
    oats: {
      name: "Oats",
      latin: "Avena sativa",
      color: "#c6b56a",
      camera: { theta: 0.52, phi: 1.20, radius: 5.5, target: [0, 0.68, 0] },
      build: () => buildCerealPlot("oats")
    },
    rice: {
      name: "Rice",
      latin: "Oryza sativa",
      color: "#5fa042",
      camera: { theta: 0.56, phi: 1.14, radius: 5.8, target: [0, 0.54, 0] },
      build: buildRice
    },
    sugarcane: {
      name: "Sugarcane",
      latin: "Saccharum officinarum",
      color: "#8ea842",
      camera: { theta: 0.48, phi: 1.28, radius: 7.4, target: [0, 1.56, 0] },
      build: buildSugarcane
    },
    cotton: {
      name: "Cotton",
      latin: "Gossypium hirsutum",
      color: "#f4f2eb",
      camera: { theta: 0.52, phi: 1.18, radius: 5.6, target: [0, 0.56, 0] },
      build: buildCotton
    },
    sunflower_crop: {
      name: "Sunflower Crop",
      latin: "Helianthus annuus",
      color: "#f8c41c",
      camera: { theta: 0.36, phi: 1.26, radius: 6.5, target: [0, 1.18, 0] },
      build: buildSunflowerCrop
    },
    soybean: {
      name: "Soybean",
      latin: "Glycine max",
      color: "#5b9c38",
      camera: { theta: 0.52, phi: 1.18, radius: 5.4, target: [0, 0.48, 0] },
      build: buildSoybean
    },
    flax: {
      name: "Flax",
      latin: "Linum usitatissimum",
      color: "#58b2ee",
      camera: { theta: 0.52, phi: 1.18, radius: 5.4, target: [0, 0.58, 0] },
      build: buildFlax
    },
    sorghum: {
      name: "Sorghum",
      latin: "Sorghum bicolor",
      color: "#963322",
      camera: { theta: 0.46, phi: 1.25, radius: 6.4, target: [0, 1.12, 0] },
      build: buildSorghum
    },
    millet: {
      name: "Millet",
      latin: "Setaria italica",
      color: "#dba436",
      camera: { theta: 0.52, phi: 1.20, radius: 5.5, target: [0, 0.66, 0] },
      build: buildMillet
    },
    tobacco: {
      name: "Tobacco",
      latin: "Nicotiana tabacum",
      color: "#438229",
      camera: { theta: 0.48, phi: 1.22, radius: 6.2, target: [0, 0.84, 0] },
      build: buildTobacco
    },
    sesame: {
      name: "Sesame",
      latin: "Sesamum indicum",
      color: "#d4ca8e",
      camera: { theta: 0.48, phi: 1.22, radius: 5.6, target: [0, 0.78, 0] },
      build: buildSesame
    },
    alfalfa: {
      name: "Alfalfa",
      latin: "Medicago sativa",
      color: "#8f62cb",
      camera: { theta: 0.54, phi: 1.16, radius: 5.2, target: [0, 0.46, 0] },
      build: buildAlfalfa
    },
    hay_grass: {
      name: "Hay Grass",
      latin: "Phleum pratense",
      color: "#c6b958",
      camera: { theta: 0.52, phi: 1.18, radius: 5.4, target: [0, 0.58, 0] },
      build: buildHayGrass
    },
    clover: {
      name: "Clover",
      latin: "Trifolium pratense",
      color: "#388c3a",
      camera: { theta: 0.56, phi: 1.10, radius: 4.9, target: [0, 0.28, 0] },
      build: buildClover
    },
    peanuts: {
      name: "Peanuts",
      latin: "Arachis hypogaea",
      color: "#d2ad76",
      camera: { theta: 0.34, phi: 1.14, radius: 5.3, target: [0, 0.36, 0.18] },
      build: buildPeanuts
    }
  });
})();

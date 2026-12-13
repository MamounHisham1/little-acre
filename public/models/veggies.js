(() => {
  "use strict";

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      let t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createTaperedStem(points, rStart, rEnd, tubularSegs = 12, radialSegs = 8) {
    const curve = new THREE.CatmullRomCurve3(points);
    const sampled = curve.getPoints(tubularSegs);
    const tangents = sampled.map((_, i) => {
      const p0 = sampled[Math.max(0, i - 1)];
      const p1 = sampled[Math.min(tubularSegs, i + 1)];
      const d = new THREE.Vector3().subVectors(p1, p0);
      return d.lengthSq() > 1e-10 ? d.normalize() : new THREE.Vector3(0, 1, 0);
    });

    const normals = [];
    const binormals = [];
    const upRef = Math.abs(tangents[0].y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    let n = new THREE.Vector3().crossVectors(tangents[0], upRef).normalize();
    let b = new THREE.Vector3().crossVectors(tangents[0], n).normalize();
    normals.push(n.clone());
    binormals.push(b.clone());

    for (let i = 1; i <= tubularSegs; i++) {
      const q = new THREE.Quaternion().setFromUnitVectors(tangents[i - 1], tangents[i]);
      n = n.clone().applyQuaternion(q).normalize();
      b = new THREE.Vector3().crossVectors(tangents[i], n).normalize();
      normals.push(n);
      binormals.push(b);
    }

    const positions = [];
    const uvs = [];
    const indices = [];
    for (let i = 0; i <= tubularSegs; i++) {
      const t = i / tubularSegs;
      const radius = THREE.MathUtils.lerp(rStart, rEnd, t);
      const center = sampled[i];
      const nr = normals[i];
      const bn = binormals[i];
      for (let j = 0; j <= radialSegs; j++) {
        const uFrac = j / radialSegs;
        const theta = uFrac * Math.PI * 2;
        const cos = Math.cos(theta);
        const sin = Math.sin(theta);
        positions.push(
          center.x + radius * (cos * nr.x + sin * bn.x),
          center.y + radius * (cos * nr.y + sin * bn.y),
          center.z + radius * (cos * nr.z + sin * bn.z)
        );
        uvs.push(uFrac, t * 2);
      }
    }

    const stride = radialSegs + 1;
    for (let i = 0; i < tubularSegs; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = i * stride + j;
        const bIdx = (i + 1) * stride + j;
        const c = (i + 1) * stride + (j + 1);
        const d = i * stride + (j + 1);
        indices.push(a, d, bIdx);
        indices.push(bIdx, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return { geo, curve };
  }

  function makeLathe(profileFn, radialSegs = 20, steps = 18) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const [r, y] = profileFn(t);
      pts.push(new THREE.Vector2(Math.max(0.001, r), y));
    }
    return new THREE.LatheGeometry(pts, radialSegs);
  }

  // Rich dark tilled garden soil mound for vegetable beds
  let soilMatCache = null;
  function getSoilMaterial() {
    if (soilMatCache) return soilMatCache;
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#3a291c";
    ctx.fillRect(0, 0, 256, 256);
    const r = mulberry32(991);
    for (let i = 0; i < 3200; i++) {
      const x = r() * 256;
      const y = r() * 256;
      const rad = 1 + r() * 3.2;
      ctx.fillStyle = r() < 0.5 ? "rgba(32, 20, 12, 0.55)" : "rgba(86, 64, 45, 0.45)";
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    soilMatCache = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.96, metalness: 0.0 });
    return soilMatCache;
  }

  let _vegClodGeo = null;
  function addGardenBed(group, radius = 1.65, moundHeight = 0.08) {
    const segR = window.HP ? 56 : 40;
    const geo = window.HP ? window.HP.raw(() => new THREE.CylinderGeometry(radius * 0.92, radius, moundHeight, segR, 2)) : new THREE.CylinderGeometry(radius * 0.92, radius, moundHeight, segR, 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y > 0) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const rNorm = Math.min(1, Math.hypot(x, z) / radius);
        const furrow = Math.sin(x * 11.5) * 0.0075 * (1 - rNorm * rNorm);
        const undul = Math.sin(x * 5.2 + z * 4.4) * 0.006 * (1 - rNorm);
        pos.setY(i, y + (1 - rNorm * rNorm) * moundHeight * 0.54 + furrow + undul);
      }
    }
    geo.computeVertexNormals();
    const bed = new THREE.Mesh(geo, getSoilMaterial());
    bed.position.y = 0.14;
    bed.receiveShadow = true;
    group.add(bed);

    // Scattered 3D tilled soil clods & small river pebbles across every vegetable bed
    if (!_vegClodGeo) {
      _vegClodGeo = window.HP ? window.HP.createDisplacedRock(0.025, 2, 307, 0.08, 0.14) : new THREE.DodecahedronGeometry(0.025, 1);
    }
    const instScale = window.HP ? Math.min(1.25, Math.max(0.65, window.HP.preset().instScale)) : 1.0;
    const cnt = Math.round(135 * instScale);
    const br = mulberry32(Math.round(radius * 1999 + 411));
    const clodMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
    const inst = new THREE.InstancedMesh(_vegClodGeo, clodMat, cnt);
    inst.receiveShadow = true;
    const dum = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < cnt; i++) {
      const isRim = i < 36;
      const a = isRim ? (i / 36) * Math.PI * 2 + (br() - 0.5) * 0.14 : br() * Math.PI * 2;
      const rad = isRim ? radius * (0.87 + br() * 0.08) : Math.sqrt(br()) * radius * 0.85;
      const rNorm = Math.min(1, rad / radius);
      const sy = 0.14 + moundHeight * 0.5 + (1 - rNorm * rNorm) * moundHeight * 0.54;
      dum.position.set(Math.cos(a) * rad, sy + (isRim ? 0.005 : 0.003), Math.sin(a) * rad);
      dum.rotation.set(br() * 3.1, br() * 6.28, br() * 3.1);
      const sz = isRim ? (0.95 + br() * 0.95) : (0.55 + br() * 1.15);
      dum.scale.set(sz, sz * (0.42 + br() * 0.34), sz * (0.75 + br() * 0.45));
      dum.updateMatrix();
      inst.setMatrixAt(i, dum.matrix);
      const pebble = (isRim && i % 2 === 0) || (i % 8 === 0);
      col.setHex(pebble ? (i % 4 === 0 ? 0x8f8a80 : 0x767168) : (i % 3 === 0 ? 0x432f1e : (i % 3 === 1 ? 0x563d28 : 0x644830)));
      inst.setColorAt(i, col);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.instanceColor.needsUpdate = true;
    group.add(inst);
    return 0.14 + moundHeight * 0.8; // top soil surface Y
  }

  function addHelicalTendril(parent, start, dir, len, radius, turns, mat) {
    const d = dir.clone().normalize();
    const up = Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const u = new THREE.Vector3().crossVectors(d, up).normalize();
    const v = new THREE.Vector3().crossVectors(d, u).normalize();
    const pts = [];
    const steps = Math.max(18, Math.round(turns * 9));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = t * turns * Math.PI * 2;
      const rr = radius * Math.pow(t, 0.55) * (1 - 0.32 * t * t);
      pts.push(
        start.clone()
          .addScaledVector(d, t * len)
          .addScaledVector(u, Math.cos(a) * rr)
          .addScaledVector(v, Math.sin(a) * rr)
      );
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = window.HP ? window.HP.raw(() => new THREE.TubeGeometry(curve, steps, 0.0036, 6, false)) : new THREE.TubeGeometry(curve, steps, 0.0036, 5, false);
    const mesh = new THREE.Mesh(geo, mat);
    parent.add(mesh);
    return mesh;
  }

  function makeCurvedRibbonLeafGeo(len, wid, arch = 0.25, droop = 0.45, cup = 0.14) {
    const geo = window.HP
      ? window.HP.raw(() => new THREE.PlaneGeometry(len, wid, 24, 8))
      : new THREE.PlaneGeometry(len, wid, 18, 6);
    geo.translate(len * 0.5, 0, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const t = Math.max(0, Math.min(1, x / len));
      const sAbs = Math.abs(y) / Math.max(0.01, wid * 0.5);
      const archY = Math.sin(t * Math.PI * 0.82) * arch - Math.pow(t, 2.0) * droop;
      const cupY = Math.abs(y) * cup - sAbs * sAbs * wid * 0.032;
      const ripple = Math.sin(t * Math.PI * 6.0 + Math.sign(y) * 0.6) * 0.010 * sAbs * Math.sin(t * Math.PI);
      pos.setZ(i, y);
      pos.setY(i, archY + cupY + ripple);
    }
    geo.computeVertexNormals();
    return geo;
  }

  function makePaintedTexture(w, h, drawFn) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, w, h);
    drawFn(ctx, w, h);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  const stakeMat = new THREE.MeshStandardMaterial({ color: 0x7c5c3e, roughness: 0.92 });
  const twineMat = new THREE.MeshStandardMaterial({ color: 0xc2aa7d, roughness: 0.9 });
  const greenStemMat = new THREE.MeshStandardMaterial({ color: 0x4b7d2b, roughness: 0.74 });
  const calyxMat = new THREE.MeshStandardMaterial({ color: 0x3b6820, roughness: 0.72 });

  // =========================================================================
  // 1. TOMATO (Solanum lycopersicum) — Staked Vine + Compound Leaves + Red Tomato Trusses
  // =========================================================================
  function buildTomato() {
    const r = mulberry32(1001);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [];
    const windFruits = [];
    const soilY = addGardenBed(group, 1.4, 0.08);

    // Wooden garden stake + horizontal cross-tie
    const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 1.55, 8), stakeMat);
    stake.position.set(-0.08, soilY + 0.74, -0.05);
    stake.rotation.z = -0.04;
    stake.castShadow = true;
    group.add(stake);

    // Compound tomato leaf texture (pinnate jagged leaflets)
    const leafTex = makePaintedTexture(256, 256, (ctx) => {
      ctx.strokeStyle = "#5c8c33";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(20, 128);
      ctx.lineTo(240, 128);
      ctx.stroke();

      const pairs = [
        [62, 46, 24], [115, 58, 30], [168, 52, 26], [218, 42, 22]
      ];
      pairs.forEach(([px, len, wid]) => {
        [-1, 1].forEach((side) => {
          ctx.save();
          ctx.translate(px, 128);
          ctx.rotate(side * 1.15);
          ctx.fillStyle = side > 0 ? "#3c7521" : "#49872a";
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(len * 0.28, -wid * 0.6);
          ctx.lineTo(len * 0.45, -wid * 0.35);
          ctx.lineTo(len * 0.68, -wid * 0.55);
          ctx.lineTo(len, 0);
          ctx.lineTo(len * 0.68, wid * 0.55);
          ctx.lineTo(len * 0.45, wid * 0.35);
          ctx.lineTo(len * 0.28, wid * 0.6);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        });
      });
      // Terminal leaflet
      ctx.fillStyle = "#529230";
      ctx.beginPath();
      ctx.ellipse(234, 128, 20, 14, 0, 0, Math.PI * 2);
      ctx.fill();
    });
    const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.72 });
    const leafGeo = makeCurvedRibbonLeafGeo(0.54, 0.38, 0.08, 0.16, 0.06);

    // Main winding green vine + 3 lateral stems
    const vinePts = [
      new THREE.Vector3(0.03, soilY - 0.03, 0.02),
      new THREE.Vector3(-0.04, soilY + 0.35, 0.08),
      new THREE.Vector3(0.06, soilY + 0.72, -0.04),
      new THREE.Vector3(-0.02, soilY + 1.08, 0.05),
      new THREE.Vector3(0.04, soilY + 1.38, 0.0)
    ];
    const { geo: vGeo, curve: vCurve } = createTaperedStem(vinePts, 0.026, 0.011, 16, 8);
    const vMesh = new THREE.Mesh(vGeo, greenStemMat);
    vMesh.castShadow = true;
    group.add(vMesh);

    // Twine ties around stake & vine
    [0.35, 0.75, 1.12].forEach((ty) => {
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.006, 5, 14), twineMat);
      tie.position.set(-0.03, soilY + ty, -0.01);
      tie.rotation.x = Math.PI / 2;
      group.add(tie);
    });

    // Tomato fruit geometry (oblate slightly ribbed) + glossy red skin + 5-pointed star calyx
    const tomGeo = makeLathe((t) => {
      const a = t * Math.PI;
      let y = -Math.cos(a) * 0.88;
      if (t > 0.82) y -= 0.16 * Math.pow((t - 0.82) / 0.18, 2);
      return [Math.sin(a) * 1.06, y];
    });
    const tomMat = new THREE.MeshStandardMaterial({ color: 0xde2418, roughness: 0.22, metalness: 0.03 });
    const tomGreenMat = new THREE.MeshStandardMaterial({ color: 0xc26c22, roughness: 0.26 });

    for (let i = 0; i < 16; i++) {
      const t = 0.14 + (i / 15) * 0.82;
      const base = vCurve.getPoint(t);
      const az = i * 2.25 + rr(-0.25, 0.25);

      // Leaf spray
      const lPivot = new THREE.Group();
      lPivot.position.copy(base);
      lPivot.rotation.set(rr(-0.1, 0.15), az, rr(-0.15, 0.2));
      const lMesh = new THREE.Mesh(leafGeo, leafMat);
      lMesh.castShadow = lMesh.receiveShadow = true;
      lPivot.add(lMesh);
      group.add(lPivot);
      windClusters.push({ group: lPivot, baseQuat: lPivot.quaternion.clone(), phase: r() * 6, amp: 0.025 });

      // Side branch & tomato truss every couple nodes
      if (i % 2 === 1 && i < 14) {
        const truss = new THREE.Group();
        const tx = base.x + Math.cos(az + 0.7) * 0.22;
        const tz = base.z + Math.sin(az + 0.7) * 0.22;
        truss.position.set(tx, base.y - 0.04, tz);

        const pedPts = [new THREE.Vector3(base.x - tx, 0.04, base.z - tz), new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.05, -0.10, 0.04)];
        truss.add(new THREE.Mesh(createTaperedStem(pedPts, 0.009, 0.005, 6, 5).geo, greenStemMat));

        const count = 2 + (i % 2);
        for (let k = 0; k < count; k++) {
          const fruit = new THREE.Group();
          fruit.position.set((k - 0.5) * 0.08, -0.08 - k * 0.045, (k % 2) * 0.05);
          const body = new THREE.Mesh(tomGeo, k === 2 && i > 9 ? tomGreenMat : tomMat);
          body.scale.setScalar(rr(0.052, 0.068));
          body.castShadow = true;
          fruit.add(body);
          for (let s = 0; s < 5; s++) {
            const sepal = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.038, 4), calyxMat);
            sepal.position.y = 0.052;
            sepal.rotation.set(0.9, (s / 5) * Math.PI * 2, 0);
            fruit.add(sepal);
          }
          truss.add(fruit);
        }
        group.add(truss);
        windFruits.push({ group: truss, baseRotX: 0, baseRotZ: 0, phase: r() * 6 });
      }
    }
    return { group, windClusters, windFruits };
  }

  // =========================================================================
  // 2. CARROT (Daucus carota) — Lacy Fern Tops + Tapered Orange Roots Emerging From Soil
  // =========================================================================
  function buildCarrot() {
    const r = mulberry32(2002);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [];
    const soilY = addGardenBed(group, 1.35, 0.09);

    const carrotTex = makePaintedTexture(128, 256, (ctx) => {
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, "#d85912");
      grad.addColorStop(0.25, "#f07218");
      grad.addColorStop(1, "#f4912c");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 256);
      for (let y = 12; y < 250; y += 16) {
        ctx.strokeStyle = "rgba(140, 50, 8, 0.35)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(128, y + (r() - 0.5) * 4);
        ctx.stroke();
      }
    });
    const carrotMat = new THREE.MeshStandardMaterial({ map: carrotTex, roughness: 0.65 });
    const carrotGeo = makeLathe((t) => {
      const rad = t < 0.85 ? (0.15 + 0.85 * Math.pow(t / 0.85, 0.72)) : Math.sin(((1 - t) / 0.15) * (Math.PI / 2));
      return [rad * 0.95, (t - 0.75) * 3.2];
    }, 16);

    // Feathery fern-like carrot top leaf texture
    const fernTex = makePaintedTexture(256, 256, (ctx) => {
      ctx.strokeStyle = "#48852b";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(15, 128);
      ctx.lineTo(240, 128);
      ctx.stroke();
      for (let x = 45; x < 235; x += 22) {
        [-1, 1].forEach((side) => {
          const armLen = (1 - (x - 40) / 225) * 85 + 22;
          ctx.save();
          ctx.translate(x, 128);
          ctx.rotate(side * 1.05);
          ctx.strokeStyle = "#3f7e24";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(armLen, 0);
          ctx.stroke();
          for (let lx = 8; lx < armLen; lx += 8) {
            [-1, 1].forEach((ls) => {
              ctx.fillStyle = ls > 0 ? "#529932" : "#3a7320";
              ctx.beginPath();
              ctx.ellipse(lx, ls * 6, 6, 2.4, ls * 0.5, 0, Math.PI * 2);
              ctx.fill();
            });
          }
          ctx.restore();
        });
      }
    });
    const fernMat = new THREE.MeshStandardMaterial({ map: fernTex, alphaTest: 0.40, side: THREE.DoubleSide, roughness: 0.74 });
    const fernGeo = makeCurvedRibbonLeafGeo(0.52, 0.36, 0.16, 0.24, 0.08);

    // 5 carrots planted in a tight cluster with orange shoulders peeking above soil!
    const spots = [
      [0, 0, 1.0], [-0.28, 0.16, 0.92], [0.26, 0.18, 0.88], [-0.14, -0.26, 0.85], [0.22, -0.22, 0.95]
    ];
    spots.forEach(([sx, sz, sc], idx) => {
      const cMesh = new THREE.Mesh(carrotGeo, carrotMat);
      cMesh.position.set(sx, soilY + 0.04, sz);
      cMesh.scale.setScalar(0.11 * sc);
      cMesh.castShadow = true;
      group.add(cMesh);

      const fronds = 6;
      for (let f = 0; f < fronds; f++) {
        const piv = new THREE.Group();
        piv.position.set(sx, soilY + 0.11 * sc, sz);
        const az = (f / fronds) * Math.PI * 2 + idx * 0.7 + rr(-0.2, 0.2);
        piv.rotation.set(0, az, rr(0.55, 1.05));
        const fm = new THREE.Mesh(fernGeo, fernMat);
        fm.scale.setScalar(sc);
        fm.castShadow = fm.receiveShadow = true;
        piv.add(fm);
        group.add(piv);
        windClusters.push({ group: piv, baseQuat: piv.quaternion.clone(), phase: r() * 6, amp: 0.032 });
      }
    });

    // One freshly harvested carrot resting on top of the soil so the full tapered root shape is unmistakable!
    const pulled = new THREE.Group();
    pulled.position.set(0.32, soilY + 0.055, 0.45);
    pulled.rotation.set(1.48, 0.4, -0.5);
    const pBody = new THREE.Mesh(carrotGeo, carrotMat);
    pBody.scale.setScalar(0.115);
    pBody.castShadow = true;
    pulled.add(pBody);
    for (let f = 0; f < 4; f++) {
      const fm = new THREE.Mesh(fernGeo, fernMat);
      fm.position.y = 0.08;
      fm.rotation.set(0, (f / 4) * Math.PI * 2, 1.15);
      fm.scale.setScalar(0.65);
      pulled.add(fm);
    }
    group.add(pulled);

    return { group, windClusters, windFruits: [] };
  }

  // =========================================================================
  // 3. CORN / MAIZE (Zea mays) — Tall Jointed Stalks + Strap Leaves + Tassels + Silked Ears
  // =========================================================================
  function buildCorn() {
    const r = mulberry32(3003);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [];
    const soilY = addGardenBed(group, 1.55, 0.08);

    const stalkMat = new THREE.MeshStandardMaterial({ color: 0x5c8b34, roughness: 0.72 });
    const leafTex = makePaintedTexture(256, 128, (ctx) => {
      ctx.beginPath();
      ctx.moveTo(0, 64);
      ctx.bezierCurveTo(60, 12, 180, 18, 254, 64);
      ctx.bezierCurveTo(180, 110, 60, 116, 0, 64);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, 0, 256, 0);
      g.addColorStop(0, "#4c7d29");
      g.addColorStop(0.5, "#6aa63c");
      g.addColorStop(1, "#4a7726");
      ctx.fillStyle = g;
      ctx.fill();
      ctx.fillStyle = "#b8d67a";
      ctx.fillRect(0, 61, 248, 5);
    });
    const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.65 });
    const leafGeo = makeCurvedRibbonLeafGeo(0.95, 0.24, 0.24, 0.56, 0.06);

    const kernelTex = makePaintedTexture(256, 256, (ctx) => {
      ctx.fillStyle = "#e8b620";
      ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 16) {
        for (let x = 0; x < 256; x += 16) {
          ctx.fillStyle = (x + y) % 32 === 0 ? "#fbd644" : "#f2c12c";
          ctx.beginPath();
          ctx.roundRect(x + 1.5, y + 1.5, 13, 13, 4);
          ctx.fill();
        }
      }
    });
    const kernelMat = new THREE.MeshStandardMaterial({ map: kernelTex, roughness: 0.35 });
    const huskMat = new THREE.MeshStandardMaterial({ color: 0x679438, roughness: 0.78, side: THREE.DoubleSide });
    const tasselMat = new THREE.MeshStandardMaterial({ color: 0xc9a85d, roughness: 0.85 });
    const silkMat = new THREE.MeshStandardMaterial({ color: 0xa67442, roughness: 0.9 });

    const earGeo = makeLathe((t) => {
      const a = t * Math.PI;
      return [Math.sin(a) * (0.72 + 0.14 * (1 - t)), -Math.cos(a) * 1.45];
    }, 16);

    const stalks = [
      { x: 0, z: 0, h: 2.35 },
      { x: -0.36, z: 0.22, h: 2.08 },
      { x: 0.34, z: -0.20, h: 2.20 }
    ];

    stalks.forEach((st, sIdx) => {
      const pts = [
        new THREE.Vector3(st.x, soilY - 0.04, st.z),
        new THREE.Vector3(st.x + rr(-0.03, 0.03), soilY + st.h * 0.5, st.z + rr(-0.03, 0.03)),
        new THREE.Vector3(st.x, soilY + st.h, st.z)
      ];
      const { geo: sGeo, curve } = createTaperedStem(pts, 0.042, 0.016, 16, 10);
      const sMesh = new THREE.Mesh(sGeo, stalkMat);
      sMesh.castShadow = sMesh.receiveShadow = true;
      group.add(sMesh);

      // Alternating long arching corn strap leaves
      for (let i = 0; i < 8; i++) {
        const t = 0.18 + (i / 8) * 0.72;
        const pos = curve.getPoint(t);
        const az = i * 2.15 + sIdx * 1.2;
        const lPiv = new THREE.Group();
        lPiv.position.copy(pos);
        lPiv.rotation.set(0, az, rr(0.05, 0.35));
        const lm = new THREE.Mesh(leafGeo, leafMat);
        lm.scale.setScalar(0.85 + 0.25 * Math.sin(t * Math.PI));
        lm.castShadow = lm.receiveShadow = true;
        lPiv.add(lm);
        group.add(lPiv);
        windClusters.push({ group: lPiv, baseQuat: lPiv.quaternion.clone(), phase: r() * 6, amp: 0.025 });
      }

      // 2 plump partially-husked corn ears per stalk with silk tuft
      [0.44, 0.58].forEach((et, eIdx) => {
        const ePos = curve.getPoint(et);
        const eAz = eIdx * 2.5 + sIdx * 1.7;
        const earGrp = new THREE.Group();
        earGrp.position.copy(ePos);
        earGrp.rotation.set(0, eAz, -0.45);

        const cob = new THREE.Mesh(earGeo, kernelMat);
        cob.position.set(0.08, 0.16, 0);
        cob.scale.setScalar(0.077);
        cob.castShadow = true;
        earGrp.add(cob);

        // Real instanced 3D plump rounded golden corn kernel rows encircling each ear
        const kGeo = window.HP ? window.HP.raw(() => new THREE.SphereGeometry(0.0115, 7, 6)) : new THREE.SphereGeometry(0.0115, 6, 5);
        const kMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.26, metalness: 0.02 });
        const kRows = 15, kCols = 14;
        const kInst = new THREE.InstancedMesh(kGeo, kMat, kRows * kCols);
        const kDum = new THREE.Object3D();
        const kCol = new THREE.Color();
        let ki = 0;
        for (let kr = 0; kr < kRows; kr++) {
          const t = 0.12 + (kr / (kRows - 1)) * 0.78;
          const a = t * Math.PI;
          const rad = Math.sin(a) * (0.72 + 0.14 * (1 - t)) * 0.080;
          const ky = 0.16 - Math.cos(a) * 1.45 * 0.080;
          for (let kc = 0; kc < kCols; kc++) {
            const ang = ((kc + (kr % 2) * 0.22) / kCols) * Math.PI * 2;
            kDum.position.set(0.08 + Math.cos(ang) * rad, ky, Math.sin(ang) * rad);
            kDum.rotation.set(0, -ang, 0);
            kDum.scale.set(0.76, 0.88, 1.06);
            kDum.updateMatrix();
            kInst.setMatrixAt(ki, kDum.matrix);
            kCol.setHex((kr + kc) % 3 === 0 ? 0xfcd94c : ((kr + kc) % 3 === 1 ? 0xf2c12c : 0xeab11d));
            kCol.offsetHSL(0, 0, (r() - 0.5) * 0.04);
            kInst.setColorAt(ki, kCol);
            ki++;
          }
        }
        kInst.instanceMatrix.needsUpdate = true;
        kInst.instanceColor.needsUpdate = true;
        earGrp.add(kInst);

        // 4 overlapping curved peeled-back green husk blades cradling cob
        const huskBladeGeo = makeCurvedRibbonLeafGeo(0.25, 0.095, 0.055, 0.095, 0.22);
        for (let h = 0; h < 4; h++) {
          const hAng = 1.15 + h * 1.12;
          const hb = new THREE.Mesh(huskBladeGeo, huskMat);
          hb.position.set(0.08 + Math.cos(hAng) * 0.032, 0.055, Math.sin(hAng) * 0.032);
          hb.rotation.set(0, -hAng, h === 0 || h === 3 ? 0.92 : 1.24);
          hb.castShadow = true;
          earGrp.add(hb);
        }

        // Fine cascading golden-amber silk strands streaming out from ear tip
        for (let sk = 0; sk < 14; sk++) {
          const sa = (sk / 14) * Math.PI * 2 + r() * 0.3;
          const sp = new THREE.CatmullRomCurve3([
            new THREE.Vector3(0.08 + Math.cos(sa) * 0.010, 0.265, Math.sin(sa) * 0.010),
            new THREE.Vector3(0.08 + Math.cos(sa) * 0.028, 0.315 + r() * 0.02, Math.sin(sa) * 0.028),
            new THREE.Vector3(0.08 + Math.cos(sa) * 0.055, 0.275 - r() * 0.04, Math.sin(sa) * 0.055)
          ]);
          earGrp.add(new THREE.Mesh(window.HP ? window.HP.raw(() => new THREE.TubeGeometry(sp, 8, 0.0022, 4, false)) : new THREE.TubeGeometry(sp, 6, 0.0022, 4, false), silkMat));
        }
        group.add(earGrp);
      });

      // Top feathery pollen tassel
      const topPos = curve.getPoint(1.0);
      for (let p = 0; p < 5; p++) {
        const branch = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.28, 5), tasselMat);
        branch.position.set(topPos.x, topPos.y + 0.12, topPos.z);
        branch.rotation.set(p === 0 ? 0 : 0.45, (p / 4) * Math.PI * 2, 0);
        group.add(branch);
      }
    });

    return { group, windClusters, windFruits: [] };
  }

  // =========================================================================
  // 4. PUMPKIN (Cucurbita pepo) — Trailing Vines + Broad Lobed Leaves + Ribbed Orange Pumpkins
  // =========================================================================
  function buildPumpkin() {
    const r = mulberry32(4004);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [];
    const soilY = addGardenBed(group, 1.85, 0.08);

    const vineMat = new THREE.MeshStandardMaterial({ color: 0x4b7729, roughness: 0.85 });
    const leafTex = makePaintedTexture(256, 256, (ctx) => {
      // Broad prickly 5-lobed cucurbit leaf
      ctx.save();
      ctx.translate(128, 175);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-90, 20, -110, -45, -75, -75);
      ctx.bezierCurveTo(-115, -105, -85, -155, -35, -130);
      ctx.bezierCurveTo(-30, -170, 30, -170, 35, -130);
      ctx.bezierCurveTo(85, -155, 115, -105, 75, -75);
      ctx.bezierCurveTo(110, -45, 90, 20, 0, 0);
      ctx.closePath();
      const g = ctx.createRadialGradient(0, -70, 10, 0, -70, 120);
      g.addColorStop(0, "#4b8b2d");
      g.addColorStop(1, "#2f631b");
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = "#8bc25b";
      ctx.lineWidth = 3;
      [[-70, -60], [-55, -120], [0, -145], [55, -120], [70, -60]].forEach(([vx, vy]) => {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(vx, vy);
        ctx.stroke();
      });
      ctx.restore();
    });
    const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.78 });
    const leafGeo = new THREE.PlaneGeometry(0.56, 0.56, 6, 6);
    leafGeo.rotateX(-Math.PI / 2);
    const lp = leafGeo.attributes.position;
    for (let i = 0; i < lp.count; i++) {
      const lx = lp.getX(i);
      const lz = lp.getZ(i);
      const r2 = (lx * lx + lz * lz) / 0.08;
      lp.setY(i, 0.04 * (1 - Math.min(1.5, r2)));
    }
    leafGeo.computeVertexNormals();

    // Deeply scalloped multi-harmonic oblate pumpkin geometry
    const pumpGeo = window.HP
      ? window.HP.raw(() => new THREE.SphereGeometry(1, 68, 38))
      : new THREE.SphereGeometry(1, 56, 32);
    const pPos = pumpGeo.attributes.position;
    for (let i = 0; i < pPos.count; i++) {
      const x = pPos.getX(i);
      const y = pPos.getY(i);
      const z = pPos.getZ(i);
      const horiz = Math.hypot(x, z);
      const ang = Math.atan2(z, x);
      const primary = Math.pow(Math.abs(Math.sin(ang * 5.0)), 0.58);
      const crease = 0.016 * Math.cos(ang * 20.0);
      const organic = 0.022 * Math.sin(ang * 3.0 + y * 1.4);
      const rib = 0.92 + (0.145 * primary + crease + organic) * Math.min(1, horiz * 1.35);
      const shoulder = 1.0 + 0.045 * Math.sin(y * Math.PI);
      const cavity = 0.185 * Math.pow(Math.max(0, 1 - horiz * horiz), 1.75) * Math.sign(y);
      const squashY = y * 0.72 - cavity;
      pPos.setXYZ(i, x * rib * shoulder, squashY, z * rib * shoulder);
    }
    pumpGeo.computeVertexNormals();
    const pumpMat = THREE.MeshPhysicalMaterial
      ? new THREE.MeshPhysicalMaterial({ color: 0xe86510, roughness: 0.38, metalness: 0.0, clearcoat: 0.28, clearcoatRoughness: 0.42 })
      : new THREE.MeshStandardMaterial({ color: 0xe86510, roughness: 0.40, metalness: 0.02 });
    const pumpGreenStemMat = new THREE.MeshStandardMaterial({ color: 0x4a5e28, roughness: 0.92 });

    // Creeping ground vines radiating across the bed
    [0.2, 2.2, 4.3].forEach((az) => {
      const pts = [
        new THREE.Vector3(0, soilY + 0.02, 0),
        new THREE.Vector3(Math.cos(az) * 0.55, soilY + 0.03, Math.sin(az) * 0.55),
        new THREE.Vector3(Math.cos(az + 0.35) * 1.15, soilY + 0.025, Math.sin(az + 0.35) * 1.15),
        new THREE.Vector3(Math.cos(az + 0.15) * 1.62, soilY + 0.02, Math.sin(az + 0.15) * 1.62)
      ];
      const { geo, curve } = createTaperedStem(pts, 0.024, 0.011, 14, 7);
      const vm = new THREE.Mesh(geo, vineMat);
      vm.castShadow = true;
      group.add(vm);

      for (let k = 0; k < 5; k++) {
        const pt = curve.getPoint(0.2 + k * 0.18);
        const side = k % 2 === 0 ? 1 : -1;
        // Upright petiole stalk
        const petH = rr(0.22, 0.38);
        const pet = new THREE.Mesh(
          createTaperedStem([pt, pt.clone().add(new THREE.Vector3(side * 0.06, petH, 0.04))], 0.012, 0.008, 4, 5).geo,
          vineMat
        );
        group.add(pet);

        const lm = new THREE.Mesh(leafGeo, leafMat);
        lm.position.set(pt.x + side * 0.06, pt.y + petH, pt.z + 0.04);
        lm.rotation.set(rr(-0.22, 0.22), az + side * 1.1, rr(-0.18, 0.18));
        lm.scale.setScalar(rr(0.85, 1.15));
        lm.castShadow = lm.receiveShadow = true;
        group.add(lm);
        windClusters.push({ group: lm, baseQuat: lm.quaternion.clone(), phase: r() * 6, amp: 0.02 });
      }
    });

    // 3 sculpted pumpkins resting on soil
    [
      { x: 0.25, z: 0.32, sc: 0.34, ry: 0.3 },
      { x: -0.52, z: 0.12, sc: 0.27, ry: 1.4 },
      { x: 0.08, z: -0.58, sc: 0.23, ry: -0.6 }
    ].forEach((p) => {
      const pg = new THREE.Group();
      pg.position.set(p.x, soilY + p.sc * 0.65, p.z);
      pg.rotation.y = p.ry;
      const body = new THREE.Mesh(pumpGeo, pumpMat);
      body.scale.setScalar(p.sc);
      body.castShadow = body.receiveShadow = true;
      pg.add(body);

      const stemPts = [
        new THREE.Vector3(0, p.sc * 0.48, 0),
        new THREE.Vector3(0.015, p.sc * 0.76, 0.008),
        new THREE.Vector3(0.055, p.sc * 0.96, 0.022),
        new THREE.Vector3(0.105, p.sc * 1.08, 0.018)
      ];
      const sCurve = new THREE.CatmullRomCurve3(stemPts);
      const sGeo = window.HP
        ? window.HP.raw(() => {
            const g = new THREE.TubeGeometry(sCurve, 18, 1.0, 20, false);
            const sp = g.attributes.position;
            const v = new THREE.Vector3();
            for (let i = 0; i <= 18; i++) {
              const t = i / 18;
              const ctr = sCurve.getPoint(t);
              const flare = p.sc * (0.088 + 0.145 * Math.pow(1 - t, 2.4));
              for (let j = 0; j <= 20; j++) {
                const idx = i * 21 + j;
                const a = (j / 20) * Math.PI * 2 + t * 0.85;
                const flute = 1.0 + 0.24 * Math.cos(a * 5);
                v.fromBufferAttribute(sp, idx).sub(ctr).multiplyScalar(flare * flute).add(ctr);
                sp.setXYZ(idx, v.x, v.y, v.z);
              }
            }
            g.computeVertexNormals();
            return g;
          })
        : createTaperedStem(stemPts, p.sc * 0.16, p.sc * 0.085, 12, 10).geo;
      pg.add(new THREE.Mesh(sGeo, pumpGreenStemMat));
      // Pair of curling helical cucurbit vine tendrils near each pumpkin crown
      for (let ti = 0; ti < 2; ti++) {
        const ta = p.ry + ti * 2.4 + 0.5;
        addHelicalTendril(pg, new THREE.Vector3(Math.cos(ta) * p.sc * 0.16, p.sc * 0.62, Math.sin(ta) * p.sc * 0.16), new THREE.Vector3(Math.cos(ta), 0.35, Math.sin(ta)), p.sc * 0.95, p.sc * 0.085, 4.2, vineMat);
      }
      group.add(pg);
    });

    return { group, windClusters, windFruits: [] };
  }

  // =========================================================================
  // 5. EGGPLANT (Solanum melongena) — Bushy Purple-Veined Foliage + Glossy Purple Eggplants
  // =========================================================================
  function buildEggplant() {
    const r = mulberry32(5005);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [];
    const windFruits = [];
    const soilY = addGardenBed(group, 1.35, 0.08);

    const stemMat = new THREE.MeshStandardMaterial({ color: 0x4d5a2e, roughness: 0.82 });
    const leafTex = makePaintedTexture(256, 256, (ctx) => {
      ctx.beginPath();
      ctx.moveTo(20, 128);
      ctx.bezierCurveTo(60, 48, 120, 62, 145, 42);
      ctx.bezierCurveTo(185, 25, 225, 65, 245, 128);
      ctx.bezierCurveTo(225, 191, 185, 231, 145, 214);
      ctx.bezierCurveTo(120, 194, 60, 208, 20, 128);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, 0, 250, 0);
      g.addColorStop(0, "#38682a");
      g.addColorStop(1, "#4e8338");
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = "#7a5b75"; // distinctive purple-tinted eggplant veins!
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(15, 128);
      ctx.lineTo(235, 128);
      ctx.stroke();
    });
    const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.82 });
    const leafGeo = makeCurvedRibbonLeafGeo(0.46, 0.34, 0.1, 0.16, 0.06);

    const eggGeo = makeLathe((t) => {
      const a = t * Math.PI;
      const rVal = Math.sin(a) * (1.05 - 0.55 * t);
      return [Math.max(0.01, rVal), -Math.cos(a) * 1.45];
    }, 20);
    const eggMat = new THREE.MeshStandardMaterial({ color: 0x2d0d3d, roughness: 0.16, metalness: 0.05 });

    const branches = [0.2, 1.45, 2.7, 3.95, 5.2];
    branches.forEach((az, bIdx) => {
      const pts = [
        new THREE.Vector3(0, soilY - 0.03, 0),
        new THREE.Vector3(Math.cos(az) * 0.14, soilY + 0.32, Math.sin(az) * 0.14),
        new THREE.Vector3(Math.cos(az) * 0.32, soilY + 0.65, Math.sin(az) * 0.32)
      ];
      const { geo, curve } = createTaperedStem(pts, 0.025, 0.011, 10, 7);
      const bm = new THREE.Mesh(geo, stemMat);
      bm.castShadow = true;
      group.add(bm);

      for (let k = 0; k < 5; k++) {
        const pt = curve.getPoint(0.28 + k * 0.17);
        const lPiv = new THREE.Group();
        lPiv.position.copy(pt);
        lPiv.rotation.set(0, az + (k - 2) * 0.8, rr(0.05, 0.35));
        const lm = new THREE.Mesh(leafGeo, leafMat);
        lm.castShadow = lm.receiveShadow = true;
        lPiv.add(lm);
        group.add(lPiv);
        windClusters.push({ group: lPiv, baseQuat: lPiv.quaternion.clone(), phase: r() * 6, amp: 0.02 });
      }

      // Glossy deep-purple eggplant hanging below branch
      const fAnchor = curve.getPoint(0.75);
      const egg = new THREE.Group();
      egg.position.set(fAnchor.x + Math.cos(az) * 0.08, fAnchor.y - 0.12, fAnchor.z + Math.sin(az) * 0.08);
      const body = new THREE.Mesh(eggGeo, eggMat);
      body.scale.setScalar(rr(0.085, 0.105));
      body.castShadow = true;
      egg.add(body);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.08, 6), calyxMat);
      cap.position.y = 0.085;
      egg.add(cap);
      egg.rotation.set(rr(-0.1, 0.1), bIdx, rr(-0.1, 0.1));
      group.add(egg);
      windFruits.push({ group: egg, baseRotX: egg.rotation.x, baseRotZ: egg.rotation.z, phase: r() * 6 });
    });

    return { group, windClusters, windFruits };
  }

  // =========================================================================
  // 6. BELL PEPPER (Capsicum annuum) — Forked Glossy Bush + 4-Lobed Red/Yellow/Orange Peppers
  // =========================================================================
  function buildBellPepper() {
    const r = mulberry32(6006);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [];
    const windFruits = [];
    const soilY = addGardenBed(group, 1.3, 0.08);

    const leafTex = makePaintedTexture(256, 128, (ctx) => {
      ctx.beginPath();
      ctx.moveTo(8, 64);
      ctx.bezierCurveTo(60, 10, 180, 16, 250, 64);
      ctx.bezierCurveTo(180, 112, 60, 118, 8, 64);
      ctx.closePath();
      ctx.fillStyle = "#337522";
      ctx.fill();
      ctx.strokeStyle = "#85bf5a";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(8, 64);
      ctx.lineTo(240, 64);
      ctx.stroke();
    });
    const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.45 });
    const leafGeo = makeCurvedRibbonLeafGeo(0.32, 0.18, 0.06, 0.10, 0.04);

    // Blocky 4-lobed bell pepper geometry
    const pepGeo = new THREE.CylinderGeometry(0.92, 0.72, 1.85, 24, 12);
    const pp = pepGeo.attributes.position;
    for (let i = 0; i < pp.count; i++) {
      const x = pp.getX(i);
      const y = pp.getY(i);
      const z = pp.getZ(i);
      const ang = Math.atan2(z, x);
      const ny = y / 0.925;
      const capCurve = Math.sqrt(Math.max(0.08, 1 - ny * ny * 0.65));
      const lobe = 1.0 + 0.16 * Math.cos(ang * 4);
      pp.setXYZ(i, x * lobe * capCurve, y, z * lobe * capCurve);
    }
    pepGeo.computeVertexNormals();
    const pepColors = [0xd61e18, 0xf2ba1d, 0xeb6714, 0xd61e18, 0xf2ba1d];

    const forks = [0, 1.25, 2.5, 3.75, 5.0];
    forks.forEach((az, idx) => {
      const pts = [
        new THREE.Vector3(0, soilY - 0.02, 0),
        new THREE.Vector3(Math.cos(az) * 0.12, soilY + 0.34, Math.sin(az) * 0.12),
        new THREE.Vector3(Math.cos(az) * 0.25, soilY + 0.68, Math.sin(az) * 0.25)
      ];
      const { geo, curve } = createTaperedStem(pts, 0.020, 0.009, 8, 6);
      group.add(new THREE.Mesh(geo, greenStemMat));

      for (let k = 0; k < 6; k++) {
        const pt = curve.getPoint(0.25 + k * 0.14);
        const lPiv = new THREE.Group();
        lPiv.position.copy(pt);
        lPiv.rotation.set(0, az + (k - 2.5) * 0.9, rr(0.1, 0.45));
        const lm = new THREE.Mesh(leafGeo, leafMat);
        lm.castShadow = lm.receiveShadow = true;
        lPiv.add(lm);
        group.add(lPiv);
        windClusters.push({ group: lPiv, baseQuat: lPiv.quaternion.clone(), phase: r() * 6, amp: 0.022 });
      }

      const fPt = curve.getPoint(0.66);
      const pGrp = new THREE.Group();
      pGrp.position.set(fPt.x + Math.cos(az) * 0.07, fPt.y - 0.07, fPt.z + Math.sin(az) * 0.07);
      const pMat = new THREE.MeshStandardMaterial({ color: pepColors[idx], roughness: 0.18, metalness: 0.04 });
      const body = new THREE.Mesh(pepGeo, pMat);
      body.scale.setScalar(0.068);
      body.castShadow = true;
      pGrp.add(body);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.045, 6), greenStemMat);
      stem.position.y = 0.075;
      pGrp.add(stem);
      group.add(pGrp);
      windFruits.push({ group: pGrp, baseRotX: 0, baseRotZ: 0, phase: r() * 6 });
    });

    return { group, windClusters, windFruits };
  }

  // =========================================================================
  // 7. CABBAGE (Brassica oleracea) — Layered Overlapping Jade Head + Crinkled Wrapper Leaves
  // =========================================================================
  function buildCabbage() {
    const r = mulberry32(7007);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const soilY = addGardenBed(group, 1.55, 0.08);

    const cabTex = makePaintedTexture(256, 256, (ctx) => {
      const g = ctx.createRadialGradient(128, 220, 10, 128, 120, 165);
      g.addColorStop(0, "#d8ebb8");
      g.addColorStop(0.35, "#78b86e");
      g.addColorStop(1, "#447e49");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = "#dfefc6";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(128, 256);
      ctx.lineTo(128, 35);
      ctx.stroke();
      ctx.lineWidth = 2.4;
      for (let y = 70; y < 220; y += 32) {
        ctx.beginPath();
        ctx.moveTo(128, y);
        ctx.quadraticCurveTo(70, y - 20, 25, y - 45);
        ctx.moveTo(128, y);
        ctx.quadraticCurveTo(186, y - 20, 231, y - 45);
        ctx.stroke();
      }
    });
    const leafMat = new THREE.MeshStandardMaterial({ map: cabTex, roughness: 0.62, side: THREE.DoubleSide });
    const heartMat = new THREE.MeshStandardMaterial({ map: cabTex, color: 0xdff5cb, roughness: 0.54 });

    // Smooth cupped cabbage leaf built from a 10x10 curved patch (no north-pole seams or jagged shards)
    function makeCuppedCabbageLeafGeo(w, h, cupDepth) {
      const geo = new THREE.PlaneGeometry(w, h, 10, 10);
      geo.translate(0, h * 0.45, 0);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const nx = x / (w * 0.5);
        const ny = y / h;
        // Round paddle taper + bowl-like cupping
        const taper = Math.sin(Math.max(0.05, Math.min(0.98, ny)) * Math.PI * 0.92);
        pos.setX(i, x * (0.45 + 0.65 * taper));
        const zCup = cupDepth * (1 - nx * nx * 0.85) * Math.sin(ny * Math.PI);
        const ruffle = 0.025 * Math.sin(nx * 9 + ny * 6) * ny;
        pos.setZ(i, zCup + ruffle);
      }
      geo.computeVertexNormals();
      return geo;
    }
    const innerLeafGeo = makeCuppedCabbageLeafGeo(0.95, 0.85, 0.24);
    const outerLeafGeo = makeCuppedCabbageLeafGeo(1.15, 1.05, 0.18);

    const heads = [
      { x: 0, z: 0, sc: 0.27 },
      { x: -0.58, z: 0.34, sc: 0.23 },
      { x: 0.56, z: -0.25, sc: 0.24 }
    ];
    heads.forEach((hd) => {
      const hg = new THREE.Group();
      hg.position.set(hd.x, soilY + hd.sc * 0.62, hd.z);

      // Tight inner heart sphere (completely closed top!)
      const core = new THREE.Mesh(new THREE.SphereGeometry(hd.sc * 0.86, 20, 16), heartMat);
      core.scale.set(1.0, 0.88, 1.0);
      core.castShadow = core.receiveShadow = true;
      hg.add(core);

      // 6 cupped inner wrapper leaves hugging the cabbage head
      for (let i = 0; i < 6; i++) {
        const sh = new THREE.Mesh(innerLeafGeo, leafMat);
        sh.scale.setScalar(hd.sc * 1.18);
        sh.position.y = -hd.sc * 0.42;
        const az = (i / 6) * Math.PI * 2 + rr(-0.15, 0.15);
        sh.rotation.order = "YXZ";
        sh.rotation.set(0.32, az, 0);
        sh.castShadow = sh.receiveShadow = true;
        hg.add(sh);
      }

      // 8 wide spreading outer rosette leaves hugging the soil
      for (let i = 0; i < 8; i++) {
        const out = new THREE.Mesh(outerLeafGeo, leafMat);
        out.scale.setScalar(hd.sc * 1.35);
        out.position.y = -hd.sc * 0.48;
        const az = (i / 8) * Math.PI * 2 + 0.35 + rr(-0.15, 0.15);
        out.rotation.order = "YXZ";
        out.rotation.set(0.92, az, 0);
        out.castShadow = out.receiveShadow = true;
        hg.add(out);
      }
      group.add(hg);
    });

    return { group, windClusters: [], windFruits: [] };
  }

  // (Strawberry moved to FRUIT_SPECIES in trees.js)

  // =========================================================================
  // 9. BROCCOLI (Brassica oleracea var. italica) — Thick Stalk + Ruffled Leaves + Floret Crown
  // =========================================================================
  function buildBroccoli() {
    const r = mulberry32(9009);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const soilY = addGardenBed(group, 1.35, 0.08);

    const stalkMat = new THREE.MeshStandardMaterial({ color: 0x76a852, roughness: 0.72 });
    const floretMat = new THREE.MeshStandardMaterial({ color: 0x245e22, roughness: 0.88 });
    const floretMatLight = new THREE.MeshStandardMaterial({ color: 0x31752b, roughness: 0.86 });

    const leafTex = makePaintedTexture(256, 256, (ctx) => {
      ctx.fillStyle = "#397343";
      ctx.beginPath();
      ctx.moveTo(15, 128);
      ctx.bezierCurveTo(60, 40, 180, 30, 245, 128);
      ctx.bezierCurveTo(180, 226, 60, 216, 15, 128);
      ctx.fill();
      ctx.strokeStyle = "#b8d69a";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(10, 128);
      ctx.lineTo(235, 128);
      ctx.stroke();
    });
    const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.72 });
    const leafGeo = makeCurvedRibbonLeafGeo(0.55, 0.34, 0.14, 0.20, 0.08);

    const heads = [
      { x: 0, z: 0, sc: 1.0 },
      { x: -0.46, z: 0.28, sc: 0.78 },
      { x: 0.44, z: -0.22, sc: 0.82 }
    ];
    const floretGeo = new THREE.IcosahedronGeometry(1, 1);

    heads.forEach((hd) => {
      const bg = new THREE.Group();
      bg.position.set(hd.x, soilY, hd.z);
      bg.scale.setScalar(hd.sc);

      // Thick fleshy green stalk
      const stalk = new THREE.Mesh(
        createTaperedStem([new THREE.Vector3(0, -0.04, 0), new THREE.Vector3(0, 0.38, 0)], 0.068, 0.055, 8, 10).geo,
        stalkMat
      );
      stalk.castShadow = true;
      bg.add(stalk);

      // Spreading blue-green paddle wrapper leaves
      for (let i = 0; i < 7; i++) {
        const lm = new THREE.Mesh(leafGeo, leafMat);
        lm.position.y = 0.08 + (i % 2) * 0.06;
        lm.rotation.set(0, (i / 7) * Math.PI * 2 + rr(-0.15, 0.15), rr(0.35, 0.65));
        lm.castShadow = lm.receiveShadow = true;
        bg.add(lm);
      }

      // Tightly packed broccoli floret dome built from bumpy clustered spheres
      for (let f = 0; f < 56; f++) {
        const ph = Math.acos(1 - (f + 0.5) / 56) * 0.62; // top hemisphere dome
        const th = f * 2.39996; // golden angle phyllotaxis!
        const rad = 0.185;
        const fx = rad * Math.sin(ph) * Math.cos(th);
        const fy = 0.36 + rad * Math.cos(ph) * 0.72;
        const fz = rad * Math.sin(ph) * Math.sin(th);
        const fl = new THREE.Mesh(floretGeo, f % 3 === 0 ? floretMatLight : floretMat);
        fl.position.set(fx, fy, fz);
        fl.scale.setScalar(rr(0.042, 0.058));
        fl.castShadow = fl.receiveShadow = true;
        bg.add(fl);
      }
      const budGeo = window.HP ? window.HP.raw(() => new THREE.SphereGeometry(0.016, 6, 5)) : new THREE.SphereGeometry(0.016, 5, 4);
      const budMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 });
      const budCnt = 260;
      const buds = new THREE.InstancedMesh(budGeo, budMat, budCnt);
      const bDum = new THREE.Object3D();
      const bCol = new THREE.Color();
      for (let bi = 0; bi < budCnt; bi++) {
        const ph = Math.acos(1 - (bi + 0.5) / budCnt) * 0.65;
        const th = bi * 2.39996 + 0.7;
        const rad = 0.222 + (r() - 0.5) * 0.018;
        bDum.position.set(rad * Math.sin(ph) * Math.cos(th), 0.365 + rad * Math.cos(ph) * 0.74, rad * Math.sin(ph) * Math.sin(th));
        const bs = 0.72 + r() * 0.55;
        bDum.scale.set(bs, bs * 0.85, bs);
        bDum.updateMatrix();
        buds.setMatrixAt(bi, bDum.matrix);
        bCol.setHex(bi % 3 === 0 ? 0x357d2e : (bi % 3 === 1 ? 0x266323 : 0x1f531d));
        buds.setColorAt(bi, bCol);
      }
      buds.instanceMatrix.needsUpdate = true;
      buds.instanceColor.needsUpdate = true;
      bg.add(buds);
      group.add(bg);
    });

    return { group, windClusters: [], windFruits: [] };
  }

  // =========================================================================
  // 10. RED ONION (Allium cepa) — Glossy Burgundy Bulbs Emerging From Soil + Hollow Green Shoots
  // =========================================================================
  function buildOnion() {
    const r = mulberry32(1010);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [];
    const soilY = addGardenBed(group, 1.35, 0.08);

    const bulbTex = makePaintedTexture(128, 128, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, "#5c1b36");
      g.addColorStop(0.5, "#7d2549");
      g.addColorStop(1, "#451328");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      for (let x = 0; x < 128; x += 6) {
        ctx.strokeStyle = "rgba(225, 165, 195, 0.25)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + (r() - 0.5) * 3, 128);
        ctx.stroke();
      }
    });
    const bulbMat = new THREE.MeshStandardMaterial({ map: bulbTex, roughness: 0.38 });
    const shootMat = new THREE.MeshStandardMaterial({ color: 0x4b8736, roughness: 0.58 });

    const bulbGeo = makeLathe((t) => {
      const a = t * Math.PI;
      const neck = t > 0.78 ? 0.22 * (1 - (t - 0.78) / 0.22) + 0.14 : Math.sin(a) * 1.08;
      return [Math.max(0.01, neck), -Math.cos(a) * 0.92];
    }, 20);

    const spots = [
      [0, 0, 1.05], [-0.30, 0.20, 0.95], [0.28, 0.22, 0.92],
      [-0.22, -0.28, 0.90], [0.25, -0.25, 0.98], [0.02, 0.36, 0.85]
    ];
    spots.forEach(([ox, oz, sc]) => {
      const og = new THREE.Group();
      og.position.set(ox, soilY + 0.04 * sc, oz);
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.scale.setScalar(0.11 * sc);
      bulb.castShadow = bulb.receiveShadow = true;
      og.add(bulb);

      // Hollow tubular upright green onion shoots fanning upward
      for (let s = 0; s < 5; s++) {
        const az = (s / 5) * Math.PI * 2 + rr(-0.2, 0.2);
        const h = rr(0.45, 0.72) * sc;
        const lean = rr(0.06, 0.18);
        const pts = [
          new THREE.Vector3(0, 0.08 * sc, 0),
          new THREE.Vector3(Math.cos(az) * lean * 0.4, h * 0.55, Math.sin(az) * lean * 0.4),
          new THREE.Vector3(Math.cos(az) * lean, h, Math.sin(az) * lean)
        ];
        const { geo } = createTaperedStem(pts, 0.014 * sc, 0.002, 10, 6);
        const sm = new THREE.Mesh(geo, shootMat);
        sm.castShadow = true;
        og.add(sm);
        windClusters.push({ group: sm, baseQuat: sm.quaternion.clone(), phase: r() * 6, amp: 0.022 });
      }
      group.add(og);
    });

    return { group, windClusters, windFruits: [] };
  }

  // =========================================================================
  // 10. CUCUMBER (Cucumis sativus) — Bamboo Trellis + Climbing Vines + Bumpy Green Cucumbers
  // =========================================================================
  function buildCucumber() {
    const r = mulberry32(1101);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [];
    const windFruits = [];
    const soilY = addGardenBed(group, 1.45, 0.08);

    // Rustic garden trellis (2 upright bamboo posts + 3 cross rails)
    [-0.48, 0.48].forEach((px) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.024, 1.48, 8), stakeMat);
      post.position.set(px, soilY + 0.72, -0.04);
      post.castShadow = true;
      group.add(post);
    });
    [0.42, 0.85, 1.28].forEach((ry) => {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 1.12, 6), stakeMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, soilY + ry, -0.04);
      bar.castShadow = true;
      group.add(bar);
    });

    // Angular 3-5 lobed cucumber leaf texture
    const leafTex = makePaintedTexture(256, 256, (ctx) => {
      ctx.save();
      ctx.translate(128, 195);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-82, -26);
      ctx.lineTo(-98, -76);
      ctx.lineTo(-42, -96);
      ctx.lineTo(0, -165);
      ctx.lineTo(42, -96);
      ctx.lineTo(98, -76);
      ctx.lineTo(82, -26);
      ctx.closePath();
      ctx.fillStyle = "#3f7d24";
      ctx.fill();
      ctx.strokeStyle = "#8bc25b";
      ctx.lineWidth = 3;
      [[-76, -68], [0, -142], [76, -68]].forEach(([vx, vy]) => {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(vx, vy);
        ctx.stroke();
      });
      ctx.restore();
    });
    const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.78 });
    const leafGeo = new THREE.PlaneGeometry(0.40, 0.40, 4, 4);
    leafGeo.translate(0, 0.16, 0);

    // Bumpy mottled dark-green cucumber skin
    const cucTex = makePaintedTexture(128, 256, (ctx) => {
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, "#1d5218");
      grad.addColorStop(0.65, "#2b6c22");
      grad.addColorStop(1, "#629c41");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 256);
      for (let i = 0; i < 160; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(18, 45, 14, 0.55)" : "rgba(155, 205, 105, 0.35)";
        ctx.beginPath();
        ctx.arc(r() * 128, r() * 256, 1.8 + r() * 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    const cucBump = makePaintedTexture(128, 256, (ctx) => {
      ctx.fillStyle = "#808080";
      ctx.fillRect(0, 0, 128, 256);
      for (let i = 0; i < 160; i++) {
        ctx.fillStyle = "#b8b8b8";
        ctx.beginPath();
        ctx.arc(r() * 128, r() * 256, 1.4 + r() * 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    const cucMat = new THREE.MeshStandardMaterial({ map: cucTex, bumpMap: cucBump, bumpScale: 0.005, roughness: 0.40 });

    // Smooth single gently curved cucumber cylinder with blunt rounded ends (no hourglass pinching!)
    function makeProfiledPodGeo(curve, segsT, segsR, radiusFn, flatX = 1.0, flatZ = 1.0) {
      const pts = curve.getPoints(segsT);
      const tans = pts.map((_, i) => {
        const d = new THREE.Vector3().subVectors(pts[Math.min(segsT, i + 1)], pts[Math.max(0, i - 1)]);
        return d.lengthSq() > 1e-10 ? d.normalize() : new THREE.Vector3(0, -1, 0);
      });
      const positions = [];
      const uvs = [];
      const indices = [];
      for (let i = 0; i <= segsT; i++) {
        const t = i / segsT;
        const rad = Math.max(0.0006, radiusFn(t));
        const c = pts[i];
        const tan = tans[i];
        // Stable frame around Z-axis (since curve bends in X-Y plane)
        const bx = new THREE.Vector3(0, 0, 1);
        const nx = new THREE.Vector3().crossVectors(bx, tan).normalize();
        for (let j = 0; j <= segsR; j++) {
          const u = j / segsR;
          const th = u * Math.PI * 2;
          const cx = Math.cos(th) * rad * flatX;
          const cz = Math.sin(th) * rad * flatZ;
          positions.push(c.x + cx * nx.x + cz * bx.x, c.y + cx * nx.y + cz * bx.y, c.z + cx * nx.z + cz * bx.z);
          uvs.push(u, t);
        }
      }
      const stride = segsR + 1;
      for (let i = 0; i < segsT; i++) {
        for (let j = 0; j < segsR; j++) {
          const a = i * stride + j;
          const b = (i + 1) * stride + j;
          const c = (i + 1) * stride + (j + 1);
          const d = i * stride + (j + 1);
          indices.push(a, b, d, b, c, d);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      g.setIndex(indices);
      g.computeVertexNormals();
      return g;
    }

    const cucCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.014, -0.08, 0),
      new THREE.Vector3(0.020, -0.17, 0),
      new THREE.Vector3(0.004, -0.25, 0)
    ]);
    const cucGeo = makeProfiledPodGeo(
      cucCurve,
      20,
      16,
      (t) => 0.028 * Math.pow(Math.sin(Math.max(0.001, Math.min(0.999, t)) * Math.PI), 0.24),
      1.0,
      1.0
    );

    // Climbing vines on left & right posts
    [-0.32, 0.28].forEach((vx) => {
      const pts = [
        new THREE.Vector3(vx, soilY - 0.03, 0.02),
        new THREE.Vector3(vx + 0.08, soilY + 0.42, 0.05),
        new THREE.Vector3(vx - 0.10, soilY + 0.88, -0.02),
        new THREE.Vector3(vx + 0.05, soilY + 1.32, 0.04)
      ];
      const { geo, curve } = createTaperedStem(pts, 0.018, 0.008, 16, 7);
      const vm = new THREE.Mesh(geo, greenStemMat);
      vm.castShadow = true;
      group.add(vm);

      for (let k = 0; k < 8; k++) {
        const pt = curve.getPoint(0.14 + k * 0.11);
        const side = k % 2 === 0 ? 1 : -1;
        const lm = new THREE.Mesh(leafGeo, leafMat);
        lm.position.copy(pt);
        lm.rotation.set(0.45 + rr(-0.2, 0.2), side * 0.9 + rr(-0.3, 0.3), rr(-0.2, 0.2));
        lm.castShadow = lm.receiveShadow = true;
        group.add(lm);
        windClusters.push({ group: lm, baseQuat: lm.quaternion.clone(), phase: r() * 6, amp: 0.022 });

        if (k % 2 === 0) {
          addHelicalTendril(group, pt, new THREE.Vector3(-side * 0.85, 0.28, 0.35), 0.24, 0.018, 4.5, greenStemMat);
        }
        if (k % 2 === 1) {
          const cg = new THREE.Group();
          cg.position.set(pt.x + side * 0.11, pt.y - 0.02, pt.z + 0.06);
          const wGeo = window.HP ? window.HP.raw(() => new THREE.SphereGeometry(0.0038, 5, 4)) : new THREE.SphereGeometry(0.0038, 4, 4);
          const wMat = new THREE.MeshStandardMaterial({ color: 0x3f7c27, roughness: 0.62 });
          const warts = new THREE.InstancedMesh(wGeo, wMat, 28);
          const wDum = new THREE.Object3D();
          for (let wi = 0; wi < 28; wi++) {
            const wt = 0.12 + (wi / 27) * 0.76;
            const wp = cucCurve.getPoint(wt);
            const wa = wi * 2.39996;
            const wr = 0.028 * Math.pow(Math.sin(wt * Math.PI), 0.24);
            wDum.position.set(wp.x + Math.cos(wa) * wr, wp.y, wp.z + Math.sin(wa) * wr);
            wDum.scale.set(1, 1.25, 1);
            wDum.updateMatrix();
            warts.setMatrixAt(wi, wDum.matrix);
          }
          warts.instanceMatrix.needsUpdate = true;
          cg.add(warts);
          const cm = new THREE.Mesh(cucGeo, cucMat);
          cm.scale.setScalar(rr(0.95, 1.15));
          cm.rotation.y = rr(-0.8, 0.8);
          cm.castShadow = true;
          cg.add(cm);
          const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.03, 5), greenStemMat);
          stem.position.y = 0.012;
          cg.add(stem);
          group.add(cg);
          windFruits.push({ group: cg, baseRotX: 0, baseRotZ: 0, phase: r() * 6 });
        }
      }
    });

    return { group, windClusters, windFruits };
  }

  // =========================================================================
  // 11. RADISH (Raphanus sativus) — Crimson-White Globe Roots Emerging From Soil + Lobed Leaves
  // =========================================================================
  function buildRadish() {
    const r = mulberry32(1202);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [];
    const soilY = addGardenBed(group, 1.30, 0.08);

    const radTex = makePaintedTexture(128, 128, (ctx) => {
      const grad = ctx.createLinearGradient(0, 0, 0, 128);
      grad.addColorStop(0.0, "#b8122b");
      grad.addColorStop(0.58, "#d91c3a");
      grad.addColorStop(0.76, "#f7e8ea");
      grad.addColorStop(1.0, "#f5efe6");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
    });
    const radMat = new THREE.MeshStandardMaterial({ map: radTex, roughness: 0.30 });
    const radGeo = makeLathe((t) => {
      const a = t * Math.PI;
      const tail = t < 0.22 ? 0.14 * (t / 0.22) : Math.sin(a) * 1.02;
      return [Math.max(0.006, tail), -Math.cos(a) * 1.08];
    }, 18);

    const leafTex = makePaintedTexture(256, 256, (ctx) => {
      ctx.strokeStyle = "#529130";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(15, 128);
      ctx.lineTo(240, 128);
      ctx.stroke();
      [[75, 22], [125, 30], [180, 40], [225, 38]].forEach(([x, w]) => {
        ctx.fillStyle = "#418026";
        ctx.beginPath();
        ctx.ellipse(x, 128, w * 0.72, w, 0, 0, Math.PI * 2);
        ctx.fill();
      });
    });
    const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.76 });
    const leafGeo = makeCurvedRibbonLeafGeo(0.36, 0.24, 0.12, 0.14, 0.05);

    const spots = [
      [0, 0, 1.05], [-0.24, 0.18, 0.94], [0.24, 0.16, 0.90],
      [-0.18, -0.24, 0.88], [0.20, -0.22, 0.96]
    ];
    spots.forEach(([rx, rz, sc], idx) => {
      const body = new THREE.Mesh(radGeo, radMat);
      body.position.set(rx, soilY + 0.045 * sc, rz);
      body.scale.setScalar(0.072 * sc);
      body.castShadow = true;
      group.add(body);

      for (let f = 0; f < 5; f++) {
        const piv = new THREE.Group();
        piv.position.set(rx, soilY + 0.095 * sc, rz);
        piv.rotation.set(0, (f / 5) * Math.PI * 2 + idx, rr(0.45, 0.85));
        const lm = new THREE.Mesh(leafGeo, leafMat);
        lm.scale.setScalar(sc);
        lm.castShadow = lm.receiveShadow = true;
        piv.add(lm);
        group.add(piv);
        windClusters.push({ group: piv, baseQuat: piv.quaternion.clone(), phase: r() * 6, amp: 0.025 });
      }
    });

    // Freshly pulled crimson-and-white-tipped radish lying in front on the dark soil!
    const pulled = new THREE.Group();
    pulled.position.set(0.18, soilY + 0.055, 0.38);
    pulled.rotation.set(1.52, 0.5, -0.6);
    const pb = new THREE.Mesh(radGeo, radMat);
    pb.scale.setScalar(0.078);
    pb.castShadow = true;
    pulled.add(pb);
    for (let f = 0; f < 4; f++) {
      const lm = new THREE.Mesh(leafGeo, leafMat);
      lm.position.y = 0.065;
      lm.rotation.set(0, (f / 4) * Math.PI * 2, 1.15);
      lm.scale.setScalar(0.75);
      pulled.add(lm);
    }
    group.add(pulled);

    return { group, windClusters, windFruits: [] };
  }

  // =========================================================================
  // 12. GREEN PEA (Pisum sativum) — Branching Trellised Vines + Paired Leaflets + Curved Pea Pods
  // =========================================================================
  function buildPea() {
    const r = mulberry32(1303);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [];
    const windFruits = [];
    const soilY = addGardenBed(group, 1.35, 0.08);

    // Rustic pea sticks (3 angled twiggy garden stakes)
    [[-0.25, 0.18], [0.25, 0.15], [0, -0.22]].forEach(([sx, sz]) => {
      const pts = [
        new THREE.Vector3(sx, soilY - 0.02, sz),
        new THREE.Vector3(sx * 0.5, soilY + 0.65, sz * 0.5),
        new THREE.Vector3(sx * 0.15, soilY + 1.25, sz * 0.15)
      ];
      const sm = new THREE.Mesh(createTaperedStem(pts, 0.015, 0.006, 8, 6).geo, stakeMat);
      sm.castShadow = true;
      group.add(sm);
    });

    // Paired rounded pea leaflets + delicate curling tendrils
    const leafTex = makePaintedTexture(256, 256, (ctx) => {
      ctx.strokeStyle = "#6aa842";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(15, 128);
      ctx.lineTo(225, 128);
      ctx.stroke();
      [75, 145].forEach((x) => {
        [-1, 1].forEach((side) => {
          ctx.fillStyle = side > 0 ? "#4f9430" : "#5ea83a";
          ctx.beginPath();
          ctx.ellipse(x, 128 + side * 34, 24, 34, side * 0.25, 0, Math.PI * 2);
          ctx.fill();
        });
      });
      // Curling tendril tip
      ctx.strokeStyle = "#76b848";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(230, 118, 12, 0, Math.PI * 1.6);
      ctx.stroke();
    });
    const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.68 });
    const leafGeo = makeCurvedRibbonLeafGeo(0.36, 0.30, 0.06, 0.12, 0.04);

    // Slender crescent-curved flat green pea pod with sharp tapered start & pointed curved tip
    const podCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.012, -0.042, 0),
      new THREE.Vector3(0.026, -0.095, 0),
      new THREE.Vector3(0.015, -0.148, 0),
      new THREE.Vector3(-0.008, -0.185, 0)
    ]);
    const podPts = podCurve.getPoints(22);
    const podTans = podPts.map((_, i) => {
      const d = new THREE.Vector3().subVectors(podPts[Math.min(22, i + 1)], podPts[Math.max(0, i - 1)]);
      return d.lengthSq() > 1e-10 ? d.normalize() : new THREE.Vector3(0, -1, 0);
    });
    const pPositions = [];
    const pUvs = [];
    const pIndices = [];
    const segsR = 12;
    for (let i = 0; i <= 22; i++) {
      const t = i / 22;
      const env = Math.pow(Math.sin(Math.max(0.001, Math.min(0.999, t)) * Math.PI), 0.62);
      const peaBump = 1 + 0.13 * Math.sin(t * Math.PI * 5.0);
      const rad = Math.max(0.0005, 0.0145 * env * peaBump);
      const c = podPts[i];
      const bx = new THREE.Vector3(0, 0, 1);
      const nx = new THREE.Vector3().crossVectors(bx, podTans[i]).normalize();
      for (let j = 0; j <= segsR; j++) {
        const u = j / segsR;
        const th = u * Math.PI * 2;
        const cx = Math.cos(th) * rad * 1.12; // wider along curve plane (classic flat pea pod profile)
        const cz = Math.sin(th) * rad * 0.45; // thin laterally!
        pPositions.push(c.x + cx * nx.x + cz * bx.x, c.y + cx * nx.y + cz * bx.y, c.z + cx * nx.z + cz * bx.z);
        pUvs.push(u, t);
      }
    }
    for (let i = 0; i < 22; i++) {
      for (let j = 0; j < segsR; j++) {
        const a = i * (segsR + 1) + j;
        const b = (i + 1) * (segsR + 1) + j;
        const c = (i + 1) * (segsR + 1) + (j + 1);
        const d = i * (segsR + 1) + (j + 1);
        pIndices.push(a, b, d, b, c, d);
      }
    }
    const podGeo = new THREE.BufferGeometry();
    podGeo.setAttribute("position", new THREE.Float32BufferAttribute(pPositions, 3));
    podGeo.setAttribute("uv", new THREE.Float32BufferAttribute(pUvs, 2));
    podGeo.setIndex(pIndices);
    podGeo.computeVertexNormals();
    const podMat = new THREE.MeshStandardMaterial({ color: 0x5ca834, roughness: 0.42 });
    const blossomMat = new THREE.MeshStandardMaterial({ color: 0xfffef8, roughness: 0.6, side: THREE.DoubleSide });

    [0, 2.1, 4.2].forEach((az) => {
      const pts = [
        new THREE.Vector3(Math.cos(az) * 0.22, soilY - 0.02, Math.sin(az) * 0.22),
        new THREE.Vector3(Math.cos(az + 0.4) * 0.16, soilY + 0.45, Math.sin(az + 0.4) * 0.16),
        new THREE.Vector3(Math.cos(az + 0.8) * 0.10, soilY + 0.92, Math.sin(az + 0.8) * 0.10),
        new THREE.Vector3(Math.cos(az + 1.1) * 0.06, soilY + 1.20, Math.sin(az + 1.1) * 0.06)
      ];
      const { geo, curve } = createTaperedStem(pts, 0.011, 0.005, 14, 6);
      group.add(new THREE.Mesh(geo, greenStemMat));

      for (let k = 0; k < 7; k++) {
        const pt = curve.getPoint(0.18 + k * 0.12);
        const lPiv = new THREE.Group();
        lPiv.position.copy(pt);
        lPiv.rotation.set(0, az + k * 1.4, rr(-0.15, 0.25));
        const lm = new THREE.Mesh(leafGeo, leafMat);
        lm.castShadow = lm.receiveShadow = true;
        lPiv.add(lm);
        group.add(lPiv);
        windClusters.push({ group: lPiv, baseQuat: lPiv.quaternion.clone(), phase: r() * 6, amp: 0.022 });

        // Hanging paired green pea pods
        if (k % 2 === 1) {
          const pg = new THREE.Group();
          pg.position.set(pt.x + Math.cos(az + k) * 0.06, pt.y - 0.01, pt.z + Math.sin(az + k) * 0.06);
          pg.rotation.y = az + k;
          [-0.018, 0.018].forEach((ox, pIdx) => {
            const pod = new THREE.Mesh(podGeo, podMat);
            pod.position.x = ox;
            pod.rotation.z = pIdx === 0 ? -0.14 : 0.14;
            pod.castShadow = true;
            pg.add(pod);
          });
          group.add(pg);
          windFruits.push({ group: pg, baseRotX: 0, baseRotZ: 0, phase: r() * 6 });
        }
        // Dainty white pea blossom near top
        if (k === 5) {
          const fl = new THREE.Mesh(new THREE.CircleGeometry(0.024, 7), blossomMat);
          fl.position.set(pt.x + 0.04, pt.y + 0.02, pt.z + 0.04);
          group.add(fl);
        }
      }
    });

    return { group, windClusters, windFruits };
  }

  window.VEGGIE_SPECIES = {
    tomato: {
      name: "Tomato",
      latin: "Solanum lycopersicum",
      color: "#de2418",
      camera: { theta: 0.25, phi: 1.38, radius: 3.6, target: [0.15, 0.78, 0] },
      build: buildTomato
    },
    carrot: {
      name: "Carrot",
      latin: "Daucus carota",
      color: "#f07218",
      camera: { theta: 0.35, phi: 1.24, radius: 2.5, target: [0.12, 0.36, 0] },
      build: buildCarrot
    },
    corn: {
      name: "Corn",
      latin: "Zea mays",
      color: "#f2c12c",
      camera: { theta: 0.28, phi: 1.40, radius: 5.4, target: [0.2, 1.28, 0] },
      build: buildCorn
    },
    pumpkin: {
      name: "Pumpkin",
      latin: "Cucurbita pepo",
      color: "#e66512",
      camera: { theta: 0.40, phi: 1.20, radius: 3.7, target: [0.15, 0.32, 0] },
      build: buildPumpkin
    },
    eggplant: {
      name: "Eggplant",
      latin: "Solanum melongena",
      color: "#6b2680",
      camera: { theta: 0.30, phi: 1.32, radius: 2.7, target: [0.1, 0.52, 0] },
      build: buildEggplant
    },
    pepper: {
      name: "Bell Pepper",
      latin: "Capsicum annuum",
      color: "#e63b22",
      camera: { theta: 0.25, phi: 1.34, radius: 2.6, target: [0.1, 0.52, 0] },
      build: buildBellPepper
    },
    cabbage: {
      name: "Cabbage",
      latin: "Brassica oleracea",
      color: "#78b86e",
      camera: { theta: 0.35, phi: 1.15, radius: 2.7, target: [0.1, 0.26, 0] },
      build: buildCabbage
    },
    broccoli: {
      name: "Broccoli",
      latin: "Brassica oleracea var. italica",
      color: "#2e7029",
      camera: { theta: 0.35, phi: 1.22, radius: 2.6, target: [0.1, 0.34, 0] },
      build: buildBroccoli
    },
    onion: {
      name: "Red Onion",
      latin: "Allium cepa",
      color: "#8f2c55",
      camera: { theta: 0.35, phi: 1.26, radius: 2.5, target: [0.1, 0.38, 0] },
      build: buildOnion
    },
    cucumber: {
      name: "Cucumber",
      latin: "Cucumis sativus",
      color: "#3b8a29",
      camera: { theta: 0.28, phi: 1.36, radius: 3.5, target: [0.15, 0.78, 0] },
      build: buildCucumber
    },
    radish: {
      name: "Radish",
      latin: "Raphanus sativus",
      color: "#d91c3a",
      camera: { theta: 0.35, phi: 1.20, radius: 2.35, target: [0.1, 0.30, 0] },
      build: buildRadish
    },
    pea: {
      name: "Green Pea",
      latin: "Pisum sativum",
      color: "#56a331",
      camera: { theta: 0.28, phi: 1.34, radius: 3.1, target: [0.12, 0.65, 0] },
      build: buildPea
    }
  };
})();

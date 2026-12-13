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

  function safeQuatFromUnitVectors(from, to) {
    const q = new THREE.Quaternion();
    const d = from.dot(to);
    if (d < -0.9999) {
      const axis = Math.abs(from.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      axis.cross(from).normalize();
      q.setFromAxisAngle(axis, Math.PI);
    } else {
      q.setFromUnitVectors(from, to);
    }
    return q;
  }

  function makePaintedTex(w, h, drawFn, repX = 1, repY = 1, isColor = true) {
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

  function makeRawLathe(profileFn, radialSegs = 22, steps = 16) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const [r, y] = profileFn(t);
      pts.push(new THREE.Vector2(Math.max(0.001, r), y));
    }
    return raw(() => new THREE.LatheGeometry(pts, radialSegs));
  }

  function createTaperedStem(points, rStart, rEnd, tubularSegs = 12, radialSegs = 7, opts = {}) {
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
      const q = safeQuatFromUnitVectors(tangents[i - 1], tangents[i]);
      n = n.clone().applyQuaternion(q).normalize();
      b = new THREE.Vector3().crossVectors(tangents[i], n).normalize();
      normals.push(n);
      binormals.push(b);
    }

    const ribs = opts.ribs || 0;
    const ribAmp = opts.ribAmp || 0;
    const positions = [], uvs = [], indices = [];
    for (let i = 0; i <= tubularSegs; i++) {
      const t = i / tubularSegs;
      const baseR = opts.radiusFn ? opts.radiusFn(t) : THREE.MathUtils.lerp(rStart, rEnd, t);
      const center = sampled[i], nr = normals[i], bn = binormals[i];
      for (let j = 0; j <= radialSegs; j++) {
        const u = j / radialSegs;
        const th = u * Math.PI * 2;
        const mod = ribs > 0 ? (1 + ribAmp * Math.cos(th * ribs)) : 1;
        const rr = Math.max(0.0008, baseR * mod);
        const cs = Math.cos(th), sn = Math.sin(th);
        positions.push(
          center.x + rr * (cs * nr.x + sn * bn.x),
          center.y + rr * (cs * nr.y + sn * bn.y),
          center.z + rr * (cs * nr.z + sn * bn.z)
        );
        uvs.push(u, t * (opts.uvV || 2));
      }
    }
    const stride = radialSegs + 1;
    for (let i = 0; i < tubularSegs; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = i * stride + j;
        const bI = (i + 1) * stride + j;
        indices.push(a, a + 1, bI, bI, a + 1, bI + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    setGeoIndex(geo, indices);
    geo.computeVertexNormals();
    return { geo, curve };
  }

  function makeCurvedRibbonLeafGeo(len, wid, arch = 0.25, droop = 0.45, cup = 0.14, segL = 20, segW = 6) {
    const geo = raw(() => new THREE.PlaneGeometry(len, wid, segL, segW));
    geo.translate(len * 0.5, 0, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const t = Math.max(0, Math.min(1, x / Math.max(1e-4, len)));
      const sAbs = Math.abs(y) / Math.max(0.008, wid * 0.5);
      const taper = Math.sin(Math.pow(t, 0.42) * Math.PI * 0.96) * 0.88 + 0.12 * (1 - t);
      const z = y * taper;
      const archY = Math.sin(t * Math.PI * 0.82) * arch - Math.pow(t, 2.0) * droop;
      const cupY = Math.abs(z) * cup - sAbs * sAbs * wid * 0.032;
      const ripple = Math.sin(t * Math.PI * 6.0 + Math.sign(y) * 0.6) * 0.009 * sAbs * Math.sin(t * Math.PI);
      pos.setXYZ(i, x, archY + cupY + ripple, z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  function makeOvalLeafGeo(len, wid, arch = 0.06, droop = 0.09, cup = 0.22, crinkle = 0.008, segL = 9, segW = 5) {
    const geo = raw(() => new THREE.PlaneGeometry(len, wid, segL, segW));
    geo.translate(len * 0.5, 0, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      const t = THREE.MathUtils.clamp(x / Math.max(1e-4, len), 0, 1);
      const s = y / Math.max(1e-4, wid * 0.5);
      const sAbs = Math.abs(s);
      const env = Math.sin(Math.pow(t, 0.65) * Math.PI);
      const z = y * env;
      const archY = Math.sin(t * Math.PI * 0.84) * arch - Math.pow(t, 2.0) * droop;
      const cupY = sAbs * sAbs * wid * cup * env;
      const wave = crinkle * Math.sin(t * Math.PI * 5.0 + s * 4.2) * Math.cos(t * Math.PI * 3.0 - s * 3.1) * env;
      pos.setXYZ(i, x, archY + cupY + wave, z);
    }
    geo.computeVertexNormals();
    return geo;
  }

  function addHelicalTendril(parent, start, dir, len, radius, turns, mat) {
    const d = dir.clone();
    if (d.lengthSq() < 1e-8) d.set(1, 0, 0);
    else d.normalize();
    const up = Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const u = new THREE.Vector3().crossVectors(d, up).normalize();
    const v = new THREE.Vector3().crossVectors(d, u).normalize();
    const pts = [];
    const steps = Math.max(16, Math.round(turns * 8));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = t * turns * Math.PI * 2;
      const rr = radius * Math.pow(Math.max(0, t), 0.55) * (1 - 0.30 * t * t);
      pts.push(
        start.clone()
          .addScaledVector(d, t * len)
          .addScaledVector(u, Math.cos(a) * rr)
          .addScaledVector(v, Math.sin(a) * rr)
      );
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = raw(() => new THREE.TubeGeometry(curve, steps, 0.0038, 5, false));
    const mesh = new THREE.Mesh(geo, mat);
    parent.add(mesh);
    return mesh;
  }

  // Rich furrowed dark tilled garden soil mound seated at y = 0.14, mound dome 0.54
  let soilMatCache = null;
  let vegClodGeo = null;
  function addGardenBed(group, radius = 1.55, moundHeight = 0.08, seed = 411, clodCount = 120) {
    if (!soilMatCache) {
      const r = mulberry32(997);
      const tex = makePaintedTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = "#3a291c";
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 3200; i++) {
          ctx.fillStyle = r() < 0.5 ? "rgba(30,19,11,0.56)" : "rgba(88,65,45,0.45)";
          ctx.beginPath();
          ctx.arc(r() * w, r() * h, 1 + r() * 3.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }, 4, 4);
      soilMatCache = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.96, metalness: 0.0 });
    }
    const geo = raw(() => new THREE.CylinderGeometry(radius * 0.92, radius, moundHeight, 56, 2));
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y > 0) {
        const x = pos.getX(i), z = pos.getZ(i);
        const rNorm = Math.min(1, Math.hypot(x, z) / radius);
        const furrow = Math.sin(x * 11.5) * 0.0075 * (1 - rNorm * rNorm);
        const undul = Math.sin(x * 5.2 + z * 4.4) * 0.006 * (1 - rNorm);
        pos.setY(i, y + (1 - rNorm * rNorm) * moundHeight * 0.54 + furrow + undul);
      }
    }
    geo.computeVertexNormals();
    const bed = new THREE.Mesh(geo, soilMatCache);
    bed.position.y = 0.14;
    bed.receiveShadow = true;
    group.add(bed);

    if (!vegClodGeo) {
      vegClodGeo = window.HP
        ? window.HP.createDisplacedRock(0.025, 2, 307, 0.08, 0.14)
        : raw(() => new THREE.DodecahedronGeometry(0.025, 1));
    }
    const instScale = window.HP ? Math.min(1.18, Math.max(0.7, window.HP.preset().instScale)) : 1.0;
    const cnt = Math.round(clodCount * instScale);
    const br = mulberry32(seed);
    const inst = new THREE.InstancedMesh(vegClodGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }), cnt);
    inst.receiveShadow = true;
    const dum = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < cnt; i++) {
      const isRim = i < 34;
      const a = isRim ? (i / 34) * Math.PI * 2 + (br() - 0.5) * 0.14 : br() * Math.PI * 2;
      const rad = isRim ? radius * (0.87 + br() * 0.08) : Math.sqrt(br()) * radius * 0.85;
      const rNorm = Math.min(1, rad / radius);
      const sy = 0.14 + moundHeight * 0.5 + (1 - rNorm * rNorm) * moundHeight * 0.54;
      dum.position.set(Math.cos(a) * rad, sy + (isRim ? 0.005 : 0.003), Math.sin(a) * rad);
      dum.rotation.set(br() * 3.1, br() * 6.28, br() * 3.1);
      const sz = isRim ? (0.95 + br() * 0.88) : (0.55 + br() * 1.12);
      dum.scale.set(sz, sz * (0.42 + br() * 0.34), sz * (0.74 + br() * 0.44));
      dum.updateMatrix();
      inst.setMatrixAt(i, dum.matrix);
      const pebble = (isRim && i % 2 === 0) || (i % 8 === 0);
      col.setHex(pebble ? (i % 4 === 0 ? 0x8f8a80 : 0x767168) : (i % 3 === 0 ? 0x432f1e : (i % 3 === 1 ? 0x563d28 : 0x644830)));
      inst.setColorAt(i, col);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.instanceColor.needsUpdate = true;
    group.add(inst);

    const surfaceY = (x, z) => {
      const rNorm = Math.min(1, Math.hypot(x, z) / radius);
      return 0.14 + moundHeight * 0.5 + (1 - rNorm * rNorm) * moundHeight * 0.54;
    };
    return { soilY: 0.14 + moundHeight * 0.8, surfaceY };
  }

  function makePalmateLeafMat(c1, c2, veinCol, lobes = 5, marble = false) {
    const tex = makePaintedTex(256, 256, (ctx) => {
      const cx = 128, cy = 174;
      const gr = ctx.createRadialGradient(cx, cy - 30, 12, cx, cy - 36, 128);
      gr.addColorStop(0, c1);
      gr.addColorStop(1, c2);
      ctx.fillStyle = gr;
      ctx.beginPath();
      const totalPts = 96;
      for (let i = 0; i <= totalPts; i++) {
        const a = (i / totalPts) * Math.PI * 2;
        const rel = a - (-Math.PI * 0.5);
        const notch = Math.exp(-Math.pow(Math.atan2(Math.sin(rel - Math.PI), Math.cos(rel - Math.PI)) * 2.1, 2));
        const lobeWave = 0.72 + 0.32 * Math.pow(Math.abs(Math.cos(rel * lobes * 0.5)), 0.7);
        const serrate = 1 + 0.045 * Math.sin(rel * lobes * 11);
        const rad = Math.max(14, (108 * lobeWave * serrate) * (1 - 0.72 * notch));
        const px = cx + Math.cos(a) * rad;
        const py = cy - 38 + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(18,40,14,0.42)";
      ctx.lineWidth = 2;
      ctx.stroke();

      for (let l = 0; l < lobes; l++) {
        const la = -Math.PI * 0.5 + (l - (lobes - 1) * 0.5) * (Math.PI * 1.25 / Math.max(1, lobes - 1));
        const ex = cx + Math.cos(la) * 96;
        const ey = cy - 38 + Math.sin(la) * 96;
        if (marble) {
          ctx.strokeStyle = "rgba(206, 224, 210, 0.42)";
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.moveTo(cx, cy - 18);
          ctx.lineTo(ex * 0.85 + cx * 0.15, ey * 0.85 + (cy - 38) * 0.15);
          ctx.stroke();
        }
        ctx.strokeStyle = veinCol;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 18);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }
    });
    return new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.44, side: THREE.DoubleSide, roughness: 0.58 });
  }

  const stemGreenMat = new THREE.MeshStandardMaterial({ color: 0x4b7f2b, roughness: 0.72 });
  const darkStemGreenMat = new THREE.MeshStandardMaterial({ color: 0x386620, roughness: 0.76 });

  // =========================================================================
  // 1. POTATO (Solanum tuberosum)
  // =========================================================================
  function buildPotato() {
    const r = mulberry32(3101);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const { surfaceY } = addGardenBed(group, 1.48, 0.09, 3101, 130);

    // Subtle dug harvest ridge behind tubers
    const moundGeo = raw(() => new THREE.SphereGeometry(0.68, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5));
    moundGeo.scale(1.28, 0.24, 0.96);
    const mound = new THREE.Mesh(moundGeo, soilMatCache);
    mound.position.set(0, 0.18, -0.14);
    mound.receiveShadow = true;
    group.add(mound);

    const leafGeo = makeOvalLeafGeo(0.115, 0.068, 0.016, 0.032, 0.20, 0.007, 7, 4);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, side: THREE.DoubleSide });
    const leafMats = [];
    const flowerSpots = [];

    const stemCount = 14;
    for (let i = 0; i < stemCount; i++) {
      const a = (i / stemCount) * Math.PI * 2 + rr(-0.2, 0.2);
      const bx = Math.cos(a) * rr(0.08, 0.48);
      const bz = -0.18 + Math.sin(a) * rr(0.08, 0.38);
      const by = surfaceY(bx, bz) + 0.02;
      const h = rr(0.52, 0.82);
      const reach = rr(0.28, 0.56);
      const sGrp = new THREE.Group();
      sGrp.position.set(bx, by, bz);
      const pts = [
        new THREE.Vector3(0, -0.02, 0),
        new THREE.Vector3(Math.cos(a) * reach * 0.42, h * 0.52, Math.sin(a) * reach * 0.42),
        new THREE.Vector3(Math.cos(a) * reach, h, Math.sin(a) * reach)
      ];
      const { geo, curve } = createTaperedStem(pts, 0.017, 0.006, 10, 6);
      const sm = new THREE.Mesh(geo, stemGreenMat);
      sm.castShadow = true;
      sGrp.add(sm);
      group.add(sGrp);
      windClusters.push({ group: sGrp, baseQuat: sGrp.quaternion.clone(), phase: r() * 6.28, amp: 0.022 });

      for (let n = 0; n < 4; n++) {
        const nt = 0.28 + n * 0.22;
        const np = curve.getPoint(nt).add(new THREE.Vector3(bx, by, bz));
        const raz = a + (n % 2 === 0 ? 0.65 : -0.65) + rr(-0.25, 0.25);
        for (let pair = 0; pair < 3; pair++) {
          const dist = 0.05 + pair * 0.075;
          const cx = np.x + Math.cos(raz) * dist;
          const cy = np.y + 0.03 - pair * 0.025;
          const cz = np.z + Math.sin(raz) * dist;
          for (const sd of [-1, 1]) {
            leafMats.push({ pos: [cx, cy, cz], rot: [sd * 0.22, -raz + sd * 1.15, -0.24], sc: rr(0.8, 1.18) });
          }
        }
        leafMats.push({ pos: [np.x + Math.cos(raz) * 0.25, np.y - 0.03, np.z + Math.sin(raz) * 0.25], rot: [0.1, -raz, -0.35], sc: 1.05 });
      }
      if (i % 2 === 0) flowerSpots.push(curve.getPoint(0.98).add(new THREE.Vector3(bx, by + 0.05, bz)));
    }

    const lInst = new THREE.InstancedMesh(leafGeo, leafMat, leafMats.length);
    lInst.castShadow = lInst.receiveShadow = true;
    const dum = new THREE.Object3D(), col = new THREE.Color();
    leafMats.forEach((lm, i) => {
      dum.position.set(lm.pos[0], lm.pos[1], lm.pos[2]);
      dum.rotation.set(lm.rot[0], lm.rot[1], lm.rot[2]);
      dum.scale.setScalar(lm.sc);
      dum.updateMatrix();
      lInst.setMatrixAt(i, dum.matrix);
      col.setHex(i % 3 === 0 ? 0x2f6823 : (i % 3 === 1 ? 0x417e2c : 0x529236));
      lInst.setColorAt(i, col);
    });
    lInst.instanceMatrix.needsUpdate = true;
    lInst.instanceColor.needsUpdate = true;
    group.add(lInst);

    // Delicate small 5-petal white potato blossoms with yellow anther cones
    const petGeo = raw(() => {
      const g = new THREE.CircleGeometry(0.028, 6);
      g.scale(0.92, 1.35, 1);
      g.translate(0, 0.022, 0);
      return g;
    });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xfdfcf7, roughness: 0.48, side: THREE.DoubleSide });
    const antherMat = new THREE.MeshStandardMaterial({ color: 0xf2c22e, roughness: 0.58 });
    const antherGeo = raw(() => new THREE.ConeGeometry(0.009, 0.026, 6));
    flowerSpots.forEach((fp) => {
      const fg = new THREE.Group();
      fg.position.copy(fp);
      fg.rotation.set(rr(-0.4, 0.4), r() * 6.28, rr(-0.4, 0.4));
      for (let p = 0; p < 5; p++) {
        const pm = new THREE.Mesh(petGeo, whiteMat);
        pm.rotation.set(-Math.PI * 0.42, (p / 5) * Math.PI * 2, 0);
        fg.add(pm);
      }
      const an = new THREE.Mesh(antherGeo, antherMat);
      an.position.y = 0.012;
      fg.add(an);
      group.add(fg);
    });

    // Cluster of 10 smooth bumpy oval golden-russet potatoes exposed along the front rim!
    const potTex = makePaintedTex(256, 256, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#cf9f5d");
      g.addColorStop(0.55, "#ba8847");
      g.addColorStop(1, "#9a6c34");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 650; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(110,72,32,0.28)" : "rgba(232,196,138,0.22)";
        ctx.fillRect(r() * w, r() * h, 2, 2);
      }
      // Subtle recessed potato eyes
      for (let e = 0; e < 18; e++) {
        const ex = 20 + r() * (w - 40), ey = 20 + r() * (h - 40);
        ctx.fillStyle = "rgba(86,52,22,0.72)";
        ctx.beginPath();
        ctx.ellipse(ex, ey, 4.5, 2.2, r() * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    const potMat = new THREE.MeshStandardMaterial({ map: potTex, roughness: 0.78 });
    const tuberSpots = [
      [-0.56, 0.56, 0.135, 0.3], [-0.28, 0.68, 0.155, -0.4], [0.04, 0.74, 0.148, 0.6],
      [0.36, 0.65, 0.16, -0.25], [0.64, 0.48, 0.132, 0.85], [-0.14, 0.50, 0.142, 1.1],
      [0.24, 0.48, 0.138, 0.2], [0.54, 0.24, 0.128, -0.7], [-0.68, 0.30, 0.135, 0.5],
      [0.08, 0.90, 0.118, -0.8]
    ];
    tuberSpots.forEach(([tx, tz, sz, ry], idx) => {
      const tg = raw(() => new THREE.SphereGeometry(1, 22, 16));
      const p = tg.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const lump = 1 + 0.08 * Math.sin(x * 3.4 + idx) * Math.cos(z * 3.1 - idx) + 0.045 * Math.sin(y * 5.2 + x * 4.0);
        p.setXYZ(i, x * sz * 1.34 * lump, y * sz * 0.74 * lump, z * sz * 0.92 * lump);
      }
      tg.computeVertexNormals();
      const tm = new THREE.Mesh(tg, potMat);
      tm.position.set(tx, surfaceY(tx, tz) + sz * 0.46, tz);
      tm.rotation.set(rr(-0.18, 0.18), ry, rr(-0.18, 0.18));
      tm.castShadow = tm.receiveShadow = true;
      group.add(tm);
    });

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 2. SWEET POTATO (Ipomoea batatas)
  // =========================================================================
  function buildSweetPotato() {
    const r = mulberry32(3102);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const { surfaceY } = addGardenBed(group, 1.62, 0.09, 3102, 130);

    const vineMat = new THREE.MeshStandardMaterial({ color: 0x6f3952, roughness: 0.72 });
    const heartTex = makePaintedTex(192, 192, (ctx) => {
      const g = ctx.createLinearGradient(0, 16, 0, 180);
      g.addColorStop(0, "#2f6f23");
      g.addColorStop(0.75, "#4fa132");
      g.addColorStop(1, "#6bc03f");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(96, 52);
      ctx.bezierCurveTo(32, -8, -4, 72, 96, 182);
      ctx.bezierCurveTo(196, 72, 160, -8, 96, 52);
      ctx.fill();
      ctx.strokeStyle = "#8a4a62";
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(96, 48);
      ctx.lineTo(96, 168);
      ctx.moveTo(96, 72);
      ctx.quadraticCurveTo(64, 72, 36, 58);
      ctx.moveTo(96, 72);
      ctx.quadraticCurveTo(128, 72, 156, 58);
      ctx.moveTo(96, 108);
      ctx.lineTo(54, 102);
      ctx.moveTo(96, 108);
      ctx.lineTo(138, 102);
      ctx.stroke();
    });
    const leafGeo = raw(() => {
      const g = new THREE.PlaneGeometry(0.20, 0.20, 6, 6);
      g.rotateX(-Math.PI * 0.5);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i);
        p.setY(i, 0.025 * (x * x * 45) - z * z * 18 * 0.02);
      }
      g.computeVertexNormals();
      return g;
    });
    const leafMat = new THREE.MeshStandardMaterial({ map: heartTex, alphaTest: 0.44, side: THREE.DoubleSide, roughness: 0.48, color: 0xffffff });
    const leafEntries = [];

    for (let v = 0; v < 9; v++) {
      const az = (v / 9) * Math.PI * 2 + rr(-0.2, 0.2);
      const pts = [];
      const len = rr(1.08, 1.46);
      for (let k = 0; k <= 5; k++) {
        const t = k / 5;
        const rad = t * len;
        const wiggle = Math.sin(t * Math.PI * 2.4 + v) * 0.16 * t;
        const px = Math.cos(az) * rad - Math.sin(az) * wiggle;
        const pz = -0.10 + Math.sin(az) * rad + Math.cos(az) * wiggle;
        const py = surfaceY(px, pz) + 0.04 + Math.sin((1 - t) * Math.PI * 0.7) * 0.22;
        pts.push(new THREE.Vector3(px, py, pz));
      }
      const { geo, curve } = createTaperedStem(pts, 0.016, 0.005, 16, 6);
      const vm = new THREE.Mesh(geo, vineMat);
      vm.castShadow = true;
      group.add(vm);
      for (let l = 0; l < 11; l++) {
        const lt = 0.08 + (l / 10) * 0.90;
        const lp = curve.getPoint(lt);
        const side = l % 2 === 0 ? 1 : -1;
        leafEntries.push({
          pos: lp.clone().add(new THREE.Vector3(Math.cos(az + side * 1.4) * 0.09, rr(0.03, 0.11), Math.sin(az + side * 1.4) * 0.09)),
          rot: [rr(-0.35, 0.35), -az + side * rr(0.7, 1.5), rr(-0.35, 0.35)],
          sc: THREE.MathUtils.lerp(1.18, 0.62, lt) * rr(0.85, 1.15),
          young: lt > 0.78
        });
      }
    }

    const lInst = new THREE.InstancedMesh(leafGeo, leafMat, leafEntries.length);
    lInst.castShadow = lInst.receiveShadow = true;
    const dum = new THREE.Object3D(), col = new THREE.Color();
    leafEntries.forEach((le, i) => {
      dum.position.copy(le.pos);
      dum.rotation.set(le.rot[0], le.rot[1], le.rot[2]);
      dum.scale.setScalar(le.sc);
      dum.updateMatrix();
      lInst.setMatrixAt(i, dum.matrix);
      col.setHex(le.young ? 0xc2929c : 0xffffff);
      lInst.setColorAt(i, col);
    });
    lInst.instanceMatrix.needsUpdate = true;
    lInst.instanceColor.needsUpdate = true;
    group.add(lInst);

    // 7 elongated tapered terracotta-copper-magenta sweet potato tubers half-unearthed proud in front!
    const spTex = makePaintedTex(256, 128, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#9c383f");
      g.addColorStop(0.45, "#be4d3c");
      g.addColorStop(0.8, "#cc6544");
      g.addColorStop(1, "#8f323b");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 420; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(74,24,26,0.22)" : "rgba(238,148,112,0.18)";
        ctx.fillRect(r() * w, r() * h, 10 + r() * 20, 1.6);
      }
    });
    const spMat = new THREE.MeshStandardMaterial({ map: spTex, roughness: 0.66 });
    const tubers = [
      [-0.58, 0.62, 0.42, 0.52], [-0.22, 0.76, 0.48, 0.14], [0.18, 0.80, 0.46, -0.32],
      [0.56, 0.62, 0.44, -0.76], [-0.04, 0.56, 0.42, 0.88], [0.36, 0.46, 0.38, -0.18],
      [-0.44, 0.36, 0.39, 1.24]
    ];
    tubers.forEach(([tx, tz, len, ang], idx) => {
      const bend = (idx % 2 === 0 ? 1 : -1) * 0.045;
      const pts = [
        new THREE.Vector3(-len * 0.5, -0.015, 0),
        new THREE.Vector3(-len * 0.18, 0.022, bend),
        new THREE.Vector3(len * 0.18, 0.020, bend * 0.7),
        new THREE.Vector3(len * 0.5, -0.018, -bend * 0.4)
      ];
      const { geo } = createTaperedStem(pts, 0.004, 0.004, 22, 18, {
        radiusFn: (t) => 0.003 + Math.pow(Math.sin(t * Math.PI), 0.72) * 0.088
      });
      const m = new THREE.Mesh(geo, spMat);
      m.position.set(tx, surfaceY(tx, tz) + 0.048, tz);
      m.rotation.set(rr(-0.08, 0.12), ang, rr(-0.08, 0.08));
      m.castShadow = m.receiveShadow = true;
      group.add(m);
    });

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 3. GARLIC (Allium sativum) — 4 sculpted 8-clove ribbed cream-violet bulbs
  // =========================================================================
  function buildGarlic() {
    const r = mulberry32(3103);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const { surfaceY } = addGardenBed(group, 1.38, 0.08, 3103, 125);

    const skinTex = makePaintedTex(256, 256, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#b890b2");
      g.addColorStop(0.28, "#e6dce4");
      g.addColorStop(0.65, "#f5efe6");
      g.addColorStop(1, "#dfd3c1");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 6) {
        ctx.strokeStyle = x % 18 === 0 ? "rgba(138,88,128,0.48)" : "rgba(176,142,162,0.28)";
        ctx.lineWidth = x % 18 === 0 ? 2.2 : 1.0;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + (r() - 0.5) * 4, h);
        ctx.stroke();
      }
    });
    const skinMat = new THREE.MeshStandardMaterial({ map: skinTex, roughness: 0.56, metalness: 0.02 });
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x4b8761, roughness: 0.52, side: THREE.DoubleSide });
    const neckMat = new THREE.MeshStandardMaterial({ color: 0xd8d7c6, roughness: 0.62 });
    const rootMat = new THREE.MeshStandardMaterial({ color: 0xc2b092, roughness: 0.92 });

    const cloveGeo = makeRawLathe((t) => {
      const a = t * Math.PI;
      const bulge = Math.sin(a) * (0.068 + 0.026 * (1 - t));
      return [bulge, -Math.cos(a) * 0.115];
    }, 16, 14);
    const bladeGeo = makeCurvedRibbonLeafGeo(0.86, 0.046, 0.28, 0.42, 0.55, 18, 4);
    const rootGeo = raw(() => new THREE.CylinderGeometry(0.0028, 0.001, 0.075, 4));

    const spots = [[-0.44, 0.24, 1.08], [0.42, 0.28, 1.02], [-0.04, -0.34, 1.12], [0.06, 0.52, 0.96]];
    spots.forEach(([gx, gz, sc], idx) => {
      const sy = surfaceY(gx, gz);
      const bGrp = new THREE.Group();
      bGrp.position.set(gx, sy + 0.088 * sc, gz);
      bGrp.scale.setScalar(sc);

      // 8 sculpted bulging crescent clove lobes hugging the core!
      for (let c = 0; c < 8; c++) {
        const ca = (c / 8) * Math.PI * 2 + idx * 0.4;
        const lobe = new THREE.Mesh(cloveGeo, skinMat);
        lobe.position.set(Math.cos(ca) * 0.078, 0.005, Math.sin(ca) * 0.078);
        lobe.rotation.set(Math.sin(ca) * 0.18, -ca, -Math.cos(ca) * 0.18);
        lobe.scale.set(0.86, 1.0 + (c % 2) * 0.06, 1.08);
        lobe.castShadow = lobe.receiveShadow = true;
        bGrp.add(lobe);
      }
      // Pinched papery collar sheath transitioning into flat blade fan
      const neck = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.032, 0.072, 0.22, 16)), neckMat);
      neck.position.y = 0.155;
      neck.castShadow = true;
      bGrp.add(neck);

      for (let rt = 0; rt < 14; rt++) {
        const ra = (rt / 14) * Math.PI * 2;
        const rm = new THREE.Mesh(rootGeo, rootMat);
        rm.position.set(Math.cos(ra) * 0.055, -0.092, Math.sin(ra) * 0.055);
        rm.rotation.set(Math.sin(ra) * 0.55, 0, -Math.cos(ra) * 0.55);
        bGrp.add(rm);
      }

      // Tall flat arched blue-green blade fan
      const fanGrp = new THREE.Group();
      fanGrp.position.y = 0.21;
      const fanYaw = idx * 1.15 + 0.3;
      fanGrp.rotation.y = fanYaw;
      for (let b = 0; b < 9; b++) {
        const side = b % 2 === 0 ? 1 : -1;
        const tier = Math.floor(b / 2);
        const bl = new THREE.Mesh(bladeGeo, bladeMat);
        bl.position.set(0, tier * 0.055, side * 0.005);
        bl.rotation.set(rr(-0.08, 0.08), side === 1 ? 0 : Math.PI, THREE.MathUtils.lerp(0.68, 1.24, tier / 4));
        bl.scale.set(THREE.MathUtils.lerp(0.88, 1.08, tier / 4), 1, 1 - tier * 0.07);
        bl.castShadow = true;
        fanGrp.add(bl);
      }
      bGrp.add(fanGrp);
      windClusters.push({ group: fanGrp, baseQuat: fanGrp.quaternion.clone(), phase: idx * 1.6, amp: 0.028 });
      group.add(bGrp);
    });

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 4. LETTUCE (Lactuca sativa) — 3 lush 4-tier 3D ruffled cupped rosettes
  // =========================================================================
  function makeLettuceLeafGeo(len, wid, cup, ruffleAmp, segL = 12, segW = 10) {
    const geo = raw(() => new THREE.PlaneGeometry(wid, len, segW, segL));
    geo.translate(0, len * 0.5, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x0 = pos.getX(i), y0 = pos.getY(i);
      const v = THREE.MathUtils.clamp(y0 / Math.max(1e-4, len), 0, 1);
      const u = x0 / Math.max(1e-4, wid * 0.5); // -1..1
      const uAbs = Math.abs(u);
      // Broad fan-like butterhead/crisphead paddle blade
      const fanW = 0.24 + 0.94 * Math.sin(Math.pow(v, 0.56) * Math.PI * 0.92);
      const x = x0 * fanW;
      const cupZ = -(1 - uAbs * uAbs) * cup * Math.sin(v * Math.PI * 0.92) + Math.pow(v, 1.75) * len * 0.24;
      const edgeMask = Math.pow(Math.max(uAbs, v > 0.65 ? (v - 0.65) / 0.35 : 0), 1.6);
      const ruffle = (Math.sin(u * Math.PI * 5.0 + v * 6.0) * 0.65 + Math.cos(u * Math.PI * 9.0 - v * 4.0) * 0.35) * ruffleAmp * edgeMask * v;
      const rib = (1 - Math.min(1, uAbs * 5.0)) * 0.012 * (1 - v * 0.6);
      pos.setXYZ(i, x, y0 * (1 - 0.12 * v * v) + ruffle * 0.35, cupZ + ruffle + rib);
    }
    geo.computeVertexNormals();
    return geo;
  }

  function buildLettuce() {
    const r = mulberry32(3104);
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const { surfaceY } = addGardenBed(group, 1.48, 0.08, 3104, 125);

    const leafTex = makePaintedTex(192, 192, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, h, 0, 0);
      g.addColorStop(0, "#eef5c8");
      g.addColorStop(0.32, "#b8df6e");
      g.addColorStop(0.75, "#78be3e");
      g.addColorStop(1, "#5aa62c");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(238,246,204,0.68)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h);
      ctx.lineTo(w * 0.5, h * 0.16);
      ctx.lineWidth = 2;
      for (let i = 1; i <= 6; i++) {
        const yy = h * (1 - i * 0.13);
        ctx.moveTo(w * 0.5, yy);
        ctx.quadraticCurveTo(w * 0.3, yy - 12, w * 0.14, yy - 28);
        ctx.moveTo(w * 0.5, yy);
        ctx.quadraticCurveTo(w * 0.7, yy - 12, w * 0.86, yy - 28);
      }
      ctx.stroke();
    });

    const tierGeos = [
      makeLettuceLeafGeo(0.22, 0.21, 0.085, 0.026, 10, 8),
      makeLettuceLeafGeo(0.29, 0.29, 0.105, 0.036, 11, 9),
      makeLettuceLeafGeo(0.36, 0.37, 0.115, 0.044, 12, 10),
      makeLettuceLeafGeo(0.42, 0.44, 0.100, 0.052, 12, 10)
    ];
    const tierMats = [0xf2f7c4, 0xd8f09c, 0xb8e276, 0x9bd25e].map((tint) =>
      new THREE.MeshStandardMaterial({ map: leafTex, color: tint, roughness: 0.44, side: THREE.DoubleSide })
    );
    const tierSpec = [
      { n: 5, tilt: 0.26, rad: 0.035, y: 0.03 },
      { n: 7, tilt: 0.56, rad: 0.068, y: 0.022 },
      { n: 9, tilt: 0.88, rad: 0.102, y: 0.015 },
      { n: 10, tilt: 1.18, rad: 0.132, y: 0.008 }
    ];

    const heads = [[-0.50, 0.30, 1.05], [0.52, 0.26, 1.0], [0.0, -0.44, 1.12]];
    heads.forEach(([hx, hz, sc], hIdx) => {
      const hg = new THREE.Group();
      hg.position.set(hx, surfaceY(hx, hz) + 0.018, hz);
      hg.scale.setScalar(sc);
      tierSpec.forEach((ts, tIdx) => {
        for (let i = 0; i < ts.n; i++) {
          const a = (i / ts.n) * Math.PI * 2 + tIdx * 0.72 + hIdx * 0.9 + (r() - 0.5) * 0.16;
          const lm = new THREE.Mesh(tierGeos[tIdx], tierMats[tIdx]);
          lm.position.set(Math.cos(a) * ts.rad, ts.y, Math.sin(a) * ts.rad);
          lm.rotation.order = "YXZ";
          lm.rotation.set(ts.tilt + (r() - 0.5) * 0.10, -a + Math.PI * 0.5, (r() - 0.5) * 0.14);
          lm.castShadow = lm.receiveShadow = true;
          hg.add(lm);
        }
      });
      group.add(hg);
      windClusters.push({ group: hg, baseQuat: hg.quaternion.clone(), phase: hIdx * 2.1, amp: 0.018 });
    });

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 5. SPINACH (Spinacia oleracea) — 4 lush bunches of glossy crinkled spoon leaves
  // =========================================================================
  function buildSpinach() {
    const r = mulberry32(3105);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const { surfaceY } = addGardenBed(group, 1.44, 0.08, 3105, 130);

    const leafTex = makePaintedTex(192, 192, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, h, 0, 0);
      g.addColorStop(0, "#194d21");
      g.addColorStop(0.55, "#1f6127");
      g.addColorStop(1, "#2a752f");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 64; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(12,38,16,0.28)" : "rgba(92,168,78,0.22)";
        ctx.beginPath();
        ctx.ellipse(r() * w, r() * h, 10 + r() * 14, 7 + r() * 11, r() * 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = "#5aa448";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h);
      ctx.lineTo(w * 0.5, h * 0.14);
      ctx.stroke();
    });
    const bladeGeo = makeOvalLeafGeo(0.28, 0.21, 0.05, 0.085, 0.28, 0.018, 12, 8);
    const bladeMat = new THREE.MeshPhysicalMaterial({
      map: leafTex,
      roughness: 0.30,
      clearcoat: 0.56,
      clearcoatRoughness: 0.28,
      side: THREE.DoubleSide
    });
    const petioleGeo = raw(() => new THREE.CylinderGeometry(0.007, 0.009, 0.14, 6));
    const petioleMat = new THREE.MeshStandardMaterial({ color: 0x5d9d3c, roughness: 0.56 });

    const bunches = [[-0.48, 0.34, 1.04], [0.48, 0.32, 0.98], [-0.42, -0.40, 1.02], [0.44, -0.38, 1.08]];
    bunches.forEach(([bx, bz, sc], bIdx) => {
      const bg = new THREE.Group();
      bg.position.set(bx, surfaceY(bx, bz) + 0.012, bz);
      bg.scale.setScalar(sc);
      for (let i = 0; i < 16; i++) {
        const ring = i < 5 ? 0 : (i < 11 ? 1 : 2);
        const a = (i / (ring === 0 ? 5 : (ring === 1 ? 6 : 5))) * Math.PI * 2 + ring * 0.65 + rr(-0.18, 0.18);
        const pitch = ring === 0 ? rr(0.92, 1.18) : (ring === 1 ? rr(0.55, 0.80) : rr(0.24, 0.44));
        const unit = new THREE.Group();
        unit.rotation.y = a;
        const pet = new THREE.Mesh(petioleGeo, petioleMat);
        pet.position.set(Math.cos(pitch) * 0.065, Math.sin(pitch) * 0.065, 0);
        pet.rotation.z = pitch - Math.PI * 0.5;
        unit.add(pet);
        const bl = new THREE.Mesh(bladeGeo, bladeMat);
        bl.position.set(Math.cos(pitch) * 0.12, Math.sin(pitch) * 0.12, 0);
        bl.rotation.set(rr(-0.18, 0.18), 0, pitch * 0.72);
        bl.scale.setScalar(ring === 0 ? 0.66 : (ring === 1 ? 0.92 : 1.12));
        bl.castShadow = bl.receiveShadow = true;
        unit.add(bl);
        bg.add(unit);
      }
      group.add(bg);
      windClusters.push({ group: bg, baseQuat: bg.quaternion.clone(), phase: bIdx * 1.5, amp: 0.022 });
    });

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 6. CAULIFLOWER (Brassica oleracea var. botrytis)
  // =========================================================================
  function buildCauliflower() {
    const r = mulberry32(3106);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const { surfaceY } = addGardenBed(group, 1.54, 0.08, 3106, 118);

    const curdCoreMat = new THREE.MeshStandardMaterial({ color: 0xf0ead7, roughness: 0.78 });
    const budGeo = raw(() => new THREE.IcosahedronGeometry(0.036, 1)); // 80 tris per floret!
    const budMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.76 });

    const wrapTex = makePaintedTex(192, 256, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, h, 0, 0);
      g.addColorStop(0, "#cde0c8");
      g.addColorStop(0.28, "#4b826d");
      g.addColorStop(1, "#2f6452");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#d9e8d4";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h);
      ctx.lineTo(w * 0.5, h * 0.14);
      ctx.lineWidth = 2.6;
      for (let i = 1; i <= 7; i++) {
        const yy = h * (1 - i * 0.12);
        ctx.moveTo(w * 0.5, yy);
        ctx.quadraticCurveTo(w * 0.28, yy - 16, w * 0.08, yy - 32);
        ctx.moveTo(w * 0.5, yy);
        ctx.quadraticCurveTo(w * 0.72, yy - 16, w * 0.92, yy - 32);
      }
      ctx.stroke();
    });
    const wrapGeo = makeLettuceLeafGeo(0.56, 0.32, 0.12, 0.022, 12, 8);
    const wrapMat = new THREE.MeshStandardMaterial({ map: wrapTex, roughness: 0.58, side: THREE.DoubleSide });

    const heads = [[-0.54, 0.32, 1.06], [0.54, 0.28, 1.0], [0.0, -0.46, 1.12]];
    const budsPerHead = 115;
    const bInst = new THREE.InstancedMesh(budGeo, budMat, heads.length * budsPerHead);
    bInst.castShadow = bInst.receiveShadow = true;
    const dum = new THREE.Object3D(), col = new THREE.Color();
    let bi = 0;
    const golden = Math.PI * (3 - Math.sqrt(5));

    heads.forEach(([hx, hz, sc], hIdx) => {
      const sy = surfaceY(hx, hz);
      const core = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.195, 20, 14)), curdCoreMat);
      core.position.set(hx, sy + 0.145 * sc, hz);
      core.scale.set(1.06 * sc, 0.78 * sc, 1.06 * sc);
      core.castShadow = core.receiveShadow = true;
      group.add(core);

      for (let k = 0; k < budsPerHead; k++) {
        const f = (k + 0.5) / budsPerHead;
        const phi = Math.acos(1 - f * 0.86);
        const th = k * golden + hIdx * 1.3;
        const rad = 0.192 * (0.94 + 0.11 * Math.sin(th * 5 + phi * 4));
        const px = hx + Math.sin(phi) * Math.cos(th) * rad * 1.06 * sc;
        const py = sy + (0.145 + Math.cos(phi) * rad * 0.78) * sc;
        const pz = hz + Math.sin(phi) * Math.sin(th) * rad * 1.06 * sc;
        dum.position.set(px, py, pz);
        dum.rotation.set(r() * 3.1, r() * 6.28, r() * 3.1);
        const bs = sc * rr(0.84, 1.34);
        dum.scale.set(bs, bs * 0.82, bs);
        dum.updateMatrix();
        bInst.setMatrixAt(bi, dum.matrix);
        col.setHex(k % 3 === 0 ? 0xfbf8ec : (k % 3 === 1 ? 0xf2ecd7 : 0xe9e1c7));
        bInst.setColorAt(bi, col);
        bi++;
      }

      const wGrp = new THREE.Group();
      wGrp.position.set(hx, sy + 0.02, hz);
      wGrp.scale.setScalar(sc);
      for (let w = 0; w < 9; w++) {
        const a = (w / 9) * Math.PI * 2 + hIdx * 0.5;
        const lm = new THREE.Mesh(wrapGeo, wrapMat);
        lm.position.set(Math.cos(a) * 0.155, 0, Math.sin(a) * 0.155);
        lm.rotation.order = "YXZ";
        lm.rotation.set(0.62 + (w % 2) * 0.24, -a + Math.PI * 0.5, 0);
        lm.castShadow = lm.receiveShadow = true;
        wGrp.add(lm);
      }
      group.add(wGrp);
      windClusters.push({ group: wGrp, baseQuat: wGrp.quaternion.clone(), phase: hIdx * 1.9, amp: 0.020 });
    });
    bInst.instanceMatrix.needsUpdate = true;
    bInst.instanceColor.needsUpdate = true;
    group.add(bInst);

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 7. ZUCCHINI (Cucurbita pepo)
  // =========================================================================
  function buildZucchini() {
    const r = mulberry32(3107);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const { surfaceY } = addGardenBed(group, 1.66, 0.08, 3107, 138);

    const zLeafMat = makePalmateLeafMat("#1f571e", "#36782a", "#9bc48e", 5, true);
    const leafGeo = raw(() => {
      const g = new THREE.PlaneGeometry(0.66, 0.66, 12, 12);
      g.rotateX(-Math.PI * 0.5);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i);
        const d = Math.hypot(x, z);
        p.setY(i, 0.045 * d - 0.26 * d * d + 0.015 * Math.sin(Math.atan2(z, x) * 5));
      }
      g.computeVertexNormals();
      return g;
    });

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + rr(-0.15, 0.15);
      const tier = i % 2;
      const reach = tier === 0 ? rr(0.68, 0.94) : rr(0.42, 0.64);
      const h = tier === 0 ? rr(0.52, 0.72) : rr(0.74, 0.96);
      const pg = new THREE.Group();
      const base = new THREE.Vector3(Math.cos(a) * 0.12, surfaceY(0, 0), Math.sin(a) * 0.12);
      pg.position.copy(base);
      const pts = [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(Math.cos(a) * reach * 0.45, h * 0.72, Math.sin(a) * reach * 0.45),
        new THREE.Vector3(Math.cos(a) * reach, h, Math.sin(a) * reach)
      ];
      const { geo } = createTaperedStem(pts, 0.024, 0.013, 12, 7, { ribs: 5, ribAmp: 0.10 });
      const pm = new THREE.Mesh(geo, stemGreenMat);
      pm.castShadow = true;
      pg.add(pm);

      const lm = new THREE.Mesh(leafGeo, zLeafMat);
      lm.position.copy(pts[2]);
      lm.rotation.set(rr(0.18, 0.42), -a - Math.PI * 0.5, rr(-0.15, 0.15));
      lm.scale.setScalar(tier === 0 ? rr(0.95, 1.18) : rr(0.76, 0.95));
      lm.castShadow = lm.receiveShadow = true;
      pg.add(lm);
      group.add(pg);
      windClusters.push({ group: pg, baseQuat: pg.quaternion.clone(), phase: i * 0.8, amp: 0.024 });
    }

    // 5 plump slightly curved glossy dark-emerald striped zucchini gourds radiating clearly at the base
    const zTex = makePaintedTex(256, 128, (ctx, w, h) => {
      ctx.fillStyle = "#16421d";
      ctx.fillRect(0, 0, w, h);
      for (let s = 0; s < 10; s++) {
        const sx = (s / 10) * w;
        ctx.fillStyle = s % 2 === 0 ? "rgba(62,134,46,0.52)" : "rgba(18,52,22,0.58)";
        ctx.fillRect(sx, 0, w * 0.055, h);
      }
      for (let i = 0; i < 620; i++) {
        ctx.fillStyle = "rgba(154,208,92,0.28)";
        ctx.beginPath();
        ctx.arc(r() * w, r() * h, 1 + r() * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    const zMat = new THREE.MeshPhysicalMaterial({ map: zTex, roughness: 0.22, clearcoat: 0.82, clearcoatRoughness: 0.14 });
    const zucAngles = [0.22, 0.98, 1.78, 2.72, 5.25];
    zucAngles.forEach((az, idx) => {
      const len = rr(0.56, 0.72);
      const pts = [
        new THREE.Vector3(0.16, 0.08, 0),
        new THREE.Vector3(0.16 + len * 0.35, 0.085, 0.04),
        new THREE.Vector3(0.16 + len * 0.72, 0.072, 0.02),
        new THREE.Vector3(0.16 + len, 0.068, -0.05)
      ];
      const { geo } = createTaperedStem(pts, 0.03, 0.03, 30, 26, {
        ribs: 5,
        ribAmp: 0.042,
        radiusFn: (t) => 0.004 + Math.sin(Math.pow(t, 0.62) * Math.PI) * (0.068 + t * 0.022)
      });
      const zg = new THREE.Group();
      zg.position.y = surfaceY(Math.cos(az) * 0.45, Math.sin(az) * 0.45);
      zg.rotation.y = az;
      const zm = new THREE.Mesh(geo, zMat);
      zm.castShadow = zm.receiveShadow = true;
      zg.add(zm);
      const cap = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.018, 0.042, 0.075, 5)), darkStemGreenMat);
      cap.position.set(0.14, 0.082, 0);
      cap.rotation.z = Math.PI * 0.5;
      zg.add(cap);
      group.add(zg);
    });

    // 4 bright golden cupped trumpet squash blossoms
    const bloomGeo = makeRawLathe((t) => {
      const rad = 0.016 + Math.pow(t, 1.35) * 0.088;
      return [rad, t * 0.145];
    }, 20, 10);
    const bp = bloomGeo.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i);
      const th = Math.atan2(z, x);
      const flare = 1 + 0.18 * Math.cos(th * 5) * (y / 0.145);
      bp.setXYZ(i, x * flare, y + 0.018 * Math.cos(th * 5) * (y / 0.145), z * flare);
    }
    bloomGeo.computeVertexNormals();
    const bloomMat = new THREE.MeshStandardMaterial({ color: 0xf7a818, emissive: 0x3b1f00, emissiveIntensity: 0.22, roughness: 0.54, side: THREE.DoubleSide });
    [0.58, 1.42, 2.25, 4.78].forEach((ba, i) => {
      const bg = new THREE.Mesh(bloomGeo, bloomMat);
      bg.position.set(Math.cos(ba) * 0.42, surfaceY(0, 0) + 0.22 + (i % 2) * 0.08, Math.sin(ba) * 0.42);
      bg.rotation.set(0.45, -ba, -0.58);
      bg.castShadow = true;
      group.add(bg);
    });

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 8. CHILI PEPPER (Capsicum annuum) — 18 sleek glossy fire-red chilies
  // =========================================================================
  function buildChiliPepper() {
    const r = mulberry32(3108);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const { surfaceY } = addGardenBed(group, 1.42, 0.08, 3108, 125);

    const leafGeo = makeOvalLeafGeo(0.145, 0.072, 0.016, 0.036, 0.22, 0.004, 7, 4);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.44, side: THREE.DoubleSide });
    const leafList = [];
    const chiliAnchors = [];

    const centers = [[-0.32, 0.06], [0.34, -0.06]];
    centers.forEach(([cx, cz], cIdx) => {
      const by = surfaceY(cx, cz);
      const tPts = [
        new THREE.Vector3(cx, by - 0.02, cz),
        new THREE.Vector3(cx + rr(-0.03, 0.03), by + 0.24, cz + rr(-0.03, 0.03)),
        new THREE.Vector3(cx, by + 0.46, cz)
      ];
      const trunk = createTaperedStem(tPts, 0.025, 0.016, 8, 7);
      const tm = new THREE.Mesh(trunk.geo, darkStemGreenMat);
      tm.castShadow = true;
      group.add(tm);

      for (let b = 0; b < 5; b++) {
        const az = (b / 5) * Math.PI * 2 + cIdx * 0.62;
        const reach = rr(0.32, 0.50);
        const topY = by + rr(0.84, 1.10);
        const pts = [
          tPts[2].clone(),
          new THREE.Vector3(cx + Math.cos(az) * reach * 0.55, by + 0.72, cz + Math.sin(az) * reach * 0.55),
          new THREE.Vector3(cx + Math.cos(az) * reach, topY, cz + Math.sin(az) * reach)
        ];
        const { geo, curve } = createTaperedStem(pts, 0.014, 0.005, 10, 6);
        const bm = new THREE.Mesh(geo, stemGreenMat);
        bm.castShadow = true;
        group.add(bm);

        for (let k = 0; k < 14; k++) {
          const kt = 0.22 + (k / 13) * 0.78;
          const kp = curve.getPoint(kt);
          const la = az + k * 2.3;
          leafList.push({
            pos: kp.clone().add(new THREE.Vector3(Math.cos(la) * 0.04, rr(-0.03, 0.05), Math.sin(la) * 0.04)),
            rot: [rr(-0.35, 0.35), la, rr(-0.38, 0.24)],
            sc: rr(0.75, 1.24)
          });
        }
        chiliAnchors.push(curve.getPoint(0.56), curve.getPoint(0.84));
      }
    });

    const lInst = new THREE.InstancedMesh(leafGeo, leafMat, leafList.length);
    lInst.castShadow = lInst.receiveShadow = true;
    const dum = new THREE.Object3D(), col = new THREE.Color();
    leafList.forEach((lf, i) => {
      dum.position.copy(lf.pos);
      dum.rotation.set(lf.rot[0], lf.rot[1], lf.rot[2]);
      dum.scale.setScalar(lf.sc);
      dum.updateMatrix();
      lInst.setMatrixAt(i, dum.matrix);
      col.setHex(i % 3 === 0 ? 0x1e581d : (i % 3 === 1 ? 0x2d6e26 : 0x3f8431));
      lInst.setColorAt(i, col);
    });
    lInst.instanceMatrix.needsUpdate = true;
    lInst.instanceColor.needsUpdate = true;
    group.add(lInst);

    // 18 sleek curving sharply tapered glossy fire-red & crimson chili peppers (MeshPhysicalMaterial clearcoat!)
    const chiliPts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.015, -0.075, 0),
      new THREE.Vector3(0.046, -0.155, 0),
      new THREE.Vector3(0.095, -0.215, 0)
    ];
    const chiliGeo = createTaperedStem(chiliPts, 0.024, 0.001, 18, 14, {
      radiusFn: (t) => 0.001 + Math.sin(Math.pow(t, 0.36) * Math.PI * 0.88) * (1 - t * 0.78) * 0.032
    }).geo;
    const redMat = new THREE.MeshPhysicalMaterial({ color: 0xde1414, roughness: 0.14, metalness: 0.02, clearcoat: 0.94, clearcoatRoughness: 0.08 });
    const crimsonMat = new THREE.MeshPhysicalMaterial({ color: 0xb30e18, roughness: 0.16, metalness: 0.02, clearcoat: 0.92, clearcoatRoughness: 0.10 });
    const capGeo = raw(() => new THREE.ConeGeometry(0.024, 0.028, 6));
    const hookGeo = raw(() => new THREE.CylinderGeometry(0.0035, 0.0045, 0.048, 5));

    for (let i = 0; i < 18; i++) {
      const a = chiliAnchors[i % chiliAnchors.length];
      const out = new THREE.Vector3(a.x, 0, a.z);
      if (out.lengthSq() > 1e-6) out.normalize();
      const cg = new THREE.Group();
      cg.position.copy(a).addScaledVector(out, 0.065);
      cg.rotation.set(rr(-0.22, 0.22), Math.atan2(-a.z, a.x) + rr(-0.6, 0.6), rr(-0.18, 0.18));
      cg.scale.setScalar(rr(0.88, 1.24));
      const body = new THREE.Mesh(chiliGeo, i % 3 === 0 ? crimsonMat : redMat);
      body.castShadow = true;
      cg.add(body);
      const cap = new THREE.Mesh(capGeo, stemGreenMat);
      cap.position.y = 0.004;
      cg.add(cap);
      const hook = new THREE.Mesh(hookGeo, stemGreenMat);
      hook.position.y = 0.032;
      cg.add(hook);
      group.add(cg);
      windFruits.push({ group: cg, baseRotX: cg.rotation.x, baseRotZ: cg.rotation.z, phase: i * 0.9 });
    }

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 9. OKRA (Abelmoschus esculentus)
  // =========================================================================
  function buildOkra() {
    const r = mulberry32(3109);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const { surfaceY } = addGardenBed(group, 1.48, 0.08, 3109, 125);

    const oLeafMat = makePalmateLeafMat("#276424", "#468d34", "#9fcf7a", 5, false);
    const oLeafGeo = raw(() => {
      const g = new THREE.PlaneGeometry(0.46, 0.46, 8, 8);
      g.rotateX(-Math.PI * 0.5);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const d = Math.hypot(p.getX(i), p.getZ(i));
        p.setY(i, 0.035 * d - 0.34 * d * d);
      }
      g.computeVertexNormals();
      return g;
    });

    // Upright tapered 5-ribbed ridged emerald okra pod
    const podPts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.012, 0.08, 0),
      new THREE.Vector3(0.018, 0.16, 0),
      new THREE.Vector3(0.008, 0.225, 0)
    ];
    const podGeo = createTaperedStem(podPts, 0.022, 0.002, 16, 15, {
      ribs: 5,
      ribAmp: 0.18,
      radiusFn: (t) => 0.002 + (1 - Math.pow(t, 1.35)) * Math.sin(Math.pow(t, 0.25) * Math.PI * 0.85) * 0.024
    }).geo;
    const podMat = new THREE.MeshStandardMaterial({ color: 0x3b8c2c, roughness: 0.54 });

    // Hibiscus-like pale creamy-yellow 5-petal bloom with burgundy eye
    const hPetGeo = window.HP && window.HP.createSculptedPetalGeo
      ? window.HP.createSculptedPetalGeo(0.085, 0.068, 0.018, 0.008, 7, 5)
      : raw(() => new THREE.CircleGeometry(0.045, 8));
    const hPetTex = makePaintedTex(128, 128, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, h, 0, 0);
      g.addColorStop(0, "#681326");
      g.addColorStop(0.28, "#8f1d34");
      g.addColorStop(0.42, "#f8eba6");
      g.addColorStop(1, "#fdf7d2");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    });
    const hPetMat = new THREE.MeshStandardMaterial({ map: hPetTex, roughness: 0.50, side: THREE.DoubleSide });
    const stamMat = new THREE.MeshStandardMaterial({ color: 0xf4cc44, roughness: 0.6 });

    const stalks = [[-0.40, 0.18, 1.62], [0.42, 0.20, 1.54], [0.02, -0.36, 1.78]];
    stalks.forEach(([sx, sz, h], sIdx) => {
      const sy = surfaceY(sx, sz);
      const sg = new THREE.Group();
      sg.position.set(sx, sy, sz);
      const pts = [
        new THREE.Vector3(0, -0.02, 0),
        new THREE.Vector3(rr(-0.04, 0.04), h * 0.5, rr(-0.04, 0.04)),
        new THREE.Vector3(rr(-0.06, 0.06), h, rr(-0.06, 0.06))
      ];
      const { geo, curve } = createTaperedStem(pts, 0.032, 0.012, 16, 10);
      const sm = new THREE.Mesh(geo, darkStemGreenMat);
      sm.castShadow = true;
      sg.add(sm);

      const nodes = 8;
      for (let n = 0; n < nodes; n++) {
        const nt = 0.24 + (n / (nodes - 1)) * 0.72;
        const np = curve.getPoint(nt);
        const az = n * 2.38 + sIdx * 1.1;
        const pLen = THREE.MathUtils.lerp(0.36, 0.16, nt);
        const pEnd = np.clone().add(new THREE.Vector3(Math.cos(az) * pLen, 0.12, Math.sin(az) * pLen));
        const pet = createTaperedStem([np, np.clone().lerp(pEnd, 0.5).add(new THREE.Vector3(0, 0.04, 0)), pEnd], 0.009, 0.005, 6, 5);
        sg.add(new THREE.Mesh(pet.geo, stemGreenMat));

        const lm = new THREE.Mesh(oLeafGeo, oLeafMat);
        lm.position.copy(pEnd);
        lm.rotation.set(0.36, -az - Math.PI * 0.5, 0);
        lm.scale.setScalar(THREE.MathUtils.lerp(1.12, 0.58, nt));
        lm.castShadow = lm.receiveShadow = true;
        sg.add(lm);

        // Upright 5-ribbed emerald okra pods tucked at leaf axils
        if (n >= 2 && n <= 6) {
          const pod = new THREE.Mesh(podGeo, podMat);
          pod.position.copy(np).add(new THREE.Vector3(Math.cos(az) * 0.032, 0.015, Math.sin(az) * 0.032));
          pod.rotation.set(0, -az, -0.36);
          pod.scale.setScalar(rr(0.86, 1.18));
          pod.castShadow = true;
          sg.add(pod);
        }
        if (n >= 6 && (sIdx !== 1 || n === 7)) {
          const fl = new THREE.Group();
          fl.position.copy(np).add(new THREE.Vector3(Math.cos(az + 0.5) * 0.06, 0.03, Math.sin(az + 0.5) * 0.06));
          fl.rotation.set(0.55, -az, -0.45);
          for (let p = 0; p < 5; p++) {
            const pm = new THREE.Mesh(hPetGeo, hPetMat);
            pm.rotation.set(0.62, (p / 5) * Math.PI * 2, 0);
            fl.add(pm);
          }
          const st = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.008, 0.010, 0.055, 6)), stamMat);
          st.position.y = 0.032;
          fl.add(st);
          sg.add(fl);
        }
      }
      group.add(sg);
      windClusters.push({ group: sg, baseQuat: sg.quaternion.clone(), phase: sIdx * 1.8, amp: 0.020 });
    });

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 10. ASPARAGUS (Asparagus officinalis) — 24 crisp spears w/ purple bract tips
  // =========================================================================
  function buildAsparagus() {
    const r = mulberry32(3110);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const { surfaceY } = addGardenBed(group, 1.32, 0.08, 3110, 130);

    const spearTex = makePaintedTex(64, 256, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, h, 0, 0);
      g.addColorStop(0, "#d8cbb8");
      g.addColorStop(0.14, "#7ca64b");
      g.addColorStop(0.68, "#4c8a31");
      g.addColorStop(0.90, "#3d6a2d");
      g.addColorStop(1, "#5c3954");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    });
    const spearMat = new THREE.MeshStandardMaterial({ map: spearTex, roughness: 0.44 });
    const bractMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.48, side: THREE.DoubleSide });
    const bractGeo = raw(() => {
      const g = new THREE.ConeGeometry(0.017, 0.048, 4, 1);
      g.scale(1.0, 1.0, 0.44);
      return g;
    });

    const bractTransforms = [];
    const clumps = [[-0.42, 0.22], [0.42, 0.18], [0.0, -0.34]];
    let spearIdx = 0;
    clumps.forEach(([cx, cz]) => {
      const cGrp = new THREE.Group();
      const baseSy = surfaceY(cx, cz);
      cGrp.position.set(cx, baseSy, cz);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + rr(-0.24, 0.24);
        const rad = k === 0 ? 0.02 : rr(0.075, 0.21);
        const ox = Math.cos(a) * rad, oz = Math.sin(a) * rad;
        const h = rr(0.56, 0.96);
        const radius = rr(0.019, 0.027);
        const leanX = Math.cos(a) * rr(0.01, 0.055);
        const leanZ = Math.sin(a) * rr(0.01, 0.055);
        const pts = [
          new THREE.Vector3(ox, -0.02, oz),
          new THREE.Vector3(ox + leanX * 0.45, h * 0.55, oz + leanZ * 0.45),
          new THREE.Vector3(ox + leanX, h, oz + leanZ)
        ];
        const { geo, curve } = createTaperedStem(pts, radius, radius * 0.34, 14, 12, {
          radiusFn: (t) => radius * (t < 0.80 ? THREE.MathUtils.lerp(1.06, 0.84, t / 0.80) : THREE.MathUtils.lerp(0.84, 0.12, (t - 0.80) / 0.20))
        });
        const sm = new THREE.Mesh(geo, spearMat);
        sm.castShadow = sm.receiveShadow = true;
        cGrp.add(sm);

        // Tightly overlapping conical purple-tinged bract tip scales
        const layers = 6;
        for (let ly = 0; ly < layers; ly++) {
          const lt = 0.76 + (ly / (layers - 1)) * 0.22;
          const lp = curve.getPoint(lt);
          const count = ly < 4 ? 5 : 4;
          const lr = radius * THREE.MathUtils.lerp(0.92, 0.24, ly / (layers - 1));
          for (let s = 0; s < count; s++) {
            const sa = (s / count) * Math.PI * 2 + ly * 0.62 + spearIdx * 0.4;
            bractTransforms.push({
              pos: new THREE.Vector3(cx + lp.x + Math.cos(sa) * lr, baseSy + lp.y + 0.008, cz + lp.z + Math.sin(sa) * lr),
              rot: [Math.sin(sa) * 0.18, -sa + Math.PI * 0.5, -Math.cos(sa) * 0.18],
              sc: (radius / 0.023) * THREE.MathUtils.lerp(1.12, 0.58, ly / (layers - 1)),
              purple: ly >= 2 || (s + ly) % 2 === 0
            });
          }
        }
        // Small node side scales along lower shaft
        for (let ns = 0; ns < 4; ns++) {
          const nt = 0.26 + ns * 0.14;
          const np = curve.getPoint(nt);
          const na = spearIdx * 1.4 + ns * 2.2;
          bractTransforms.push({
            pos: new THREE.Vector3(cx + np.x + Math.cos(na) * radius * 0.96, baseSy + np.y, cz + np.z + Math.sin(na) * radius * 0.96),
            rot: [Math.sin(na) * 0.32, -na + Math.PI * 0.5, -Math.cos(na) * 0.32],
            sc: 0.92,
            purple: true
          });
        }
        spearIdx++;
      }
      group.add(cGrp);
      windClusters.push({ group: cGrp, baseQuat: cGrp.quaternion.clone(), phase: spearIdx * 0.5, amp: 0.012 });
    });

    const bInst = new THREE.InstancedMesh(bractGeo, bractMat, bractTransforms.length);
    bInst.castShadow = true;
    const dum = new THREE.Object3D(), col = new THREE.Color();
    bractTransforms.forEach((bt, i) => {
      dum.position.copy(bt.pos);
      dum.rotation.set(bt.rot[0], bt.rot[1], bt.rot[2]);
      dum.scale.setScalar(bt.sc);
      dum.updateMatrix();
      bInst.setMatrixAt(i, dum.matrix);
      col.setHex(bt.purple ? (i % 2 === 0 ? 0x62395a : 0x4d4c49) : 0x467b32);
      bInst.setColorAt(i, col);
    });
    bInst.instanceMatrix.needsUpdate = true;
    bInst.instanceColor.needsUpdate = true;
    group.add(bInst);

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 11. CELERY (Apium graveolens) — 3 tight bunches of concave C-channel stalks
  // =========================================================================
  function makeCeleryStalkGeo(h = 0.64, wid = 0.068, flare = 0.14) {
    const segV = 14, segU = 10;
    const pos = [], uvs = [], indices = [];
    for (let iv = 0; iv <= segV; iv++) {
      const t = iv / segV;
      const y = t * h;
      const outR = Math.pow(t, 1.65) * flare;
      const w = wid * THREE.MathUtils.lerp(1.18, 0.72, t);
      const thick = THREE.MathUtils.lerp(0.016, 0.009, t);
      for (let side = 0; side < 2; side++) {
        for (let iu = 0; iu <= segU; iu++) {
          const u = iu / segU; // 0..1 across crescent
          const ang = (u - 0.5) * Math.PI * 0.92;
          const rib = side === 1 ? Math.cos(u * Math.PI * 10) * 0.0028 : 0;
          const rad = w * 0.52 + (side === 1 ? thick + rib : 0);
          const x = Math.sin(ang) * rad;
          const z = outR + Math.cos(ang) * rad - w * 0.52;
          pos.push(x, y, z);
          uvs.push(u, t);
        }
      }
    }
    const rowStride = (segU + 1) * 2;
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const i0 = iv * rowStride + iu;
        const i1 = (iv + 1) * rowStride + iu;
        indices.push(i0, i0 + 1, i1, i1, i0 + 1, i1 + 1);
        const o0 = i0 + (segU + 1);
        const o1 = i1 + (segU + 1);
        indices.push(o0, o1, o0 + 1, o1, o1 + 1, o0 + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    setGeoIndex(geo, indices);
    geo.computeVertexNormals();
    return geo;
  }

  function buildCelery() {
    const r = mulberry32(3111);
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const { surfaceY } = addGardenBed(group, 1.46, 0.08, 3111, 128);

    const stalkTex = makePaintedTex(128, 256, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, h, 0, 0);
      g.addColorStop(0, "#ecf3d1");
      g.addColorStop(0.28, "#c2df7f");
      g.addColorStop(0.76, "#8bc34a");
      g.addColorStop(1, "#6ea836");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 12) {
        ctx.fillStyle = "rgba(62,108,28,0.22)";
        ctx.fillRect(x, 0, 4, h);
      }
    });
    const stalkMat = new THREE.MeshStandardMaterial({ map: stalkTex, roughness: 0.42, side: THREE.DoubleSide });
    const leafTex = makePaintedTex(256, 256, (ctx) => {
      ctx.strokeStyle = "#6ca832";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(128, 240);
      ctx.lineTo(128, 52);
      ctx.stroke();
      const lobes = [[128, 62, 46], [84, 114, 42], [172, 114, 42], [74, 168, 38], [182, 168, 38]];
      lobes.forEach(([lx, ly, lr]) => {
        ctx.fillStyle = ly < 100 ? "#68ad30" : "#4f9426";
        ctx.beginPath();
        for (let k = 0; k <= 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          const rad = lr * (k % 2 === 0 ? 1.0 : 0.64);
          const px = lx + Math.cos(a) * rad, py = ly + Math.sin(a) * rad;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      });
    });
    const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.44, side: THREE.DoubleSide, roughness: 0.54 });
    const crownGeo = raw(() => new THREE.PlaneGeometry(0.26, 0.28, 3, 3));
    const innerGeo = makeCeleryStalkGeo(0.56, 0.056, 0.075);
    const outerGeo = makeCeleryStalkGeo(0.66, 0.074, 0.165);

    const bunches = [[-0.50, 0.30, 1.04], [0.52, 0.26, 0.98], [0.0, -0.44, 1.12]];
    bunches.forEach(([bx, bz, sc], bIdx) => {
      const bg = new THREE.Group();
      bg.position.set(bx, surfaceY(bx, bz), bz);
      bg.scale.setScalar(sc);
      for (let ring = 0; ring < 2; ring++) {
        const n = ring === 0 ? 5 : 7;
        const rad = ring === 0 ? 0.036 : 0.078;
        const h = ring === 0 ? 0.56 : 0.66;
        const fl = ring === 0 ? 0.075 : 0.165;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + ring * 0.48 + bIdx * 0.7;
          const sg = new THREE.Group();
          sg.rotation.y = a;
          const sm = new THREE.Mesh(ring === 0 ? innerGeo : outerGeo, stalkMat);
          sm.position.z = rad;
          sm.castShadow = sm.receiveShadow = true;
          sg.add(sm);
          for (let c = 0; c < 2; c++) {
            const lf = new THREE.Mesh(crownGeo, leafMat);
            lf.position.set(0, h + 0.08, rad + fl + 0.02);
            lf.rotation.set(0.32 + ring * 0.24, c * 1.45 + (r() - 0.5) * 0.3, (r() - 0.5) * 0.3);
            lf.scale.setScalar(ring === 0 ? 0.82 : 1.08);
            lf.castShadow = true;
            sg.add(lf);
          }
          bg.add(sg);
        }
      }
      group.add(bg);
      windClusters.push({ group: bg, baseQuat: bg.quaternion.clone(), phase: bIdx * 2.0, amp: 0.024 });
    });

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 12. ARTICHOKE (Cynara cardunculus) — 3 globe heads with 5 bract scale rings
  // =========================================================================
  function makeArtichokeBractGeo() {
    const geo = raw(() => new THREE.PlaneGeometry(0.088, 0.125, 5, 7));
    geo.translate(0, 0.0625, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x0 = pos.getX(i), y0 = pos.getY(i);
      const v = THREE.MathUtils.clamp(y0 / 0.125, 0, 1);
      const u = x0 / 0.044;
      const env = Math.pow(Math.max(0, 1 - Math.pow(v, 1.9)), 0.58) * (0.72 + 0.42 * Math.sin(v * Math.PI * 0.85));
      const cupZ = -(1 - u * u) * 0.026 * Math.sin(v * Math.PI) + Math.pow(v, 2.0) * 0.018;
      pos.setXYZ(i, x0 * env, y0, cupZ);
    }
    geo.computeVertexNormals();
    return geo;
  }

  function buildArtichoke() {
    const r = mulberry32(3112);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const { surfaceY } = addGardenBed(group, 1.62, 0.08, 3112, 136);

    // Arched silvery-sage serrated artichoke leaf texture
    const sageTex = makePaintedTex(512, 192, (ctx, w, h) => {
      ctx.fillStyle = "#6c8c72";
      ctx.beginPath();
      ctx.moveTo(0, h * 0.5);
      for (let i = 1; i <= 11; i++) {
        const t = i / 12;
        const env = Math.sin(t * Math.PI * 0.96);
        ctx.lineTo(t * w - 12, h * 0.5 - env * 86);
        ctx.lineTo(t * w + 4, h * 0.5 - env * 36);
      }
      ctx.lineTo(w, h * 0.5);
      for (let i = 11; i >= 1; i--) {
        const t = i / 12;
        const env = Math.sin(t * Math.PI * 0.96);
        ctx.lineTo(t * w + 4, h * 0.5 + env * 36);
        ctx.lineTo(t * w - 12, h * 0.5 + env * 86);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#b9ccb9";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.5);
      ctx.lineTo(w * 0.95, h * 0.5);
      ctx.stroke();
    });
    const sageLeafGeo = makeCurvedRibbonLeafGeo(1.04, 0.42, 0.36, 0.34, 0.24, 18, 6);
    const sageLeafMat = new THREE.MeshStandardMaterial({ map: sageTex, alphaTest: 0.44, side: THREE.DoubleSide, roughness: 0.72 });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x6f8b6d, roughness: 0.72 });

    const centerY = surfaceY(0, 0);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + rr(-0.14, 0.14);
      const tier = i % 2;
      const lm = new THREE.Mesh(sageLeafGeo, sageLeafMat);
      lm.position.set(Math.cos(a) * 0.10, centerY + 0.08, Math.sin(a) * 0.10);
      lm.rotation.set(0, -a, tier === 0 ? 0.78 : 1.08);
      lm.scale.setScalar(tier === 0 ? rr(0.95, 1.15) : rr(0.75, 0.92));
      lm.castShadow = lm.receiveShadow = true;
      group.add(lm);
    }

    // Bract texture: fresh olive-sage base blushing dusty violet-plum at pointed tips
    const bractTex = makePaintedTex(128, 128, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, h, 0, 0);
      g.addColorStop(0, "#75944d");
      g.addColorStop(0.55, "#5c7d42");
      g.addColorStop(0.84, "#6c4868");
      g.addColorStop(1, "#522e4f");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    });
    const bractGeo = makeArtichokeBractGeo();
    const bractMat = new THREE.MeshStandardMaterial({ map: bractTex, roughness: 0.58, side: THREE.DoubleSide });
    const baseGeo = raw(() => new THREE.SphereGeometry(0.115, 16, 12));
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x5c7c42, roughness: 0.64 });

    const stalks = [
      { top: new THREE.Vector3(0.0, centerY + 1.16, -0.04), sc: 1.24 },
      { top: new THREE.Vector3(-0.44, centerY + 0.92, 0.30), sc: 1.02 },
      { top: new THREE.Vector3(0.46, centerY + 0.88, 0.26), sc: 0.98 }
    ];
    const rings = [
      { n: 7, rad: 0.108, y: -0.02, tilt: 0.58, sc: 0.96 },
      { n: 8, rad: 0.118, y: 0.024, tilt: 0.44, sc: 1.08 },
      { n: 8, rad: 0.106, y: 0.068, tilt: 0.28, sc: 1.04 },
      { n: 7, rad: 0.080, y: 0.108, tilt: 0.14, sc: 0.90 },
      { n: 6, rad: 0.046, y: 0.136, tilt: -0.02, sc: 0.72 }
    ];

    stalks.forEach((st, idx) => {
      const pts = [
        new THREE.Vector3(0, centerY - 0.02, 0),
        new THREE.Vector3(st.top.x * 0.45, centerY + (st.top.y - centerY) * 0.54, st.top.z * 0.45),
        st.top.clone()
      ];
      const { geo } = createTaperedStem(pts, 0.036, 0.028, 14, 10, { ribs: 6, ribAmp: 0.06 });
      const sm = new THREE.Mesh(geo, stemMat);
      sm.castShadow = true;
      group.add(sm);

      const head = new THREE.Group();
      head.position.copy(st.top);
      head.scale.setScalar(st.sc);
      const core = new THREE.Mesh(baseGeo, baseMat);
      core.scale.set(1.0, 0.86, 1.0);
      core.position.y = 0.06;
      head.add(core);
      rings.forEach((rg, rIdx) => {
        for (let k = 0; k < rg.n; k++) {
          const a = (k / rg.n) * Math.PI * 2 + rIdx * 0.46 + idx * 0.5;
          const bm = new THREE.Mesh(bractGeo, bractMat);
          bm.position.set(Math.cos(a) * rg.rad, rg.y, Math.sin(a) * rg.rad);
          bm.rotation.order = "YXZ";
          bm.rotation.set(rg.tilt, -a + Math.PI * 0.5, 0);
          bm.scale.setScalar(rg.sc);
          bm.castShadow = bm.receiveShadow = true;
          head.add(bm);
        }
      });
      group.add(head);
      windClusters.push({ group: head, baseQuat: head.quaternion.clone(), phase: idx * 2.1, amp: 0.022 });
    });

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 13. TURNIP (Brassica rapa) — 4 glossy magenta-shoulder / ivory-belly globes
  // =========================================================================
  function buildTurnip() {
    const r = mulberry32(3113);
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const { surfaceY } = addGardenBed(group, 1.40, 0.08, 3113, 138);

    const bulbTex = makePaintedTex(256, 256, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#7c1f6e");
      g.addColorStop(0.28, "#b02b8c");
      g.addColorStop(0.46, "#d27ab8");
      g.addColorStop(0.56, "#f7f3ea");
      g.addColorStop(1, "#ebe4d5");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 42; i++) {
        ctx.strokeStyle = "rgba(152,126,142,0.18)";
        ctx.lineWidth = 1.4;
        const yy = r() * h;
        ctx.beginPath();
        ctx.moveTo(0, yy);
        ctx.lineTo(w, yy);
        ctx.stroke();
      }
    });
    const bulbMat = new THREE.MeshPhysicalMaterial({ map: bulbTex, roughness: 0.28, clearcoat: 0.56, clearcoatRoughness: 0.22 });
    const bulbGeo = makeRawLathe((t) => {
      if (t < 0.24) return [0.004 + (t / 0.24) * 0.032, -0.14 + (t / 0.24) * 0.06];
      const u = (t - 0.24) / 0.76;
      const a = u * Math.PI;
      return [Math.sin(a) * 0.165, -0.08 + (1 - Math.cos(a)) * 0.125];
    }, 34, 26);

    const leafTex = makePaintedTex(256, 128, (ctx, w, h) => {
      ctx.fillStyle = "#3f8d2b";
      ctx.beginPath();
      ctx.moveTo(0, h * 0.5);
      for (let i = 1; i <= 7; i++) {
        const t = i / 8;
        const amp = Math.sin(Math.pow(t, 0.75) * Math.PI) * 56;
        ctx.quadraticCurveTo(t * w - 16, h * 0.5 - amp, t * w, h * 0.5 - amp * 0.48);
      }
      ctx.lineTo(w, h * 0.5);
      for (let i = 7; i >= 1; i--) {
        const t = i / 8;
        const amp = Math.sin(Math.pow(t, 0.75) * Math.PI) * 56;
        ctx.quadraticCurveTo(t * w - 16, h * 0.5 + amp, t * w, h * 0.5 + amp * 0.48);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#b7dc8c";
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.5);
      ctx.lineTo(w * 0.94, h * 0.5);
      ctx.stroke();
    });
    const leafGeo = makeCurvedRibbonLeafGeo(0.46, 0.20, 0.18, 0.28, 0.22, 16, 6);
    const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.44, side: THREE.DoubleSide, roughness: 0.54 });

    const spots = [[-0.46, 0.26, 1.08], [0.46, 0.24, 1.02], [-0.04, -0.38, 1.14], [0.06, 0.52, 0.96]];
    spots.forEach(([tx, tz, sc], idx) => {
      const tg = new THREE.Group();
      tg.position.set(tx, surfaceY(tx, tz) + 0.032 * sc, tz);
      tg.scale.setScalar(sc);
      const b = new THREE.Mesh(bulbGeo, bulbMat);
      b.castShadow = b.receiveShadow = true;
      tg.add(b);
      const topGrp = new THREE.Group();
      topGrp.position.y = 0.165;
      for (let l = 0; l < 9; l++) {
        const a = (l / 9) * Math.PI * 2 + idx * 0.5;
        const lm = new THREE.Mesh(leafGeo, leafMat);
        lm.rotation.set(0, -a, l % 2 === 0 ? 0.72 : 1.06);
        lm.scale.setScalar(l % 2 === 0 ? 1.0 : 0.78);
        lm.castShadow = true;
        topGrp.add(lm);
      }
      tg.add(topGrp);
      windClusters.push({ group: topGrp, baseQuat: topGrp.quaternion.clone(), phase: idx * 1.4, amp: 0.028 });
      group.add(tg);
    });

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 14. BEETROOT (Beta vulgaris) — 4 ruby-burgundy roots w/ crimson-veined leaves
  // =========================================================================
  function buildBeetroot() {
    const r = mulberry32(3114);
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const { surfaceY } = addGardenBed(group, 1.40, 0.08, 3114, 128);

    const rootTex = makePaintedTex(256, 256, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#4c0d20");
      g.addColorStop(0.5, "#6e132d");
      g.addColorStop(1, "#4a0c1e");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 65; i++) {
        ctx.strokeStyle = r() < 0.5 ? "rgba(138,32,62,0.28)" : "rgba(68,42,30,0.28)";
        ctx.lineWidth = 1.6;
        const yy = r() * h;
        ctx.beginPath();
        ctx.moveTo(0, yy);
        ctx.lineTo(w, yy);
        ctx.stroke();
      }
    });
    const rootMat = new THREE.MeshStandardMaterial({ map: rootTex, roughness: 0.56 });
    const rootGeo = makeRawLathe((t) => {
      if (t < 0.25) return [0.004 + (t / 0.25) * 0.028, -0.14 + (t / 0.25) * 0.06];
      const u = (t - 0.25) / 0.75;
      return [Math.sin(u * Math.PI) * 0.148, -0.08 + (1 - Math.cos(u * Math.PI)) * 0.118];
    }, 26, 20);

    const petMat = new THREE.MeshStandardMaterial({ color: 0xc9184a, roughness: 0.38 });
    const leafTex = makePaintedTex(192, 192, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, h, 0, 0);
      g.addColorStop(0, "#1c4a21");
      g.addColorStop(0.7, "#245d28");
      g.addColorStop(1, "#326e2d");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#d91e5b";
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h);
      ctx.lineTo(w * 0.5, h * 0.10);
      ctx.lineWidth = 2.8;
      for (let i = 1; i <= 6; i++) {
        const yy = h * (1 - i * 0.13);
        ctx.moveTo(w * 0.5, yy);
        ctx.quadraticCurveTo(w * 0.28, yy - 12, w * 0.10, yy - 24);
        ctx.moveTo(w * 0.5, yy);
        ctx.quadraticCurveTo(w * 0.72, yy - 12, w * 0.90, yy - 24);
      }
      ctx.stroke();
    });
    const bladeGeo = makeOvalLeafGeo(0.29, 0.19, 0.045, 0.075, 0.24, 0.012, 10, 6);
    const bladeMat = new THREE.MeshPhysicalMaterial({ map: leafTex, roughness: 0.34, clearcoat: 0.46, side: THREE.DoubleSide });

    const spots = [[-0.44, 0.28, 1.06], [0.46, 0.22, 1.02], [-0.04, -0.38, 1.12], [0.06, 0.50, 0.98]];
    spots.forEach(([bx, bz, sc], idx) => {
      const bg = new THREE.Group();
      bg.position.set(bx, surfaceY(bx, bz) + 0.034 * sc, bz);
      bg.scale.setScalar(sc);
      const rm = new THREE.Mesh(rootGeo, rootMat);
      rm.castShadow = rm.receiveShadow = true;
      bg.add(rm);

      const top = new THREE.Group();
      top.position.y = 0.148;
      for (let l = 0; l < 9; l++) {
        const a = (l / 9) * Math.PI * 2 + idx * 0.6;
        const spread = l % 2 === 0 ? 0.18 : 0.10;
        const h = l % 2 === 0 ? 0.24 : 0.30;
        const pts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(Math.cos(a) * spread * 0.5, h * 0.62, Math.sin(a) * spread * 0.5), new THREE.Vector3(Math.cos(a) * spread, h, Math.sin(a) * spread)];
        const pm = new THREE.Mesh(createTaperedStem(pts, 0.012, 0.007, 8, 6).geo, petMat);
        pm.castShadow = true;
        top.add(pm);
        const bm = new THREE.Mesh(bladeGeo, bladeMat);
        bm.position.copy(pts[2]);
        bm.rotation.set(0, -a, l % 2 === 0 ? 0.42 : 0.82);
        bm.castShadow = true;
        top.add(bm);
      }
      bg.add(top);
      windClusters.push({ group: top, baseQuat: top.quaternion.clone(), phase: idx * 1.7, amp: 0.026 });
      group.add(bg);
    });

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 15. SWEET CORN (Zea mays convar. saccharata) — Instanced bicolor 3D kernels
  // =========================================================================
  function buildSweetCorn() {
    const r = mulberry32(3115);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const { surfaceY } = addGardenBed(group, 1.56, 0.08, 3115, 110);

    const stalkMat = new THREE.MeshStandardMaterial({ color: 0x5c9b31, roughness: 0.58 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x4c8d2a, roughness: 0.48, side: THREE.DoubleSide });
    const huskMat = new THREE.MeshStandardMaterial({ color: 0x6ea63a, roughness: 0.54, side: THREE.DoubleSide });
    const cobMat = new THREE.MeshStandardMaterial({ color: 0xf4dc76, roughness: 0.42 });
    const silkMat = new THREE.MeshStandardMaterial({ color: 0xd99f3c, roughness: 0.64 });
    const tasselMat = new THREE.MeshStandardMaterial({ color: 0xd8b55c, roughness: 0.82 });

    const strapGeo = makeCurvedRibbonLeafGeo(0.96, 0.125, 0.24, 0.46, 0.24, 14, 4);
    const huskGeo = makeCurvedRibbonLeafGeo(0.30, 0.105, 0.06, 0.115, 0.24, 10, 4);
    const cobGeo = makeRawLathe((t) => [Math.sin(t * Math.PI) * (0.048 + 0.011 * (1 - t)), -Math.cos(t * Math.PI) * 0.122], 14, 12);
    const kGeo = raw(() => new THREE.SphereGeometry(0.0108, 6, 5)); // 48 tris per kernel!
    const kMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.20, clearcoat: 0.68, clearcoatRoughness: 0.16 });
    const kRows = 14, kCols = 12; // 168 kernels/ear × 6 ears = 1,008 kernels (~48k tris)

    const stalks = [
      { x: -0.44, z: 0.26, h: 2.38, ears: [0.46, 0.60] },
      { x: 0.42, z: 0.28, h: 2.26, ears: [0.48, 0.62] },
      { x: -0.34, z: -0.36, h: 2.52, ears: [0.52] },
      { x: 0.38, z: -0.34, h: 2.42, ears: [0.50] }
    ];
    const totalEars = stalks.reduce((s, st) => s + st.ears.length, 0);
    const kInst = new THREE.InstancedMesh(kGeo, kMat, totalEars * kRows * kCols);
    const dum = new THREE.Object3D(), col = new THREE.Color();
    let ki = 0;

    stalks.forEach((st, sIdx) => {
      const sy = surfaceY(st.x, st.z);
      const pts = [
        new THREE.Vector3(st.x, sy - 0.03, st.z),
        new THREE.Vector3(st.x + rr(-0.04, 0.04), sy + st.h * 0.52, st.z + rr(-0.04, 0.04)),
        new THREE.Vector3(st.x + rr(-0.07, 0.07), sy + st.h, st.z + rr(-0.07, 0.07))
      ];
      const { geo, curve } = createTaperedStem(pts, 0.038, 0.015, 16, 10);
      const sm = new THREE.Mesh(geo, stalkMat);
      sm.castShadow = true;
      group.add(sm);

      // Alternating strap leaves
      for (let l = 0; l < 8; l++) {
        const lt = 0.20 + (l / 7) * 0.68;
        const lp = curve.getPoint(lt);
        const la = sIdx * 0.9 + l * Math.PI * 0.88 + rr(-0.18, 0.18);
        const lg = new THREE.Group();
        lg.position.copy(lp);
        lg.rotation.set(0, la, 0.42 + (1 - lt) * 0.16);
        const lm = new THREE.Mesh(strapGeo, leafMat);
        lm.scale.set(THREE.MathUtils.lerp(1.06, 0.64, lt), 1, 1);
        lm.castShadow = true;
        lg.add(lm);
        group.add(lg);
        if (l % 2 === 0) windClusters.push({ group: lg, baseQuat: lg.quaternion.clone(), phase: sIdx + l, amp: 0.028 });
      }

      // Peeled-back husked sweet corn ears with bicolor butter-cream & bright gold 3D kernels
      st.ears.forEach((et, eIdx) => {
        const ep = curve.getPoint(et);
        const eAz = Math.atan2(-st.z, st.x) + (eIdx === 0 ? -0.35 : 1.65);
        const earGrp = new THREE.Group();
        earGrp.position.copy(ep);
        earGrp.rotation.set(0, eAz, -0.52);
        const cob = new THREE.Mesh(cobGeo, cobMat);
        cob.position.set(0.085, 0.165, 0);
        cob.castShadow = true;
        earGrp.add(cob);

        earGrp.updateMatrixWorld(true);
        const localPos = new THREE.Vector3();
        for (let kr = 0; kr < kRows; kr++) {
          const t = 0.11 + (kr / (kRows - 1)) * 0.79;
          const a = t * Math.PI;
          const rad = Math.sin(a) * (0.049 + 0.011 * (1 - t));
          const ky = 0.165 - Math.cos(a) * 0.122;
          for (let kc = 0; kc < kCols; kc++) {
            const ang = ((kc + (kr % 2) * 0.35) / kCols) * Math.PI * 2;
            localPos.set(0.085 + Math.cos(ang) * rad, ky, Math.sin(ang) * rad).applyMatrix4(earGrp.matrixWorld);
            dum.position.copy(localPos);
            dum.rotation.set(0, -ang + eAz, -0.52);
            dum.scale.set(0.84, 0.88, 1.06);
            dum.updateMatrix();
            kInst.setMatrixAt(ki, dum.matrix);
            // Distinct glistening bicolor sweet corn: ~34% butter-cream white kernels amid vivid sweet gold
            const bv = r();
            col.setHex(bv < 0.34 ? 0xfff7cf : (bv < 0.72 ? 0xffe042 : 0xf4c41c));
            kInst.setColorAt(ki, col);
            ki++;
          }
        }

        for (let h = 0; h < 4; h++) {
          const hAng = 1.1 + h * 1.15;
          const hb = new THREE.Mesh(huskGeo, huskMat);
          hb.position.set(0.085 + Math.cos(hAng) * 0.036, 0.052, Math.sin(hAng) * 0.036);
          hb.rotation.set(0, -hAng, h === 0 || h === 3 ? 0.86 : 1.22);
          hb.castShadow = true;
          earGrp.add(hb);
        }
        for (let sk = 0; sk < 10; sk++) {
          const sa = (sk / 10) * Math.PI * 2;
          const sp = new THREE.CatmullRomCurve3([
            new THREE.Vector3(0.085 + Math.cos(sa) * 0.010, 0.278, Math.sin(sa) * 0.010),
            new THREE.Vector3(0.085 + Math.cos(sa) * 0.032, 0.33 + r() * 0.02, Math.sin(sa) * 0.032),
            new THREE.Vector3(0.085 + Math.cos(sa) * 0.068, 0.26 - r() * 0.05, Math.sin(sa) * 0.068)
          ]);
          earGrp.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(sp, 6, 0.0022, 4, false)), silkMat));
        }
        group.add(earGrp);
      });

      const top = curve.getPoint(1.0);
      for (let t = 0; t < 6; t++) {
        const br = new THREE.Mesh(raw(() => new THREE.ConeGeometry(0.014, 0.30, 5)), tasselMat);
        br.position.set(top.x, top.y + 0.14, top.z);
        br.rotation.set(t === 0 ? 0 : 0.48, (t / 5) * Math.PI * 2, 0);
        group.add(br);
      }
    });
    kInst.instanceMatrix.needsUpdate = true;
    kInst.instanceColor.needsUpdate = true;
    group.add(kInst);

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // 16. SWEET MELON (Cucumis melo) — 3 netted cantaloupes + 1 peach halved wedge
  // =========================================================================
  function makeMelonWedge(rOuter, lenScale, rindMat, pithMat, fleshMat, seedMat, isWatermelon, rng) {
    // Clean hemisphere dome + flat cut top face
    const hemiGrp = new THREE.Group();
    const shellGeo = raw(() => new THREE.SphereGeometry(rOuter, 28, 18, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5));
    shellGeo.scale(1.0, 0.82, lenScale);
    const shell = new THREE.Mesh(shellGeo, rindMat);
    shell.castShadow = shell.receiveShadow = true;
    hemiGrp.add(shell);

    const pithGeo = raw(() => new THREE.CircleGeometry(rOuter * 0.992, 30));
    pithGeo.rotateX(-Math.PI * 0.5);
    pithGeo.scale(1.0, 1.0, lenScale);
    const pithM = new THREE.Mesh(pithGeo, pithMat);
    pithM.position.y = 0.001;
    hemiGrp.add(pithM);

    const flGeo = raw(() => new THREE.CircleGeometry(rOuter * (isWatermelon ? 0.89 : 0.87), 30));
    flGeo.rotateX(-Math.PI * 0.5);
    flGeo.scale(1.0, 1.0, lenScale);
    const flM = new THREE.Mesh(flGeo, fleshMat);
    flM.position.y = 0.003;
    flM.receiveShadow = true;
    hemiGrp.add(flM);

    if (!isWatermelon) {
      // Recessed warm amber seed cavity in cantaloupe center
      const cavGeo = raw(() => new THREE.SphereGeometry(rOuter * 0.44, 18, 10, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5));
      cavGeo.scale(1.0, 0.36, lenScale);
      const cavMat = new THREE.MeshStandardMaterial({ color: 0xdf8238, roughness: 0.42, side: THREE.BackSide });
      const cav = new THREE.Mesh(cavGeo, cavMat);
      cav.position.y = 0.004;
      hemiGrp.add(cav);
      const sGeo = raw(() => new THREE.SphereGeometry(0.011, 7, 5));
      sGeo.scale(0.55, 0.38, 1.45);
      for (let s = 0; s < 18; s++) {
        const a = (s / 18) * Math.PI * 2 + rng() * 0.25;
        const rad = rOuter * (0.14 + rng() * 0.24);
        const sm = new THREE.Mesh(sGeo, seedMat);
        sm.position.set(Math.cos(a) * rad, 0.006, Math.sin(a) * rad * lenScale);
        sm.rotation.y = -a + Math.PI * 0.5;
        hemiGrp.add(sm);
      }
    } else {
      // Teardrop glossy black watermelon seed pips ringed across juicy crimson face
      const sGeo = raw(() => new THREE.SphereGeometry(0.011, 7, 5));
      sGeo.scale(0.62, 0.34, 1.38);
      for (let s = 0; s < 22; s++) {
        const a = (s / 22) * Math.PI * 2 + rng() * 0.16;
        const rad = rOuter * (s % 2 === 0 ? 0.56 : 0.40) + (rng() - 0.5) * 0.03;
        const sm = new THREE.Mesh(sGeo, seedMat);
        sm.position.set(Math.cos(a) * rad, 0.006, Math.sin(a) * rad * lenScale);
        sm.rotation.y = -a + Math.PI * 0.5;
        hemiGrp.add(sm);
      }
    }
    return hemiGrp;
  }

  function buildMelonBed(isWatermelon) {
    const r = mulberry32(isWatermelon ? 3117 : 3116);
    const rr = (lo, hi) => lo + (hi - lo) * r();
    const group = new THREE.Group();
    const windClusters = [], windFruits = [], idleParts = [];
    const { surfaceY } = addGardenBed(group, isWatermelon ? 1.82 : 1.66, 0.08, isWatermelon ? 3117 : 3116, 128);

    const leafMat = makePalmateLeafMat(
      isWatermelon ? "#1d5620" : "#2f6e27",
      isWatermelon ? "#34782d" : "#4f9438",
      "#9bc87d",
      isWatermelon ? 5 : 3,
      false
    );
    const leafGeo = raw(() => {
      const g = new THREE.PlaneGeometry(isWatermelon ? 0.36 : 0.32, isWatermelon ? 0.36 : 0.32, 6, 6);
      g.rotateX(-Math.PI * 0.5);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const d = Math.hypot(p.getX(i), p.getZ(i));
        p.setY(i, 0.025 * d - 0.25 * d * d);
      }
      g.computeVertexNormals();
      return g;
    });

    for (let v = 0; v < 7; v++) {
      const az = (v / 7) * Math.PI * 2 + 0.25;
      const len = isWatermelon ? rr(1.26, 1.56) : rr(1.12, 1.42);
      const pts = [];
      for (let k = 0; k <= 5; k++) {
        const t = k / 5;
        const w = Math.sin(t * Math.PI * 2.2 + v) * 0.18 * t;
        const px = Math.cos(az) * t * len - Math.sin(az) * w;
        const pz = Math.sin(az) * t * len + Math.cos(az) * w;
        pts.push(new THREE.Vector3(px, surfaceY(px, pz) + 0.025, pz));
      }
      const { geo, curve } = createTaperedStem(pts, 0.018, 0.006, 16, 6);
      const vm = new THREE.Mesh(geo, stemGreenMat);
      vm.castShadow = true;
      group.add(vm);

      for (let l = 1; l <= 6; l++) {
        const lp = curve.getPoint(l / 6.5);
        const side = l % 2 === 0 ? 1 : -1;
        const lm = new THREE.Mesh(leafGeo, leafMat);
        lm.position.set(lp.x + Math.cos(az + side * 1.4) * 0.14, lp.y + 0.075, lp.z + Math.sin(az + side * 1.4) * 0.14);
        lm.rotation.set(rr(-0.26, 0.26), -az + side * 1.2, rr(-0.26, 0.26));
        lm.scale.setScalar(rr(0.75, 1.15));
        lm.castShadow = lm.receiveShadow = true;
        group.add(lm);
        if (l % 2 === 0) {
          addHelicalTendril(group, lp.clone().add(new THREE.Vector3(0, 0.03, 0)), new THREE.Vector3(Math.cos(az - side * 1.3), 0.35, Math.sin(az - side * 1.3)), 0.24, 0.024, 4.2, stemGreenMat);
        }
      }
    }

    let rindMat, pithMat, fleshMat, seedMat;
    if (!isWatermelon) {
      const albedo = makePaintedTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = "#d9c292";
        ctx.fillRect(0, 0, w, h);
        for (let s = 0; s < 10; s++) {
          ctx.fillStyle = "rgba(118,142,88,0.44)";
          ctx.fillRect((s / 10) * w, 0, 7, h);
        }
        ctx.strokeStyle = "rgba(239,226,196,0.72)";
        ctx.lineWidth = 1.6;
        for (let i = 0; i < 240; i++) {
          const x = r() * w, y = r() * h, ang = r() * Math.PI;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.cos(ang) * 24, y + Math.sin(ang) * 24);
          ctx.stroke();
        }
      });
      const bump = makePaintedTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = "#6c6c6c";
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = "#e0e0e0";
        ctx.lineWidth = 2;
        for (let i = 0; i < 260; i++) {
          const x = r() * w, y = r() * h, ang = r() * Math.PI;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.cos(ang) * 24, y + Math.sin(ang) * 24);
          ctx.stroke();
        }
      }, 1, 1, false);
      rindMat = new THREE.MeshStandardMaterial({ map: albedo, bumpMap: bump, bumpScale: 0.018, roughness: 0.78 });
      pithMat = new THREE.MeshStandardMaterial({ color: 0xc2d89a, roughness: 0.56 });
      fleshMat = new THREE.MeshStandardMaterial({ color: 0xf6a360, roughness: 0.36 });
      seedMat = new THREE.MeshStandardMaterial({ color: 0xf4e3b2, roughness: 0.52 });
    } else {
      const albedo = makePaintedTex(256, 256, (ctx, w, h) => {
        ctx.fillStyle = "#164920";
        ctx.fillRect(0, 0, w, h);
        for (let s = 0; s < 12; s++) {
          const sx = (s / 12) * w;
          ctx.strokeStyle = "#8bc852";
          ctx.lineWidth = 7.5;
          ctx.beginPath();
          for (let y = 0; y <= h; y += 12) {
            const wx = sx + Math.sin(y * 0.14 + s * 1.4) * 5.2;
            if (y === 0) ctx.moveTo(wx, y);
            else ctx.lineTo(wx, y);
          }
          ctx.stroke();
        }
      });
      rindMat = new THREE.MeshPhysicalMaterial({ map: albedo, roughness: 0.18, clearcoat: 0.88, clearcoatRoughness: 0.12 });
      pithMat = new THREE.MeshStandardMaterial({ color: 0xeef5dc, roughness: 0.48 });
      fleshMat = new THREE.MeshPhysicalMaterial({ color: 0xe4293c, roughness: 0.26, clearcoat: 0.45, clearcoatRoughness: 0.24 });
      seedMat = new THREE.MeshPhysicalMaterial({ color: 0x181312, roughness: 0.18, clearcoat: 0.8 });
    }

    const melonGeo = raw(() => new THREE.SphereGeometry(isWatermelon ? 0.34 : 0.27, 36, 24));
    const mp = melonGeo.attributes.position;
    for (let i = 0; i < mp.count; i++) {
      const x = mp.getX(i), y = mp.getY(i), z = mp.getZ(i);
      const th = Math.atan2(z, x);
      const seam = isWatermelon ? 1.0 : (1.0 - 0.026 * Math.pow(Math.abs(Math.cos(th * 5)), 8));
      mp.setXYZ(i, x * seam, y * (isWatermelon ? 0.90 : 0.94), z * seam * (isWatermelon ? 1.32 : 1.06));
    }
    melonGeo.computeVertexNormals();

    const placements = isWatermelon
      ? [[-0.58, -0.18, 0.35, 1.04], [0.58, -0.12, -0.45, 0.98], [-0.04, -0.68, 1.25, 0.94]]
      : [[-0.52, -0.10, 0.3, 1.04], [0.52, -0.06, -0.5, 0.98], [-0.02, -0.58, 0.9, 1.0]];
    const radY = isWatermelon ? 0.28 : 0.235;
    placements.forEach(([mx, mz, ry, sc]) => {
      const m = new THREE.Mesh(melonGeo, rindMat);
      m.position.set(mx, surfaceY(mx, mz) + radY * sc, mz);
      m.rotation.set(0.06, ry, 0.04);
      m.scale.setScalar(sc);
      m.castShadow = m.receiveShadow = true;
      group.add(m);
      const st = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.012, 0.018, 0.065, 6)), darkStemGreenMat);
      st.position.set(mx, surfaceY(mx, mz) + radY * sc * 1.98, mz);
      st.rotation.z = 0.28;
      group.add(st);
    });

    // 1 neatly angled halved melon wedge resting forward revealing juicy interior flesh!
    const wedge = makeMelonWedge(isWatermelon ? 0.31 : 0.255, isWatermelon ? 1.24 : 1.05, rindMat, pithMat, fleshMat, seedMat, isWatermelon, r);
    wedge.position.set(0.08, surfaceY(0.08, 0.66) + (isWatermelon ? 0.29 : 0.235), 0.66);
    wedge.rotation.set(0.32, -0.26, -0.12);
    group.add(wedge);

    return { group, windClusters, windFruits, idleParts };
  }

  // =========================================================================
  // REGISTER 17 EXTRA VEGETABLE SPECIES
  // =========================================================================
  window.VEGGIE_SPECIES = window.VEGGIE_SPECIES || {};
  Object.assign(window.VEGGIE_SPECIES, {
    potato: {
      name: "Potato",
      latin: "Solanum tuberosum",
      color: "#c29252",
      camera: { theta: 0.26, phi: 1.20, radius: 3.1, target: [0.05, 0.42, 0.08] },
      build: buildPotato
    },
    sweet_potato: {
      name: "Sweet Potato",
      latin: "Ipomoea batatas",
      color: "#bd503d",
      camera: { theta: 0.28, phi: 1.16, radius: 3.35, target: [0.05, 0.32, 0.12] },
      build: buildSweetPotato
    },
    garlic: {
      name: "Garlic",
      latin: "Allium sativum",
      color: "#dfd0dc",
      camera: { theta: 0.32, phi: 1.24, radius: 2.75, target: [0.05, 0.44, 0.05] },
      build: buildGarlic
    },
    lettuce: {
      name: "Lettuce",
      latin: "Lactuca sativa",
      color: "#80c444",
      camera: { theta: 0.34, phi: 1.12, radius: 2.85, target: [0.04, 0.30, 0] },
      build: buildLettuce
    },
    spinach: {
      name: "Spinach",
      latin: "Spinacia oleracea",
      color: "#226328",
      camera: { theta: 0.34, phi: 1.14, radius: 2.85, target: [0.04, 0.28, 0] },
      build: buildSpinach
    },
    cauliflower: {
      name: "Cauliflower",
      latin: "Brassica oleracea var. botrytis",
      color: "#f2ecd8",
      camera: { theta: 0.32, phi: 1.12, radius: 3.05, target: [0.04, 0.36, 0] },
      build: buildCauliflower
    },
    zucchini: {
      name: "Zucchini",
      latin: "Cucurbita pepo",
      color: "#1e5c26",
      camera: { theta: 0.30, phi: 1.22, radius: 3.45, target: [0.08, 0.48, 0.05] },
      build: buildZucchini
    },
    chili_pepper: {
      name: "Chili Pepper",
      latin: "Capsicum annuum",
      color: "#db1818",
      camera: { theta: 0.28, phi: 1.30, radius: 3.05, target: [0.06, 0.62, 0] },
      build: buildChiliPepper
    },
    okra: {
      name: "Okra",
      latin: "Abelmoschus esculentus",
      color: "#439132",
      camera: { theta: 0.28, phi: 1.36, radius: 4.15, target: [0.08, 0.96, 0] },
      build: buildOkra
    },
    asparagus: {
      name: "Asparagus",
      latin: "Asparagus officinalis",
      color: "#4d8734",
      camera: { theta: 0.32, phi: 1.28, radius: 2.85, target: [0.04, 0.54, 0] },
      build: buildAsparagus
    },
    celery: {
      name: "Celery",
      latin: "Apium graveolens",
      color: "#90c74e",
      camera: { theta: 0.32, phi: 1.24, radius: 3.0, target: [0.04, 0.48, 0] },
      build: buildCelery
    },
    artichoke: {
      name: "Artichoke",
      latin: "Cynara cardunculus",
      color: "#6b8868",
      camera: { theta: 0.30, phi: 1.28, radius: 3.65, target: [0.06, 0.66, 0.04] },
      build: buildArtichoke
    },
    turnip: {
      name: "Turnip",
      latin: "Brassica rapa",
      color: "#b4348e",
      camera: { theta: 0.32, phi: 1.22, radius: 2.75, target: [0.05, 0.38, 0.04] },
      build: buildTurnip
    },
    beetroot: {
      name: "Beetroot",
      latin: "Beta vulgaris",
      color: "#8f173c",
      camera: { theta: 0.32, phi: 1.22, radius: 2.75, target: [0.05, 0.38, 0.04] },
      build: buildBeetroot
    },
    sweet_corn: {
      name: "Sweet Corn",
      latin: "Zea mays convar. saccharata",
      color: "#fae055",
      camera: { theta: 0.28, phi: 1.40, radius: 5.25, target: [0.12, 1.32, 0] },
      build: buildSweetCorn
    },
    sweet_melon: {
      name: "Sweet Melon",
      latin: "Cucumis melo",
      color: "#e2b878",
      camera: { theta: 0.26, phi: 1.14, radius: 3.45, target: [0.06, 0.32, 0.14] },
      build: () => buildMelonBed(false)
    },
    watermelon: {
      name: "Watermelon",
      latin: "Citrullus lanatus",
      color: "#226b2c",
      camera: { theta: 0.26, phi: 1.14, radius: 3.85, target: [0.06, 0.36, 0.16] },
      build: () => buildMelonBed(true)
    }
  });
})();

(() => {
  "use strict";

  const HP = window.HP;
  const GROUND_Y = 0.155;

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      let t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makePaintedTexture(w, h, drawFn) {
    const scale = w < 256 ? 2 : 1;
    const cw = Math.min(512, w * scale);
    const ch = Math.min(512, h * scale);
    const c = document.createElement("canvas");
    c.width = cw;
    c.height = ch;
    const ctx = c.getContext("2d");
    ctx.clearRect(0, 0, cw, ch);
    ctx.save();
    ctx.scale(cw / w, ch / h);
    drawFn(ctx, w, h);
    ctx.restore();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  function hexToRgb01(hex) {
    return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
  }

  // Smooth parallel-transport tapered organic limb / neck / horn / tail with welded seams & multi-ring rounded caps
  function createTaperedLimb(points, rStart, rEnd, tubularSegs = 28, radialSegs = 24, opts = {}) {
    const tSegs = Math.max(12, Math.round(tubularSegs * (HP ? HP.preset().segScale : 1)));
    const rSegs = Math.max(12, Math.round(radialSegs * (HP ? HP.preset().segScale : 1)));
    const vecPts = points.map((pt) => (pt && pt.isVector3) ? pt : new THREE.Vector3(pt[0], pt[1], pt[2]));
    const curve = new THREE.CatmullRomCurve3(vecPts);
    const sampled = curve.getPoints(tSegs);
    const tangents = sampled.map((_, i) => {
      const p0 = sampled[Math.max(0, i - 1)];
      const p1 = sampled[Math.min(tSegs, i + 1)];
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

    for (let i = 1; i <= tSegs; i++) {
      const q = new THREE.Quaternion().setFromUnitVectors(tangents[i - 1], tangents[i]);
      n = n.clone().applyQuaternion(q).normalize();
      b = new THREE.Vector3().crossVectors(tangents[i], n).normalize();
      normals.push(n);
      binormals.push(b);
    }

    const positions = [];
    const uvs = [];
    const indices = [];
    const flatX = opts.flatX ?? 1.0;
    const flatZ = opts.flatZ ?? 1.0;
    const ridgeAmp = opts.ridgeAmp ?? 0;
    const ridgeFreq = opts.ridgeFreq ?? 30;
    const fluteCount = opts.fluteCount ?? 0;
    const fluteAmp = opts.fluteAmp ?? 0;
    const twist = opts.twist ?? 0;
    const bulgeFn = opts.bulgeFn || null;
    const uvU = opts.uvU ?? 1;
    const uvV = opts.uvV ?? 1;

    const pushRing = (center, nr, bn, radius, t, offsetAlongTan = 0, tan = null) => {
      const tw = twist * t;
      for (let j = 0; j <= rSegs; j++) {
        const uFrac = j / rSegs;
        const theta = uFrac * Math.PI * 2;
        const flute = fluteCount > 0 ? (1 + fluteAmp * Math.cos(theta * fluteCount + tw)) : 1;
        const c = Math.cos(theta + tw * 0.25) * flatX * flute;
        const s = Math.sin(theta + tw * 0.25) * flatZ * flute;
        const ox = tan ? tan.x * offsetAlongTan : 0;
        const oy = tan ? tan.y * offsetAlongTan : 0;
        const oz = tan ? tan.z * offsetAlongTan : 0;
        positions.push(
          center.x + ox + radius * (c * nr.x + s * bn.x),
          center.y + oy + radius * (c * nr.y + s * bn.y),
          center.z + oz + radius * (c * nr.z + s * bn.z)
        );
        uvs.push(uFrac * uvU, t * uvV);
      }
    };

    const stride = rSegs + 1;
    let ringCount = 0;
    const startR = rStart * (bulgeFn ? bulgeFn(0) : 1);
    const endR = rEnd * (bulgeFn ? bulgeFn(1) : 1);
    const capRings = opts.capEnds === false ? 0 : 3;

    if (capRings > 0) {
      for (let c = capRings; c >= 1; c--) {
        const a = (c / capRings) * (Math.PI * 0.5);
        pushRing(sampled[0], normals[0], binormals[0], Math.max(0.0002, startR * Math.cos(a)), 0, -startR * 0.48 * Math.sin(a), tangents[0]);
        ringCount++;
      }
    }

    for (let i = 0; i <= tSegs; i++) {
      const t = i / tSegs;
      let radius = THREE.MathUtils.lerp(rStart, rEnd, t);
      if (bulgeFn) radius *= bulgeFn(t);
      if (ridgeAmp > 0) {
        const fade = Math.sin(Math.pow(t, 0.7) * Math.PI);
        radius *= 1 + ridgeAmp * fade * Math.sin(t * Math.PI * ridgeFreq);
      }
      pushRing(sampled[i], normals[i], binormals[i], Math.max(0.0002, radius), t);
      ringCount++;
    }

    if (capRings > 0) {
      for (let c = 1; c <= capRings; c++) {
        const a = (c / capRings) * (Math.PI * 0.5);
        pushRing(sampled[tSegs], normals[tSegs], binormals[tSegs], Math.max(0.0002, endR * Math.cos(a)), 1, endR * 0.48 * Math.sin(a), tangents[tSegs]);
        ringCount++;
      }
    }

    for (let i = 0; i < ringCount - 1; i++) {
      for (let j = 0; j < rSegs; j++) {
        const a = i * stride + j;
        const bIdx = (i + 1) * stride + j;
        const c = (i + 1) * stride + (j + 1);
        const d = i * stride + (j + 1);
        indices.push(a, d, bIdx, d, c, bIdx);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    // Weld seam normals across j = 0 and j = rSegs
    const normAttr = geo.attributes.normal;
    for (let i = 0; i < ringCount; i++) {
      const a = i * stride;
      const bIdx = i * stride + rSegs;
      const nx = normAttr.getX(a) + normAttr.getX(bIdx);
      const ny = normAttr.getY(a) + normAttr.getY(bIdx);
      const nz = normAttr.getZ(a) + normAttr.getZ(bIdx);
      const len = Math.hypot(nx, ny, nz) || 1;
      normAttr.setXYZ(a, nx / len, ny / len, nz / len);
      normAttr.setXYZ(bIdx, nx / len, ny / len, nz / len);
    }
    normAttr.needsUpdate = true;
    geo.userData.hpUpgraded = true;
    return { geo, curve };
  }

  function makeLathe(profileFn, radialSegs = 40, steps = 32) {
    const rSegs = Math.max(16, Math.round(radialSegs * (HP ? HP.preset().segScale : 1)));
    const sCount = Math.max(12, Math.round(steps * (HP ? HP.preset().segScale : 1)));
    const pts = [];
    for (let i = 0; i <= sCount; i++) {
      const t = i / sCount;
      const [r, y] = profileFn(t);
      pts.push(new THREE.Vector2(Math.max(0.0006, r), y));
    }
    return HP ? HP.raw(() => new HP.Orig.LatheGeometry(pts, rSegs)) : new THREE.LatheGeometry(pts, rSegs);
  }

  // Legacy helper kept at super-high resolution for backward compatibility
  function createQuadrupedTorso(len, width, height, opts = {}) {
    const geo = HP ? HP.raw(() => new HP.Orig.SphereGeometry(1, 72, 52)) : new THREE.SphereGeometry(1, 72, 52);
    const pos = geo.attributes.position;
    const chestBoost = opts.chestBoost ?? 0.09;
    const bellyDrop = opts.bellyDrop ?? 0.06;
    const rumpDrop = opts.rumpDrop ?? 0.04;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const shoulder = 0.065 * Math.exp(-((z - 0.56) ** 2) * 14) * Math.exp(-((y - 0.12) ** 2) * 4);
      const haunch = 0.055 * Math.exp(-((z + 0.58) ** 2) * 12) * Math.exp(-((y - 0.06) ** 2) * 4);
      const flank = -0.08 * Math.exp(-((z + 0.14) ** 2) * 9);
      const wScale = 1.0 + chestBoost * Math.max(0, z) + shoulder + haunch + flank;
      let yOut = y * height * 0.5;
      if (y < 0) yOut -= bellyDrop * height * (1 - z * z * 0.6) * (-y);
      if (z < -0.35 && y > 0) yOut -= rumpDrop * height * (-z - 0.35);
      // Spine furrow + withers lift
      if (y > 0.32) {
        const withers = 0.055 * height * Math.exp(-((z - 0.48) ** 2) * 16) * (y - 0.32);
        const groove = -0.028 * height * Math.exp(-(x * x) * 26) * (y - 0.32);
        yOut += withers + groove - 0.03 * height * (y - 0.32);
      }
      pos.setXYZ(i, x * width * 0.5 * wScale, yOut, z * len * 0.5);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // Painted radial-fiber glossy iris texture (supports round, vertical feline slit, horizontal ungulate slit)
  const irisTexCache = new Map();
  function getIrisTexture(irisColor, pupilType = "round") {
    const key = `${irisColor}_${pupilType}`;
    if (irisTexCache.has(key)) return irisTexCache.get(key);
    const hexStr = "#" + irisColor.toString(16).padStart(6, "0");
    const c = new THREE.Color(irisColor);
    const darkHex = "#" + c.clone().multiplyScalar(0.32).getHexString();
    const brightHex = "#" + c.clone().lerp(new THREE.Color(0xfff4d0), 0.38).getHexString();
    const r = mulberry32(irisColor ^ 0x51a7);
    const tex = makePaintedTexture(128, 128, (ctx) => {
      const cx = 64, cy = 64;
      const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, 62);
      g.addColorStop(0.0, darkHex);
      g.addColorStop(0.32, brightHex);
      g.addColorStop(0.76, hexStr);
      g.addColorStop(0.94, darkHex);
      g.addColorStop(1.0, "#0b0908");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 110; i++) {
        const a = (i / 110) * Math.PI * 2 + (r() - 0.5) * 0.04;
        ctx.strokeStyle = r() < 0.5 ? "rgba(255,244,214,0.22)" : "rgba(12,8,4,0.26)";
        ctx.lineWidth = 0.8 + r() * 1.4;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14);
        ctx.lineTo(cx + Math.cos(a) * 58, cy + Math.sin(a) * 58);
        ctx.stroke();
      }
      // Crisp limbal ring
      ctx.strokeStyle = "rgba(8,6,5,0.72)";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(cx, cy, 58, 0, Math.PI * 2);
      ctx.stroke();
      // Pupil
      ctx.fillStyle = "#050405";
      ctx.beginPath();
      if (pupilType === "vertical") {
        ctx.ellipse(cx, cy, 8.5, 42, 0, 0, Math.PI * 2);
      } else if (pupilType === "horizontal") {
        if (ctx.roundRect) ctx.roundRect(cx - 29, cy - 11, 58, 22, 10); else ctx.ellipse(cx, cy, 29, 11, 0, 0, Math.PI * 2);
      } else {
        ctx.arc(cx, cy, 24, 0, Math.PI * 2);
      }
      ctx.fill();
      // Subtle iris sparkle fleck
      ctx.fillStyle = "rgba(255,255,255,0.68)";
      ctx.beginPath();
      ctx.ellipse(cx - 16, cy - 17, 7, 4.5, -0.5, 0, Math.PI * 2);
      ctx.fill();
    });
    irisTexCache.set(key, tex);
    return tex;
  }

  // Photoreal sculpted anatomical eye with iris fiber disc, corneal clearcoat dome, eyelids & optional lashes
  function makeEye(radius = 0.022, irisColor = 0x2b1d12, opts = {}) {
    const grp = new THREE.Group();
    const lidColor = opts.lidColor ?? 0x261f1a;
    const pupilType = opts.pupilType || "round";

    const sclera = new THREE.Mesh(
      HP.raw(() => new HP.Orig.SphereGeometry(radius, 26, 20)),
      new THREE.MeshPhysicalMaterial({ color: opts.scleraColor ?? 0xf3ece0, roughness: 0.16, clearcoat: 0.9, clearcoatRoughness: 0.06 })
    );
    grp.add(sclera);

    const irisTex = getIrisTexture(irisColor, pupilType);
    const irisDisk = new THREE.Mesh(
      HP.raw(() => new HP.Orig.SphereGeometry(radius * 0.78, 22, 16)),
      new THREE.MeshStandardMaterial({ color: irisColor, map: irisTex, roughness: 0.12, metalness: 0.04 })
    );
    irisDisk.scale.set(1.0, 1.0, 0.36);
    irisDisk.position.z = radius * 0.62;
    grp.add(irisDisk);

    // Subtle protruding glossy pupil center for depth in angled/clay views
    const pupil = new THREE.Mesh(
      HP.raw(() => new HP.Orig.SphereGeometry(radius * 0.44, 20, 16)),
      new THREE.MeshPhysicalMaterial({ color: 0x060506, roughness: 0.04, clearcoat: 1.0, clearcoatRoughness: 0.02 })
    );
    pupil.position.z = radius * 0.70;
    if (pupilType === "vertical") pupil.scale.set(0.38, 1.18, 0.55);
    else if (pupilType === "horizontal") pupil.scale.set(1.18, 0.50, 0.55);
    else pupil.scale.set(0.92, 0.92, 0.58);
    grp.add(pupil);

    // Refractive glossy outer corneal dome
    const cornea = new THREE.Mesh(
      HP.raw(() => new HP.Orig.SphereGeometry(radius * 0.78, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52)),
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.13,
        roughness: 0.02,
        metalness: 0.0,
        clearcoat: 1.0,
        clearcoatRoughness: 0.01,
        depthWrite: false
      })
    );
    cornea.rotation.x = Math.PI * 0.5;
    cornea.position.z = radius * 0.34;
    grp.add(cornea);

    // Tiny crisp upper-left catchlight dot
    const glint = new THREE.Mesh(
      HP.raw(() => new HP.Orig.SphereGeometry(radius * 0.13, 10, 8)),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    glint.position.set(-radius * 0.22, radius * 0.24, radius * 0.96);
    grp.add(glint);

    if (opts.eyelids !== false) {
      const lidMat = new THREE.MeshStandardMaterial({ color: lidColor, roughness: 0.62 });
      const upperLid = new THREE.Mesh(
        HP.raw(() => new HP.Orig.TorusGeometry(radius * 0.97, radius * 0.22, 12, 26, Math.PI * 1.14)),
        lidMat
      );
      upperLid.rotation.z = -Math.PI * 0.07;
      upperLid.rotation.x = 0.22;
      upperLid.position.z = radius * 0.16;
      grp.add(upperLid);

      const lowerLid = new THREE.Mesh(
        HP.raw(() => new HP.Orig.TorusGeometry(radius * 0.95, radius * 0.16, 10, 22, Math.PI * 1.04)),
        lidMat
      );
      lowerLid.rotation.z = Math.PI - Math.PI * 0.02;
      lowerLid.rotation.x = -0.18;
      lowerLid.position.z = radius * 0.14;
      grp.add(lowerLid);
    }

    if (opts.lashes) {
      const lashMat = new THREE.MeshStandardMaterial({ color: 0x16110d, roughness: 0.55 });
      const lGeo = HP.raw(() => new HP.Orig.ConeGeometry(radius * 0.055, radius * 0.48, 6));
      lGeo.translate(0, radius * 0.24, 0);
      for (let i = 0; i < 6; i++) {
        const a = Math.PI * (0.18 + (i / 5) * 0.64);
        const lm = new THREE.Mesh(lGeo, lashMat);
        lm.position.set(Math.cos(a) * radius * 0.98, Math.sin(a) * radius * 0.98, radius * 0.34);
        lm.rotation.set(0.75, 0, a - Math.PI * 0.5);
        grp.add(lm);
      }
    }

    return grp;
  }

  // Sculpted double-walled concave organic animal ear with rolled helix rim & inner cartilage folds
  function createSculptedEar(opts = {}) {
    const len = opts.len ?? 0.22;
    const width = opts.width ?? 0.11;
    const depth = opts.depth ?? width * 0.42;
    const thick = opts.thickness ?? width * 0.14;
    const segU = opts.segU ?? 18;
    const segV = opts.segV ?? 24;
    const pointiness = opts.pointiness ?? 0.72;
    const curlBack = opts.curlBack ?? 0.14;
    const grp = new THREE.Group();

    const buildShell = (isInner) => {
      const geo = HP.raw(() => new HP.Orig.PlaneGeometry(width, len, segU, segV));
      geo.translate(0, len * 0.5, 0);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i);
        const u = HP.clamp(x / Math.max(1e-5, width * 0.5), -1, 1);
        const v = HP.clamp(y / Math.max(1e-5, len), 0, 1);
        const env = Math.pow(Math.max(0, Math.sin(Math.pow(v, 0.68) * Math.PI)), pointiness);
        const baseTaper = 0.42 + 0.58 * HP.smoothstep(HP.clamp(v * 3.2, 0, 1));
        const wScale = env * baseTaper * (isInner ? 0.84 : 1.0);
        const xOut = x * wScale;
        const cup = (u * u - 1.0) * depth * Math.max(0, Math.sin(v * Math.PI)) * (isInner ? 0.92 : 1.0);
        const arch = -Math.pow(v, 1.9) * len * curlBack;
        // Rolled rim thickness tapering at outer edge + subtle pinna cartilage ridges inside
        const rimProfile = Math.sqrt(Math.max(0.02, 1.0 - u * u)) * Math.max(0, Math.sin(Math.pow(v, 0.5) * Math.PI));
        const ridge = isInner ? Math.sin(u * Math.PI * 3.0) * thick * 0.22 * (1 - v) : 0;
        const zOff = isInner ? (thick * 0.36 * rimProfile + ridge) : (-thick * 0.92 * rimProfile);
        pos.setXYZ(i, xOut, y * (isInner ? 0.92 : 1.0) + (isInner ? len * 0.03 : 0), cup + arch + zOff);
      }
      if (!isInner) {
        // Flip winding? No, outer is DoubleSide shell back offset cleanly
      }
      geo.computeVertexNormals();
      return geo;
    };

    const outerMat = opts.outerMat || new THREE.MeshStandardMaterial({ color: 0x5c4636, roughness: 0.78 });
    const innerMat = opts.innerMat || new THREE.MeshStandardMaterial({ color: 0xdba49a, roughness: 0.72 });
    outerMat.side = THREE.DoubleSide;
    innerMat.side = THREE.DoubleSide;

    const outer = new THREE.Mesh(buildShell(false), outerMat);
    outer.castShadow = true;
    outer.receiveShadow = true;
    grp.add(outer);

    const inner = new THREE.Mesh(buildShell(true), innerMat);
    inner.receiveShadow = true;
    grp.add(inner);

    // Rolled perimeter helix tube sealing the ear edge crisply
    const rimPts = [];
    const rimSamples = 20;
    for (let i = 0; i <= rimSamples; i++) {
      const f = i / rimSamples; // 0 = left base, 0.5 = tip, 1 = right base
      const side = f <= 0.5 ? -1 : 1;
      const v = f <= 0.5 ? f * 2 : (1 - f) * 2;
      const env = Math.pow(Math.max(0, Math.sin(Math.pow(v, 0.68) * Math.PI)), pointiness);
      const baseTaper = 0.42 + 0.58 * HP.smoothstep(HP.clamp(v * 3.2, 0, 1));
      const rx = side * width * 0.5 * env * baseTaper;
      const ry = v * len;
      const rz = -Math.pow(v, 1.9) * len * curlBack;
      rimPts.push(new THREE.Vector3(rx, ry, rz));
    }
    const rimGeo = HP.raw(() => new HP.Orig.TubeGeometry(new THREE.CatmullRomCurve3(rimPts), 30, thick * 0.42, 10, false));
    const rim = new THREE.Mesh(rimGeo, outerMat);
    rim.castShadow = true;
    grp.add(rim);

    // Optional soft tufts nestled near ear opening
    if (opts.tufts) {
      const tuftMat = opts.tuftMat || innerMat;
      const tCount = opts.tufts;
      for (let i = 0; i < tCount; i++) {
        const frac = (i + 0.5) / tCount;
        const pts = [
          new THREE.Vector3((frac - 0.5) * width * 0.42, len * 0.14, -depth * 0.15),
          new THREE.Vector3((frac - 0.5) * width * 0.25, len * 0.34, depth * 0.08),
          new THREE.Vector3((frac - 0.5) * width * 0.08, len * 0.54, depth * 0.02)
        ];
        const { geo } = createTaperedLimb(pts, thick * 0.55, thick * 0.08, 8, 8);
        grp.add(new THREE.Mesh(geo, tuftMat));
      }
    }

    return grp;
  }

  // Sculpted tapered curved hair / mane / tail lock strand with longitudinal flutes
  function createHairLock(points, rStart, rEnd, mat, opts = {}) {
    const { geo } = createTaperedLimb(points, rStart, rEnd, opts.tSegs ?? opts.tubularSegs ?? 16, opts.rSegs ?? opts.radialSegs ?? 10, {
      flatX: opts.flatX ?? 1.45,
      flatZ: opts.flatZ ?? 0.62,
      fluteCount: opts.fluteCount ?? 4,
      fluteAmp: opts.fluteAmp ?? 0.18,
      twist: opts.twist ?? 1.4,
      bulgeFn: (t) => 0.78 + 0.42 * Math.sin(Math.pow(t, 0.55) * Math.PI)
    });
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  // Sculpted curved annulated keratin horn
  function createHorn(points, rStart, rEnd, mat, opts = {}) {
    const { geo } = createTaperedLimb(points, rStart, rEnd, opts.tSegs ?? opts.tubularSegs ?? 42, opts.rSegs ?? opts.radialSegs ?? 24, {
      flatX: opts.flatX ?? 0.92,
      flatZ: opts.flatZ ?? 1.12,
      ridgeAmp: opts.ridgeAmp ?? 0.055,
      ridgeFreq: opts.ridgeFreq ?? 34,
      fluteCount: 3,
      fluteAmp: 0.03,
      bulgeFn: (t) => Math.pow(1 - t * 0.88, 0.35)
    });
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  // Sculpted realistic split cloven hoof seated cleanly on GROUND_Y
  function addClovenHoof(parent, x, z, radius, height, hoofMat, dewMat, bandMat) {
    const grp = new THREE.Group();
    grp.position.set(x, GROUND_Y, z);

    const toeProfile = (t) => {
      const r = THREE.MathUtils.lerp(radius * 0.56, radius * 0.42, Math.pow(t, 0.85));
      const rimFlare = Math.exp(-t * 14) * radius * 0.05;
      const crownRoll = t > 0.86 ? Math.cos(((t - 0.86) / 0.14) * Math.PI * 0.5) * 0.92 + 0.08 : 1;
      return [(r + rimFlare) * crownRoll, t * height];
    };
    const toeGeo = makeLathe(toeProfile, 24, 14);
    const pos = toeGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
      const frac = vy / height;
      // Forward wedge slope on dorsal wall, flattened inner interdigital cleft
      const zShift = (1 - frac) * radius * 0.28;
      pos.setXYZ(i, vx * 0.86, vy, vz * 1.42 + zShift);
    }
    toeGeo.computeVertexNormals();

    for (const side of [-1, 1]) {
      const toe = new THREE.Mesh(toeGeo, hoofMat);
      toe.position.set(side * radius * 0.48, 0, radius * 0.04);
      toe.rotation.y = side * -0.09;
      toe.castShadow = true;
      toe.receiveShadow = true;
      grp.add(toe);
    }

    // Soft coronary cushion band joining ankle smoothly to keratin horn
    const band = new THREE.Mesh(
      HP.raw(() => new HP.Orig.TorusGeometry(radius * 0.78, radius * 0.16, 12, 28)),
      bandMat || hoofMat
    );
    band.rotation.x = Math.PI * 0.5;
    band.position.set(0, height * 0.96, radius * 0.04);
    band.scale.set(1.06, 1.24, 1.0);
    grp.add(band);

    // Curved rear dewclaws
    for (const side of [-1, 1]) {
      const dcPts = [
        new THREE.Vector3(side * radius * 0.42, height * 1.62, -radius * 0.62),
        new THREE.Vector3(side * radius * 0.46, height * 1.32, -radius * 0.88),
        new THREE.Vector3(side * radius * 0.42, height * 0.98, -radius * 0.96)
      ];
      const { geo } = createTaperedLimb(dcPts, radius * 0.22, radius * 0.05, 10, 12);
      grp.add(new THREE.Mesh(geo, dewMat || hoofMat));
    }

    parent.add(grp);
    return grp;
  }

  // Sculpted equine hoof with dorsal angle, coronary band & beveled iron horseshoe
  function addEquineHoof(parent, x, z, radius, height, hoofMat, bandMat) {
    const grp = new THREE.Group();
    grp.position.set(x, GROUND_Y, z);

    const wallGeo = makeLathe((t) => {
      const r = THREE.MathUtils.lerp(radius * 1.08, radius * 0.80, Math.pow(t, 0.82));
      return [r, t * height];
    }, 34, 16);
    const pos = wallGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
      const frac = vy / height;
      pos.setXYZ(i, vx * 0.96, vy, vz * 1.18 + (1 - frac) * radius * 0.24);
    }
    wallGeo.computeVertexNormals();
    const wall = new THREE.Mesh(wallGeo, hoofMat);
    wall.castShadow = true;
    wall.receiveShadow = true;
    grp.add(wall);

    // Beveled iron horseshoe along the base perimeter
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x3b3f46, roughness: 0.36, metalness: 0.82 });
    const shoe = new THREE.Mesh(
      HP.raw(() => new HP.Orig.TorusGeometry(radius * 1.02, radius * 0.095, 10, 28, Math.PI * 1.52)),
      shoeMat
    );
    shoe.rotation.x = Math.PI * 0.5;
    shoe.rotation.z = -Math.PI * 0.26;
    shoe.position.set(0, radius * 0.085, radius * 0.23);
    shoe.scale.set(0.96, 1.16, 0.72);
    grp.add(shoe);

    // Coronary cushion band
    const band = new THREE.Mesh(
      HP.raw(() => new HP.Orig.TorusGeometry(radius * 0.81, radius * 0.16, 14, 30)),
      bandMat || hoofMat
    );
    band.rotation.x = Math.PI * 0.5;
    band.position.set(0, height * 0.97, radius * 0.03);
    band.scale.set(0.98, 1.16, 1.0);
    grp.add(band);

    parent.add(grp);
    return grp;
  }

  // Shared organic coiled wool-curl tuft geometry for InstancedMesh sheep/alpaca fleeces
  let cachedWoolLock = null;
  function getWoolLockGeo() {
    if (cachedWoolLock) return cachedWoolLock;
    // Soft plush multi-lobed cloud curl rosette (high-seg smooth normals, zero rocky facets)
    const g = HP.raw(() => new HP.Orig.SphereGeometry(1.0, 14, 12));
    const pos = g.attributes.position;
    const lobes = [
      [0.52, 0.22, 0.34], [-0.48, 0.26, 0.36], [0.05, 0.45, -0.46],
      [0.44, -0.32, -0.36], [-0.46, -0.28, -0.32], [0.0, 0.15, 0.56]
    ];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      let bump = 0;
      for (let k = 0; k < lobes.length; k++) {
        const dot = Math.max(0, x * lobes[k][0] + y * lobes[k][1] + z * lobes[k][2]);
        bump += dot * dot * 0.34;
      }
      const r = 0.84 + bump;
      pos.setXYZ(i, x * r * 1.06, y * r * 0.90, z * r * 1.06);
    }
    g.computeVertexNormals();
    g.userData.hpShared = true;
    cachedWoolLock = g;
    return g;
  }

  // Shared tapered plush fur lock tuft geometry for InstancedMesh cheek ruffs, collars, tails
  let cachedFurTuft = null;
  function getFurTuftGeo() {
    if (cachedFurTuft) return cachedFurTuft;
    const pts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.38, 0.14),
      new THREE.Vector3(0, 0.76, 0.08),
      new THREE.Vector3(0, 1.0, -0.06)
    ];
    const { geo } = createTaperedLimb(pts, 0.34, 0.025, 8, 8, {
      flatX: 1.38,
      flatZ: 0.58,
      fluteCount: 3,
      fluteAmp: 0.22
    });
    geo.userData.hpShared = true;
    cachedFurTuft = geo;
    return geo;
  }

  // Shared sculpted high-poly cambered avian feather blade with raised central rachis quill spine
  function createFeatherBladeGeo(len = 0.18, wid = 0.05, camber = 0.014, tipTaper = 0.48, archZ = 0.022, segU = 12, segV = 8) {
    const geo = HP.raw(() => new HP.Orig.PlaneGeometry(wid, len, segV, segU));
    geo.translate(0, len * 0.5, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      const v = HP.clamp(y / Math.max(1e-4, len), 0, 1);
      const u = x / Math.max(1e-4, wid * 0.5); // -1..1
      // Authentic vane taper (broad body, softly rounded or lance-pointed tip)
      const baseEnv = HP.smoothstep(HP.clamp(v * 4.5, 0, 1));
      const tipEnv = Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, (v - 0.35) / 0.65), 1.65)), tipTaper);
      const notch = (v > 0.58 && v < 0.64 && u > 0.6) ? 0.86 : 1.0;
      const xOut = x * (0.28 + 0.72 * baseEnv) * tipEnv * notch;
      // Smooth transverse cup + prominent central rachis quill ridge + graceful longitudinal arch
      const rachis = Math.exp(-u * u * 34) * (wid * 0.095) * (1 - v * 0.72);
      const barbWave = Math.sin((v * 26 + Math.abs(u) * 4)) * (wid * 0.012) * (1 - Math.exp(-u * u * 18));
      const cupZ = (1 - u * u) * camber * Math.sin(v * Math.PI);
      const arch = -Math.pow(v, 1.75) * archZ;
      pos.setXYZ(i, xOut, y, cupZ + rachis + barbWave + arch);
    }
    geo.computeVertexNormals();
    geo.userData.hpUpgraded = true;
    return geo;
  }

  // Scatter instanced puffs onto an SDF isosurface within a caller predicate
  function scatterWoolOnSDF(sdfFn, bounds, targetCount, radiusRange, baseMat, colorFn, predicateFn, seed = 42) {
    const r = mulberry32(seed);
    const count = Math.round(targetCount * HP.preset().instScale);
    const hits = [];
    const minX = bounds.min[0], maxX = bounds.max[0];
    const minY = bounds.min[1], maxY = bounds.max[1];
    const minZ = bounds.min[2], maxZ = bounds.max[2];
    const eps = 0.006;

    let attempts = 0;
    const maxAttempts = count * 42;
    const minDistSq = (radiusRange[0] * 0.72) ** 2;

    while (hits.length < count && attempts < maxAttempts) {
      attempts++;
      let px = minX + r() * (maxX - minX);
      let py = minY + r() * (maxY - minY);
      let pz = minZ + r() * (maxZ - minZ);
      let d = sdfFn(px, py, pz);
      if (Math.abs(d) > 0.16) continue;
      // Project directly onto zero isosurface
      let nx = 0, ny = 1, nz = 0;
      for (let s = 0; s < 4; s++) {
        const gx = sdfFn(px + eps, py, pz) - sdfFn(px - eps, py, pz);
        const gy = sdfFn(px, py + eps, pz) - sdfFn(px, py - eps, pz);
        const gz = sdfFn(px, py, pz + eps) - sdfFn(px, py, pz - eps);
        const gl = Math.hypot(gx, gy, gz) || 1;
        nx = gx / gl; ny = gy / gl; nz = gz / gl;
        px -= d * nx; py -= d * ny; pz -= d * nz;
        d = sdfFn(px, py, pz);
      }
      if (Math.abs(d) > 0.02) continue;
      if (predicateFn && !predicateFn(px, py, pz, nx, ny, nz)) continue;

      let tooClose = false;
      for (let j = Math.max(0, hits.length - 120); j < hits.length; j++) {
        const h = hits[j];
        const dd = (px - h[0]) ** 2 + (py - h[1]) ** 2 + (pz - h[2]) ** 2;
        if (dd < minDistSq) { tooClose = true; break; }
      }
      if (tooClose) continue;
      const rad = radiusRange[0] + r() * (radiusRange[1] - radiusRange[0]);
      hits.push([px, py, pz, nx, ny, nz, rad]);
    }

    if (hits.length === 0) return null;
    const geo = getWoolLockGeo();
    const inst = new THREE.InstancedMesh(geo, baseMat, hits.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const up = new THREE.Vector3(0, 1, 0);
    const nVec = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const spin = new THREE.Quaternion();
    const col = new THREE.Color();

    for (let i = 0; i < hits.length; i++) {
      const [px, py, pz, nx, ny, nz, rad] = hits[i];
      nVec.set(nx, ny, nz).normalize();
      dummy.position.set(px + nx * rad * 0.22, py + ny * rad * 0.22, pz + nz * rad * 0.22);
      q.setFromUnitVectors(up, nVec);
      spin.setFromAxisAngle(nVec, r() * Math.PI * 2);
      dummy.quaternion.multiplyQuaternions(spin, q);
      dummy.scale.set(rad * (0.9 + r() * 0.28), rad * (0.72 + r() * 0.26), rad * (0.9 + r() * 0.28));
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      if (colorFn) {
        colorFn(px, py, pz, nx, ny, nz, r(), col);
        inst.setColorAt(i, col);
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    return inst;
  }

  // Scatter oriented tapered fur tuft blades swept rearward/downward along an SDF surface
  function scatterFurTuftsOnSDF(sdfFn, bounds, targetCount, sizeRange, baseMat, colorFn, predicateFn, flowFn, seed = 99) {
    const r = mulberry32(seed);
    const count = Math.round(targetCount * HP.preset().instScale);
    const hits = [];
    const minX = bounds.min[0], maxX = bounds.max[0];
    const minY = bounds.min[1], maxY = bounds.max[1];
    const minZ = bounds.min[2], maxZ = bounds.max[2];
    const eps = 0.005;

    for (let a = 0; a < count * 36 && hits.length < count; a++) {
      let px = minX + r() * (maxX - minX);
      let py = minY + r() * (maxY - minY);
      let pz = minZ + r() * (maxZ - minZ);
      let d = sdfFn(px, py, pz);
      if (Math.abs(d) > 0.14) continue;
      let nx = 0, ny = 1, nz = 0;
      for (let s = 0; s < 3; s++) {
        const gx = sdfFn(px + eps, py, pz) - sdfFn(px - eps, py, pz);
        const gy = sdfFn(px, py + eps, pz) - sdfFn(px, py - eps, pz);
        const gz = sdfFn(px, py, pz + eps) - sdfFn(px, py, pz - eps);
        const gl = Math.hypot(gx, gy, gz) || 1;
        nx = gx / gl; ny = gy / gl; nz = gz / gl;
        px -= d * nx; py -= d * ny; pz -= d * nz;
        d = sdfFn(px, py, pz);
      }
      if (Math.abs(d) > 0.018) continue;
      if (predicateFn && !predicateFn(px, py, pz, nx, ny, nz)) continue;
      const len = sizeRange[0] + r() * (sizeRange[1] - sizeRange[0]);
      hits.push([px, py, pz, nx, ny, nz, len]);
    }
    if (hits.length === 0) return null;
    const geo = getFurTuftGeo();
    const inst = new THREE.InstancedMesh(geo, baseMat, hits.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3();
    const col = new THREE.Color();

    for (let i = 0; i < hits.length; i++) {
      const [px, py, pz, nx, ny, nz, len] = hits[i];
      if (flowFn) {
        flowFn(px, py, pz, nx, ny, nz, dir);
      } else {
        // Project gravity + rearward flow cleanly tangent to skin so fur lies silky, never spiky
        const gx = nx * 0.12, gy = -0.78, gz = -0.62;
        const dn = gx * nx + gy * ny + gz * nz;
        dir.set(gx - nx * dn + nx * 0.16, gy - ny * dn + ny * 0.16, gz - nz * dn + nz * 0.16);
        if (dir.lengthSq() < 1e-4) dir.set(0, -1, -0.3);
      }
      dir.normalize();
      dummy.position.set(px - nx * len * 0.22, py - ny * len * 0.22, pz - nz * len * 0.22);
      dummy.quaternion.setFromUnitVectors(up, dir);
      const w = len * (0.58 + r() * 0.24);
      dummy.scale.set(w, len, w * 0.52);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      if (colorFn) {
        colorFn(px, py, pz, nx, ny, nz, r(), col);
        inst.setColorAt(i, col);
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    return inst;
  }

  // Create velvet-sheen MeshPhysicalMaterial driven by baked SDF linear vertex colors + micro normal map
  function makeSculptCoatMat(kind = "fur", opts = {}) {
    const pbr = HP.getMicroPBR(kind, opts.repX ?? 5, opts.repY ?? 5);
    const mat = new THREE.MeshPhysicalMaterial({
      color: opts.color ?? 0xffffff,
      vertexColors: opts.vertexColors !== false,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(opts.normalScale ?? 0.38, opts.normalScale ?? 0.38),
      roughnessMap: pbr.roughnessMap,
      roughness: opts.roughness ?? 1.0,
      metalness: opts.metalness ?? 0.0,
      sheen: opts.sheen ?? (kind === "wool" ? 0.65 : 0.42),
      sheenRoughness: opts.sheenRoughness ?? (kind === "wool" ? 0.88 : 0.68),
      sheenColor: new THREE.Color(opts.sheenColor ?? 0xf4eee6),
      clearcoat: opts.clearcoat ?? 0.0,
      clearcoatRoughness: opts.clearcoatRoughness ?? 0.4,
      envMapIntensity: opts.envMapIntensity ?? 0.62
    });
    mat.userData.hpMatDone = true;
    return mat;
  }

  function makeHornMat(hex = 0x4b4238, roughness = 0.42) {
    const pbr = HP.getMicroPBR("horn", 3, 4);
    const mat = new THREE.MeshPhysicalMaterial({
      color: hex,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness,
      metalness: 0.04,
      clearcoat: 0.38,
      clearcoatRoughness: 0.36
    });
    mat.userData.hpMatDone = true;
    return mat;
  }

  function makeWetNoseMat(hex = 0x1b1718) {
    const pbr = HP.getMicroPBR("leather", 4, 4);
    const mat = new THREE.MeshPhysicalMaterial({
      color: hex,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(0.48, 0.48),
      roughness: 0.18,
      metalness: 0.02,
      clearcoat: 0.92,
      clearcoatRoughness: 0.09
    });
    mat.userData.hpMatDone = true;
    return mat;
  }

  // Legacy coat texture upgrade (512x512) preserved for any external callers
  function makeCoatTexture(baseHex, opts = {}) {
    const r = mulberry32(opts.seed || 101);
    return makePaintedTexture(512, 512, (ctx) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, 512, 512);
      if (opts.patches) {
        ctx.fillStyle = opts.patchColor || "#181818";
        for (let i = 0; i < (opts.patchCount || 12); i++) {
          const cx = r() * 512, cy = r() * 512;
          const rx = 40 + r() * 88, ry = 34 + r() * 76;
          ctx.beginPath();
          ctx.ellipse(cx, cy, rx, ry, r() * Math.PI, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (opts.stripes) {
        ctx.strokeStyle = opts.stripeColor || "rgba(42, 24, 12, 0.55)";
        ctx.lineWidth = 11;
        for (let y = 20; y < 512; y += 42) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.quadraticCurveTo(256, y + (r() - 0.5) * 34, 512, y);
          ctx.stroke();
        }
      }
      if (opts.wool) {
        for (let i = 0; i < 950; i++) {
          ctx.fillStyle = r() < 0.5 ? "rgba(255,255,255,0.36)" : "rgba(205,195,178,0.32)";
          ctx.beginPath();
          ctx.arc(r() * 512, r() * 512, 8 + r() * 14, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      for (let i = 0; i < 5500; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.065)" : "rgba(255,255,255,0.05)";
        ctx.fillRect(r() * 512, r() * 512, 1.4, 7 + r() * 5);
      }
    });
  }

  // Smoothly wrap a chain of [x, y, z, r] control knots with sdRoundCone
  function sdChain(px, py, pz, knots, k = 0.04, sx = 1.0) {
    let d = 1e9;
    for (let i = 0; i < knots.length - 1; i++) {
      const a = knots[i], b = knots[i + 1];
      const seg = sx === 1.0
        ? HP.sdRoundCone(px, py, pz, a[0], a[1], a[2], b[0], b[1], b[2], a[3], b[3])
        : HP.sdTaperedLimbSeg(px, py, pz, a[0], a[1], a[2], b[0], b[1], b[2], a[3], b[3], sx);
      d = i === 0 ? seg : HP.smin(d, seg, k);
    }
    return d;
  }

  window.ANIMAL_HELPERS = {
    mulberry32,
    makePaintedTexture,
    hexToRgb01,
    createTaperedLimb,
    makeLathe,
    createQuadrupedTorso,
    makeEye,
    createSculptedEar,
    createHairLock,
    createHorn,
    addClovenHoof,
    addEquineHoof,
    getWoolLockGeo,
    getFurTuftGeo,
    createFeatherBladeGeo,
    scatterWoolOnSDF,
    scatterFurTuftsOnSDF,
    makeSculptCoatMat,
    makeHornMat,
    makeWetNoseMat,
    makeCoatTexture,
    sdChain,
    GROUND_Y
  };

  window.ANIMAL_SPECIES = window.ANIMAL_SPECIES || {};
})();

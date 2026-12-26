(() => {
  "use strict";

  const H = window.PLACE_HELPERS;
  const HP = window.HP;
  const GROUND_Y = H.GROUND_Y;
  window.MACHINERY_SPECIES = window.MACHINERY_SPECIES || {};

  // =========================================================================
  // Shared Geometry, Material & Canvas Texture Helpers
  // =========================================================================
  const raw = (fn) => (HP ? HP.raw(fn) : fn());
  function markShared(geo) {
    if (geo) {
      geo.userData = geo.userData || {};
      geo.userData.hpShared = true;
    }
    return geo;
  }

  function makeBox(w, h, d, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    return m;
  }

  function makeRawBox(w, h, d, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(
      HP ? HP.createBeveledBox(w, h, d, Math.min(Math.abs(w), Math.abs(h), Math.abs(d)) * 0.08, 1, 1, 1, 1) : raw(() => new THREE.BoxGeometry(w, h, d)),
      mat
    );
    m.position.set(x, y, z);
    return m;
  }

  function makeCyl(rt, rb, h, segs, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), mat);
    m.position.set(x, y, z);
    return m;
  }

  function makeRawCyl(rt, rb, h, segs, mat, x = 0, y = 0, z = 0) {
    const rs = Math.max(segs || 16, 20);
    const m = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(rt, rb, h, rs, 2)), mat);
    m.position.set(x, y, z);
    return m;
  }

  function makeStrut(p0, p1, r, mat, segs = 12, useRaw = false) {
    const a = new THREE.Vector3(p0[0], p0[1], p0[2]);
    const b = new THREE.Vector3(p1[0], p1[1], p1[2]);
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 1e-4) return new THREE.Group();
    const geo = useRaw
      ? raw(() => new THREE.CylinderGeometry(r, r, len, Math.max(segs, 16), 2))
      : new THREE.CylinderGeometry(r, r, len, Math.max(segs, 16));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.addVectors(a, b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.divideScalar(len));
    return mesh;
  }

  function makeTube(pts, r, mat, tubularSegs = 22, radialSegs = 10, useRaw = false) {
    const vecs = pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const curve = new THREE.CatmullRomCurve3(vecs);
    const geo = useRaw
      ? raw(() => new THREE.TubeGeometry(curve, Math.max(tubularSegs, 28), r, Math.max(radialSegs, 14), false))
      : new THREE.TubeGeometry(curve, Math.max(tubularSegs, 28), r, Math.max(radialSegs, 14), false);
    return new THREE.Mesh(geo, mat);
  }

  function makeEnamel(hex, opts = {}) {
    return new THREE.MeshPhysicalMaterial({
      color: hex,
      roughness: opts.roughness ?? 0.28,
      metalness: opts.metalness ?? 0.24,
      clearcoat: opts.clearcoat ?? 0.78,
      clearcoatRoughness: opts.clearcoatRoughness ?? 0.14,
      map: opts.map || null
    });
  }

  function makeCabGlass(hex = 0x1b3a4b, opacity = 0.68) {
    const m = new THREE.MeshPhysicalMaterial({
      color: hex,
      roughness: 0.08,
      metalness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity
    });
    m.userData = { noShadow: true };
    return m;
  }

  function makeSteel(hex = "#bfc8d1", seed = 101, ribs = 14, rough = 0.30, metal = 0.80) {
    return new THREE.MeshStandardMaterial({
      map: H.makeMetalTexture(hex, { seed, ribs }),
      roughness: rough,
      metalness: metal
    });
  }

  function makeDarkIron(hex = 0x25292e, rough = 0.52, metal = 0.62) {
    return new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal });
  }

  function makeTireMat() {
    return new THREE.MeshStandardMaterial({ color: 0x1a1c1f, roughness: 0.88, metalness: 0.04 });
  }

  function makeBrass(hex = 0xd8a83a) {
    return new THREE.MeshStandardMaterial({ color: hex, roughness: 0.25, metalness: 0.86 });
  }

  function makeChrome() {
    return new THREE.MeshStandardMaterial({ color: 0xe6edf2, roughness: 0.14, metalness: 0.94 });
  }

  function finalizeGroup(group, idleParts) {
    H.enableShadows(group);
    group.traverse((o) => {
      if (o.isMesh && o.material && (o.material.userData && o.material.userData.noShadow)) {
        o.castShadow = false;
      }
    });
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  function safeRoundRect(ctx, x, y, w, h, r) {
    if (ctx.roundRect) {
      ctx.roundRect(x, y, w, h, r);
      return;
    }
    const rr = Math.min(r, w * 0.5, h * 0.5);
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

  function makeGrainTexture(seed = 2001, base = "#e0b23c") {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 2400; i++) {
        ctx.fillStyle = r() < 0.48
          ? `rgba(255, 232, 148, ${0.35 + r() * 0.35})`
          : `rgba(148, 102, 22, ${0.28 + r() * 0.35})`;
        ctx.beginPath();
        ctx.ellipse(r() * w, r() * h, 2.2 + r() * 2.8, 1.1 + r() * 1.4, r() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }, 2, 2);
  }

  function makeStrawTexture(seed = 2002) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#d9ae40";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1500; i++) {
        ctx.strokeStyle = r() < 0.52 ? "rgba(250, 226, 136, 0.58)" : "rgba(148, 104, 24, 0.48)";
        ctx.lineWidth = 1.2 + r() * 1.5;
        const x = r() * w;
        const y = r() * h;
        const a = (r() - 0.5) * 0.5;
        const len = 10 + r() * 28;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
        ctx.stroke();
      }
    }, 2, 2);
  }

  function makeStubbleTexture(seed = 2003) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#8a7040";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1600; i++) {
        ctx.fillStyle = r() < 0.55 ? "rgba(214, 178, 78, 0.36)" : "rgba(88, 66, 36, 0.28)";
        ctx.fillRect(r() * w, r() * h, 2 + r() * 9, 1.6);
      }
    }, 2, 2);
  }

  function makeLouverTexture(bg = "#1f2429", slat = "#3b424b", count = 14) {
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      const step = h / count;
      for (let i = 0; i < count; i++) {
        ctx.fillStyle = "#0e1114";
        ctx.fillRect(10, i * step + 2, w - 20, step * 0.44);
        ctx.fillStyle = slat;
        ctx.fillRect(10, i * step + step * 0.46, w - 20, step * 0.36);
      }
      ctx.strokeStyle = "rgba(255,255,255,0.16)";
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, w - 8, h - 8);
    });
  }

  function makeSMVTexture() {
    return H.makeCanvasTex(128, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.beginPath();
      ctx.moveTo(w * 0.5, 10);
      ctx.lineTo(w - 10, h - 14);
      ctx.lineTo(10, h - 14);
      ctx.closePath();
      ctx.fillStyle = "#c91c18";
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(w * 0.5, 30);
      ctx.lineTo(w - 28, h - 26);
      ctx.lineTo(28, h - 26);
      ctx.closePath();
      ctx.fillStyle = "#ff6a14";
      ctx.fill();
    });
  }

  function makeGaugeTexture(needleAngle = -0.6) {
    return H.makeCanvasTex(128, 128, (ctx, w, h) => {
      const cx = w * 0.5, cy = h * 0.5;
      ctx.fillStyle = "#f4f2ea";
      ctx.beginPath();
      ctx.arc(cx, cy, 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#2b3036";
      ctx.lineWidth = 6;
      ctx.stroke();
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI * 0.78 + (i / 10) * Math.PI * 1.44;
        ctx.strokeStyle = i >= 8 ? "#c92a22" : "#222";
        ctx.lineWidth = i % 2 === 0 ? 3.5 : 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 38, cy + Math.sin(a) * 38);
        ctx.lineTo(cx + Math.cos(a) * 50, cy + Math.sin(a) * 50);
        ctx.stroke();
      }
      ctx.strokeStyle = "#d1241c";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(needleAngle) * 40, cy + Math.sin(needleAngle) * 40);
      ctx.stroke();
      ctx.fillStyle = "#222";
      ctx.beginPath();
      ctx.arc(cx, cy, 7, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  function makeControlPanelTexture() {
    return H.makeCanvasTex(512, 256, (ctx, w, h) => {
      ctx.fillStyle = "#1d2126";
      ctx.fillRect(0, 0, w, h);
      // Warning stripe top border
      ctx.fillStyle = "#e6a817";
      ctx.fillRect(0, 0, w, 24);
      ctx.fillStyle = "#1d2126";
      for (let x = -20; x < w; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x, 0); ctx.lineTo(x + 14, 0); ctx.lineTo(x + 2, 24); ctx.lineTo(x - 12, 24);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = "#525b66";
      ctx.lineWidth = 5;
      ctx.strokeRect(8, 32, w - 16, h - 42);
      // Voltmeter dial
      const vx = 96, vy = 132;
      ctx.fillStyle = "#f2efe6";
      ctx.beginPath();
      safeRoundRect(ctx, vx - 54, vy - 50, 108, 100, 12);
      ctx.fill();
      ctx.strokeStyle = "#394049";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.strokeStyle = "#222";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(vx, vy + 24, 52, Math.PI * 1.18, Math.PI * 1.82);
      ctx.stroke();
      ctx.strokeStyle = "#d1241c";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(vx, vy + 26);
      ctx.lineTo(vx + 22, vy - 22);
      ctx.stroke();
      ctx.fillStyle = "#111";
      ctx.font = "bold 18px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("240V", vx, vy + 40);
      // Breaker switches
      for (let i = 0; i < 3; i++) {
        const bx = 186 + i * 38;
        ctx.fillStyle = "#333942";
        ctx.fillRect(bx, 78, 28, 56);
        ctx.fillStyle = i === 0 ? "#cf2820" : "#e5e9ed";
        ctx.fillRect(bx + 5, 86, 18, 22);
        ctx.fillStyle = "#2ad15a";
        ctx.beginPath();
        ctx.arc(bx + 14, 158, 7, 0, Math.PI * 2);
        ctx.fill();
      }
      // Twin duplex AC outlets
      for (let o = 0; o < 2; o++) {
        const ox = 318 + o * 86;
        ctx.fillStyle = "#c8cfd6";
        ctx.beginPath();
        safeRoundRect(ctx, ox, 66, 68, 134, 8);
        ctx.fill();
        for (let s = 0; s < 2; s++) {
          const sy = 102 + s * 62;
          ctx.fillStyle = "#1f2328";
          ctx.beginPath();
          ctx.arc(ox + 34, sy, 22, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#08090a";
          ctx.fillRect(ox + 24, sy - 10, 5, 14);
          ctx.fillRect(ox + 39, sy - 10, 5, 14);
          ctx.beginPath();
          ctx.arc(ox + 34, sy + 10, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    });
  }

  function makeLogRingTexture(seed = 2010) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      const cx = w * 0.5, cy = h * 0.5;
      ctx.fillStyle = "#d8b480";
      ctx.fillRect(0, 0, w, h);
      const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 126);
      grad.addColorStop(0, "#a87946");
      grad.addColorStop(0.58, "#cfa46e");
      grad.addColorStop(0.84, "#e6c998");
      grad.addColorStop(0.91, "#593e26");
      grad.addColorStop(1, "#3f2c1b");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      for (let rad = 10; rad < 114; rad += 6 + r() * 3) {
        ctx.strokeStyle = `rgba(98, 64, 32, ${0.22 + r() * 0.25})`;
        ctx.lineWidth = 1.4 + r() * 1.1;
        ctx.beginPath();
        for (let a = 0; a <= Math.PI * 2 + 0.1; a += 0.2) {
          const wob = rad + Math.sin(a * 3 + rad) * 1.8 + Math.cos(a * 5) * 1.1;
          const px = cx + Math.cos(a) * wob;
          const py = cy + Math.sin(a) * wob;
          if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      for (let k = 0; k < 5; k++) {
        const a = r() * Math.PI * 2;
        ctx.strokeStyle = "rgba(62, 38, 18, 0.5)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 10, cy + Math.sin(a) * 10);
        ctx.lineTo(cx + Math.cos(a) * (45 + r() * 48), cy + Math.sin(a) * (45 + r() * 48));
        ctx.stroke();
      }
    });
  }

  function makeBarkTexture(seed = 2011) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#523a25";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 240; i++) {
        ctx.fillStyle = r() < 0.55 ? "rgba(30, 19, 11, 0.55)" : "rgba(116, 86, 56, 0.34)";
        ctx.fillRect(r() * w, r() * h, 4 + r() * 9, 24 + r() * 72);
      }
      // Subtle oak moss blotches near base
      for (let i = 0; i < 42; i++) {
        ctx.fillStyle = "rgba(74, 114, 44, 0.36)";
        ctx.beginPath();
        ctx.ellipse(r() * w, h * (0.58 + r() * 0.42), 8 + r() * 18, 6 + r() * 14, r(), 0, Math.PI * 2);
        ctx.fill();
      }
    }, 2, 1);
  }

  function makeBurlapTexture(seed = 2012, tint = "#c8a36c") {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(78, 54, 24, 0.24)";
      ctx.lineWidth = 2;
      for (let i = 0; i < w; i += 8) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
      }
      for (let i = 0; i < 320; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.08)" : "rgba(255,244,218,0.09)";
        ctx.fillRect(r() * w, r() * h, 4, 4);
      }
    });
  }

  function makeFieldPad(rx, rz, kind = "soil", seed = 3001) {
    let map;
    if (kind === "grass") map = H.makeGrassPadTexture("#527a34", { seed, repX: 2, repY: 2 });
    else if (kind === "stubble") map = makeStubbleTexture(seed);
    else if (kind === "loam") map = H.makeSoilTexture("#3e2b1b", { seed, furrows: 12, repX: 2, repY: 2 });
    else map = H.makeSoilTexture("#6e573d", { seed, repX: 2, repY: 2 });
    return H.createTerrainPad(rx, rz, {
      topY: GROUND_Y,
      skirtY: -0.10,
      bevel: 0.30,
      roundness: 0.42,
      segsX: 84,
      segsZ: 84,
      mat: new THREE.MeshStandardMaterial({ map, roughness: 0.94, metalness: 0.0 })
    });
  }

  function makeBurlapSack(sx, sy, sz, burlapMat, tieMat, contentMat, x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const body = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.24, 18, 14)), burlapMat);
    body.scale.set(sx, sy, sz);
    body.position.y = 0.22 * sy;
    g.add(body);
    const neck = makeRawCyl(0.09 * sx, 0.12 * sx, 0.06, 14, tieMat, 0, 0.41 * sy, 0);
    g.add(neck);
    const frill = makeRawCyl(0.14 * sx, 0.08 * sx, 0.10, 14, burlapMat, 0, 0.47 * sy, 0);
    g.add(frill);
    if (contentMat) {
      const top = makeRawCyl(0.125 * sx, 0.08 * sx, 0.04, 14, contentMat, 0, 0.50 * sy, 0);
      g.add(top);
    }
    return g;
  }

  // Shared lug bolt metallic material
  const LUG_BOLT_MAT = new THREE.MeshStandardMaterial({ color: 0xd0d8e0, roughness: 0.26, metalness: 0.86 });

  // =========================================================================
  // Core Helper: Crisp Agricultural Chevron V-Tread Lugged Wheel
  // Alternating angled 3D chevron lugs, bead-lock flange rings, recessed dish,
  // and 6 hex wheel lug nuts on both faces (HP.raw on lugs/bolts for speed).
  // =========================================================================
  function buildChevronWheel(tireR, tubeR, lugCount, tireMat, rimMat, hubMat) {
    const grp = new THREE.Group();

    // Tire carcass torus + subtle sidewall bulge shoulders
    const tire = new THREE.Mesh(
      new THREE.TorusGeometry(tireR, tubeR, 14, 28),
      tireMat
    );
    tire.rotation.y = Math.PI * 0.5;
    grp.add(tire);

    const flatCap = new THREE.Mesh(
      raw(() => new THREE.CylinderGeometry(tireR + tubeR * 0.80, tireR + tubeR * 0.80, tubeR * 1.16, 32, 1, true)),
      tireMat
    );
    flatCap.rotation.z = Math.PI * 0.5;
    grp.add(flatCap);

    // Tapered 3D trapezoidal chevron tread bar built in HP.raw
    const lugW = tubeR * 0.96;
    const lugH = tubeR * 0.34;
    const lugD = Math.max(tubeR * 0.28, (2 * Math.PI * (tireR + tubeR)) / (lugCount * 2.85));
    const lugShape = new THREE.Shape();
    lugShape.moveTo(-lugD * 0.52, 0);
    lugShape.lineTo(lugD * 0.52, 0);
    lugShape.lineTo(lugD * 0.32, lugH);
    lugShape.lineTo(-lugD * 0.32, lugH);
    lugShape.closePath();
    const lugGeo = markShared(raw(() => {
      const g = new THREE.ExtrudeGeometry(lugShape, {
        depth: lugW,
        bevelEnabled: true,
        bevelThickness: lugD * 0.10,
        bevelSize: lugD * 0.08,
        bevelSegments: 1
      });
      g.translate(0, 0, -lugW * 0.5);
      g.rotateY(Math.PI * 0.5);
      return g;
    }));

    for (let i = 0; i < lugCount; i++) {
      for (const side of [-1, 1]) {
        const ang = ((i + (side === 1 ? 0.5 : 0)) / lugCount) * Math.PI * 2;
        const piv = new THREE.Group();
        piv.rotation.x = ang;
        const lug = new THREE.Mesh(lugGeo, tireMat);
        lug.position.set(side * tubeR * 0.42, tireR + tubeR * 0.72, 0);
        lug.rotation.y = side * 0.46;
        lug.rotation.z = -side * 0.13;
        piv.add(lug);
        grp.add(piv);
      }
    }

    // Outer steel barrel & recessed inner dish walls
    const innerR = Math.max(0.04, tireR - tubeR * 0.50);
    // Hollow deep-dish lip: outer barrel shell + recessed core web + tapered dish cones
    const dishMat = rimMat;
    const barrelShell = new THREE.Mesh(
      raw(() => new THREE.CylinderGeometry(innerR, innerR, tubeR * 1.42, 28, 1, true)),
      dishMat
    );
    barrelShell.rotation.z = Math.PI * 0.5;
    grp.add(barrelShell);

    const coreWeb = makeRawCyl(innerR * 0.96, innerR * 0.96, tubeR * 0.56, 26, dishMat);
    coreWeb.rotation.z = Math.PI * 0.5;
    grp.add(coreWeb);

    // Bead-lock rim flange rings + stepped inner collar rings on both faces
    const beadGeo = markShared(new THREE.TorusGeometry(innerR - tubeR * 0.03, tubeR * 0.115, 8, 24));
    beadGeo.rotateY(Math.PI * 0.5);
    const stepGeo = markShared(raw(() => new THREE.TorusGeometry(innerR * 0.74, tubeR * 0.065, 8, 26)));
    stepGeo.rotateY(Math.PI * 0.5);
    const boltRingR = Math.min(innerR * 0.42, tireR * 0.25);
    const hubR = Math.min(innerR * 0.52, tireR * 0.33);

    const coneDishGeo = markShared(raw(() => new THREE.CylinderGeometry(innerR * 0.94, hubR * 1.16, tubeR * 0.34, 26)));
    for (const sx of [-1, 1]) {
      const bead = new THREE.Mesh(beadGeo, rimMat);
      bead.position.x = sx * tubeR * 0.67;
      grp.add(bead);

      const step = new THREE.Mesh(stepGeo, rimMat);
      step.position.x = sx * tubeR * 0.42;
      grp.add(step);

      const dish = new THREE.Mesh(coneDishGeo, dishMat);
      dish.rotation.z = sx * Math.PI * 0.5;
      dish.position.x = sx * tubeR * 0.43;
      grp.add(dish);
    }

    // Center axle hub & protruding bearing grease cap
    const hub = makeRawCyl(hubR, hubR, tubeR * 1.18, 20, hubMat);
    hub.rotation.z = Math.PI * 0.5;
    grp.add(hub);
    const cap = makeRawCyl(hubR * 0.50, hubR * 0.56, tubeR * 1.46, 16, hubMat);
    cap.rotation.z = Math.PI * 0.5;
    grp.add(cap);

    // 6 hex wheel lug nuts on both faces (HP.raw)
    const boltR = Math.max(0.011, tireR * 0.044);
    const boltGeo = markShared(raw(() => {
      const g = new THREE.CylinderGeometry(boltR, boltR, tubeR * 0.26, 6);
      g.rotateZ(Math.PI * 0.5);
      return g;
    }));
    for (const sx of [-1, 1]) {
      for (let b = 0; b < 6; b++) {
        const ba = (b / 6) * Math.PI * 2;
        const bolt = new THREE.Mesh(boltGeo, LUG_BOLT_MAT);
        bolt.position.set(sx * tubeR * 0.64, Math.cos(ba) * boltRingR, Math.sin(ba) * boltRingR);
        grp.add(bolt);
      }
    }

    return grp;
  }

  // Helper for simple 3-point hitch triangle mast
  function buildThreePointHitch(mat, pinMat, x = 0, y = 0, z = 0, w = 0.72, h = 0.56, dirZ = 1) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.add(makeBox(w, 0.075, 0.075, mat, 0, 0, 0));
    g.add(makeStrut([-w * 0.42, 0.02, 0], [-0.04, h, 0], 0.032, mat, 10, true));
    g.add(makeStrut([w * 0.42, 0.02, 0], [0.04, h, 0], 0.032, mat, 10, true));
    g.add(makeStrut([0, h, 0], [0, 0.06, -dirZ * 0.38], 0.028, mat, 10, true));
    g.add(makeBox(0.14, 0.10, 0.08, mat, 0, h, 0.02 * dirZ));
    const topPin = makeRawCyl(0.018, 0.018, 0.18, 10, pinMat, 0, h + 0.01, 0.02 * dirZ);
    topPin.rotation.z = Math.PI * 0.5;
    g.add(topPin);
    for (const sx of [-1, 1]) {
      g.add(makeBox(0.05, 0.09, 0.14, mat, sx * w * 0.46, 0, 0.05 * dirZ));
      const lp = makeRawCyl(0.02, 0.02, 0.14, 10, pinMat, sx * (w * 0.52), 0, 0.09 * dirZ);
      lp.rotation.z = Math.PI * 0.5;
      g.add(lp);
    }
    return g;
  }

  // =========================================================================
  // 1. combine_harvester — Emerald-green & canary-yellow hero articulated harvester
  // =========================================================================
  function buildCombineHarvester() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeFieldPad(2.45, 2.75, "stubble", 3101));

    const emerald = makeEnamel(0x16783a);
    const yellow = makeEnamel(0xf0bd1a);
    const crimson = makeEnamel(0xc4281c);
    const dark = makeDarkIron(0x23272c);
    const steel = makeSteel("#b9c3cc", 3102, 16);
    const louverMat = new THREE.MeshStandardMaterial({ map: makeLouverTexture("#17281e", "#2d6d43", 12), roughness: 0.48, metalness: 0.4 });
    const tireMat = makeTireMat();
    const cabGlass = makeCabGlass(0x183444, 0.64);
    const chrome = makeChrome();
    const amber = new THREE.MeshStandardMaterial({ color: 0xffa612, emissive: 0xff8c00, emissiveIntensity: 0.65, roughness: 0.2 });
    const headLight = new THREE.MeshStandardMaterial({ color: 0xfff5cc, emissive: 0xffe484, emissiveIntensity: 0.72, roughness: 0.15 });
    const grainMat = new THREE.MeshStandardMaterial({ map: makeGrainTexture(3103), roughness: 0.85 });

    // Oversized deep-lugged front drive wheels (+Z front)
    const fTireR = 0.52, fTubeR = 0.24;
    const fY = GROUND_Y + fTireR + fTubeR - 0.02;
    for (const sx of [-1, 1]) {
      const w = buildChevronWheel(fTireR, fTubeR, 16, tireMat, yellow, dark);
      w.position.set(sx * 1.02, fY, 0.58);
      group.add(w);
    }
    // Smaller rear steer wheels
    const rTireR = 0.33, rTubeR = 0.16;
    const rY = GROUND_Y + rTireR + rTubeR - 0.02;
    for (const sx of [-1, 1]) {
      const w = buildChevronWheel(rTireR, rTubeR, 12, tireMat, yellow, dark);
      w.position.set(sx * 0.90, rY, -1.24);
      group.add(w);
    }

    // Heavy undercarriage chassis + axles
    group.add(makeBox(1.36, 0.36, 2.32, dark, 0, GROUND_Y + 0.68, -0.32));
    const fAxle = makeRawCyl(0.13, 0.13, 1.98, 16, dark, 0, fY, 0.58);
    fAxle.rotation.z = Math.PI * 0.5;
    const rAxle = makeRawCyl(0.10, 0.10, 1.72, 16, dark, 0, rY, -1.24);
    rAxle.rotation.z = Math.PI * 0.5;
    group.add(fAxle, rAxle);

    // Main emerald body hull with canary-yellow racing stripe bands
    group.add(makeBox(1.52, 1.08, 2.52, emerald, 0, GROUND_Y + 1.38, -0.34));
    group.add(makeBox(1.56, 0.16, 2.56, yellow, 0, GROUND_Y + 1.18, -0.34));
    group.add(makeBox(1.44, 0.42, 1.38, emerald, 0, GROUND_Y + 2.08, -0.18));
    // Grain bunker top rim + golden wheat mound
    group.add(makeBox(1.48, 0.10, 1.42, yellow, 0, GROUND_Y + 2.30, -0.18));
    const wheatMound = new THREE.Mesh(raw(() => new THREE.SphereGeometry(0.68, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)), grainMat);
    wheatMound.scale.set(0.96, 0.38, 0.92);
    wheatMound.position.set(0, GROUND_Y + 2.28, -0.18);
    group.add(wheatMound);

    // Ribbed rear engine hood with louvers & exhaust stack
    group.add(makeBox(1.38, 0.68, 0.98, emerald, 0, GROUND_Y + 2.02, -1.28));
    for (let i = 0; i < 6; i++) {
      group.add(makeRawBox(1.42, 0.04, 0.06, dark, 0, GROUND_Y + 2.37, -0.92 - i * 0.14));
    }
    for (const sx of [-1, 1]) {
      group.add(makeRawBox(0.03, 0.56, 1.05, louverMat, sx * 0.77, GROUND_Y + 1.56, -1.04));
      group.add(makeRawBox(0.04, 0.42, 0.68, yellow, sx * 0.77, GROUND_Y + 1.56, 0.10));
    }
    // Rear sloped tail shroud
    const tail = makeBox(1.40, 0.56, 0.46, dark, 0, GROUND_Y + 1.02, -1.68);
    tail.rotation.x = 0.34;
    group.add(tail);

    // Exhaust stack pipe
    group.add(makeCyl(0.085, 0.095, 0.52, 14, dark, -0.44, GROUND_Y + 2.52, -1.36));
    group.add(makeTube([[-0.44, GROUND_Y + 2.74, -1.36], [-0.44, GROUND_Y + 3.05, -1.42], [-0.44, GROUND_Y + 3.16, -1.62]], 0.048, chrome, 14, 10, true));

    // Panoramic angled tinted clearcoat glass operator cab
    const cab = new THREE.Group();
    cab.position.set(0, GROUND_Y + 1.66, 0.98);
    cab.add(makeBox(1.22, 0.14, 0.98, dark, 0, 0, 0));
    // Interior seat & steering console visible through clearcoat glass
    cab.add(makeRawBox(0.42, 0.10, 0.40, dark, 0, 0.24, -0.10));
    cab.add(makeRawBox(0.40, 0.44, 0.09, dark, 0, 0.48, -0.26));
    cab.add(makeRawBox(0.32, 0.42, 0.22, dark, 0, 0.28, 0.28));
    const sw = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.14, 0.02, 8, 18)), dark);
    sw.position.set(0, 0.56, 0.18);
    sw.rotation.x = 1.05;
    cab.add(sw);
    // Forward-slanted wrap-around glass enclosure
    const frontGlass = makeRawBox(1.10, 0.88, 0.04, cabGlass, 0, 0.50, 0.48);
    frontGlass.rotation.x = 0.18;
    cab.add(frontGlass);
    for (const sx of [-1, 1]) {
      const sideGlass = makeRawBox(0.04, 0.86, 0.88, cabGlass, sx * 0.57, 0.50, 0.02);
      cab.add(sideGlass);
      // Angled corner A/B pillars
      cab.add(makeStrut([sx * 0.58, 0.04, 0.40], [sx * 0.56, 0.92, 0.54], 0.036, dark, 8, true));
      cab.add(makeStrut([sx * 0.58, 0.04, -0.42], [sx * 0.56, 0.92, -0.40], 0.036, dark, 8, true));
      // Twin side-view mirrors on tubular arms
      cab.add(makeStrut([sx * 0.56, 0.72, 0.46], [sx * 0.84, 0.74, 0.56], 0.016, dark, 6, true));
      cab.add(makeRawBox(0.11, 0.24, 0.04, dark, sx * 0.86, 0.66, 0.57));
      cab.add(makeRawBox(0.085, 0.21, 0.01, chrome, sx * 0.86, 0.66, 0.548));
    }
    cab.add(makeRawBox(1.10, 0.84, 0.04, cabGlass, 0, 0.50, -0.42));
    // Sculpted overhanging emerald cab roof canopy + worklights
    cab.add(makeBox(1.34, 0.15, 1.18, emerald, 0, 0.98, 0.08));
    cab.add(makeBox(1.24, 0.07, 1.06, yellow, 0, 1.07, 0.04));
    for (const lx of [-0.42, -0.18, 0.18, 0.42]) {
      cab.add(makeRawBox(0.14, 0.065, 0.04, headLight, lx, 0.98, 0.68));
    }
    // Rooftop spinning amber beacon
    const beaconPiv = new THREE.Group();
    beaconPiv.position.set(0, 1.15, 0.28);
    beaconPiv.add(makeRawCyl(0.055, 0.065, 0.05, 12, dark, 0, 0, 0));
    beaconPiv.add(makeRawCyl(0.055, 0.058, 0.12, 14, amber, 0, 0.08, 0));
    beaconPiv.add(makeRawBox(0.03, 0.09, 0.06, chrome, 0.015, 0.08, 0));
    cab.add(beaconPiv);
    idleParts.push({ mesh: beaconPiv, axis: "y", base: 0, spin: 4.5 });
    group.add(cab);

    // Side boarding ladder leading up to cab deck
    const lx = 0.78;
    group.add(makeRawBox(0.32, 0.06, 0.58, dark, lx, GROUND_Y + 1.66, 0.98));
    group.add(makeStrut([lx + 0.14, GROUND_Y + 0.34, 1.16], [lx + 0.14, GROUND_Y + 1.68, 1.12], 0.018, yellow, 6, true));
    group.add(makeStrut([lx + 0.14, GROUND_Y + 0.34, 0.86], [lx + 0.14, GROUND_Y + 1.68, 0.82], 0.018, yellow, 6, true));
    for (let s = 0; s < 5; s++) {
      group.add(makeRawBox(0.06, 0.025, 0.30, steel, lx + 0.14, GROUND_Y + 0.48 + s * 0.25, 0.98));
    }

    // Long angled folding side grain unloading auger pipe extending to -X / -Z
    const augerPts = [
      [-0.58, GROUND_Y + 2.02, -0.18],
      [-0.86, GROUND_Y + 2.26, -0.26],
      [-1.58, GROUND_Y + 2.52, -0.92],
      [-2.18, GROUND_Y + 2.70, -1.48]
    ];
    group.add(makeTube(augerPts, 0.11, emerald, 24, 14, false));
    group.add(makeRawCyl(0.14, 0.14, 0.09, 14, yellow, -0.86, GROUND_Y + 2.26, -0.26));
    const spout = makeRawCyl(0.115, 0.085, 0.28, 14, dark, -2.20, GROUND_Y + 2.54, -1.50);
    spout.rotation.z = 0.18;
    group.add(spout);

    // Feeder house neck connecting chassis to wide front cutter header
    const neck = makeBox(1.06, 0.52, 0.92, dark, 0, GROUND_Y + 0.84, 1.24);
    neck.rotation.x = 0.36;
    group.add(neck);
    for (const sx of [-1, 1]) {
      group.add(makeStrut([sx * 0.44, GROUND_Y + 0.56, 0.82], [sx * 0.44, GROUND_Y + 0.72, 1.48], 0.036, chrome, 10, true));
    }

    // Wide front red-gold header cutter platform with spinning multi-bar tine reel
    const headerW = 3.55;
    const hz = 1.96;
    const hy = GROUND_Y + 0.28;
    group.add(makeBox(headerW, 0.12, 0.74, crimson, 0, hy, hz));
    group.add(makeBox(headerW, 0.62, 0.14, crimson, 0, hy + 0.32, hz - 0.34));
    // Intake cross auger drum inside header trough
    const inAuger = makeRawCyl(0.16, 0.16, headerW - 0.16, 18, steel, 0, hy + 0.24, hz - 0.10);
    inAuger.rotation.z = Math.PI * 0.5;
    group.add(inAuger);
    // Pointed crop divider snouts on both ends + sickle cutter teeth bar
    for (const sx of [-1, 1]) {
      group.add(makeBox(0.10, 0.54, 0.84, crimson, sx * (headerW * 0.5), hy + 0.26, hz + 0.02));
      const snout = makeRawCyl(0.015, 0.10, 0.62, 10, yellow, sx * (headerW * 0.5), hy + 0.10, hz + 0.66);
      snout.rotation.x = Math.PI * 0.48;
      group.add(snout);
      // Hydraulic reel lift arms
      group.add(makeStrut([sx * (headerW * 0.49), hy + 0.52, hz - 0.30], [sx * (headerW * 0.49), hy + 0.76, hz + 0.34], 0.034, dark, 8, true));
    }
    const toothGeo = markShared(raw(() => new THREE.ConeGeometry(0.028, 0.13, 4)));
    toothGeo.rotateX(Math.PI * 0.5);
    for (let i = 0; i < 24; i++) {
      const tx = -headerW * 0.47 + (i / 23) * (headerW * 0.94);
      const t = new THREE.Mesh(toothGeo, steel);
      t.position.set(tx, hy - 0.01, hz + 0.42);
      group.add(t);
    }

    // Spinning 6-bar canary-yellow pickup tine reel
    const reel = new THREE.Group();
    reel.position.set(0, hy + 0.74, hz + 0.28);
    const axle = makeRawCyl(0.048, 0.048, headerW - 0.06, 14, dark);
    axle.rotation.z = Math.PI * 0.5;
    reel.add(axle);
    const reelR = 0.38;
    const barGeo = markShared(raw(() => new THREE.CylinderGeometry(0.016, 0.016, headerW - 0.16, 8)));
    barGeo.rotateZ(Math.PI * 0.5);
    const tineGeo = markShared(raw(() => new THREE.CylinderGeometry(0.006, 0.005, 0.15, 4)));
    const spokeGeo = markShared(raw(() => new THREE.BoxGeometry(0.018, reelR * 2, 0.032)));
    for (const wx of [-headerW * 0.44, 0, headerW * 0.44]) {
      const ring = new THREE.Mesh(raw(() => new THREE.TorusGeometry(reelR, 0.02, 8, 22)), yellow);
      ring.rotation.y = Math.PI * 0.5;
      ring.position.x = wx;
      reel.add(ring);
      for (let s = 0; s < 3; s++) {
        const sp = new THREE.Mesh(spokeGeo, yellow);
        sp.position.x = wx;
        sp.rotation.x = (s / 3) * Math.PI;
        reel.add(sp);
      }
    }
    for (let b = 0; b < 6; b++) {
      const ba = (b / 6) * Math.PI * 2;
      const by = Math.cos(ba) * reelR;
      const bz = Math.sin(ba) * reelR;
      const bar = new THREE.Mesh(barGeo, yellow);
      bar.position.set(0, by, bz);
      reel.add(bar);
      for (let k = 0; k < 14; k++) {
        const kx = -headerW * 0.44 + (k / 13) * (headerW * 0.88);
        const tn = new THREE.Mesh(tineGeo, dark);
        tn.position.set(kx, by - 0.06, bz);
        reel.add(tn);
      }
    }
    group.add(reel);
    idleParts.push({ mesh: reel, axis: "x", base: 0, spin: 2.1 });

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 2. seed_drill — Crimson & steel towed precision seeder
  // =========================================================================
  function buildSeedDrill() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeFieldPad(2.25, 1.85, "loam", 3201));

    const crimson = makeEnamel(0xbc221c);
    const dark = makeDarkIron(0x252a30);
    const steel = makeSteel("#c2cbd4", 3202, 16);
    const hoseMat = new THREE.MeshStandardMaterial({ color: 0x3b434c, roughness: 0.62, metalness: 0.18 });
    const tireMat = makeTireMat();
    const rimMat = makeEnamel(0xeae1c8, { roughness: 0.4 });
    const amber = new THREE.MeshStandardMaterial({ color: 0xf59f18, roughness: 0.28, metalness: 0.2 });

    const w = 2.95;
    const wheelR = 0.34, wheelTube = 0.13;
    const wheelY = GROUND_Y + wheelR + wheelTube - 0.02;
    for (const sx of [-1, 1]) {
      const wh = buildChevronWheel(wheelR, wheelTube, 14, tireMat, rimMat, dark);
      wh.position.set(sx * (w * 0.5 + 0.16), wheelY, 0.12);
      group.add(wh);
    }

    // Main steel rectangular frame & crossbar
    group.add(makeBox(w + 0.24, 0.12, 0.14, dark, 0, GROUND_Y + 0.56, 0.12));
    group.add(makeBox(w + 0.06, 0.10, 0.10, dark, 0, GROUND_Y + 0.54, 0.56));
    group.add(makeBox(w + 0.06, 0.10, 0.10, dark, 0, GROUND_Y + 0.50, -0.58));
    for (const sx of [-1, 0, 1]) {
      group.add(makeBox(0.11, 0.11, 1.24, dark, sx * (w * 0.45), GROUND_Y + 0.54, 0.0));
    }

    // Rear standing boarding catwalk step bar
    group.add(makeBox(w - 0.2, 0.04, 0.26, steel, 0, GROUND_Y + 0.52, -0.78));
    for (const sx of [-1, 1]) {
      group.add(makeRawBox(0.14, 0.09, 0.04, amber, sx * (w * 0.46), GROUND_Y + 1.18, -0.26));
    }

    // Long sloped trapezoidal split steel seed hopper bin (extruded along X)
    const hopShape = new THREE.Shape();
    hopShape.moveTo(-0.18, 0);
    hopShape.lineTo(0.18, 0);
    hopShape.lineTo(0.46, 0.72);
    hopShape.lineTo(-0.46, 0.72);
    hopShape.closePath();
    const hopGeo = new THREE.ExtrudeGeometry(hopShape, { depth: w - 0.10, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 });
    hopGeo.translate(0, 0, -(w - 0.10) * 0.5);
    hopGeo.rotateY(Math.PI * 0.5);
    const hopper = new THREE.Mesh(hopGeo, crimson);
    hopper.position.set(0, GROUND_Y + 0.64, 0.10);
    group.add(hopper);

    // Split twin hinged domed lids + latch handles
    for (const sx of [-1, 1]) {
      const lid = makeBox((w - 0.06) * 0.49, 0.08, 0.98, steel, sx * (w * 0.248), GROUND_Y + 1.40, 0.10);
      group.add(lid);
      group.add(makeRawBox(0.28, 0.03, 0.05, dark, sx * (w * 0.248), GROUND_Y + 1.47, 0.48));
      // Lid hinges at rear
      for (const hx of [-0.45, 0.45]) {
        group.add(makeRawCyl(0.025, 0.025, 0.12, 8, dark, sx * (w * 0.25) + hx, GROUND_Y + 1.40, -0.40).rotateZ(Math.PI * 0.5));
      }
    }
    group.add(makeBox(0.09, 0.78, 0.96, dark, 0, GROUND_Y + 1.03, 0.10));

    // A-frame 3-point drawbar hitch projecting toward +Z
    group.add(makeStrut([-0.68, GROUND_Y + 0.56, 0.54], [0, GROUND_Y + 0.46, 1.38], 0.048, dark, 10, false));
    group.add(makeStrut([0.68, GROUND_Y + 0.56, 0.54], [0, GROUND_Y + 0.46, 1.38], 0.048, dark, 10, false));
    group.add(makeCyl(0.055, 0.055, 0.07, 14, steel, 0, GROUND_Y + 0.46, 1.44));
    group.add(buildThreePointHitch(crimson, steel, 0, GROUND_Y + 0.60, 0.58, 0.84, 0.62, 1));

    // 8 metering boxes, 8 ribbed drop-feed flex hoses (TubeGeometry arcs),
    // 8 notched rotating steel disc coulter openers, and rear press-roller wheels
    const discGeo = markShared(raw(() => new THREE.CylinderGeometry(0.19, 0.19, 0.018, 22)));
    discGeo.rotateZ(Math.PI * 0.5);
    const notchGeo = markShared(raw(() => new THREE.BoxGeometry(0.024, 0.048, 0.036)));
    const pressGeo = markShared(raw(() => new THREE.CylinderGeometry(0.115, 0.115, 0.095, 16)));
    pressGeo.rotateZ(Math.PI * 0.5);

    const discShaft = new THREE.Group();
    const pressShaft = new THREE.Group();
    const count = 8;
    for (let i = 0; i < count; i++) {
      const fx = -w * 0.43 + (i / (count - 1)) * (w * 0.86);
      const stagZ = (i % 2 === 0) ? -0.02 : -0.26;

      // Under-hopper seed meter flute box
      group.add(makeRawBox(0.10, 0.10, 0.12, dark, fx, GROUND_Y + 0.61, 0.08));

      // Graceful drop-feed flex hose arc (TubeGeometry)
      const hose = makeTube([
        [fx, GROUND_Y + 0.57, 0.08],
        [fx, GROUND_Y + 0.44, stagZ + 0.12],
        [fx, GROUND_Y + 0.30, stagZ + 0.04],
        [fx, GROUND_Y + 0.17, stagZ - 0.02]
      ], 0.021, hoseMat, 16, 8, true);
      group.add(hose);

      // Drag arm holding opener disc
      group.add(makeStrut([fx, GROUND_Y + 0.52, 0.52], [fx, GROUND_Y + 0.21, stagZ], 0.018, crimson, 6, true));

      // Notched steel disc coulter opener
      const dGrp = new THREE.Group();
      dGrp.position.set(fx, GROUND_Y + 0.20, stagZ);
      dGrp.rotation.y = 0.10;
      dGrp.add(new THREE.Mesh(discGeo, steel));
      for (let n = 0; n < 8; n++) {
        const na = (n / 8) * Math.PI * 2;
        const tab = new THREE.Mesh(notchGeo, steel);
        tab.position.set(0, Math.cos(na) * 0.185, Math.sin(na) * 0.185);
        tab.rotation.x = na;
        dGrp.add(tab);
      }
      dGrp.add(makeRawCyl(0.045, 0.045, 0.05, 10, crimson).rotateZ(Math.PI * 0.5));
      discShaft.add(dGrp);

      // Trailing press-roller wheel
      const pz = -0.58;
      group.add(makeStrut([fx, GROUND_Y + 0.24, stagZ], [fx, GROUND_Y + 0.12, pz], 0.014, dark, 6, true));
      const pr = new THREE.Mesh(pressGeo, tireMat);
      pr.position.set(fx, GROUND_Y + 0.115, pz);
      pressShaft.add(pr);
      const prHub = makeRawCyl(0.045, 0.045, 0.11, 10, rimMat, fx, GROUND_Y + 0.115, pz);
      prHub.rotation.z = Math.PI * 0.5;
      group.add(prHub);
    }
    group.add(discShaft, pressShaft);

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 3. cultivator — Blue tubular box-section folding toolbar, 11 S-tines & cage roller
  // =========================================================================
  function buildCultivator() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeFieldPad(2.40, 1.85, "loam", 3301));

    const blue = makeEnamel(0x1b5fa8);
    const dark = makeDarkIron(0x22262b);
    const steel = makeSteel("#bfc9d4", 3302, 12, 0.28, 0.82);
    const reflector = new THREE.MeshStandardMaterial({ color: 0xff6d10, emissive: 0xcc4400, emissiveIntensity: 0.28, roughness: 0.26 });
    const tireMat = makeTireMat();
    const rimMat = makeEnamel(0xdce2e8, { roughness: 0.35 });
    const chrome = makeChrome();

    const frameW = 3.46;
    const fy = GROUND_Y + 0.68;

    // 3 parallel blue tubular box-section toolbar beams
    for (const fz of [0.46, 0.04, -0.38]) {
      group.add(makeBox(frameW, 0.095, 0.095, blue, 0, fy, fz));
    }
    // Fore-aft cross ties & folding wing hinge knuckles with yellow/silver hydraulic rams
    for (const fx of [-1.68, -0.92, -0.38, 0.38, 0.92, 1.68]) {
      group.add(makeBox(0.085, 0.095, 0.94, blue, fx, fy, 0.04));
    }
    for (const sx of [-1, 1]) {
      const hx = sx * 0.92;
      group.add(makeBox(0.14, 0.16, 0.16, dark, hx, fy + 0.06, 0.46));
      group.add(makeBox(0.14, 0.16, 0.16, dark, hx, fy + 0.06, -0.38));
      // Wing-folding cylinder sloping from center mast to wing
      group.add(makeStrut([sx * 0.32, fy + 0.48, 0.28], [sx * 1.18, fy + 0.09, 0.28], 0.036, blue, 10, true));
      group.add(makeStrut([sx * 1.12, fy + 0.11, 0.28], [sx * 1.48, fy + 0.04, 0.28], 0.020, chrome, 8, true));
      // Orange warning reflectors mounted at outer wing corners
      group.add(makeBox(0.18, 0.10, 0.035, reflector, sx * (frameW * 0.48), fy + 0.12, -0.44));
      group.add(makeBox(0.18, 0.10, 0.035, reflector, sx * (frameW * 0.48), fy + 0.12, 0.52));
    }

    // 3-point tractor hitch mast at front +Z
    group.add(buildThreePointHitch(blue, steel, 0, fy, 0.54, 0.92, 0.68, 1));

    // Dual front rubber depth gauge wheels
    for (const sx of [-1, 1]) {
      const wx = sx * 1.16;
      const wz = 0.72;
      const wy = GROUND_Y + 0.22;
      group.add(makeBox(0.06, 0.52, 0.06, dark, wx, GROUND_Y + 0.48, wz - 0.12));
      group.add(makeBox(0.06, 0.06, 0.22, dark, wx, wy, wz - 0.06));
      const wh = buildChevronWheel(0.16, 0.072, 10, tireMat, rimMat, dark);
      wh.position.set(wx, wy, wz);
      group.add(wh);
    }

    // 11 gracefully curved S-shaped spring steel shank tines (TubeGeometry) + beveled arrow sweep shovels
    const tineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.68, 0.02),
      new THREE.Vector3(0, 0.64, -0.14),
      new THREE.Vector3(0, 0.50, -0.18),
      new THREE.Vector3(0, 0.34, 0.04),
      new THREE.Vector3(0, 0.16, -0.02),
      new THREE.Vector3(0, 0.03, 0.11)
    ]);
    const tineGeo = markShared(raw(() => new THREE.TubeGeometry(tineCurve, 22, 0.019, 8, false)));

    const shovelShape = new THREE.Shape();
    shovelShape.moveTo(0, 0.13);
    shovelShape.lineTo(0.095, -0.06);
    shovelShape.lineTo(0.025, -0.02);
    shovelShape.lineTo(0, -0.05);
    shovelShape.lineTo(-0.025, -0.02);
    shovelShape.lineTo(-0.095, -0.06);
    shovelShape.closePath();
    const shovelGeo = markShared(raw(() => {
      const g = new THREE.ExtrudeGeometry(shovelShape, {
        depth: 0.014,
        bevelEnabled: true,
        bevelThickness: 0.004,
        bevelSize: 0.004,
        bevelSegments: 1
      });
      g.rotateX(-Math.PI * 0.38);
      return g;
    }));

    const rows = [
      { z: 0.46, xs: [-1.42, -0.48, 0.48, 1.42] },       // 4
      { z: 0.04, xs: [-0.96, 0.0, 0.96] },               // 3
      { z: -0.38, xs: [-1.56, -0.62, 0.62, 1.56] }       // 4 -> total 11
    ];
    for (const row of rows) {
      for (const tx of row.xs) {
        group.add(makeRawBox(0.065, 0.125, 0.125, dark, tx, fy, row.z));
        const shank = new THREE.Mesh(tineGeo, dark);
        shank.position.set(tx, GROUND_Y, row.z);
        group.add(shank);
        const shovel = new THREE.Mesh(shovelGeo, steel);
        shovel.position.set(tx, GROUND_Y + 0.05, row.z + 0.12);
        group.add(shovel);
      }
    }

    // Trailing spoked steel crumbler cage roller bar
    const rollerZ = -0.96;
    const rollerR = 0.21;
    const rollerY = GROUND_Y + rollerR - 0.015;
    for (const sx of [-1.62, -0.06, 1.62]) {
      group.add(makeStrut([sx, fy - 0.02, -0.38], [sx, rollerY, rollerZ], 0.032, blue, 8, true));
    }
    const roller = new THREE.Group();
    roller.position.set(0, rollerY, rollerZ);
    const rAxle = makeRawCyl(0.03, 0.03, frameW - 0.12, 12, dark);
    rAxle.rotation.z = Math.PI * 0.5;
    roller.add(rAxle);
    const discGeo = markShared(raw(() => new THREE.CylinderGeometry(rollerR, rollerR, 0.018, 16)));
    discGeo.rotateZ(Math.PI * 0.5);
    for (const dx of [-1.56, -1.04, -0.52, 0, 0.52, 1.04, 1.56]) {
      const d = new THREE.Mesh(discGeo, blue);
      d.position.x = dx;
      roller.add(d);
    }
    const cBarGeo = markShared(raw(() => new THREE.CylinderGeometry(0.012, 0.012, frameW - 0.18, 6)));
    cBarGeo.rotateZ(Math.PI * 0.5);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const bar = new THREE.Mesh(cBarGeo, steel);
      bar.position.set(0, Math.cos(a) * (rollerR - 0.01), Math.sin(a) * (rollerR - 0.01));
      roller.add(bar);
    }
    group.add(roller);
    idleParts.push({ mesh: roller, axis: "x", base: 0, spin: 1.4 });

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 4. fertilizer_spreader — Marigold-yellow & charcoal broadcast hopper spreader
  // =========================================================================
  function buildFertilizerSpreader() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeFieldPad(1.28, 1.28, "grass", 3401));

    const marigold = makeEnamel(0xefa210);
    const charcoal = makeDarkIron(0x282c32);
    const stainless = makeSteel("#dde4ea", 3402, 18, 0.22, 0.88);
    const granMat = new THREE.MeshStandardMaterial({ map: makeGrainTexture(3403, "#ebe7dc"), roughness: 0.90 });

    // Tubular steel A-frame support legs + crossbar ring
    const legSpread = 0.48;
    for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      group.add(makeStrut([lx * legSpread, GROUND_Y, lz * legSpread], [lx * 0.36, GROUND_Y + 0.62, lz * 0.36], 0.030, charcoal, 12, false));
      group.add(makeRawCyl(0.055, 0.06, 0.025, 10, charcoal, lx * legSpread, GROUND_Y + 0.012, lz * legSpread));
    }
    // Lower perimeter frame ring
    group.add(makeBox(0.92, 0.055, 0.055, charcoal, 0, GROUND_Y + 0.46, 0.39));
    group.add(makeBox(0.92, 0.055, 0.055, charcoal, 0, GROUND_Y + 0.46, -0.39));
    group.add(makeBox(0.055, 0.055, 0.84, charcoal, -0.39, GROUND_Y + 0.46, 0));
    group.add(makeBox(0.055, 0.055, 0.84, charcoal, 0.39, GROUND_Y + 0.46, 0));

    // A-frame 3-point mount mast + splined PTO drive shaft coupler (+Z)
    group.add(buildThreePointHitch(charcoal, stainless, 0, GROUND_Y + 0.48, 0.44, 0.72, 0.72, 1));
    const pto = makeCyl(0.042, 0.042, 0.56, 14, marigold, 0, GROUND_Y + 0.28, 0.34);
    pto.rotation.x = Math.PI * 0.5;
    group.add(pto);
    const ptoBell = makeCyl(0.085, 0.048, 0.14, 14, charcoal, 0, GROUND_Y + 0.28, 0.62);
    ptoBell.rotation.x = Math.PI * 0.5;
    group.add(ptoBell);
    const spline = makeRawCyl(0.026, 0.026, 0.14, 8, stainless, 0, GROUND_Y + 0.28, 0.70);
    spline.rotation.x = Math.PI * 0.5;
    group.add(spline);

    // Tall inverted beveled square-to-cone ribbed steel hopper
    const coneLower = makeCyl(0.60, 0.16, 0.68, 4, marigold, 0, GROUND_Y + 0.90, 0);
    coneLower.rotation.y = Math.PI * 0.25;
    group.add(coneLower);
    const upperBox = makeCyl(0.76, 0.60, 0.46, 4, marigold, 0, GROUND_Y + 1.46, 0);
    upperBox.rotation.y = Math.PI * 0.25;
    group.add(upperBox);

    // Rolled reinforcing lip rim & vertical corner stiffening ribs
    for (const yOff of [1.23, 1.69]) {
      const sz = yOff > 1.5 ? 1.12 : 0.88;
      group.add(makeBox(sz, 0.055, 0.055, charcoal, 0, GROUND_Y + yOff, sz * 0.48));
      group.add(makeBox(sz, 0.055, 0.055, charcoal, 0, GROUND_Y + yOff, -sz * 0.48));
      group.add(makeBox(0.055, 0.055, sz, charcoal, -sz * 0.48, GROUND_Y + yOff, 0));
      group.add(makeBox(0.055, 0.055, sz, charcoal, sz * 0.48, GROUND_Y + yOff, 0));
    }
    for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      group.add(makeStrut([cx * 0.12, GROUND_Y + 0.56, cz * 0.12], [cx * 0.54, GROUND_Y + 1.68, cz * 0.54], 0.022, charcoal, 8, true));
    }

    // Pale granular fertilizer mound heaped slightly inside top rim
    const mound = new THREE.Mesh(
      new THREE.SphereGeometry(0.56, 26, 16, 0, Math.PI * 2, 0, Math.PI * 0.5),
      granMat
    );
    mound.scale.set(0.92, 0.34, 0.92);
    mound.position.set(0, GROUND_Y + 1.50, 0);
    group.add(mound);

    // Protective inner steel mesh grid grate resting over mouth
    const barGeo = markShared(raw(() => new THREE.CylinderGeometry(0.009, 0.009, 0.98, 6)));
    for (let i = -3; i <= 3; i++) {
      const off = i * 0.14;
      const bx = new THREE.Mesh(barGeo, stainless);
      bx.rotation.z = Math.PI * 0.5;
      bx.position.set(0, GROUND_Y + 1.66, off);
      group.add(bx);
      const bz = new THREE.Mesh(barGeo, stainless);
      bz.rotation.x = Math.PI * 0.5;
      bz.position.set(off, GROUND_Y + 1.66, 0);
      group.add(bz);
    }

    // Metering shutoff lever & cast gearbox under throat
    group.add(makeBox(0.20, 0.18, 0.22, charcoal, 0, GROUND_Y + 0.28, 0));
    group.add(makeStrut([0.14, GROUND_Y + 0.52, 0.06], [0.56, GROUND_Y + 0.92, 0.32], 0.015, stainless, 6, true));
    group.add(makeRawCyl(0.025, 0.025, 0.10, 8, new THREE.MeshStandardMaterial({ color: 0xcc241c }), 0.58, GROUND_Y + 0.94, 0.34));

    // Underslung stainless spinning broadcast vane disc plate (idleParts)
    const discPivot = new THREE.Group();
    discPivot.position.set(0, GROUND_Y + 0.43, 0);
    discPivot.add(makeCyl(0.32, 0.34, 0.028, 28, stainless, 0, 0, 0));
    discPivot.add(makeRawCyl(0.055, 0.065, 0.07, 12, charcoal, 0, 0.03, 0));
    const vaneGeo = markShared(raw(() => new THREE.BoxGeometry(0.018, 0.048, 0.26)));
    for (let v = 0; v < 6; v++) {
      const a = (v / 6) * Math.PI * 2;
      const vane = new THREE.Mesh(vaneGeo, stainless);
      vane.position.set(Math.sin(a) * 0.17, 0.032, Math.cos(a) * 0.17);
      vane.rotation.y = a + 0.32;
      discPivot.add(vane);
    }
    group.add(discPivot);
    idleParts.push({ mesh: discPivot, axis: "y", base: 0, spin: 6.2 });

    // Rear semicircular stainless deflector shield
    const shield = new THREE.Mesh(
      raw(() => new THREE.CylinderGeometry(0.39, 0.39, 0.12, 22, 1, true, Math.PI * 0.65, Math.PI * 0.7)),
      charcoal
    );
    shield.material.side = THREE.DoubleSide;
    shield.position.set(0, GROUND_Y + 0.44, 0);
    group.add(shield);

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 5. crop_sprayer — White & lime trailed field sprayer with lattice twin booms
  // =========================================================================
  function buildCropSprayer() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeFieldPad(2.65, 1.75, "grass", 3501));

    const polyWhite = new THREE.MeshPhysicalMaterial({
      color: 0xf1f5f2,
      roughness: 0.30,
      metalness: 0.02,
      clearcoat: 0.55,
      clearcoatRoughness: 0.24,
      transparent: true,
      opacity: 0.90
    });
    const lime = makeEnamel(0x5ec223);
    const dark = makeDarkIron(0x23282e);
    const alum = makeSteel("#d5dde4", 3502, 14, 0.24, 0.84);
    const brass = makeBrass();
    const tireMat = makeTireMat();
    const gaugeMat = new THREE.MeshStandardMaterial({ map: makeGaugeTexture(-0.35), roughness: 0.22 });
    const mistMat = new THREE.MeshBasicMaterial({
      color: 0xd8f3ff,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    mistMat.userData = { noShadow: true };

    // Tall narrow row-crop chevron tires
    const tR = 0.54, tTube = 0.115;
    const wy = GROUND_Y + tR + tTube - 0.02;
    for (const sx of [-1, 1]) {
      const wh = buildChevronWheel(tR, tTube, 16, tireMat, lime, dark);
      wh.position.set(sx * 0.92, wy, 0.05);
      group.add(wh);
    }

    // Lime chassis sled, axle & front drawbar tow tongue (+Z)
    group.add(makeBox(1.12, 0.12, 1.85, dark, 0, GROUND_Y + 0.66, 0.18));
    const ax = makeRawCyl(0.08, 0.08, 1.78, 14, lime, 0, wy, 0.05);
    ax.rotation.z = Math.PI * 0.5;
    group.add(ax);
    group.add(makeStrut([-0.46, GROUND_Y + 0.66, 1.06], [0, GROUND_Y + 0.50, 1.72], 0.042, lime, 10, false));
    group.add(makeStrut([0.46, GROUND_Y + 0.66, 1.06], [0, GROUND_Y + 0.50, 1.72], 0.042, lime, 10, false));
    group.add(makeRawCyl(0.05, 0.05, 0.06, 12, dark, 0, GROUND_Y + 0.50, 1.78));

    // Hefty oval saddle-mounted translucent-white molded poly tank with gallon ribs
    const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.56, 0.72, 12, 24), polyWhite);
    tank.rotation.x = Math.PI * 0.5;
    tank.scale.set(1.16, 1.0, 0.88);
    tank.position.set(0, GROUND_Y + 1.24, 0.06);
    group.add(tank);
    // Gallon level molded ribs & dark steel saddle tank bands
    const bandGeo = markShared(raw(() => new THREE.TorusGeometry(0.57, 0.026, 8, 30)));
    for (const bz of [-0.36, 0.0, 0.36]) {
      const band = new THREE.Mesh(bandGeo, bz === 0 ? lime : dark);
      band.scale.set(1.16, 0.88, 1.0);
      band.position.set(0, GROUND_Y + 1.24, bz + 0.06);
      group.add(band);
    }
    // Top black lid dome & breather vent
    group.add(makeCyl(0.22, 0.24, 0.11, 18, dark, 0, GROUND_Y + 1.76, 0.14));
    group.add(makeRawCyl(0.07, 0.07, 0.05, 10, lime, 0, GROUND_Y + 1.83, 0.14));

    // Front pressure gauge pump rack & clean-water rinse pod
    group.add(makeBox(0.68, 0.28, 0.34, dark, 0, GROUND_Y + 0.86, 0.98));
    group.add(makeCyl(0.11, 0.11, 0.26, 14, alum, -0.14, GROUND_Y + 0.90, 1.02).rotateZ(Math.PI * 0.5));
    const gBody = makeRawCyl(0.085, 0.085, 0.04, 16, brass, 0.20, GROUND_Y + 1.12, 1.04);
    gBody.rotation.x = Math.PI * 0.5;
    group.add(gBody);
    const gFace = new THREE.Mesh(raw(() => new THREE.CircleGeometry(0.074, 16)), gaugeMat);
    gFace.position.set(0.20, GROUND_Y + 1.12, 1.063);
    group.add(gFace);
    group.add(makeTube([[0.0, GROUND_Y + 0.96, 0.96], [0.0, GROUND_Y + 1.04, 0.64], [0.0, GROUND_Y + 0.86, -0.78]], 0.022, dark, 16, 8, true));

    // Rear mast tower supporting wide outstretched twin lattice-trussed aluminum spray booms
    const boomZ = -0.82;
    const boomY = GROUND_Y + 0.78;
    const halfSpan = 2.55;
    group.add(makeBox(0.92, 0.92, 0.14, lime, 0, GROUND_Y + 1.02, boomZ + 0.10));
    group.add(makeBox(halfSpan * 2, 0.048, 0.048, alum, 0, boomY, boomZ));
    group.add(makeBox(halfSpan * 1.92, 0.036, 0.036, alum, 0, boomY + 0.28, boomZ));
    group.add(makeRawCyl(0.016, 0.016, halfSpan * 1.94, 10, brass, 0, boomY - 0.055, boomZ - 0.04).rotateZ(Math.PI * 0.5));

    // Diagonal truss lattice bracing on both outstretched wings
    const bays = 6;
    for (const sx of [-1, 1]) {
      for (let i = 0; i < bays; i++) {
        const x0 = sx * (0.36 + (i / bays) * (halfSpan - 0.42));
        const x1 = sx * (0.36 + ((i + 1) / bays) * (halfSpan - 0.42));
        const h0 = 0.28 * (1 - i * 0.04);
        const h1 = 0.28 * (1 - (i + 1) * 0.04);
        group.add(makeStrut([x1, boomY, boomZ], [x1, boomY + h1, boomZ], 0.013, alum, 6, true));
        group.add(makeStrut([x0, boomY, boomZ], [x1, boomY + h1, boomZ], 0.011, lime, 6, true));
      }
      // Subtle angled cable suspension guy stay
      group.add(makeStrut([sx * 0.42, GROUND_Y + 1.44, boomZ + 0.08], [sx * 1.88, boomY + 0.22, boomZ], 0.009, dark, 6, true));
    }

    // 14 gleaming brass fan nozzles & fine translucent mist cones
    const nozGeo = markShared(raw(() => new THREE.CylinderGeometry(0.020, 0.012, 0.075, 8)));
    const mistGeo = markShared(raw(() => new THREE.ConeGeometry(0.20, 0.62, 12, 1, true)));
    for (let i = 0; i < 14; i++) {
      const nx = -halfSpan * 0.94 + (i / 13) * (halfSpan * 1.88);
      const noz = new THREE.Mesh(nozGeo, brass);
      noz.position.set(nx, boomY - 0.09, boomZ - 0.04);
      group.add(noz);
      const mist = new THREE.Mesh(mistGeo, mistMat);
      mist.position.set(nx, boomY - 0.43, boomZ - 0.04);
      mist.scale.set(1.0, 1.0, 0.42);
      group.add(mist);
    }

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 6. irrigation_sprinkler — Tall galvanized tripod impact sprinkler with arcs
  // =========================================================================
  function buildIrrigationSprinkler() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeFieldPad(1.55, 1.55, "grass", 3601));

    const galv = makeSteel("#c8d1d8", 3602, 10, 0.34, 0.80);
    const dark = makeDarkIron(0x2d333a);
    const brass = makeBrass(0xdfa934);
    const hoseBlue = makeEnamel(0x1876cf, { roughness: 0.38, clearcoat: 0.45 });
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0xb7ecff,
      roughness: 0.08,
      metalness: 0.0,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.56,
      depthWrite: false
    });
    waterMat.userData = { noShadow: true };

    // Heavy-duty tall galvanized steel tripod riser stand with spiked foot plates
    const collarY = GROUND_Y + 1.38;
    const spread = 0.82;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.3;
      const fx = Math.cos(a) * spread;
      const fz = Math.sin(a) * spread;
      group.add(makeStrut([fx, GROUND_Y + 0.03, fz], [Math.cos(a) * 0.09, collarY, Math.sin(a) * 0.09], 0.030, galv, 12, false));
      // Mid tie brace
      group.add(makeStrut([fx * 0.56, GROUND_Y + 0.62, fz * 0.56], [Math.cos(a) * 0.05, GROUND_Y + 0.62, Math.sin(a) * 0.05], 0.017, galv, 8, true));
      // Spiked triangular anchor foot plate
      group.add(makeCyl(0.11, 0.12, 0.032, 6, dark, fx, GROUND_Y + 0.016, fz));
      group.add(makeRawCyl(0.022, 0.005, 0.12, 6, dark, fx, GROUND_Y - 0.04, fz));
    }

    // Central vertical riser pipe & clamping tripod hub collars
    group.add(makeCyl(0.044, 0.044, 1.56, 20, galv, 0, GROUND_Y + 1.08, 0));
    group.add(makeCyl(0.115, 0.115, 0.14, 18, dark, 0, collarY, 0));
    group.add(makeCyl(0.075, 0.075, 0.09, 16, dark, 0, GROUND_Y + 0.62, 0));

    // Flanged brass elbow coupling at base of riser
    group.add(makeCyl(0.088, 0.088, 0.036, 16, brass, 0, GROUND_Y + 0.30, 0));
    const elbowBall = new THREE.Mesh(new THREE.SphereGeometry(0.068, 18, 14), brass);
    elbowBall.position.set(0, GROUND_Y + 0.25, 0);
    group.add(elbowBall);
    const elbowOut = makeCyl(0.056, 0.056, 0.22, 14, brass, 0.12, GROUND_Y + 0.22, 0.06);
    elbowOut.rotation.set(0, -0.46, Math.PI * 0.5);
    group.add(elbowOut);

    // Bright blue coiled quick-connect lay-flat supply hose lying on the grass pad
    const coilPts = [];
    for (let i = 0; i <= 36; i++) {
      const t = i / 36;
      const ang = t * Math.PI * 4.4;
      const rad = 0.26 + t * 0.72;
      coilPts.push([
        0.16 + Math.cos(ang) * rad * 0.78,
        GROUND_Y + 0.042 + (i < 4 ? (4 - i) * 0.04 : 0),
        0.10 + Math.sin(ang) * rad * 0.78
      ]);
    }
    group.add(makeTube(coilPts, 0.042, hoseBlue, 52, 12, false));
    group.add(makeRawCyl(0.056, 0.056, 0.07, 12, brass, 0.22, GROUND_Y + 0.20, 0.11).rotateZ(Math.PI * 0.5));

    // Rotating brass impact impulse sprinkler head + parabolic water spray arcs (idleParts)
    const head = new THREE.Group();
    head.position.set(0, GROUND_Y + 1.88, 0);
    head.add(makeCyl(0.068, 0.062, 0.12, 18, brass, 0, 0, 0));
    head.add(makeCyl(0.055, 0.055, 0.16, 16, brass, 0, 0.14, 0));
    // Primary angled jet barrel (+X) & rear counter-jet (-X)
    const mainJet = makeCyl(0.022, 0.042, 0.42, 16, brass, 0.18, 0.22, 0);
    mainJet.rotation.z = -1.08;
    head.add(mainJet);
    const backJet = makeCyl(0.016, 0.028, 0.22, 12, brass, -0.10, 0.17, 0);
    backJet.rotation.z = 1.24;
    head.add(backJet);
    // Spring-loaded oscillating brass hammer deflector arm & top coil turret
    head.add(makeCyl(0.036, 0.036, 0.11, 14, galv, 0, 0.29, 0));
    const arm = makeBox(0.38, 0.028, 0.065, brass, 0.06, 0.29, 0.065);
    arm.rotation.y = 0.24;
    head.add(arm);
    head.add(makeRawBox(0.07, 0.09, 0.03, new THREE.MeshStandardMaterial({ color: 0xcc2c22, roughness: 0.35 }), -0.11, 0.29, 0.11));

    // Graceful parabolic translucent arching water-spray arcs + sparkling mist droplets
    const dropGeo = markShared(raw(() => new THREE.SphereGeometry(0.022, 8, 6)));
    for (let s = 0; s < 3; s++) {
      const spreadZ = (s - 1) * 0.18;
      const dist = 1.48 - Math.abs(s - 1) * 0.18;
      const peak = 0.88 - Math.abs(s - 1) * 0.12;
      const pts = [];
      for (let k = 0; k <= 12; k++) {
        const t = k / 12;
        const px = 0.35 + t * dist;
        const py = 0.31 + t * peak * 1.45 - t * t * (peak * 1.45 + 1.85);
        pts.push([px, py, spreadZ * t * 2.1]);
        if (k >= 3 && k % 2 === 1) {
          const drop = new THREE.Mesh(dropGeo, waterMat);
          drop.position.set(px, py + 0.05 - s * 0.02, spreadZ * t * 2.25);
          head.add(drop);
        }
      }
      head.add(makeTube(pts, s === 1 ? 0.022 : 0.013, waterMat, 22, 8, true));
    }
    // Shorter rear fan spray arc
    const rearPts = [];
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      rearPts.push([-0.20 - t * 0.85, 0.21 + t * 0.65 - t * t * 2.25, Math.sin(t * 3) * 0.04]);
    }
    head.add(makeTube(rearPts, 0.014, waterMat, 16, 7, true));

    group.add(head);
    idleParts.push({ mesh: head, axis: "y", base: 0.4, spin: 0.95 });

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 7. portable_generator — Roll-cage crimson & black mobile power unit
  // =========================================================================
  function buildPortableGenerator() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeFieldPad(1.42, 1.20, "soil", 3701));

    const crimson = makeEnamel(0xc21e1a);
    const frameBlack = makeDarkIron(0x1f2328, 0.40, 0.65);
    const castIron = makeDarkIron(0x3a4048, 0.64, 0.72);
    const steel = makeSteel("#bfc8d0", 3702, 16);
    const chrome = makeChrome();
    const copper = new THREE.MeshStandardMaterial({ color: 0xb8622e, roughness: 0.34, metalness: 0.84 });
    const tireMat = makeTireMat();
    const panelMat = new THREE.MeshStandardMaterial({ map: makeControlPanelTexture(), roughness: 0.36, metalness: 0.24 });

    const bx = 0.78, by = 0.56, bz = 0.46;
    const baseY = GROUND_Y + 0.24;

    // Welded tubular wrap-around protective steel roll-cage frame
    const r = 0.032;
    const corners = [
      [-bx, baseY, -bz], [bx, baseY, -bz], [bx, baseY, bz], [-bx, baseY, bz],
      [-bx, baseY + by * 2, -bz], [bx, baseY + by * 2, -bz], [bx, baseY + by * 2, bz], [-bx, baseY + by * 2, bz]
    ];
    const edges = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7]
    ];
    for (const [i, j] of edges) {
      group.add(makeStrut(corners[i], corners[j], r, frameBlack, 12, false));
    }
    const cornerGeo = markShared(raw(() => new THREE.SphereGeometry(r * 1.12, 10, 8)));
    for (const c of corners) {
      const sp = new THREE.Mesh(cornerGeo, frameBlack);
      sp.position.set(c[0], c[1], c[2]);
      group.add(sp);
    }
    // Fold-down pull handle on +X side
    group.add(makeStrut([bx, baseY + by * 1.65, -0.32], [bx + 0.38, baseY + by * 1.45, -0.32], 0.024, frameBlack, 8, true));
    group.add(makeStrut([bx, baseY + by * 1.65, 0.32], [bx + 0.38, baseY + by * 1.45, 0.32], 0.024, frameBlack, 8, true));
    group.add(makeStrut([bx + 0.38, baseY + by * 1.45, -0.32], [bx + 0.38, baseY + by * 1.45, 0.32], 0.030, tireMat, 10, true));

    // Twin solid treaded hand-truck wheels (-X end) & fold-down rubber feet (+X end)
    for (const sz of [-1, 1]) {
      const wh = buildChevronWheel(0.19, 0.068, 12, tireMat, crimson, frameBlack);
      wh.rotation.y = Math.PI * 0.5;
      wh.position.set(-bx + 0.14, GROUND_Y + 0.245, sz * (bz + 0.10));
      group.add(wh);
      // Rubber support legs
      group.add(makeStrut([bx - 0.12, baseY, sz * 0.36], [bx - 0.12, GROUND_Y + 0.05, sz * 0.36], 0.028, frameBlack, 8, true));
      group.add(makeCyl(0.06, 0.068, 0.06, 12, tireMat, bx - 0.12, GROUND_Y + 0.03, sz * 0.36));
    }

    // Vibration-isolated steel engine deck plate
    group.add(makeBox(bx * 1.9, 0.06, bz * 1.85, frameBlack, 0, baseY + 0.02, 0));

    // Contoured glossy crimson top fuel tank with chrome cap & circular gauge
    group.add(makeBox(bx * 1.78, 0.28, bz * 1.68, crimson, 0, baseY + by * 1.72, 0));
    group.add(makeBox(bx * 1.62, 0.09, bz * 1.48, crimson, 0, baseY + by * 1.98, 0));
    group.add(makeCyl(0.095, 0.10, 0.065, 18, chrome, -0.26, baseY + by * 2.11, 0.10));
    const fuelGauge = makeRawCyl(0.06, 0.06, 0.03, 14, chrome, 0.12, baseY + by * 2.09, 0.12);
    group.add(fuelGauge);

    // Cylindrical copper-vented alternator drum (-X half)
    const alt = makeCyl(0.28, 0.28, 0.54, 24, frameBlack, -0.34, baseY + 0.42, -0.02);
    alt.rotation.z = Math.PI * 0.5;
    group.add(alt);
    // Visible copper winding band through vent collar
    const wind = makeRawCyl(0.265, 0.265, 0.12, 22, copper, -0.54, baseY + 0.42, -0.02);
    wind.rotation.z = Math.PI * 0.5;
    group.add(wind);
    const endBell = makeCyl(0.24, 0.27, 0.11, 20, crimson, -0.64, baseY + 0.42, -0.02);
    endBell.rotation.z = Math.PI * 0.5;
    group.add(endBell);

    // Ribbed finned cast-iron OHV engine cylinder block (+X half) + pull recoil cover
    group.add(makeBox(0.46, 0.42, 0.44, castIron, 0.24, baseY + 0.34, -0.04));
    const cylBlock = new THREE.Group();
    cylBlock.position.set(0.32, baseY + 0.60, -0.06);
    cylBlock.rotation.z = -0.36;
    cylBlock.add(makeRawBox(0.28, 0.26, 0.28, castIron));
    const finGeo = markShared(raw(() => new THREE.BoxGeometry(0.35, 0.016, 0.34)));
    for (let f = 0; f < 7; f++) {
      const fin = new THREE.Mesh(finGeo, steel);
      fin.position.y = -0.09 + f * 0.032;
      cylBlock.add(fin);
    }
    cylBlock.add(makeBox(0.24, 0.07, 0.22, chrome, 0, 0.17, 0));
    group.add(cylBlock);
    // Crimson round recoil starter shell on front side
    const recoil = makeCyl(0.20, 0.21, 0.11, 20, crimson, 0.28, baseY + 0.38, 0.23);
    recoil.rotation.x = Math.PI * 0.5;
    group.add(recoil);
    group.add(makeRawCyl(0.018, 0.018, 0.12, 6, frameBlack, 0.44, baseY + 0.50, 0.32).rotateZ(Math.PI * 0.5));

    // Perforated muffler cage at rear
    group.add(makeBox(0.40, 0.28, 0.24, frameBlack, -0.04, baseY + 0.62, -0.29));
    group.add(makeRawBox(0.36, 0.24, 0.26, new THREE.MeshStandardMaterial({ map: makeLouverTexture("#17191c", "#4b525c", 10), roughness: 0.5, metalness: 0.6 }), -0.04, baseY + 0.62, -0.29));

    // Crisp detailed front control panel facing +Z
    group.add(makeBox(0.76, 0.42, 0.10, frameBlack, -0.32, baseY + 0.48, bz - 0.04));
    const face = new THREE.Mesh(raw(() => new THREE.PlaneGeometry(0.72, 0.37)), panelMat);
    face.position.set(-0.32, baseY + 0.48, bz + 0.013);
    group.add(face);
    // Tactile 3D breaker toggle pips & key switch on panel
    for (let b = 0; b < 3; b++) {
      group.add(makeRawBox(0.026, 0.042, 0.03, b === 0 ? crimson : chrome, -0.40 + b * 0.055, baseY + 0.51, bz + 0.025));
    }

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 8. chainsaw — Hero display-scaled burnt-orange chainsaw on mossy oak log round
  // =========================================================================
  function buildChainsaw() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeFieldPad(1.55, 1.25, "grass", 3801));

    const orange = makeEnamel(0xe85a12);
    const charcoal = makeDarkIron(0x23262b, 0.48, 0.45);
    const barSteel = makeSteel("#cfd8e0", 3802, 22, 0.24, 0.88);
    const chainDark = makeDarkIron(0x191c20, 0.32, 0.85);
    const chrome = makeChrome();
    const barkMat = new THREE.MeshStandardMaterial({ map: makeBarkTexture(3803), roughness: 0.94 });
    const ringMat = new THREE.MeshStandardMaterial({ map: makeLogRingTexture(3804), roughness: 0.82 });
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x4f7f2c, roughness: 0.95 });

    // Freshly cut mossy oak log round pedestal
    const logH = 0.54;
    const log = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.74, logH, 28),
      [barkMat, ringMat, ringMat]
    );
    log.position.set(-0.22, GROUND_Y + logH * 0.48, 0);
    group.add(log);
    // Decorative mossy cushions hugging the log bark base (HP.createDisplacedRock: seed is 3rd arg!)
    for (let m = 0; m < 5; m++) {
      const a = m * 1.22 + 0.2;
      const tuft = new THREE.Mesh(
        HP ? HP.createDisplacedRock(0.11, 2, 3820 + m * 7, 0.05, 0.08) : raw(() => new THREE.SphereGeometry(0.11, 10, 8)),
        mossMat
      );
      tuft.scale.set(1.2, 0.52, 0.95);
      tuft.position.set(-0.22 + Math.cos(a) * 0.70, GROUND_Y + 0.05, Math.sin(a) * 0.70);
      group.add(tuft);
    }
    // Small fallen sawdust chips around base
    const chipGeo = markShared(raw(() => new THREE.BoxGeometry(0.055, 0.012, 0.032)));
    const chipMat = new THREE.MeshStandardMaterial({ color: 0xe3c28a, roughness: 0.9 });
    const rng = H.mulberry32(3809);
    for (let c = 0; c < 14; c++) {
      const ch = new THREE.Mesh(chipGeo, chipMat);
      const a = rng() * Math.PI * 2;
      const d = 0.72 + rng() * 0.42;
      ch.position.set(-0.18 + Math.cos(a) * d, GROUND_Y + 0.01, Math.sin(a) * d);
      ch.rotation.y = rng() * Math.PI;
      group.add(ch);
    }

    // Hero chainsaw seated squarely atop log round
    const saw = new THREE.Group();
    saw.position.set(-0.32, GROUND_Y + logH * 0.96, 0);
    saw.rotation.y = -0.14;

    // Lower charcoal crankcase skid pan + vibrant burnt-orange cowling shroud
    saw.add(makeBox(0.76, 0.14, 0.42, charcoal, 0, 0.08, 0));
    saw.add(makeBox(0.74, 0.30, 0.40, orange, 0.02, 0.29, 0));
    // Rounded sculpted top air-filter dome cover
    const topDome = makeCyl(0.20, 0.22, 0.64, 18, orange, -0.02, 0.46, 0);
    topDome.rotation.z = Math.PI * 0.5;
    topDome.scale.set(0.68, 1.0, 0.92);
    saw.add(topDome);
    saw.add(makeBox(0.18, 0.08, 0.28, charcoal, -0.24, 0.50, 0));
    // Filler caps on side face
    for (const [fx, fy] of [[0.18, 0.11], [-0.14, 0.11]]) {
      const cap = makeRawCyl(0.044, 0.044, 0.04, 12, charcoal, fx, fy, 0.22);
      cap.rotation.x = Math.PI * 0.5;
      saw.add(cap);
    }

    // Vented starter recoil grille (+Z viewer-facing side) + pull-cord T-grip handle
    saw.add(makeBox(0.42, 0.34, 0.07, orange, -0.04, 0.28, 0.22));
    saw.add(makeRawBox(0.34, 0.26, 0.03, new THREE.MeshStandardMaterial({ map: makeLouverTexture("#16181b", "#494f56", 9), roughness: 0.55 }), -0.04, 0.28, 0.255));
    saw.add(makeStrut([-0.14, 0.34, 0.26], [-0.28, 0.42, 0.31], 0.008, new THREE.MeshStandardMaterial({ color: 0xeee9dd }), 6, true));
    saw.add(makeRawCyl(0.024, 0.024, 0.15, 10, charcoal, -0.30, 0.43, 0.32).rotateX(0.35));

    // Clutch cover + dual bar-mount chrome nuts (-Z side) + front steel felling bumper spikes
    saw.add(makeBox(0.38, 0.30, 0.08, orange, 0.18, 0.24, -0.21));
    for (const nx of [0.14, 0.28]) {
      saw.add(makeRawCyl(0.025, 0.025, 0.04, 6, chrome, nx, 0.22, -0.26).rotateX(Math.PI * 0.5));
    }
    const spikeGeo = markShared(raw(() => new THREE.ConeGeometry(0.022, 0.09, 4)));
    spikeGeo.rotateZ(-Math.PI * 0.5);
    for (let s = 0; s < 4; s++) {
      const sp = new THREE.Mesh(spikeGeo, chrome);
      sp.position.set(0.42, 0.13 + s * 0.068, -0.16);
      saw.add(sp);
    }

    // Curved black aluminum wrap-around front handle bar
    saw.add(makeTube([
      [0.06, 0.09, 0.26],
      [0.08, 0.44, 0.30],
      [0.10, 0.66, 0.16],
      [0.14, 0.66, -0.14],
      [0.18, 0.42, -0.24],
      [0.20, 0.12, -0.22]
    ], 0.029, charcoal, 28, 10, false));

    // Top dark hand-brake guard flag
    const guard = makeBox(0.048, 0.26, 0.42, charcoal, 0.29, 0.58, 0.0);
    guard.rotation.z = -0.28;
    saw.add(guard);

    // Rear ergonomic trigger grip handle & orange safety throttle interlock
    saw.add(makeTube([
      [-0.34, 0.36, 0],
      [-0.68, 0.38, 0],
      [-0.84, 0.26, 0],
      [-0.78, 0.09, 0],
      [-0.36, 0.08, 0]
    ], 0.036, charcoal, 24, 10, false));
    saw.add(makeRawBox(0.11, 0.026, 0.036, orange, -0.56, 0.415, 0));
    saw.add(makeRawBox(0.07, 0.048, 0.024, orange, -0.52, 0.32, 0));

    // Long brushed-steel rounded oval guide bar edged with 34 tiny beveled dark cutting chain teeth
    const barLen = 1.18;
    const barH = 0.21;
    const barShape = new THREE.Shape();
    barShape.moveTo(0, -barH * 0.52);
    barShape.quadraticCurveTo(barLen * 0.5, -barH * 0.58, barLen, -barH * 0.38);
    barShape.absarc(barLen, 0, barH * 0.38, -Math.PI * 0.5, Math.PI * 0.5, false);
    barShape.quadraticCurveTo(barLen * 0.5, barH * 0.58, 0, barH * 0.52);
    barShape.closePath();
    const barGeo = new THREE.ExtrudeGeometry(barShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2
    });
    barGeo.translate(0, 0, -0.011);
    const guideBar = new THREE.Mesh(barGeo, barSteel);
    guideBar.position.set(0.32, 0.22, -0.12);
    saw.add(guideBar);
    // Racing stripe stripe on guide bar + nose sprocket disc
    saw.add(makeRawBox(0.76, 0.038, 0.032, orange, 0.84, 0.22, -0.12));
    saw.add(makeRawCyl(0.042, 0.042, 0.034, 12, charcoal, 0.32 + barLen, 0.22, -0.12).rotateX(Math.PI * 0.5));

    // 34 beveled dark cutting chain teeth ringing perimeter of guide bar (HP.raw)
    const toothShape = new THREE.Shape();
    toothShape.moveTo(-0.020, 0);
    toothShape.lineTo(0.022, 0);
    toothShape.lineTo(0.010, 0.030);
    toothShape.lineTo(-0.018, 0.024);
    toothShape.closePath();
    const cToothGeo = markShared(raw(() => {
      const g = new THREE.ExtrudeGeometry(toothShape, { depth: 0.026, bevelEnabled: false });
      g.translate(0, 0, -0.013);
      return g;
    }));
    const noseR = barH * 0.38 + 0.004;
    // 13 along top edge, 8 around rounded nose, 13 along bottom edge = 34 teeth!
    for (let i = 0; i < 13; i++) {
      const u = (i + 0.5) / 13;
      const tx = 0.35 + u * (barLen - 0.04);
      const halfY = (barH * 0.52) * (1 - u * 0.26) + Math.sin(u * Math.PI) * 0.018;
      const topT = new THREE.Mesh(cToothGeo, chainDark);
      topT.position.set(tx, 0.22 + halfY, -0.12);
      saw.add(topT);
      const botT = new THREE.Mesh(cToothGeo, chainDark);
      botT.position.set(tx, 0.22 - halfY, -0.12);
      botT.rotation.z = Math.PI;
      saw.add(botT);
    }
    for (let i = 0; i < 8; i++) {
      const a = Math.PI * 0.44 - (i / 7) * Math.PI * 0.88;
      const nt = new THREE.Mesh(cToothGeo, chainDark);
      nt.position.set(0.32 + barLen + Math.cos(a) * noseR, 0.22 + Math.sin(a) * noseR, -0.12);
      nt.rotation.z = a - Math.PI * 0.5;
      saw.add(nt);
    }

    // Front brushed muffler deflector box + dual recessed exhaust ports + machined bar groove
    saw.add(makeBox(0.11, 0.18, 0.24, charcoal, 0.40, 0.24, 0.04));
    for (const pz of [-0.04, 0.08]) {
      const port = makeCyl(0.024, 0.024, 0.05, 14, chrome, 0.455, 0.27, pz);
      port.rotation.z = Math.PI * 0.5;
      saw.add(port);
    }
    // Decorative split oak timber billet & extra mossy forest stones beside oak pedestal
    const wedge = makeCyl(0.13, 0.14, 0.54, 18, barkMat, 0.56, GROUND_Y + 0.12, 0.44);
    wedge.rotation.set(0.05, 0.48, Math.PI * 0.5);
    group.add(wedge);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x767a78, roughness: 0.92 });
    for (let rk = 0; rk < 3; rk++) {
      const st = new THREE.Mesh(HP.createDisplacedRock(0.14, 3, 3860 + rk * 13, 0.06, 0.11), rockMat);
      st.scale.set(1.2, 0.65, 0.95);
      st.position.set(0.32 + rk * 0.32, GROUND_Y + 0.06, -0.52 + (rk % 2) * 0.16);
      group.add(st);
    }
    // Compact red 2-stroke combi fuel/bar-oil canister beside the mossy oak pedestal
    const canMat = makeEnamel(0xc6281c, { roughness: 0.30, clearcoat: 0.85 });
    const canX = -0.86, canZ = 0.42;
    group.add(makeBox(0.32, 0.34, 0.22, canMat, canX, GROUND_Y + 0.17, canZ));
    group.add(makeCyl(0.036, 0.040, 0.06, 18, charcoal, canX - 0.08, GROUND_Y + 0.36, canZ));
    group.add(makeCyl(0.028, 0.032, 0.05, 16, charcoal, canX + 0.09, GROUND_Y + 0.355, canZ));
    group.add(makeTube([[canX - 0.08, GROUND_Y + 0.38, canZ], [canX - 0.13, GROUND_Y + 0.48, canZ + 0.03], [canX - 0.19, GROUND_Y + 0.52, canZ + 0.06]], 0.018, chrome, 20, 12, false));
    group.add(makeTube([[canX - 0.02, GROUND_Y + 0.34, canZ], [canX + 0.02, GROUND_Y + 0.44, canZ], [canX + 0.12, GROUND_Y + 0.43, canZ], [canX + 0.13, GROUND_Y + 0.34, canZ]], 0.019, canMat, 20, 12, false));
    const capRing = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.009, 10, 24), chrome);
    capRing.rotation.x = Math.PI * 0.5;
    capRing.position.set(canX - 0.08, GROUND_Y + 0.385, canZ);
    group.add(capRing);
    group.add(saw);
    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 9. mini_tractor — Compact cobalt-blue & silver orchard utility tractor
  // =========================================================================
  function buildMiniTractor() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeFieldPad(1.38, 1.58, "grass", 3901));

    const cobalt = makeEnamel(0x1656b8);
    const silver = makeSteel("#d4dce3", 3902, 14, 0.24, 0.80);
    const whiteRim = makeEnamel(0xf1efe8, { roughness: 0.34, clearcoat: 0.55 });
    const dark = makeDarkIron(0x21252b);
    const chrome = makeChrome();
    const tireMat = makeTireMat();
    const grillMat = new THREE.MeshStandardMaterial({ map: makeLouverTexture("#171c22", "#8e99a6", 11), roughness: 0.44, metalness: 0.55 });
    const headLight = new THREE.MeshStandardMaterial({ color: 0xfff4c4, emissive: 0xffe27a, emissiveIntensity: 0.78, roughness: 0.12 });
    const tailRed = new THREE.MeshStandardMaterial({ color: 0xd4221c, emissive: 0x99120e, emissiveIntensity: 0.45, roughness: 0.24 });

    // Petite chevron-lugged rear & front tires with white dish rims
    const rR = 0.34, rT = 0.145;
    const fR = 0.21, fT = 0.095;
    for (const sx of [-1, 1]) {
      const rw = buildChevronWheel(rR, rT, 14, tireMat, whiteRim, cobalt);
      rw.position.set(sx * 0.56, GROUND_Y + rR + rT - 0.02, -0.42);
      group.add(rw);
      const fw = buildChevronWheel(fR, fT, 10, tireMat, whiteRim, cobalt);
      fw.position.set(sx * 0.46, GROUND_Y + fR + fT - 0.02, 0.58);
      group.add(fw);
    }

    // Compact frame, engine chassis & axles
    group.add(makeBox(0.48, 0.28, 1.28, dark, 0, GROUND_Y + 0.39, 0.06));
    group.add(makeRawCyl(0.085, 0.085, 1.06, 14, dark, 0, GROUND_Y + rR + rT - 0.02, -0.42).rotateZ(Math.PI * 0.5));
    group.add(makeRawCyl(0.055, 0.055, 0.88, 12, dark, 0, GROUND_Y + fR + fT - 0.02, 0.58).rotateZ(Math.PI * 0.5));
    // Front silver bumper guard
    group.add(makeBox(0.62, 0.09, 0.10, silver, 0, GROUND_Y + 0.44, 0.82));

    // Stubby rounded slatted cobalt-blue hood (+Z front) with silver cheek stripes
    group.add(makeBox(0.52, 0.42, 0.86, cobalt, 0, GROUND_Y + 0.74, 0.32));
    const hoodCap = makeCyl(0.26, 0.26, 0.86, 18, cobalt, 0, GROUND_Y + 0.94, 0.32);
    hoodCap.rotation.x = Math.PI * 0.5;
    hoodCap.scale.set(1.0, 0.44, 1.0);
    group.add(hoodCap);
    for (const sx of [-1, 1]) {
      group.add(makeRawBox(0.03, 0.12, 0.74, silver, sx * 0.265, GROUND_Y + 0.78, 0.32));
      group.add(makeRawBox(0.025, 0.16, 0.44, grillMat, sx * 0.266, GROUND_Y + 0.62, 0.36));
    }
    // Front slatted radiator grille & twin round glowing bezel headlights
    group.add(makeRawBox(0.42, 0.36, 0.04, grillMat, 0, GROUND_Y + 0.72, 0.76));
    for (const sx of [-1, 1]) {
      const bezel = makeRawCyl(0.072, 0.078, 0.07, 16, chrome, sx * 0.17, GROUND_Y + 0.84, 0.78);
      bezel.rotation.x = Math.PI * 0.5;
      group.add(bezel);
      const lens = makeRawCyl(0.058, 0.058, 0.02, 14, headLight, sx * 0.17, GROUND_Y + 0.84, 0.815);
      lens.rotation.x = Math.PI * 0.5;
      group.add(lens);
    }

    // Black rear clamshell fenders hugging rear wheels
    const fenderGeo = markShared(new THREE.CylinderGeometry(0.53, 0.53, 0.32, 22, 1, true, -0.78, 1.56));
    fenderGeo.rotateZ(Math.PI * 0.5);
    const fMat = dark.clone();
    fMat.side = THREE.DoubleSide;
    for (const sx of [-1, 1]) {
      const fend = new THREE.Mesh(fenderGeo, fMat);
      fend.position.set(sx * 0.55, GROUND_Y + rR + rT - 0.02, -0.42);
      group.add(fend);
      group.add(makeRawBox(0.09, 0.055, 0.035, tailRed, sx * 0.56, GROUND_Y + 0.90, -0.76));
      // Textured black footrest deck
      group.add(makeBox(0.24, 0.04, 0.44, dark, sx * 0.36, GROUND_Y + 0.48, -0.06));
    }

    // Dashboard console, angled 3-spoke steering wheel & cushioned spring seat
    group.add(makeBox(0.48, 0.34, 0.20, dark, 0, GROUND_Y + 0.78, -0.14));
    group.add(makeStrut([0, GROUND_Y + 0.88, -0.14], [0, GROUND_Y + 1.18, -0.32], 0.026, chrome, 10, true));
    const wheelG = new THREE.Group();
    wheelG.position.set(0, GROUND_Y + 1.18, -0.32);
    wheelG.rotation.x = 1.02;
    wheelG.add(new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.155, 0.022, 10, 22)), dark));
    for (let s = 0; s < 3; s++) {
      const sp = makeRawBox(0.024, 0.15, 0.018, silver);
      const a = (s / 3) * Math.PI * 2;
      sp.position.set(Math.sin(a) * 0.075, Math.cos(a) * 0.075, 0);
      sp.rotation.z = -a;
      wheelG.add(sp);
    }
    group.add(wheelG);
    // Cushioned spring seat
    group.add(makeCyl(0.055, 0.055, 0.14, 12, silver, 0, GROUND_Y + 0.68, -0.52));
    group.add(makeBox(0.42, 0.09, 0.36, dark, 0, GROUND_Y + 0.78, -0.52));
    const back = makeBox(0.40, 0.30, 0.08, dark, 0, GROUND_Y + 0.96, -0.68);
    back.rotation.x = -0.16;
    group.add(back);

    // Vertical chrome stub exhaust with fluttering rain flapper
    group.add(makeCyl(0.036, 0.040, 0.56, 14, chrome, 0.24, GROUND_Y + 1.14, 0.44));
    const flapper = makeRawCyl(0.048, 0.048, 0.012, 12, dark, 0.24, GROUND_Y + 1.43, 0.44);
    group.add(flapper);
    idleParts.push({ mesh: flapper, axis: "x", base: 0.12, freq: 8.2, amp: 0.16, phase: 0.2 });

    // Tall tubular black ROPS safety roll bar arching overhead
    group.add(makeTube([
      [-0.46, GROUND_Y + 0.72, -0.68],
      [-0.46, GROUND_Y + 1.72, -0.74],
      [-0.36, GROUND_Y + 1.84, -0.74],
      [0.36, GROUND_Y + 1.84, -0.74],
      [0.46, GROUND_Y + 1.72, -0.74],
      [0.46, GROUND_Y + 0.72, -0.68]
    ], 0.036, dark, 28, 12, false));

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 10. tractor_trailer — Dark-emerald & red twin-axle tipping sideboard trailer
  // =========================================================================
  function buildTractorTrailer() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeFieldPad(1.75, 2.55, "soil", 4001));

    const emerald = makeEnamel(0x165e38);
    const red = makeEnamel(0xb8241d);
    const dark = makeDarkIron(0x23272c);
    const chrome = makeChrome();
    const steel = makeSteel("#bfc8d0", 4002, 14);
    const tireMat = makeTireMat();
    const bedWood = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#7e5b38", { seed: 4003, boards: 10 }), roughness: 0.88 });
    const tailRed = new THREE.MeshStandardMaterial({ color: 0xde241c, emissive: 0xa0140e, emissiveIntensity: 0.55, roughness: 0.22 });
    const tailAmb = new THREE.MeshStandardMaterial({ color: 0xf6a218, emissive: 0xb67008, emissiveIntensity: 0.45, roughness: 0.22 });

    // 4 chevron tires on twin leaf-sprung red chassis axles
    const tR = 0.29, tT = 0.125;
    const wy = GROUND_Y + tR + tT - 0.02;
    for (const sx of [-1, 1]) {
      for (const az of [-0.72, -0.02]) {
        const wh = buildChevronWheel(tR, tT, 12, tireMat, red, dark);
        wh.position.set(sx * 0.86, wy, az);
        group.add(wh);
      }
      // Red main longitudinal chassis I-beam rails & curved leaf spring packs
      group.add(makeBox(0.11, 0.14, 2.58, red, sx * 0.52, GROUND_Y + 0.56, -0.18));
      group.add(makeTube([
        [sx * 0.58, wy + 0.10, -0.96],
        [sx * 0.58, wy + 0.03, -0.37],
        [sx * 0.58, wy + 0.10, 0.22]
      ], 0.032, dark, 14, 6, true));
    }
    for (const az of [-0.72, -0.02]) {
      group.add(makeRawCyl(0.068, 0.068, 1.66, 12, dark, 0, wy, az).rotateZ(Math.PI * 0.5));
    }

    // Slanted triangular front red drawbar tow tongue with crank jack wheel (+Z)
    group.add(makeStrut([-0.52, GROUND_Y + 0.55, 1.06], [0, GROUND_Y + 0.44, 2.02], 0.048, red, 10, false));
    group.add(makeStrut([0.52, GROUND_Y + 0.55, 1.06], [0, GROUND_Y + 0.44, 2.02], 0.048, red, 10, false));
    group.add(makeBox(0.12, 0.07, 0.18, dark, 0, GROUND_Y + 0.44, 2.10));
    group.add(makeRawCyl(0.030, 0.030, 0.42, 10, steel, 0.16, GROUND_Y + 0.34, 1.56));
    group.add(makeRawCyl(0.085, 0.085, 0.055, 14, tireMat, 0.16, GROUND_Y + 0.085, 1.56).rotateZ(Math.PI * 0.5));

    // Rear bumper guard with amber/red tail lamp bar
    group.add(makeBox(1.88, 0.12, 0.08, dark, 0, GROUND_Y + 0.52, -1.52));
    for (const sx of [-1, 1]) {
      group.add(makeRawBox(0.16, 0.085, 0.04, tailRed, sx * 0.66, GROUND_Y + 0.52, -1.57));
      group.add(makeRawBox(0.10, 0.085, 0.04, tailAmb, sx * 0.80, GROUND_Y + 0.52, -1.57));
    }

    // Diagonal silver twin-stage hydraulic lift ram peeking beneath slightly tilted cargo bed
    group.add(makeStrut([0, GROUND_Y + 0.52, 0.10], [0, GROUND_Y + 0.90, 0.46], 0.068, red, 14, false));
    group.add(makeStrut([0, GROUND_Y + 0.74, 0.28], [0, GROUND_Y + 1.12, 0.64], 0.048, chrome, 14, false));

    // Gently angled tipping cargo box hinged at rear axle tail
    const bedPivot = new THREE.Group();
    bedPivot.position.set(0, GROUND_Y + 0.68, -1.28);
    bedPivot.rotation.x = -0.17; // subtle showcase tip so twin-stage hydraulic ram gleams clearly underneath
    const bedW = 1.94, bedL = 2.66, wallH = 0.64;
    bedPivot.add(makeBox(bedW, 0.10, bedL, red, 0, 0, bedL * 0.46));
    bedPivot.add(makeRawBox(bedW - 0.10, 0.03, bedL - 0.10, bedWood, 0, 0.055, bedL * 0.46));

    // Drop-side hinged emerald steel walls with vertical external ribs & latch levers
    const wallMat = makeEnamel(0x165e38, { map: H.makeMetalTexture("#1f7a49", { seed: 4004, ribs: 14 }) });
    for (const sx of [-1, 1]) {
      bedPivot.add(makeBox(0.065, wallH, bedL, wallMat, sx * (bedW * 0.5 - 0.03), wallH * 0.5 + 0.04, bedL * 0.46));
      bedPivot.add(makeRawBox(0.085, 0.055, bedL + 0.02, emerald, sx * (bedW * 0.5 - 0.03), wallH + 0.06, bedL * 0.46));
      for (let r = 0; r < 5; r++) {
        const rz = -0.02 + (r / 4) * (bedL - 0.12);
        bedPivot.add(makeRawBox(0.055, wallH + 0.02, 0.055, emerald, sx * (bedW * 0.5 + 0.015), wallH * 0.5 + 0.04, rz));
        bedPivot.add(makeRawBox(0.03, 0.09, 0.03, steel, sx * (bedW * 0.5 + 0.03), 0.04, rz));
      }
      // Corner latch levers
      bedPivot.add(makeRawBox(0.04, 0.22, 0.035, red, sx * (bedW * 0.5 + 0.04), 0.50, -0.06));
      bedPivot.add(makeRawBox(0.04, 0.22, 0.035, red, sx * (bedW * 0.5 + 0.04), 0.50, bedL - 0.14));
    }
    // Front bulkhead & rear hinged tailgate
    bedPivot.add(makeBox(bedW, wallH + 0.12, 0.07, wallMat, 0, (wallH + 0.12) * 0.5 + 0.04, bedL - 0.09));
    bedPivot.add(makeBox(bedW, wallH, 0.07, wallMat, 0, wallH * 0.5 + 0.04, -0.07));
    group.add(bedPivot);

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 11. harvester_trailer — Marigold-gold tapered grain auger chaser cart
  // =========================================================================
  function buildHarvesterTrailer() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeFieldPad(2.05, 2.65, "stubble", 4101));

    const gold = makeEnamel(0xeaa414);
    const charcoal = makeDarkIron(0x252a30);
    const steel = makeSteel("#c2cbd4", 4102, 14);
    const tarpMat = new THREE.MeshStandardMaterial({ color: 0x2c3238, roughness: 0.86 });
    const tireMat = makeTireMat();
    const grainMat = new THREE.MeshStandardMaterial({ map: makeGrainTexture(4103, "#e8bd42"), roughness: 0.84 });

    // Extra-wide oversized flotation lugged tires
    const tR = 0.50, tT = 0.29;
    const wy = GROUND_Y + tR + tT - 0.025;
    for (const sx of [-1, 1]) {
      const wh = buildChevronWheel(tR, tT, 16, tireMat, gold, charcoal);
      wh.position.set(sx * 1.12, wy, -0.18);
      group.add(wh);
    }

    // Massive charcoal undercarriage rail & heavy tow hitch (+Z)
    group.add(makeBox(1.42, 0.22, 2.75, charcoal, 0, GROUND_Y + 0.62, -0.05));
    group.add(makeRawCyl(0.13, 0.13, 2.20, 16, charcoal, 0, wy, -0.18).rotateZ(Math.PI * 0.5));
    group.add(makeStrut([-0.58, GROUND_Y + 0.62, 1.25], [0, GROUND_Y + 0.48, 2.18], 0.060, charcoal, 10, false));
    group.add(makeStrut([0.58, GROUND_Y + 0.62, 1.25], [0, GROUND_Y + 0.48, 2.18], 0.060, charcoal, 10, false));
    group.add(makeCyl(0.065, 0.065, 0.08, 12, steel, 0, GROUND_Y + 0.48, 2.24));

    // Tapered sloped hopper chaser body extruded along Z
    const hopL = 2.95;
    const shape = new THREE.Shape();
    shape.moveTo(-0.42, 0);
    shape.lineTo(0.42, 0);
    shape.lineTo(1.16, 0.96);
    shape.lineTo(1.16, 1.62);
    shape.lineTo(-1.16, 1.62);
    shape.lineTo(-1.16, 0.96);
    shape.closePath();
    const hopGeo = new THREE.ExtrudeGeometry(shape, { depth: hopL, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 });
    hopGeo.translate(0, 0, -hopL * 0.5);
    const hop = new THREE.Mesh(hopGeo, gold);
    hop.position.set(0, GROUND_Y + 0.72, -0.18);
    group.add(hop);

    // Charcoal top collar frame + reinforced external vertical steel wall ribs
    group.add(makeBox(2.42, 0.09, hopL + 0.08, charcoal, 0, GROUND_Y + 2.36, -0.18));
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const rz = -1.52 + (i / 5) * (hopL - 0.26);
        group.add(makeRawBox(0.075, 0.68, 0.065, charcoal, sx * 1.19, GROUND_Y + 2.00, rz));
        group.add(makeStrut([sx * 0.44, GROUND_Y + 0.74, rz], [sx * 1.18, GROUND_Y + 1.68, rz], 0.030, charcoal, 6, true));
      }
      // Subtle inspection ladder rungs on front-right
    }
    // Front angled sight-glass inspection slot
    group.add(makeRawBox(0.28, 0.64, 0.05, makeCabGlass(0xd9b04a, 0.72), 0.46, GROUND_Y + 1.94, 1.32));

    // Rolled dark canvas tarp roll stowed neatly along right upper edge + bow arch bars
    const tarpRoll = makeCyl(0.095, 0.095, hopL + 0.14, 16, tarpMat, -1.16, GROUND_Y + 2.46, -0.18);
    tarpRoll.rotation.x = Math.PI * 0.5;
    group.add(tarpRoll);
    for (const bz of [-1.0, -0.18, 0.64]) {
      group.add(makeTube([[-1.12, GROUND_Y + 2.39, bz], [0, GROUND_Y + 2.66, bz], [1.12, GROUND_Y + 2.39, bz]], 0.018, steel, 14, 6, true));
    }

    // Heaping crowned mound of golden harvested wheat grain inside hopper
    const mound = new THREE.Mesh(
      new THREE.SphereGeometry(1.18, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.5),
      grainMat
    );
    mound.scale.set(0.95, 0.44, 1.22);
    mound.position.set(0, GROUND_Y + 2.28, -0.18);
    group.add(mound);

    // Thick front diagonal unloading auger chute emerging from front-left corner with folded discharge hood
    const augerStart = [-0.26, GROUND_Y + 0.86, 1.08];
    const augerMid = [-0.94, GROUND_Y + 2.10, 1.38];
    const augerTip = [-1.52, GROUND_Y + 3.06, 1.64];
    group.add(makeStrut(augerStart, augerMid, 0.19, charcoal, 18, false));
    group.add(makeStrut(augerMid, augerTip, 0.18, gold, 18, false));
    // Folding hinge flange collar
    const collar = makeCyl(0.24, 0.24, 0.10, 18, steel, augerMid[0], augerMid[1], augerMid[2]);
    collar.rotation.set(0.24, 0, 0.48);
    group.add(collar);
    // Hydraulic fold cylinder brace
    group.add(makeStrut([-0.82, GROUND_Y + 1.84, 1.18], [-1.18, GROUND_Y + 2.48, 1.36], 0.036, steel, 8, true));
    // Downward discharge hood boot
    const hood = makeCyl(0.19, 0.13, 0.38, 16, charcoal, augerTip[0] - 0.08, augerTip[1] - 0.18, augerTip[2] + 0.06);
    hood.rotation.z = 0.28;
    group.add(hood);

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 12. hay_baler — Classic crimson-red large round-bale chamber baler
  // =========================================================================
  function buildHayBaler() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeFieldPad(1.88, 2.38, "stubble", 4201));

    const crimson = makeEnamel(0xc11f1b);
    const cream = makeEnamel(0xeee5cf, { roughness: 0.42 });
    const dark = makeDarkIron(0x24282e);
    const steel = makeSteel("#bfc9d2", 4202, 16);
    const chrome = makeChrome();
    const tireMat = makeTireMat();
    const strawMat = new THREE.MeshStandardMaterial({ map: makeStrawTexture(4203), roughness: 0.94 });
    const twineMat = new THREE.MeshStandardMaterial({ color: 0x7b5628, roughness: 0.85 });
    const smvMat = new THREE.MeshStandardMaterial({ map: makeSMVTexture(), transparent: true, roughness: 0.35 });

    // Dual stout agricultural wheels
    const tR = 0.36, tT = 0.155;
    const wy = GROUND_Y + tR + tT - 0.02;
    for (const sx of [-1, 1]) {
      const wh = buildChevronWheel(tR, tT, 14, tireMat, cream, dark);
      wh.position.set(sx * 0.94, wy, -0.02);
      group.add(wh);
    }

    // Chassis tongue, PTO shaft & safety shield (+Z)
    group.add(makeBox(1.32, 0.18, 1.64, dark, 0, GROUND_Y + 0.50, 0.14));
    group.add(makeStrut([-0.54, GROUND_Y + 0.50, 0.88], [0, GROUND_Y + 0.44, 1.88], 0.048, dark, 10, false));
    group.add(makeStrut([0.54, GROUND_Y + 0.50, 0.88], [0, GROUND_Y + 0.44, 1.88], 0.048, dark, 10, false));
    const pto = makeCyl(0.046, 0.046, 0.92, 12, new THREE.MeshStandardMaterial({ color: 0xe6aa14, roughness: 0.4 }), 0, GROUND_Y + 0.62, 1.40);
    pto.rotation.x = Math.PI * 0.5;
    group.add(pto);

    // Tall curved ribbed cylindrical bale chamber body + slightly popped clamshell rear tailgate
    const bodyW = 1.56;
    const drumR = 0.78;
    const drumY = GROUND_Y + 1.26;
    const bodyDrum = makeCyl(drumR, drumR, bodyW, 28, crimson, 0, drumY, 0.02);
    bodyDrum.rotation.z = Math.PI * 0.5;
    group.add(bodyDrum);
    group.add(makeBox(bodyW + 0.04, 0.92, 0.96, crimson, 0, GROUND_Y + 1.04, 0.46));
    // Cream graphic stripe along both side panels
    for (const sx of [-1, 1]) {
      group.add(makeRawBox(0.035, 0.15, 1.38, cream, sx * (bodyW * 0.5 + 0.025), GROUND_Y + 1.24, 0.12));
      // External curved stiffening ribs
      const rib = new THREE.Mesh(raw(() => new THREE.TorusGeometry(drumR + 0.02, 0.028, 8, 26)), dark);
      rib.rotation.y = Math.PI * 0.5;
      rib.position.set(sx * (bodyW * 0.48), drumY, 0.02);
      group.add(rib);
      // Hydraulic tailgate lift cylinders flanking chamber
      group.add(makeStrut([sx * (bodyW * 0.54), GROUND_Y + 1.02, 0.44], [sx * (bodyW * 0.54), GROUND_Y + 1.62, -0.32], 0.034, dark, 10, true));
      group.add(makeStrut([sx * (bodyW * 0.54), GROUND_Y + 1.38, -0.02], [sx * (bodyW * 0.54), GROUND_Y + 1.76, -0.50], 0.021, chrome, 8, true));
    }

    // Rear SMV orange warning triangle plaque
    const smv = new THREE.Mesh(raw(() => new THREE.PlaneGeometry(0.36, 0.34)), smvMat);
    smv.position.set(0, GROUND_Y + 1.74, -0.77);
    smv.rotation.y = Math.PI;
    group.add(smv);

    // Wide low front spring-tine pickup drum reel gathering golden hay wisps (idleParts)
    const puW = 1.92;
    const puZ = 1.12;
    const puY = GROUND_Y + 0.24;
    for (const sx of [-1, 1]) {
      group.add(makeBox(0.08, 0.38, 0.54, crimson, sx * (puW * 0.5), puY + 0.12, puZ - 0.10));
      group.add(makeRawCyl(0.11, 0.11, 0.06, 12, tireMat, sx * (puW * 0.5 + 0.09), GROUND_Y + 0.11, puZ + 0.08).rotateZ(Math.PI * 0.5));
    }
    const pickupReel = new THREE.Group();
    pickupReel.position.set(0, puY, puZ);
    pickupReel.add(makeRawCyl(0.14, 0.14, puW - 0.08, 18, steel).rotateZ(Math.PI * 0.5));
    const tineGeo = markShared(raw(() => new THREE.CylinderGeometry(0.007, 0.005, 0.13, 4)));
    for (let r = 0; r < 6; r++) {
      const ra = (r / 6) * Math.PI * 2;
      for (let k = 0; k < 14; k++) {
        const kx = -puW * 0.45 + (k / 13) * (puW * 0.90);
        const tn = new THREE.Mesh(tineGeo, dark);
        tn.position.set(kx, Math.cos(ra) * 0.18, Math.sin(ra) * 0.18);
        tn.rotation.x = ra + 0.35;
        pickupReel.add(tn);
      }
    }
    group.add(pickupReel);
    idleParts.push({ mesh: pickupReel, axis: "x", base: 0, spin: -2.8 });

    // Golden windrow wisps of hay feeding right into the pickup reel
    const wispGeo = markShared(raw(() => new THREE.BoxGeometry(0.28, 0.07, 0.14)));
    const rng = H.mulberry32(4208);
    for (let i = 0; i < 12; i++) {
      const wp = new THREE.Mesh(wispGeo, strawMat);
      wp.position.set(-0.68 + (i / 11) * 1.36, GROUND_Y + 0.04, puZ + 0.24 + (rng() - 0.5) * 0.36);
      wp.rotation.y = (rng() - 0.5) * 0.8;
      group.add(wp);
    }

    // Crisp golden twine-wrapped round hay bale resting just behind the latch lip
    const baleR = 0.54, baleW = 1.28;
    const bale = new THREE.Group();
    bale.position.set(0, GROUND_Y + baleR - 0.02, -1.32);
    const bCyl = makeCyl(baleR, baleR, baleW, 28, strawMat);
    bCyl.rotation.z = Math.PI * 0.5;
    bale.add(bCyl);
    const twineGeo = markShared(raw(() => new THREE.TorusGeometry(baleR + 0.008, 0.011, 6, 30)));
    twineGeo.rotateY(Math.PI * 0.5);
    for (let t = 0; t < 5; t++) {
      const tw = new THREE.Mesh(twineGeo, twineMat);
      tw.position.x = -baleW * 0.40 + (t / 4) * (baleW * 0.80);
      bale.add(tw);
    }
    group.add(bale);

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 13. mower — Bright grass-green & steel 3-spindle rotary finishing mower deck
  // =========================================================================
  function buildMower() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeFieldPad(2.05, 1.55, "grass", 4301));

    const green = makeEnamel(0x28962e);
    const dark = makeDarkIron(0x23272c);
    const iron = makeDarkIron(0x3a414a, 0.62, 0.72);
    const steel = makeSteel("#c8d1da", 4302, 16);
    const rubber = new THREE.MeshStandardMaterial({ color: 0x181a1c, roughness: 0.92 });
    const yellow = makeEnamel(0xebb016);

    const deckW = 2.74, deckD = 1.18, deckY = GROUND_Y + 0.25;

    // Beveled heavy stamped steel 3-spindle mower deck housing skirt
    group.add(makeBox(deckW, 0.16, deckD, green, 0, deckY, 0));
    group.add(makeBox(deckW - 0.22, 0.055, deckD - 0.18, green, 0, deckY + 0.095, 0));
    // Rear & front hinged rubber debris guard flap curtains
    const flapGeo = markShared(raw(() => new THREE.BoxGeometry(0.18, 0.16, 0.018)));
    for (let i = 0; i < 13; i++) {
      const fx = -deckW * 0.46 + (i / 12) * (deckW * 0.92);
      const rf = new THREE.Mesh(flapGeo, rubber);
      rf.position.set(fx, GROUND_Y + 0.09, -deckD * 0.50);
      rf.rotation.x = 0.14;
      group.add(rf);
      const ff = new THREE.Mesh(flapGeo, rubber);
      ff.position.set(fx, GROUND_Y + 0.09, deckD * 0.50);
      ff.rotation.x = -0.10;
      group.add(ff);
    }

    // Protective flared side discharge chute (+X end)
    const chute = makeBox(0.56, 0.14, 0.62, green, deckW * 0.5 + 0.22, deckY - 0.03, -0.06);
    chute.rotation.z = -0.26;
    group.add(chute);
    group.add(makeBox(0.54, 0.14, 0.035, rubber, deckW * 0.5 + 0.24, deckY - 0.06, 0.24));

    // Ribbed top belt pulley covers spanning all 3 spindles
    group.add(makeBox(deckW - 0.34, 0.10, 0.38, dark, 0, deckY + 0.16, -0.04));
    for (const sx of [-0.90, 0, 0.90]) {
      const cap = makeCyl(0.24, 0.26, 0.11, 20, dark, sx, deckY + 0.16, -0.04);
      group.add(cap);
      group.add(makeRawCyl(0.055, 0.055, 0.06, 12, steel, sx, deckY + 0.23, -0.04));
      // Visible spinning underslung blade assembly peeking at low angle
      const bladePiv = new THREE.Group();
      bladePiv.position.set(sx, GROUND_Y + 0.12, -0.04);
      bladePiv.add(makeRawBox(0.82, 0.014, 0.075, steel));
      group.add(bladePiv);
      idleParts.push({ mesh: bladePiv, axis: "y", base: sx, spin: 7.5 });
    }

    // Central cast-iron bevel gearbox with yellow shielded PTO coupler shaft
    group.add(makeBox(0.32, 0.26, 0.32, iron, 0, deckY + 0.32, -0.04));
    group.add(makeCyl(0.11, 0.12, 0.08, 14, steel, 0, deckY + 0.47, -0.04));
    const pto = makeCyl(0.044, 0.044, 0.62, 12, yellow, 0, deckY + 0.32, 0.42);
    pto.rotation.x = Math.PI * 0.5;
    group.add(pto);
    const bell = makeCyl(0.085, 0.048, 0.14, 14, dark, 0, deckY + 0.32, 0.72);
    bell.rotation.x = Math.PI * 0.5;
    group.add(bell);

    // 3-point mounting hitch arch (+Z)
    group.add(buildThreePointHitch(green, steel, 0, deckY + 0.12, 0.52, 0.92, 0.68, 1));
    group.add(makeStrut([0, deckY + 0.80, 0.52], [-0.56, deckY + 0.12, -0.44], 0.025, steel, 8, true));
    group.add(makeStrut([0, deckY + 0.80, 0.52], [0.56, deckY + 0.12, -0.44], 0.025, steel, 8, true));

    // 4 swiveling steel caster gauge wheels at outstretched corner arms
    const wR = 0.115;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const ax = sx * (deckW * 0.46);
        const az = sz * (deckD * 0.5 + 0.26);
        group.add(makeStrut([ax, deckY + 0.04, sz * deckD * 0.42], [ax, deckY + 0.10, az], 0.028, dark, 8, true));
        group.add(makeRawCyl(0.032, 0.032, 0.22, 10, steel, ax, deckY + 0.02, az));
        // Caster yoke forks
        for (const fy of [-0.055, 0.055]) {
          group.add(makeStrut([ax + fy, deckY - 0.06, az], [ax + fy, GROUND_Y + wR, az - 0.06], 0.012, steel, 6, true));
        }
        const cw = makeRawCyl(wR, wR, 0.072, 16, rubber, ax, GROUND_Y + wR, az - 0.06);
        cw.rotation.z = Math.PI * 0.5;
        group.add(cw);
        const ch = makeRawCyl(wR * 0.48, wR * 0.48, 0.085, 10, steel, ax, GROUND_Y + wR, az - 0.06);
        ch.rotation.z = Math.PI * 0.5;
        group.add(ch);
      }
    }

    // Front anti-scalp deck nose roller & dual side wear skid shoes
    const scalp = makeCyl(0.072, 0.072, 0.42, 22, rubber, 0, GROUND_Y + 0.072, deckD * 0.5 + 0.14);
    scalp.rotation.z = Math.PI * 0.5;
    group.add(scalp);
    for (const sx of [-0.24, 0.24]) {
      group.add(makeBox(0.04, 0.16, 0.22, dark, sx, GROUND_Y + 0.14, deckD * 0.5 + 0.08));
    }
    for (const sx of [-1, 1]) {
      group.add(makeBox(0.06, 0.055, deckD - 0.08, steel, sx * (deckW * 0.49), GROUND_Y + 0.05, 0));
      group.add(makeCyl(0.18, 0.18, 0.04, 24, steel, sx * 0.90, deckY + 0.225, -0.04));
      const pRing = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.020, 12, 32), dark);
      pRing.rotation.x = Math.PI * 0.5;
      pRing.position.set(sx * 0.90, deckY + 0.235, -0.04);
      group.add(pRing);
    }
    group.add(makeCyl(0.20, 0.20, 0.045, 24, steel, 0, deckY + 0.225, -0.04));
    const cRing = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.022, 12, 32), dark);
    cRing.rotation.x = Math.PI * 0.5;
    cRing.position.set(0, deckY + 0.24, -0.04);
    group.add(cRing);
    const guardBell = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.018, 12, 28), steel);
    guardBell.position.set(0, deckY + 0.36, 0.22);
    group.add(guardBell);

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 14. rotavator — Bright tangerine-orange heavy rotary soil tiller
  // =========================================================================
  function buildRotavator() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeFieldPad(1.92, 1.42, "loam", 4401));

    const orange = makeEnamel(0xf06512);
    const dark = makeDarkIron(0x23272d);
    const steel = makeSteel("#bfc8d2", 4402, 14, 0.28, 0.84);
    const yellow = makeEnamel(0xebb016);
    const boltGeo = markShared(raw(() => new THREE.CylinderGeometry(0.014, 0.014, 0.03, 6)));
    boltGeo.rotateZ(Math.PI * 0.5);

    const w = 2.48;
    const rotorR = 0.27;
    const rotorY = GROUND_Y + 0.30;

    // Thick curved semicircular steel hood shield covering upper arc of rotor
    const hoodR = 0.40;
    const hoodShape = new THREE.Shape();
    const startA = -0.18, endA = Math.PI * 0.88;
    hoodShape.absarc(0, 0, hoodR + 0.048, startA, endA, false);
    hoodShape.absarc(0, 0, hoodR, endA, startA, true);
    hoodShape.closePath();
    const hoodGeo = new THREE.ExtrudeGeometry(hoodShape, { depth: w, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2 });
    hoodGeo.translate(0, 0, -w * 0.5);
    hoodGeo.rotateY(Math.PI * 0.5);
    const hood = new THREE.Mesh(hoodGeo, orange);
    hood.position.set(0, rotorY, 0);
    group.add(hood);

    // Side endplates & bolted heavy side chain-case housing (+X side)
    group.add(makeBox(0.055, 0.54, 0.72, dark, -w * 0.5 - 0.02, rotorY + 0.06, 0.0));
    group.add(makeBox(0.14, 0.62, 0.42, orange, w * 0.5 + 0.06, rotorY + 0.24, 0.08));
    const caseTop = makeCyl(0.19, 0.19, 0.15, 16, orange, w * 0.5 + 0.06, rotorY + 0.50, 0.08).rotateZ(Math.PI * 0.5);
    const caseBot = makeCyl(0.21, 0.21, 0.15, 16, orange, w * 0.5 + 0.06, rotorY, 0.08).rotateZ(Math.PI * 0.5);
    group.add(caseTop, caseBot);
    for (let b = 0; b < 10; b++) {
      const ba = (b / 10) * Math.PI * 2;
      const bt = new THREE.Mesh(boltGeo, steel);
      bt.position.set(w * 0.5 + 0.14, rotorY + 0.25 + Math.sin(ba) * 0.34, 0.08 + Math.cos(ba) * 0.16);
      group.add(bt);
    }
    // Side depth skid shoes resting cleanly on freshly churned loam
    for (const sx of [-1, 1]) {
      group.add(makeTube([
        [sx * (w * 0.5 + 0.04), GROUND_Y + 0.20, 0.50],
        [sx * (w * 0.5 + 0.04), GROUND_Y + 0.025, 0.28],
        [sx * (w * 0.5 + 0.04), GROUND_Y + 0.025, -0.34],
        [sx * (w * 0.5 + 0.04), GROUND_Y + 0.12, -0.46]
      ], 0.024, dark, 14, 6, true));
    }

    // Hinged rear spring-loaded trailing leveling flap (slightly raised so spinning L-blades shine!)
    const flap = makeBox(w - 0.04, 0.42, 0.042, orange, 0, rotorY + 0.16, -0.58);
    flap.rotation.x = 0.72;
    group.add(flap);
    for (const sx of [-0.62, 0.62]) {
      group.add(makeStrut([sx, rotorY + 0.50, -0.18], [sx, rotorY + 0.28, -0.58], 0.028, steel, 8, true));
    }

    // Top cross-drive tube, central gear drive dome & PTO coupler shaft
    group.add(makeCyl(0.068, 0.068, w * 0.54, 14, dark, w * 0.26, rotorY + 0.52, 0.08).rotateZ(Math.PI * 0.5));
    group.add(makeBox(0.36, 0.30, 0.36, dark, 0, rotorY + 0.56, 0.08));
    group.add(makeCyl(0.14, 0.16, 0.12, 16, orange, 0, rotorY + 0.75, 0.08));
    group.add(makeCyl(0.045, 0.045, 0.52, 12, yellow, 0, rotorY + 0.56, 0.50).rotateX(Math.PI * 0.5));
    // A-frame 3-point hitch tower
    group.add(buildThreePointHitch(orange, steel, 0, rotorY + 0.36, 0.44, 0.90, 0.68, 1));

    // Horizontal rotor shaft bristling with curved forged steel L-shaped tilling blades (idleParts)
    const rotor = new THREE.Group();
    rotor.position.set(0, rotorY, 0);
    rotor.add(makeRawCyl(0.062, 0.062, w - 0.06, 16, dark).rotateZ(Math.PI * 0.5));

    const lBladeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.06, 0),
      new THREE.Vector3(0.01, 0.19, 0.03),
      new THREE.Vector3(0.03, 0.26, 0.09),
      new THREE.Vector3(0.085, 0.27, 0.14)
    ]);
    const bladeGeoR = markShared(raw(() => new THREE.TubeGeometry(lBladeCurve, 8, 0.017, 5, false)));
    const flangeGeo = markShared(raw(() => new THREE.CylinderGeometry(0.11, 0.11, 0.018, 12)));
    flangeGeo.rotateZ(Math.PI * 0.5);

    const flanges = 8;
    for (let f = 0; f < flanges; f++) {
      const fx = -w * 0.44 + (f / (flanges - 1)) * (w * 0.88);
      const fl = new THREE.Mesh(flangeGeo, orange);
      fl.position.x = fx;
      rotor.add(fl);
      for (let b = 0; b < 4; b++) {
        const ang = (b / 4) * Math.PI * 2 + f * 0.42;
        const piv = new THREE.Group();
        piv.position.x = fx;
        piv.rotation.x = ang;
        const bladeMat = b % 2 === 1 ? Object.assign(steel.clone(), { side: THREE.DoubleSide }) : steel;
        const bl = new THREE.Mesh(bladeGeoR, bladeMat);
        if (b % 2 === 1) bl.scale.x = -1;
        piv.add(bl);
        rotor.add(piv);
      }
    }
    group.add(rotor);
    idleParts.push({ mesh: rotor, axis: "x", base: 0, spin: 3.4 });

    // Top tubular stiffening spine beam, coil damper sleeves & churned loam clods (seed = 3rd arg!)
    const spine = makeCyl(0.052, 0.052, w + 0.06, 22, dark, 0, rotorY + 0.45, -0.10);
    spine.rotation.z = Math.PI * 0.5;
    group.add(spine);
    const clodMat = new THREE.MeshStandardMaterial({ color: 0x3a2617, roughness: 0.96 });
    for (let c = 0; c < 6; c++) {
      const clod = new THREE.Mesh(HP.createDisplacedRock(0.095, 2, 4450 + c * 11, 0.06, 0.12), clodMat);
      clod.scale.set(1.25, 0.62, 1.05);
      clod.position.set(-0.96 + c * 0.38, GROUND_Y + 0.04, -0.44 - (c % 2) * 0.18);
      group.add(clod);
    }
    // Dual leveling-flap coil springs
    for (const sx of [-0.62, 0.62]) {
      for (let rIdx = 0; rIdx < 5; rIdx++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.009, 8, 18), yellow);
        ring.position.set(sx, rotorY + 0.34 + rIdx * 0.032, -0.49 + rIdx * 0.065);
        ring.rotation.x = 0.95;
        group.add(ring);
      }
    }

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 15. grain_thresher — Teal-blue & timber stationary drum grain thresher
  // =========================================================================
  function buildGrainThresher() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeFieldPad(1.92, 1.88, "stubble", 4501));

    const teal = makeEnamel(0x1f7680);
    const tealMetal = new THREE.MeshStandardMaterial({ map: H.makeMetalTexture("#25848f", { seed: 4502, ribs: 16 }), roughness: 0.38, metalness: 0.56 });
    const oak = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#9e6e3e", { seed: 4503, horizontal: true, boards: 7 }), roughness: 0.82 });
    const dark = makeDarkIron(0x272c32);
    const ironRed = makeEnamel(0x9e2b22, { roughness: 0.44 });
    const steel = makeSteel("#c2cbd2", 4504, 12);
    const burlap = new THREE.MeshStandardMaterial({ map: makeBurlapTexture(4505), roughness: 0.94 });
    const twine = new THREE.MeshStandardMaterial({ color: 0x6f4b22, roughness: 0.88 });
    const grain = new THREE.MeshStandardMaterial({ map: makeGrainTexture(4506), roughness: 0.85 });

    // 4 cast-iron spoked transport wheels
    const wR = 0.24;
    const wy = GROUND_Y + wR - 0.01;
    const rimGeo = markShared(raw(() => new THREE.TorusGeometry(wR, 0.036, 10, 24)));
    rimGeo.rotateY(Math.PI * 0.5);
    const spGeo = markShared(raw(() => new THREE.CylinderGeometry(0.012, 0.012, wR * 1.9, 6)));
    for (const sx of [-0.66, 0.66]) {
      for (const sz of [-0.68, 0.68]) {
        const wg = new THREE.Group();
        wg.position.set(sx, wy, sz);
        wg.add(new THREE.Mesh(rimGeo, dark));
        for (let s = 0; s < 3; s++) {
          const sp = new THREE.Mesh(spGeo, ironRed);
          sp.rotation.x = (s / 3) * Math.PI;
          wg.add(sp);
        }
        wg.add(makeRawCyl(0.055, 0.055, 0.09, 10, ironRed).rotateZ(Math.PI * 0.5));
        group.add(wg);
      }
    }
    for (const sz of [-0.68, 0.68]) {
      group.add(makeRawCyl(0.04, 0.04, 1.38, 10, dark, 0, wy, sz).rotateZ(Math.PI * 0.5));
    }

    // Timber-framed lower box chassis
    group.add(makeBox(1.18, 0.14, 1.72, oak, 0, GROUND_Y + 0.42, 0));
    group.add(makeBox(1.12, 0.72, 1.52, teal, 0, GROUND_Y + 0.84, 0));
    for (const sx of [-0.56, 0.56]) {
      for (const sz of [-0.74, 0, 0.74]) {
        group.add(makeBox(0.085, 0.78, 0.085, oak, sx, GROUND_Y + 0.84, sz));
      }
      group.add(makeBox(0.085, 0.085, 1.56, oak, sx, GROUND_Y + 1.22, 0));
    }

    // Tall curved riveted sheet-metal threshing cylinder drum centered above chassis
    const drumR = 0.56;
    const drum = makeCyl(drumR, drumR, 1.06, 28, tealMetal, 0, GROUND_Y + 1.38, 0.10);
    drum.rotation.z = Math.PI * 0.5;
    group.add(drum);
    const rivetGeo = markShared(raw(() => new THREE.SphereGeometry(0.015, 6, 5)));
    for (const sx of [-0.51, 0.51]) {
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const rv = new THREE.Mesh(rivetGeo, steel);
        rv.position.set(sx, GROUND_Y + 1.38 + Math.cos(a) * (drumR - 0.03), 0.10 + Math.sin(a) * (drumR - 0.03));
        group.add(rv);
      }
    }

    // Flared tilted upper wooden sheaf-feeding hopper tray (+Z side)
    const tray = new THREE.Group();
    tray.position.set(0, GROUND_Y + 1.76, 0.66);
    tray.rotation.x = 0.44;
    tray.add(makeBox(0.96, 0.055, 0.86, oak, 0, 0, 0));
    tray.add(makeBox(0.055, 0.24, 0.86, oak, -0.49, 0.11, 0).rotateZ(0.22));
    tray.add(makeBox(0.055, 0.24, 0.86, oak, 0.49, 0.11, 0).rotateZ(-0.22));
    // Golden wheat sheaves waiting in feeder tray
    tray.add(makeRawCyl(0.12, 0.14, 0.68, 12, new THREE.MeshStandardMaterial({ map: makeStrawTexture(4507), roughness: 0.94 }), 0, 0.12, 0.02).rotateX(Math.PI * 0.5));
    group.add(tray);

    // Oversized spoked cast-iron belt flywheel on +X face (idleParts)
    const fly = new THREE.Group();
    fly.position.set(0.70, GROUND_Y + 1.34, 0.10);
    const flyR = 0.48;
    const fRing = new THREE.Mesh(new THREE.TorusGeometry(flyR, 0.055, 14, 32), dark);
    fRing.rotation.y = Math.PI * 0.5;
    fly.add(fRing);
    const fSpGeo = markShared(raw(() => new THREE.CylinderGeometry(0.024, 0.028, flyR * 1.9, 8)));
    for (let s = 0; s < 3; s++) {
      const sp = new THREE.Mesh(fSpGeo, ironRed);
      sp.rotation.x = (s / 3) * Math.PI;
      fly.add(sp);
    }
    fly.add(makeCyl(0.11, 0.11, 0.15, 16, ironRed).rotateZ(Math.PI * 0.5));
    group.add(fly);
    idleParts.push({ mesh: fly, axis: "x", base: 0, spin: 3.1 });

    // Smaller lower pulley & belt strap connecting flywheel to blower shaft
    group.add(makeCyl(0.16, 0.16, 0.08, 18, dark, 0.70, GROUND_Y + 0.78, -0.46).rotateZ(Math.PI * 0.5));
    group.add(makeStrut([0.70, GROUND_Y + 1.76, -0.10], [0.70, GROUND_Y + 0.92, -0.52], 0.020, new THREE.MeshStandardMaterial({ color: 0x3b2a1c }), 6, true));
    group.add(makeStrut([0.70, GROUND_Y + 0.92, 0.30], [0.70, GROUND_Y + 0.64, -0.40], 0.020, new THREE.MeshStandardMaterial({ color: 0x3b2a1c }), 6, true));

    // Angled vibrating rear/side chaff-blower chute (idleParts oscillation)
    const chutePiv = new THREE.Group();
    chutePiv.position.set(0, GROUND_Y + 1.24, -0.58);
    chutePiv.add(makeBox(0.46, 0.28, 0.96, steel, 0, 0.28, -0.38).rotateX(0.56));
    chutePiv.add(makeBox(0.52, 0.06, 0.32, teal, 0, 0.58, -0.84).rotateX(0.22));
    group.add(chutePiv);
    idleParts.push({ mesh: chutePiv, axis: "x", base: 0, freq: 11.0, amp: 0.028, phase: 0 });

    // Twin side bagged grain discharge spouts (-X side) + plump burlap sacks
    for (const sz of [-0.28, 0.28]) {
      const spout = makeBox(0.42, 0.16, 0.18, steel, -0.74, GROUND_Y + 0.70, sz);
      spout.rotation.z = 0.58;
      group.add(spout);
      group.add(makeBurlapSack(1.02, 1.18, 0.96, burlap, twine, grain, -1.04, GROUND_Y, sz));
    }

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // 16. grain_harvester — Sleek crimson-red & silver high-clearance axial combine
  // =========================================================================
  function buildGrainHarvester() {
    const group = new THREE.Group();
    const idleParts = [];
    group.add(makeFieldPad(2.45, 2.75, "stubble", 4601));

    const crimson = makeEnamel(0xc61f22);
    const silver = makeSteel("#d5dde5", 4602, 18, 0.24, 0.84);
    const dark = makeDarkIron(0x1f2329);
    const louverSilver = new THREE.MeshStandardMaterial({ map: makeLouverTexture("#545d68", "#d2dae2", 14), roughness: 0.36, metalness: 0.72 });
    const tireMat = makeTireMat();
    const cabGlass = makeCabGlass(0x162b3a, 0.66);
    const grainMat = new THREE.MeshStandardMaterial({ map: makeGrainTexture(4603, "#e9bf44"), roughness: 0.84 });
    const amber = new THREE.MeshStandardMaterial({ color: 0xffa814, emissive: 0xff8c00, emissiveIntensity: 0.68, roughness: 0.2 });
    const lightMat = new THREE.MeshStandardMaterial({ color: 0xf7fbff, emissive: 0xdcf0ff, emissiveIntensity: 0.82, roughness: 0.12 });

    // High-clearance front drive & rear steer chevron tires
    const fR = 0.55, fT = 0.23;
    const rR = 0.36, rT = 0.16;
    for (const sx of [-1, 1]) {
      const fw = buildChevronWheel(fR, fT, 16, tireMat, silver, crimson);
      fw.position.set(sx * 1.04, GROUND_Y + fR + fT - 0.02, 0.54);
      group.add(fw);
      const rw = buildChevronWheel(rR, rT, 12, tireMat, silver, crimson);
      rw.position.set(sx * 0.90, GROUND_Y + rR + rT - 0.02, -1.26);
      group.add(rw);
    }

    // Elevated high-clearance dark steel chassis + axles
    group.add(makeBox(1.36, 0.34, 2.38, dark, 0, GROUND_Y + 0.78, -0.34));
    group.add(makeRawCyl(0.12, 0.12, 2.02, 14, dark, 0, GROUND_Y + fR + fT - 0.02, 0.54).rotateZ(Math.PI * 0.5));
    group.add(makeRawCyl(0.095, 0.095, 1.74, 14, dark, 0, GROUND_Y + rR + rT - 0.02, -1.26).rotateZ(Math.PI * 0.5));

    // Sleek crimson axial hull with wide silver side louver maintenance doors
    group.add(makeBox(1.56, 1.10, 2.58, crimson, 0, GROUND_Y + 1.48, -0.36));
    for (const sx of [-1, 1]) {
      group.add(makeRawBox(0.04, 0.72, 1.98, louverSilver, sx * 0.79, GROUND_Y + 1.48, -0.44));
      group.add(makeRawBox(0.05, 0.11, 2.48, silver, sx * 0.79, GROUND_Y + 1.96, -0.36));
    }

    // Rear angled straw-chopper hood & twin tail fins
    const chopper = makeBox(1.44, 0.68, 0.62, dark, 0, GROUND_Y + 1.24, -1.78);
    chopper.rotation.x = 0.42;
    group.add(chopper);
    group.add(makeBox(1.42, 0.48, 0.88, crimson, 0, GROUND_Y + 2.12, -1.26));
    group.add(makeCyl(0.075, 0.085, 0.66, 14, silver, 0.44, GROUND_Y + 2.58, -1.36));

    // Massive rounded rooftop open grain hopper brimming with golden grain
    const bin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.98, 0.78, 0.58, 28, 1, false),
      silver
    );
    bin.scale.set(0.92, 1.0, 1.06);
    bin.position.set(0, GROUND_Y + 2.28, -0.16);
    group.add(bin);
    const binLip = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.96, 0.045, 10, 32)), crimson);
    binLip.rotation.x = Math.PI * 0.5;
    binLip.scale.set(0.92, 1.06, 1.0);
    binLip.position.set(0, GROUND_Y + 2.56, -0.16);
    group.add(binLip);
    const heap = new THREE.Mesh(
      raw(() => new THREE.SphereGeometry(0.86, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5)),
      grainMat
    );
    heap.scale.set(0.92, 0.46, 1.04);
    heap.position.set(0, GROUND_Y + 2.48, -0.16);
    group.add(heap);

    // Distinct cab-forward silhouette with dark visor brow & LED worklight bar
    const cab = new THREE.Group();
    cab.position.set(0, GROUND_Y + 1.72, 1.12);
    cab.add(makeBox(1.26, 0.16, 1.02, dark, 0, 0, 0));
    cab.add(makeRawBox(0.42, 0.46, 0.36, dark, 0, 0.36, -0.16)); // interior seat silhouette
    // Swept panoramic curved-look front windshield
    const fg = makeRawBox(1.16, 0.88, 0.04, cabGlass, 0, 0.50, 0.50);
    fg.rotation.x = 0.24;
    cab.add(fg);
    for (const sx of [-1, 1]) {
      cab.add(makeRawBox(0.04, 0.86, 0.90, cabGlass, sx * 0.59, 0.50, 0.02));
      cab.add(makeStrut([sx * 0.60, 0.04, 0.40], [sx * 0.58, 0.92, 0.58], 0.036, dark, 8, true));
      cab.add(makeStrut([sx * 0.60, 0.04, -0.42], [sx * 0.58, 0.92, -0.40], 0.036, dark, 8, true));
    }
    cab.add(makeRawBox(1.14, 0.84, 0.04, cabGlass, 0, 0.50, -0.42));
    // Sculpted crimson cab roof + dark forward visor brow + bright worklight bar
    cab.add(makeBox(1.36, 0.16, 1.24, crimson, 0, 0.99, 0.10));
    const visor = makeBox(1.34, 0.11, 0.32, dark, 0, 0.96, 0.72);
    visor.rotation.x = 0.32;
    cab.add(visor);
    cab.add(makeRawBox(0.98, 0.055, 0.04, lightMat, 0, 0.99, 0.86));
    const beacon = new THREE.Group();
    beacon.position.set(0, 1.14, 0.22);
    beacon.add(makeRawCyl(0.055, 0.055, 0.12, 12, amber, 0, 0.05, 0));
    cab.add(beacon);
    idleParts.push({ mesh: beacon, axis: "y", base: 0, spin: -4.2 });
    group.add(cab);

    // Long arched silver unloading auger tube extending out & back-right (-X / -Z)
    group.add(makeTube([
      [-0.58, GROUND_Y + 2.16, -0.14],
      [-1.08, GROUND_Y + 2.52, -0.48],
      [-1.72, GROUND_Y + 2.74, -1.04],
      [-2.24, GROUND_Y + 2.82, -1.56]
    ], 0.115, silver, 26, 14, false));
    group.add(makeRawCyl(0.115, 0.082, 0.26, 14, dark, -2.26, GROUND_Y + 2.66, -1.58));

    // Feeder house neck + hydraulic lift cylinders
    const neck = makeBox(1.06, 0.50, 0.96, dark, 0, GROUND_Y + 0.88, 1.28);
    neck.rotation.x = 0.42;
    group.add(neck);

    // Wide low dark-steel header deck with spinning drake-style grain cutter reel (idleParts)
    const hw = 3.72, hz = 2.02, hy = GROUND_Y + 0.24;
    group.add(makeBox(hw, 0.11, 0.84, dark, 0, hy, hz));
    group.add(makeBox(hw, 0.56, 0.13, dark, 0, hy + 0.28, hz - 0.38));
    group.add(makeRawBox(hw - 0.08, 0.09, 0.15, crimson, 0, hy + 0.58, hz - 0.38));
    // Draper conveyor belt surface tint
    group.add(makeRawBox(hw - 0.22, 0.02, 0.64, new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.92 }), 0, hy + 0.06, hz - 0.02));
    for (const sx of [-1, 1]) {
      group.add(makeBox(0.10, 0.48, 0.92, crimson, sx * (hw * 0.5), hy + 0.24, hz));
      const div = makeRawCyl(0.014, 0.085, 0.64, 10, silver, sx * (hw * 0.5), hy + 0.08, hz + 0.70);
      div.rotation.x = Math.PI * 0.48;
      group.add(div);
      group.add(makeStrut([sx * (hw * 0.49), hy + 0.46, hz - 0.32], [sx * (hw * 0.49), hy + 0.72, hz + 0.36], 0.032, silver, 8, true));
    }

    const reel = new THREE.Group();
    reel.position.set(0, hy + 0.70, hz + 0.30);
    reel.add(makeRawCyl(0.052, 0.052, hw - 0.06, 14, silver).rotateZ(Math.PI * 0.5));
    const rr = 0.37;
    const barGeo = markShared(raw(() => new THREE.CylinderGeometry(0.015, 0.015, hw - 0.14, 8)));
    barGeo.rotateZ(Math.PI * 0.5);
    const spGeo = markShared(raw(() => new THREE.BoxGeometry(0.018, rr * 2, 0.028)));
    const tineGeo = markShared(raw(() => new THREE.CylinderGeometry(0.006, 0.005, 0.14, 4)));
    for (const rx of [-hw * 0.45, -hw * 0.15, hw * 0.15, hw * 0.45]) {
      const hoop = new THREE.Mesh(raw(() => new THREE.TorusGeometry(rr, 0.018, 8, 20)), crimson);
      hoop.rotation.y = Math.PI * 0.5;
      hoop.position.x = rx;
      reel.add(hoop);
      for (let s = 0; s < 3; s++) {
        const sp = new THREE.Mesh(spGeo, dark);
        sp.position.x = rx;
        sp.rotation.x = (s / 3) * Math.PI;
        reel.add(sp);
      }
    }
    for (let b = 0; b < 6; b++) {
      const a = (b / 6) * Math.PI * 2;
      const by = Math.cos(a) * rr, bz = Math.sin(a) * rr;
      const bar = new THREE.Mesh(barGeo, dark);
      bar.position.set(0, by, bz);
      reel.add(bar);
      for (let k = 0; k < 15; k++) {
        const tn = new THREE.Mesh(tineGeo, silver);
        tn.position.set(-hw * 0.45 + (k / 14) * (hw * 0.90), by - 0.06, bz);
        reel.add(tn);
      }
    }
    group.add(reel);
    idleParts.push({ mesh: reel, axis: "x", base: 0.2, spin: 2.3 });

    return finalizeGroup(group, idleParts);
  }

  // =========================================================================
  // Registry Registration (16 Exact Keys)
  // =========================================================================
  Object.assign(window.MACHINERY_SPECIES, {
    combine_harvester: {
      name: "Combine Harvester",
      latin: "Emerald & Gold Articulated Combine",
      color: "#16783a",
      sub: "Machinery · Clearcoat Cab, Auger & Tine Reel",
      camera: { theta: 0.62, phi: 1.18, radius: 7.9, target: [0, 1.35, 0.1] },
      build: buildCombineHarvester
    },
    seed_drill: {
      name: "Seed Drill",
      latin: "8-Row Precision Disc Seeder",
      color: "#bc221c",
      sub: "Machinery · Split Hopper, Flex Hoses & Coulters",
      camera: { theta: 0.56, phi: 1.18, radius: 5.0, target: [0, 0.82, 0.1] },
      build: buildSeedDrill
    },
    cultivator: {
      name: "Cultivator",
      latin: "11-Shank S-Tine Field Cultivator",
      color: "#1b5fa8",
      sub: "Machinery · Folding Toolbar & Crumbler Roller",
      camera: { theta: 0.58, phi: 1.18, radius: 5.2, target: [0, 0.66, 0] },
      build: buildCultivator
    },
    fertilizer_spreader: {
      name: "Fertilizer Spreader",
      latin: "PTO Rotary Broadcast Spreader",
      color: "#efa210",
      sub: "Machinery · Ribbed Hopper & Spinning Vane Disc",
      camera: { theta: 0.52, phi: 1.20, radius: 3.5, target: [0, 0.96, 0] },
      build: buildFertilizerSpreader
    },
    crop_sprayer: {
      name: "Crop Sprayer",
      latin: "Trailed Lattice-Boom Field Sprayer",
      color: "#5ec223",
      sub: "Machinery · Poly Tank & 14 Brass Mist Nozzles",
      camera: { theta: 0.52, phi: 1.16, radius: 7.8, target: [0, 1.05, 0] },
      build: buildCropSprayer
    },
    irrigation_sprinkler: {
      name: "Irrigation Sprinkler",
      latin: "Tripod Brass Impact Sprinkler",
      color: "#1876cf",
      sub: "Machinery · Riser Stand, Supply Hose & Spray Arcs",
      camera: { theta: 0.48, phi: 1.18, radius: 4.4, target: [0.2, 1.15, 0] },
      build: buildIrrigationSprinkler
    },
    portable_generator: {
      name: "Portable Generator",
      latin: "Roll-Cage OHV Mobile Power Unit",
      color: "#c21e1a",
      sub: "Machinery · Alternator Drum & Control Panel",
      camera: { theta: 0.46, phi: 1.22, radius: 3.4, target: [0, 0.80, 0] },
      build: buildPortableGenerator
    },
    chainsaw: {
      name: "Chainsaw",
      latin: "Timber Saw on Mossy Oak Round",
      color: "#e85a12",
      sub: "Machinery · Sculpted Engine & 34-Tooth Guide Bar",
      camera: { theta: 0.40, phi: 1.20, radius: 3.4, target: [0.1, 0.78, 0] },
      build: buildChainsaw
    },
    mini_tractor: {
      name: "Mini Tractor",
      latin: "Compact Orchard Utility Tractor",
      color: "#1656b8",
      sub: "Machinery · Chevron Tires & ROPS Roll Bar",
      camera: { theta: 0.54, phi: 1.22, radius: 3.8, target: [0, 0.92, 0] },
      build: buildMiniTractor
    },
    tractor_trailer: {
      name: "Tractor Trailer",
      latin: "Twin-Axle Hydraulic Tipping Trailer",
      color: "#165e38",
      sub: "Machinery · Drop-Side Walls & Twin-Stage Ram",
      camera: { theta: 0.58, phi: 1.20, radius: 5.4, target: [0, 0.92, 0.1] },
      build: buildTractorTrailer
    },
    harvester_trailer: {
      name: "Harvester Trailer",
      latin: "Flotation-Tire Grain Chaser Cart",
      color: "#eaa414",
      sub: "Machinery · Crowned Wheat Load & Unloading Auger",
      camera: { theta: 0.62, phi: 1.18, radius: 6.2, target: [-0.15, 1.48, 0.1] },
      build: buildHarvesterTrailer
    },
    hay_baler: {
      name: "Hay Baler",
      latin: "Round-Bale Chamber Roller Baler",
      color: "#c11f1b",
      sub: "Machinery · Spring-Tine Pickup & Twine Bale",
      camera: { theta: 0.64, phi: 1.20, radius: 5.2, target: [0, 1.05, 0] },
      build: buildHayBaler
    },
    mower: {
      name: "Mower",
      latin: "3-Spindle Rotary Finishing Deck",
      color: "#28962e",
      sub: "Machinery · Bevel Gearbox, PTO & Caster Wheels",
      camera: { theta: 0.56, phi: 1.16, radius: 4.5, target: [0, 0.56, 0] },
      build: buildMower
    },
    rotavator: {
      name: "Rotavator",
      latin: "Heavy Gear-Drive Rotary Soil Tiller",
      color: "#f06512",
      sub: "Machinery · Chain Case & Curved L-Shaped Blades",
      camera: { theta: 0.72, phi: 1.18, radius: 4.4, target: [0, 0.62, 0] },
      build: buildRotavator
    },
    grain_thresher: {
      name: "Grain Thresher",
      latin: "Stationary Drum & Flywheel Thresher",
      color: "#1f7680",
      sub: "Machinery · Iron Flywheel, Blower & Twin Sacks",
      camera: { theta: 0.58, phi: 1.20, radius: 4.8, target: [0, 1.12, 0] },
      build: buildGrainThresher
    },
    grain_harvester: {
      name: "Grain Harvester",
      latin: "High-Clearance Axial Grain Combine",
      color: "#c61f22",
      sub: "Machinery · Open Grain Bin, Auger & Drake Reel",
      camera: { theta: 0.62, phi: 1.20, radius: 6.5, target: [0, 1.42, 0.2] },
      build: buildGrainHarvester
    }
  });
})();

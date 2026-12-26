(() => {
  "use strict";

  const H = window.PLACE_HELPERS;
  const HP = window.HP;
  const GROUND_Y = H.GROUND_Y;
  window.MARKET_SPECIES = window.MARKET_SPECIES || {};

  // ---------- Geometry & Safety Helpers ----------
  function raw(fn) {
    return HP && HP.raw ? HP.raw(fn) : fn();
  }

  function sharedGeo(geo) {
    geo.userData = geo.userData || {};
    geo.userData.hpShared = true;
    return geo;
  }

  function setIdx(geo, arr) {
    geo.setIndex(ArrayBuffer.isView(arr) ? new THREE.BufferAttribute(arr, 1) : arr);
    return geo;
  }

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

  function makeBox(w, h, d, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    return m;
  }

  function rBox(w, h, d, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(raw(() => new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    return m;
  }

  function bevBox(w, h, d, r, mat, x = 0, y = 0, z = 0) {
    const g = HP && HP.createBeveledBox ? raw(() => HP.createBeveledBox(w, h, d, r, 1)) : raw(() => new THREE.BoxGeometry(w, h, d));
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    return m;
  }

  function makeCyl(rt, rb, h, segs, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), mat);
    m.position.set(x, y, z);
    return m;
  }

  function rCyl(rt, rb, h, segs, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(rt, rb, h, segs)), mat);
    m.position.set(x, y, z);
    return m;
  }

  function rSphere(r, ws, hs, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(raw(() => new THREE.SphereGeometry(r, ws, hs)), mat);
    m.position.set(x, y, z);
    return m;
  }

  function makeTube(pts, ts, r, rs, mat, closed = false) {
    const curve = pts instanceof THREE.Curve ? pts : new THREE.CatmullRomCurve3(pts, closed);
    return new THREE.Mesh(new THREE.TubeGeometry(curve, ts, r, rs, closed), mat);
  }

  function rTube(pts, ts, r, rs, mat, closed = false) {
    const curve = pts instanceof THREE.Curve ? pts : new THREE.CatmullRomCurve3(pts, closed);
    return new THREE.Mesh(raw(() => new THREE.TubeGeometry(curve, ts, r, rs, closed)), mat);
  }

  function addInstanced(parent, geo, mat, list) {
    if (!list.length) return null;
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let hasColor = false;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      dummy.position.set(it.x || 0, it.y || 0, it.z || 0);
      if (it.q) dummy.quaternion.copy(it.q);
      else dummy.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0);
      if (typeof it.s === "number") dummy.scale.set(it.s, it.s, it.s);
      else dummy.scale.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      if (it.color !== undefined) {
        hasColor = true;
        col.set(it.color);
        inst.setColorAt(i, col);
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (hasColor && inst.instanceColor) inst.instanceColor.needsUpdate = true;
    parent.add(inst);
    return inst;
  }

  // ---------- Procedural Textures ----------
  function makeStripeAwningTex(hexA, hexB, stripes = 10, seed = 3001) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(512, 256, (ctx, w, h) => {
      const sw = w / stripes;
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? hexA : hexB;
        ctx.fillRect(i * sw, 0, sw + 0.5, h);
        ctx.fillStyle = "rgba(0,0,0,0.08)";
        ctx.fillRect(i * sw, 0, 2, h);
      }
      for (let y = 0; y < h; y += 4) {
        ctx.fillStyle = y % 8 === 0 ? "rgba(255,255,255,0.045)" : "rgba(0,0,0,0.045)";
        ctx.fillRect(0, y, w, 1.5);
      }
      for (let i = 0; i < 400; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.04)" : "rgba(255,255,255,0.04)";
        ctx.fillRect(r() * w, r() * h, 4, 4);
      }
    });
  }

  function makeSignTex(title, sub, bgHex, borderHex, textHex, subHex = "#f5e3b0", w = 512, h = 160) {
    return H.makeCanvasTex(w, h, (ctx, cw, ch) => {
      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, cw, ch);
      ctx.strokeStyle = borderHex;
      ctx.lineWidth = 10;
      ctx.beginPath();
      safeRoundRect(ctx, 10, 10, cw - 20, ch - 20, 14);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.22)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      safeRoundRect(ctx, 22, 22, cw - 44, ch - 44, 8);
      ctx.stroke();

      ctx.fillStyle = textHex;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const fs = title.length > 13 ? 40 : (title.length > 10 ? 48 : 56);
      ctx.font = `bold ${fs}px Georgia, serif`;
      ctx.fillText(title, cw * 0.5, sub ? ch * 0.43 : ch * 0.52);
      if (sub) {
        ctx.fillStyle = subHex;
        ctx.font = "bold 22px sans-serif";
        ctx.fillText(sub, cw * 0.5, ch * 0.75);
      }
    });
  }

  function makeSafetyStripeTex() {
    return H.makeCanvasTex(256, 64, (ctx, w, h) => {
      ctx.fillStyle = "#e8b61e";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#222428";
      for (let x = -h; x < w + h; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, h);
        ctx.lineTo(x + 20, h);
        ctx.lineTo(x + 20 + h, 0);
        ctx.lineTo(x + h, 0);
        ctx.closePath();
        ctx.fill();
      }
    }, 4, 1);
  }

  function makeGlassMat(tintHex = 0x2f5368, opacity = 0.88, emissive = 0x000000, emInt = 0) {
    return new THREE.MeshPhysicalMaterial({
      color: tintHex,
      emissive,
      emissiveIntensity: emInt,
      roughness: 0.08,
      metalness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: opacity < 1,
      opacity
    });
  }

  function makePaintMat(hex, roughness = 0.28, clearcoat = 0.78, metalness = 0.12) {
    return new THREE.MeshPhysicalMaterial({
      color: hex,
      roughness,
      metalness,
      clearcoat,
      clearcoatRoughness: 0.14
    });
  }

  function makeBurlapTex(baseHex = "#c7a36e", seed = 3005) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(192, 192, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < w; i += 6) {
        ctx.fillStyle = "rgba(68,46,20,0.20)";
        ctx.fillRect(i, 0, 2, h);
        ctx.fillRect(0, i, w, 2);
      }
      for (let i = 0; i < 240; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.08)" : "rgba(255,244,218,0.08)";
        ctx.fillRect(r() * w, r() * h, 3, 3);
      }
    });
  }

  function makeCobbleTex(seed = 3009) {
    return H.makeStoneTexture("#9e998e", { seed, rows: 9, cols: 9, repX: 2, repY: 2, mortar: "#6f6a60" });
  }

  function makeHayTex(seed = 3010) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(192, 192, (ctx, w, h) => {
      ctx.fillStyle = "#dab042";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 650; i++) {
        ctx.strokeStyle = r() < 0.5 ? "rgba(248,225,134,0.55)" : "rgba(150,104,22,0.45)";
        ctx.lineWidth = 1.4;
        const x = r() * w, y = r() * h, a = (r() - 0.5) * 0.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * 22, y + Math.sin(a) * 22);
        ctx.stroke();
      }
    }, 2, 2);
  }

  function makeCorkTex(seed = 3011) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 192, (ctx, w, h) => {
      ctx.fillStyle = "#b98752";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1400; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(116,74,34,0.28)" : "rgba(224,182,124,0.26)";
        ctx.fillRect(r() * w, r() * h, 2 + r() * 4, 2 + r() * 4);
      }
    }, 2, 2);
  }

  // ---------- Wheel Builders (ALL axles strictly aligned along X!) ----------
  function buildSpokedWheel(radius, tireThick, rimDepth, spokeCount, woodMat, ironMat) {
    const grp = new THREE.Group();
    const rMid = radius - tireThick * 0.6;
    // Wooden felloe torus (XY plane -> rotated Y by PI/2 so axle is X)
    const felloe = new THREE.Mesh(raw(() => new THREE.TorusGeometry(rMid, rimDepth * 0.52, 18, 56)), woodMat);
    felloe.rotation.y = Math.PI * 0.5;
    felloe.scale.set(1, 1, 0.85);
    grp.add(felloe);

    // Outer dark iron tire hoop (Cylinder axis Y -> rotated Z by PI/2 so axle is X)
    const outerBand = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(radius, radius, rimDepth * 1.02, 56, 1, true)), ironMat);
    outerBand.rotation.z = Math.PI * 0.5;
    grp.add(outerBand);
    const outerRimEdge = new THREE.Mesh(raw(() => new THREE.TorusGeometry(radius - tireThick * 0.14, tireThick * 0.24, 14, 56)), ironMat);
    outerRimEdge.rotation.y = Math.PI * 0.5;
    grp.add(outerRimEdge);

    // Rim rivets spaced around iron tire circumference
    const rivGeo = raw(() => new THREE.SphereGeometry(Math.max(0.006, tireThick * 0.22), 6, 5));
    const rivs = [];
    for (let i = 0; i < spokeCount; i++) {
      const a = ((i + 0.5) / spokeCount) * Math.PI * 2;
      rivs.push({ x: 0, y: Math.cos(a) * (radius + 0.002), z: Math.sin(a) * (radius + 0.002) });
    }
    addInstanced(grp, rivGeo, ironMat, rivs);

    // Turned wooden hub rotated horizontally along X
    const hubR = Math.max(0.055, radius * 0.155);
    const hubLen = rimDepth * 2.35;
    const hub = rCyl(hubR * 0.92, hubR * 0.92, hubLen, 32, woodMat);
    hub.rotation.z = Math.PI * 0.5;
    grp.add(hub);
    const hubBelly = rCyl(hubR * 1.12, hubR * 1.12, rimDepth * 1.15, 32, woodMat);
    hubBelly.rotation.z = Math.PI * 0.5;
    grp.add(hubBelly);

    // Dual iron hub bands rotated horizontally along X
    for (const sx of [-1, 1]) {
      const band = rCyl(hubR * 0.99, hubR * 0.99, hubLen * 0.16, 18, ironMat, sx * hubLen * 0.36, 0, 0);
      band.rotation.z = Math.PI * 0.5;
      grp.add(band);
      const cap = rCyl(hubR * 0.44, hubR * 0.52, hubLen * 0.18, 6, ironMat, sx * hubLen * 0.54, 0, 0);
      cap.rotation.z = Math.PI * 0.5;
      grp.add(cap);
    }

    // Tapered radial wooden spokes spanning YZ plane around X axle
    const spokeLen = rMid - hubR * 0.85;
    const spR = Math.max(0.011, rimDepth * 0.22);
    const spGeo = raw(() => new THREE.CylinderGeometry(spR * 0.78, spR * 1.08, spokeLen, 14));
    const spokes = [];
    for (let i = 0; i < spokeCount; i++) {
      const a = (i / spokeCount) * Math.PI * 2;
      const dist = hubR * 0.85 + spokeLen * 0.5;
      spokes.push({ x: 0, y: Math.cos(a) * dist, z: Math.sin(a) * dist, rx: a });
    }
    addInstanced(grp, spGeo, woodMat, spokes);
    return grp;
  }

  function buildVehicleWheel(tireR, width, opts = {}) {
    const grp = new THREE.Group();
    const tireMat = opts.tireMat || new THREE.MeshStandardMaterial({ color: 0x25282c, roughness: 0.84, metalness: 0.05 });
    const rimMat = opts.rimMat || new THREE.MeshStandardMaterial({ color: 0xd8dfd6, roughness: 0.34, metalness: 0.55 });
    const chromeMat = opts.chromeMat || new THREE.MeshStandardMaterial({ color: 0xe6ecf2, roughness: 0.16, metalness: 0.94 });
    const lugCount = opts.lugs || 18;
    const tubeR = width * 0.44;
    const majorR = tireR - tubeR * 0.86;

    // Rounded rubber tire carcass aligned on X axis
    const tire = new THREE.Mesh(raw(() => new THREE.TorusGeometry(majorR, tubeR, 26, 54)), tireMat);
    tire.rotation.y = Math.PI * 0.5;
    tire.scale.set(1, 1, 1.06);
    grp.add(tire);
    // Flat rubber tread band rotated along X
    const treadBand = rCyl(tireR - 0.008, tireR - 0.008, width * 0.72, 52, tireMat);
    treadBand.rotation.z = Math.PI * 0.5;
    grp.add(treadBand);

    // Subtle 3D tire tread blocks via InstancedMesh
    const lugGeo = raw(() => new THREE.BoxGeometry(width * 0.34, 0.018, (Math.PI * 2 * tireR / lugCount) * 0.48));
    const lugs = [];
    for (let i = 0; i < lugCount; i++) {
      for (const side of [-1, 1]) {
        const a = ((i + (side > 0 ? 0.5 : 0)) / lugCount) * Math.PI * 2;
        lugs.push({ x: side * width * 0.21, y: Math.cos(a) * (tireR - 0.004), z: Math.sin(a) * (tireR - 0.004), rx: a, ry: side * 0.22 });
      }
    }
    addInstanced(grp, lugGeo, tireMat, lugs);

    // Optional vintage cream whitewall sidewall rings
    if (opts.whitewall) {
      const wwMat = new THREE.MeshStandardMaterial({ color: 0xf4efe2, roughness: 0.58 });
      const wwR = tireR * 0.68;
      for (const sx of [-1, 1]) {
        const ww = new THREE.Mesh(raw(() => new THREE.TorusGeometry(wwR, tireR * 0.095, 14, 48)), wwMat);
        ww.rotation.y = Math.PI * 0.5;
        ww.position.x = sx * width * 0.41;
        ww.scale.set(1, 1, 0.24);
        grp.add(ww);
      }
    }

    // Stepped wheel rim barrel rotated along X
    const rimR = tireR * 0.56;
    const rim = rCyl(rimR, rimR, width * 0.76, 36, rimMat);
    rim.rotation.z = Math.PI * 0.5;
    grp.add(rim);
    for (const sx of [-1, 1]) {
      const lip = new THREE.Mesh(raw(() => new THREE.TorusGeometry(rimR * 0.96, 0.016, 14, 40)), chromeMat);
      lip.rotation.y = Math.PI * 0.5;
      lip.position.x = sx * width * 0.38;
      grp.add(lip);
      // Stepped chrome domed hubcap rotated along X
      const cap = rCyl(rimR * 0.52, rimR * 0.60, width * 0.16, 18, chromeMat, sx * width * 0.41, 0, 0);
      cap.rotation.z = Math.PI * 0.5;
      grp.add(cap);
    }
    // 5 hex lug nuts on both faces
    const boltGeo = raw(() => {
      const g = new THREE.CylinderGeometry(tireR * 0.044, tireR * 0.044, 0.022, 6);
      g.rotateZ(Math.PI * 0.5);
      return g;
    });
    const bolts = [];
    for (const sx of [-1, 1]) {
      for (let b = 0; b < 5; b++) {
        const a = (b / 5) * Math.PI * 2;
        bolts.push({ x: sx * width * 0.41, y: Math.cos(a) * rimR * 0.73, z: Math.sin(a) * rimR * 0.73 });
      }
    }
    addInstanced(grp, boltGeo, chromeMat, bolts);
    return grp;
  }

  // ---------- Reusable Stall & Prop Builders ----------
  function buildMiniCrate(w, h, d, woodMat, darkMat) {
    const grp = new THREE.Group();
    const t = 0.016;
    grp.add(rBox(w, 0.016, d, darkMat || woodMat, 0, 0.008, 0));
    const slats = 3;
    const sh = (h - 0.024) / slats;
    for (let i = 0; i < slats; i++) {
      const y = 0.014 + sh * 0.5 + i * (sh + 0.006);
      for (const sz of [-1, 1]) grp.add(rBox(w, sh * 0.84, t, woodMat, 0, y, sz * (d * 0.5 - t * 0.5)));
      for (const sx of [-1, 1]) grp.add(rBox(t, sh * 0.84, d - t, woodMat, sx * (w * 0.5 - t * 0.5), y, 0));
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        grp.add(rBox(0.028, h, 0.028, darkMat || woodMat, sx * (w * 0.5 - 0.018), h * 0.5, sz * (d * 0.5 - 0.018)));
      }
    }
    return grp;
  }

  function fillCrateSpheres(parent, w, d, yBase, nx, nz, rad, colors, roughness = 0.30, clearcoat = 0.55, sy = 1.0, seed = 1) {
    const rng = H.mulberry32(seed);
    const geo = raw(() => new THREE.SphereGeometry(1, 10, 8));
    const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness, clearcoat });
    const items = [];
    for (let layer = 0; layer < 2; layer++) {
      const cx = layer === 0 ? nx : Math.max(1, nx - 1);
      const cz = layer === 0 ? nz : Math.max(1, nz - 1);
      for (let ix = 0; ix < cx; ix++) {
        for (let iz = 0; iz < cz; iz++) {
          const fx = cx === 1 ? 0 : (ix / (cx - 1)) * 2 - 1;
          const fz = cz === 1 ? 0 : (iz / (cz - 1)) * 2 - 1;
          const x = fx * (w * 0.37) * (layer ? 0.78 : 1) + (rng() - 0.5) * 0.012;
          const z = fz * (d * 0.35) * (layer ? 0.76 : 1) + (rng() - 0.5) * 0.012;
          const s = rad * (0.9 + rng() * 0.2);
          items.push({ x, y: yBase + layer * rad * 1.12 * sy, z, sx: s, sy: s * sy, sz: s, color: colors[Math.floor(rng() * colors.length)] });
        }
      }
    }
    addInstanced(parent, geo, mat, items);
  }

  function makeMiniPumpkin(r, colHex, stemMat) {
    const grp = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: colHex, roughness: 0.56 });
    const lobeGeo = sharedGeo(raw(() => new THREE.SphereGeometry(r, 8, 7)));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const m = new THREE.Mesh(lobeGeo, mat);
      m.position.set(Math.cos(a) * r * 0.28, r * 0.72, Math.sin(a) * r * 0.28);
      m.scale.set(0.68, 0.78, 0.68);
      grp.add(m);
    }
    const stem = rCyl(r * 0.10, r * 0.17, r * 0.52, 6, stemMat, 0, r * 1.48, 0);
    stem.rotation.z = 0.22;
    grp.add(stem);
    return grp;
  }

  function makeCompactMilkChurn(h, steelMat, brassMat) {
    const grp = new THREE.Group();
    const s = h;
    const pts = [
      new THREE.Vector2(0.002, 0),
      new THREE.Vector2(0.26 * s, 0),
      new THREE.Vector2(0.25 * s, 0.58 * s),
      new THREE.Vector2(0.145 * s, 0.80 * s),
      new THREE.Vector2(0.145 * s, 0.93 * s),
      new THREE.Vector2(0.185 * s, 0.99 * s),
      new THREE.Vector2(0.11 * s, 1.08 * s),
      new THREE.Vector2(0.002, 1.10 * s)
    ];
    grp.add(new THREE.Mesh(raw(() => new THREE.LatheGeometry(pts, 20)), steelMat));
    for (const [fy, fr] of [[0.06, 0.265], [0.58, 0.258]]) {
      const band = new THREE.Mesh(raw(() => new THREE.TorusGeometry(fr * s, 0.015 * s, 6, 20)), brassMat);
      band.rotation.x = Math.PI * 0.5;
      band.position.y = fy * s;
      grp.add(band);
    }
    for (const sx of [-1, 1]) {
      grp.add(rTube([
        new THREE.Vector3(sx * 0.22 * s, 0.64 * s, -0.05 * s),
        new THREE.Vector3(sx * 0.34 * s, 0.74 * s, 0),
        new THREE.Vector3(sx * 0.22 * s, 0.64 * s, 0.05 * s)
      ], 10, 0.015 * s, 6, steelMat));
    }
    return grp;
  }

  function makeCompactSack(rad, h, burlMat, ropeMat) {
    const grp = new THREE.Group();
    const pts = [
      new THREE.Vector2(0.002, 0),
      new THREE.Vector2(rad * 0.88, 0.01),
      new THREE.Vector2(rad * 1.08, h * 0.28),
      new THREE.Vector2(rad * 0.95, h * 0.62),
      new THREE.Vector2(rad * 0.38, h * 0.80),
      new THREE.Vector2(rad * 0.62, h * 0.98),
      new THREE.Vector2(0.002, h * 0.90)
    ];
    const m = new THREE.Mesh(raw(() => new THREE.LatheGeometry(pts, 18)), burlMat);
    m.scale.set(1, 1, 0.82);
    grp.add(m);
    const rope = new THREE.Mesh(raw(() => new THREE.TorusGeometry(rad * 0.40, 0.013, 6, 18)), ropeMat);
    rope.rotation.x = Math.PI * 0.5;
    rope.scale.set(1, 0.84, 1);
    rope.position.y = h * 0.80;
    grp.add(rope);
    return grp;
  }

  function makeMiniBarrel(r, h, woodMat, ironMat) {
    const grp = new THREE.Group();
    const pts = [
      new THREE.Vector2(0.002, 0),
      new THREE.Vector2(r * 0.86, 0),
      new THREE.Vector2(r, h * 0.5),
      new THREE.Vector2(r * 0.86, h),
      new THREE.Vector2(0.002, h)
    ];
    grp.add(new THREE.Mesh(raw(() => new THREE.LatheGeometry(pts, 20)), woodMat));
    for (const [f, hr] of [[0.14, 0.90], [0.5, 1.005], [0.86, 0.90]]) {
      const hoop = new THREE.Mesh(raw(() => new THREE.TorusGeometry(r * hr, 0.011, 6, 22)), ironMat);
      hoop.rotation.x = Math.PI * 0.5;
      hoop.position.y = h * f;
      grp.add(hoop);
    }
    return grp;
  }

  function makeHangingLantern(ironMat, glowMat) {
    const grp = new THREE.Group();
    grp.add(rCyl(0.007, 0.007, 0.14, 6, ironMat, 0, -0.07, 0));
    grp.add(rCyl(0.025, 0.095, 0.075, 8, ironMat, 0, -0.16, 0));
    grp.add(rCyl(0.068, 0.056, 0.135, 8, glowMat, 0, -0.26, 0));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      grp.add(rCyl(0.006, 0.006, 0.145, 5, ironMat, Math.cos(a) * 0.068, -0.26, Math.sin(a) * 0.068));
    }
    grp.add(rCyl(0.072, 0.042, 0.042, 8, ironMat, 0, -0.345, 0));
    return grp;
  }

  // Shared vibrant scalloped striped awning market booth base
  function buildMarketStallBase(opts) {
    const group = new THREE.Group();
    const idleParts = [];
    const cobMat = new THREE.MeshStandardMaterial({ map: makeCobbleTex(opts.seed), roughness: 0.90 });
    const cedarMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#9e6f43", { seed: opts.seed + 1 }), roughness: 0.84 });
    const counterPlank = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#be8e58", { horizontal: true, boards: 5, seed: opts.seed + 2 }), roughness: 0.80 });
    const darkWood = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#6c4728", { seed: opts.seed + 3 }), roughness: 0.86 });
    const stoneMat = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#888278", { seed: opts.seed + 4 }), roughness: 0.90 });
    const awningTex = makeStripeAwningTex(opts.stripeA, opts.stripeB, 10, opts.seed + 5);
    const awningMat = new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.78, side: THREE.DoubleSide });
    const matA = new THREE.MeshStandardMaterial({ color: opts.stripeA, roughness: 0.78 });
    const matB = new THREE.MeshStandardMaterial({ color: opts.stripeB, roughness: 0.80 });

    group.add(H.createTerrainPad(2.05, 1.62, { topY: GROUND_Y, skirtY: -0.10, bevel: 0.28, roundness: 0.52, segsX: 100, segsZ: 82, mat: cobMat, seed: opts.seed + 6 }));

    const w = 2.86, d = 1.68;
    const frontH = 2.08, backH = 2.48;
    // 4 cedar posts seated on stone plinth footings
    for (const [sx, sz, ph] of [[-1, 1, frontH], [1, 1, frontH], [-1, -1, backH], [1, -1, backH]]) {
      const px = sx * (w * 0.5 - 0.10);
      const pz = sz * (d * 0.5 - 0.14);
      group.add(makeBox(0.20, 0.14, 0.20, stoneMat, px, GROUND_Y + 0.07, pz));
      group.add(makeBox(0.115, ph, 0.115, cedarMat, px, GROUND_Y + ph * 0.5, pz));
      // Angled decorative corner knee braces
      const brX = bevBox(0.062, 0.42, 0.062, 0.008, darkWood, px - sx * 0.17, GROUND_Y + ph - 0.24, pz);
      brX.rotation.z = sx * 0.76;
      group.add(brX);
    }
    // Perimeter eave lintels & sloping roof rafters
    group.add(makeBox(w + 0.14, 0.095, 0.095, darkWood, 0, GROUND_Y + frontH - 0.04, d * 0.5 - 0.14));
    group.add(makeBox(w + 0.14, 0.095, 0.095, darkWood, 0, GROUND_Y + backH - 0.04, -d * 0.5 + 0.14));
    for (let r = 0; r < 5; r++) {
      const rx = -w * 0.46 + (r / 4) * w * 0.92;
      const rafter = rBox(0.068, 0.068, d + 0.74, cedarMat, rx, GROUND_Y + (frontH + backH) * 0.5 - 0.02, 0.12);
      rafter.rotation.x = Math.atan2(backH - frontH, d - 0.28);
      group.add(rafter);
    }
    // Cozy rear wainscot timber board panel & back shelf
    group.add(makeBox(w - 0.18, 0.92, 0.055, counterPlank, 0, GROUND_Y + 0.46, -d * 0.5 + 0.14));
    group.add(makeBox(w - 0.12, 0.06, 0.26, darkWood, 0, GROUND_Y + 0.94, -d * 0.5 + 0.24));

    // Gently billowing pitched wavy striped awning canopy
    const awW = w + 0.44;
    const awD = d + 0.94;
    const slopeAng = Math.atan2(backH - frontH, d - 0.28);
    const awGeo = new THREE.PlaneGeometry(awW, awD, 30, 14);
    awGeo.rotateX(-Math.PI * 0.5);
    const ap = awGeo.attributes.position;
    for (let i = 0; i < ap.count; i++) {
      const x = ap.getX(i);
      const z = ap.getZ(i);
      const u = (x / awW + 0.5) * 10;
      const v = z / awD + 0.5;
      const ripple = Math.sin(u * Math.PI * 2) * 0.016 + Math.sin(v * Math.PI) * 0.055;
      ap.setY(i, ripple);
    }
    awGeo.computeVertexNormals();
    const awGrp = new THREE.Group();
    awGrp.position.set(0, GROUND_Y + (frontH + backH) * 0.5 + 0.065, 0.14);
    awGrp.rotation.x = slopeAng;
    awGrp.add(new THREE.Mesh(awGeo, awningMat));
    group.add(awGrp);

    // Individual 3D scalloped valance tongues dipping along front overhang & both sides
    const frontDropZ = 0.14 + (awD * 0.5) * Math.cos(slopeAng);
    const frontDropY = GROUND_Y + (frontH + backH) * 0.5 + 0.065 - (awD * 0.5) * Math.sin(slopeAng);
    const scalCount = 10;
    const scalW = awW / scalCount;
    const sGeo = sharedGeo(raw(() => {
      const sh = new THREE.Shape();
      const hw = scalW * 0.5;
      sh.moveTo(-hw, 0);
      sh.lineTo(hw, 0);
      sh.lineTo(hw, -0.14);
      sh.absarc(0, -0.14, hw, 0, Math.PI, true);
      sh.closePath();
      return new THREE.ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: false });
    }));
    for (let i = 0; i < scalCount; i++) {
      const sm = new THREE.Mesh(sGeo, i % 2 === 0 ? matA : matB);
      sm.position.set(-awW * 0.5 + (i + 0.5) * scalW, frontDropY + 0.01, frontDropZ - 0.011);
      group.add(sm);
    }
    // Side scalloped skirts
    const sideCount = 7;
    const sideW = awD / sideCount;
    const ssGeo = sharedGeo(raw(() => {
      const sh = new THREE.Shape();
      const hw = sideW * 0.5;
      sh.moveTo(-hw, 0);
      sh.lineTo(hw, 0);
      sh.lineTo(hw, -0.10);
      sh.absarc(0, -0.10, hw, 0, Math.PI, true);
      sh.closePath();
      return new THREE.ExtrudeGeometry(sh, { depth: 0.018, bevelEnabled: false });
    }));
    for (const sx of [-1, 1]) {
      for (let i = 0; i < sideCount; i++) {
        const sm = new THREE.Mesh(ssGeo, i % 2 === 0 ? matA : matB);
        sm.rotation.y = Math.PI * 0.5;
        sm.position.set(sx * (awW * 0.5 - 0.008), 0.0, -awD * 0.5 + (i + 0.5) * sideW);
        awGrp.add(sm);
      }
    }

    // Chalkboard / painted timber header plaque mounted atop front eave beam
    const signTex = makeSignTex(opts.title, opts.subTitle, opts.signBg || "#222926", opts.stripeA, "#fffaf0", "#f5d78c");
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.72 });
    const plaque = makeBox(1.88, 0.50, 0.065, darkWood, 0, GROUND_Y + frontH + 0.25, d * 0.5 + 0.28);
    group.add(plaque);
    group.add(rBox(1.78, 0.41, 0.014, signMat, 0, GROUND_Y + frontH + 0.25, d * 0.5 + 0.314));

    // Cheerful sagging bunting pennant string under front awning
    if (opts.bunting !== false) {
      const bPiv = new THREE.Group();
      bPiv.position.set(0, frontDropY - 0.14, frontDropZ - 0.06);
      const cordPts = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        cordPts.push(new THREE.Vector3((t - 0.5) * (w - 0.08), -Math.sin(t * Math.PI) * 0.18, 0));
      }
      const cordCurve = new THREE.CatmullRomCurve3(cordPts);
      bPiv.add(rTube(cordCurve, 18, 0.006, 5, darkWood));
      const penGeo = raw(() => {
        const g = new THREE.ConeGeometry(0.072, 0.15, 3);
        g.scale(1, 1, 0.12);
        g.rotateX(Math.PI);
        return g;
      });
      const penCols = opts.buntingColors || [opts.stripeA, opts.stripeB, "#e8b624"];
      const pens = [];
      for (let i = 1; i <= 11; i++) {
        const t = i / 12;
        const p = cordCurve.getPointAt(t);
        pens.push({ x: p.x, y: p.y - 0.072, z: 0, color: penCols[i % penCols.length] });
      }
      addInstanced(bPiv, penGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 }), pens);
      group.add(bPiv);
      idleParts.push({ mesh: bPiv, axis: "x", base: 0, freq: 1.9, amp: 0.07, phase: opts.seed * 0.1 });
    }

    // Front paneled wooden counter (skip when caller installs custom tiered risers like flower stall)
    const counterTopY = GROUND_Y + 0.86;
    if (!opts.noCounter) {
      const cw = opts.counterW ?? (w - 0.14);
      const cd = opts.counterD ?? 0.78;
      const cz = opts.counterZ ?? (d * 0.5 - 0.24);
      const cx = opts.counterX ?? 0;
      group.add(makeBox(cw, 0.82, cd, counterPlank, cx, GROUND_Y + 0.41, cz));
      // Decorative front vertical battens & molding apron
      for (let i = -3; i <= 3; i++) {
        group.add(rBox(0.048, 0.74, 0.025, darkWood, cx + i * (cw * 0.145), GROUND_Y + 0.41, cz + cd * 0.5 + 0.008));
      }
      group.add(makeBox(cw + 0.10, 0.055, cd + 0.12, darkWood, cx, counterTopY, cz + 0.02));
      if (opts.slantedShelf) {
        const shelf = makeBox(cw - 0.06, 0.04, cd + 0.04, cedarMat, cx, counterTopY + 0.10, cz + 0.01);
        shelf.rotation.x = 0.24;
        group.add(shelf);
        // Front lip retainer bar keeping tilted crates from slipping
        group.add(rBox(cw - 0.04, 0.065, 0.032, darkWood, cx, counterTopY + 0.025, cz + cd * 0.5 + 0.03));
      }
    }

    return { group, idleParts, counterTopY, cedarMat, counterPlank, darkWood, w, d };
  }

  // =========================================================================
  // 1. FARMERS MARKET STALL — Crimson & cream awning, mixed produce, bread & honey
  // =========================================================================
  function buildFarmersMarketStall() {
    const s = buildMarketStallBase({
      seed: 3101,
      stripeA: "#be2420",
      stripeB: "#f8f0dc",
      title: "FARM MARKET",
      subTitle: "FRESH DAILY HARVEST",
      slantedShelf: true,
      buntingColors: ["#be2420", "#f8f0dc", "#e8b422", "#3e7d36"]
    });
    const { group, idleParts, counterTopY, cedarMat, darkWood } = s;
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x3b6e28, roughness: 0.78 });
    const baseZ = 0.60;

    // 4 slanted wooden crates across front counter
    const crateXs = [-0.98, -0.34, 0.32, 0.96];
    const crates = crateXs.map((cx) => {
      const c = buildMiniCrate(0.56, 0.20, 0.44, cedarMat, darkWood);
      c.position.set(cx, counterTopY + 0.09, baseZ);
      c.rotation.x = 0.24;
      group.add(c);
      return c;
    });
    // Crate 1: glossy crimson apples
    fillCrateSpheres(crates[0], 0.54, 0.42, 0.15, 5, 4, 0.048, [0xcf1f1a, 0xdf3424, 0xb51816], 0.24, 0.68, 0.92, 11);
    // Crate 2: plump mini orange pumpkins
    for (const [px, pz, pr] of [[-0.14, -0.05, 0.105], [0.13, -0.04, 0.10], [0, 0.11, 0.095]]) {
      const pk = makeMiniPumpkin(pr, 0xe86e16, stemMat);
      pk.position.set(px, 0.08, pz);
      crates[1].add(pk);
    }
    // Crate 3: bright bundled carrots
    const cGeo = raw(() => new THREE.ConeGeometry(0.022, 0.18, 7));
    const fGeo = raw(() => new THREE.ConeGeometry(0.024, 0.075, 5));
    const carMat = new THREE.MeshStandardMaterial({ color: 0xee741c, roughness: 0.56 });
    const cars = [], frs = [];
    for (let i = 0; i < 16; i++) {
      const x = -0.20 + (i % 6) * 0.078;
      const y = 0.14 + Math.floor(i / 6) * 0.032;
      cars.push({ x, y, z: 0.02, rx: Math.PI * 0.46, rz: (i % 2 - 0.5) * 0.14 });
      frs.push({ x, y: y + 0.015, z: -0.10, rx: -Math.PI * 0.52 });
    }
    addInstanced(crates[2], cGeo, carMat, cars);
    addInstanced(crates[2], fGeo, stemMat, frs);
    // Crate 4: rustic scored artisan bread boules & baguettes
    const breadMat = new THREE.MeshStandardMaterial({ color: 0xc98a42, roughness: 0.78 });
    const scoreMat = new THREE.MeshStandardMaterial({ color: 0xf2d7a4, roughness: 0.88 });
    for (const [bx, bz] of [[-0.13, -0.04], [0.13, -0.04], [0, 0.11]]) {
      const boule = rSphere(0.115, 14, 10, breadMat, bx, 0.17, bz);
      boule.scale.set(1.05, 0.68, 0.96);
      crates[3].add(boule);
      crates[3].add(rBox(0.13, 0.012, 0.018, scoreMat, bx, 0.244, bz));
    }

    // Golden honey jars lined cleanly along rear shelf with red gingham cloth caps
    const honeyMat = new THREE.MeshPhysicalMaterial({ color: 0xe69f14, roughness: 0.14, clearcoat: 0.92, transparent: true, opacity: 0.90 });
    const lidMat = new THREE.MeshStandardMaterial({ color: 0xc82820, roughness: 0.76 });
    for (let i = 0; i < 6; i++) {
      const hx = -0.95 + i * 0.22;
      group.add(rCyl(0.052, 0.056, 0.14, 12, honeyMat, hx, GROUND_Y + 1.04, -0.58));
      group.add(rCyl(0.060, 0.068, 0.042, 12, lidMat, hx, GROUND_Y + 1.12, -0.58));
    }
    // Stacked pumpkins & burlap sack in front corner
    const burlMat = new THREE.MeshStandardMaterial({ map: makeBurlapTex("#caa56f", 3109), roughness: 0.94 });
    const sack = makeCompactSack(0.22, 0.54, burlMat, darkWood);
    sack.position.set(-1.38, GROUND_Y, 1.02);
    group.add(sack);
    const bigPk = makeMiniPumpkin(0.19, 0xe86c14, stemMat);
    bigPk.position.set(1.38, GROUND_Y, 1.04);
    group.add(bigPk);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 2. FRUIT MARKET STALL — Orange & cream awning, 6 vibrant 3D fruit displays
  // =========================================================================
  function buildFruitMarketStall() {
    const s = buildMarketStallBase({
      seed: 3111,
      stripeA: "#e47218",
      stripeB: "#fcf3df",
      title: "FRUIT MARKET",
      subTitle: "ORCHARD & TROPICAL",
      slantedShelf: true,
      buntingColors: ["#e47218", "#f6cb24", "#fcf3df", "#6c368c"]
    });
    const { group, idleParts, counterTopY, cedarMat, darkWood } = s;

    // 6 compact tilted display bins across counter (2 rows x 3 cols)
    const bins = [];
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3; col++) {
        const c = buildMiniCrate(0.80, 0.16, 0.34, cedarMat, darkWood);
        c.position.set((col - 1) * 0.85, counterTopY + 0.065 + (1 - row) * 0.095, 0.42 + row * 0.36);
        c.rotation.x = 0.25;
        group.add(c);
        bins.push(c);
      }
    }
    // 0: Crimson apples
    fillCrateSpheres(bins[0], 0.76, 0.30, 0.12, 6, 3, 0.048, [0xd1201a, 0xbc1815, 0xe13624], 0.24, 0.72, 0.92, 21);
    // 1: Golden oranges
    fillCrateSpheres(bins[1], 0.76, 0.30, 0.12, 6, 3, 0.048, [0xf48a16, 0xf89f22, 0xe87610], 0.42, 0.35, 1.0, 22);
    // 2: Curved yellow banana hands
    const banMat = new THREE.MeshStandardMaterial({ color: 0xf6cf22, roughness: 0.42 });
    const tipMat = new THREE.MeshStandardMaterial({ color: 0x5c4218, roughness: 0.85 });
    for (let h = -2; h <= 2; h++) {
      const hand = new THREE.Group();
      hand.position.set(h * 0.145, 0.13, 0);
      hand.rotation.y = (h % 2) * 0.28;
      for (let f = -1; f <= 1; f++) {
        const bCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(f * 0.028, 0.08, -0.09),
          new THREE.Vector3(f * 0.032, 0.02, 0),
          new THREE.Vector3(f * 0.026, 0.075, 0.10)
        ]);
        hand.add(rTube(bCurve, 8, 0.018, 6, banMat));
      }
      hand.add(rBox(0.075, 0.022, 0.026, tipMat, 0, 0.085, -0.095));
      bins[2].add(hand);
    }
    // 3: Bright lemons
    fillCrateSpheres(bins[3], 0.76, 0.30, 0.12, 6, 3, 0.044, [0xf7dc24, 0xefd018, 0xfbe54a], 0.32, 0.55, 1.32, 23);
    // 4: Emerald pears
    fillCrateSpheres(bins[4], 0.76, 0.30, 0.12, 6, 3, 0.046, [0x7eb82e, 0x92c436, 0x6ca426], 0.34, 0.46, 1.24, 24);
    // 5: Purple grape clusters
    const gGeo = raw(() => new THREE.SphereGeometry(0.021, 7, 6));
    const gMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.24, clearcoat: 0.68 });
    const grapes = [];
    const gCols = [0x5e2478, 0x6e2c8a, 0x4b1c62];
    for (let cl = 0; cl < 6; cl++) {
      const cx = -0.28 + cl * 0.112;
      const cz = (cl % 2 - 0.5) * 0.08;
      for (let k = 0; k < 14; k++) {
        const row = Math.floor(k / 4);
        const col = k % 4;
        const spread = 1 - row * 0.22;
        grapes.push({
          x: cx + (col - 1.5) * 0.024 * spread,
          y: 0.15 + (k % 2) * 0.018,
          z: cz + (row - 1.5) * 0.028,
          color: gCols[(cl + k) % gCols.length]
        });
      }
    }
    addInstanced(bins[5], gGeo, gMat, grapes);

    // Hanging brass price chalkboard off right post
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9ad42, roughness: 0.24, metalness: 0.90 });
    const priceTex = makeSignTex("$2.50 / LB", "SWEET & RIPE", "#1f2724", "#d9ad42", "#fffaf0", "#f6cb24", 256, 160);
    const arm = rCyl(0.012, 0.012, 0.46, 8, brassMat, 1.56, GROUND_Y + 1.82, 0.70);
    arm.rotation.z = Math.PI * 0.5;
    group.add(arm);
    const pBoard = new THREE.Group();
    pBoard.position.set(1.62, GROUND_Y + 1.82, 0.70);
    pBoard.add(rBox(0.42, 0.28, 0.024, brassMat, 0, -0.22, 0));
    pBoard.add(rBox(0.37, 0.23, 0.030, new THREE.MeshStandardMaterial({ map: priceTex, roughness: 0.74 }), 0, -0.22, 0));
    group.add(pBoard);
    idleParts.push({ mesh: pBoard, axis: "x", base: 0, freq: 1.5, amp: 0.06, phase: 0.7 });

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 3. VEGETABLE MARKET STALL — Emerald & ivory awning, rich garden harvest
  // =========================================================================
  function buildVegetableMarketStall() {
    const s = buildMarketStallBase({
      seed: 3121,
      stripeA: "#2a7c42",
      stripeB: "#f6f2e4",
      title: "VEGGIE STALL",
      subTitle: "ORGANIC GARDEN PICK",
      slantedShelf: true,
      buntingColors: ["#2a7c42", "#f6f2e4", "#e8781c", "#d63026"]
    });
    const { group, idleParts, counterTopY, cedarMat, darkWood } = s;
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x356d26, roughness: 0.74 });
    const bins = [];
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3; col++) {
        const c = buildMiniCrate(0.80, 0.16, 0.34, cedarMat, darkWood);
        c.position.set((col - 1) * 0.85, counterTopY + 0.065 + (1 - row) * 0.095, 0.42 + row * 0.36);
        c.rotation.x = 0.25;
        group.add(c);
        bins.push(c);
      }
    }
    // 0: Plump orange pumpkins
    for (const px of [-0.24, 0, 0.24]) {
      const pk = makeMiniPumpkin(0.105, 0xe86c14, stemMat);
      pk.position.set(px, 0.06, 0);
      bins[0].add(pk);
    }
    // 1: Bright red tomatoes
    fillCrateSpheres(bins[1], 0.76, 0.30, 0.12, 6, 3, 0.048, [0xdd241c, 0xc81c16, 0xe83624], 0.20, 0.76, 0.84, 31);
    // 2: Glossy purple eggplants
    fillCrateSpheres(bins[2], 0.72, 0.28, 0.13, 5, 2, 0.048, [0x4c1e66, 0x5c267a, 0x3f1656], 0.18, 0.85, 1.55, 32);
    // 3: Leafy green cabbages
    const cabLeaf = new THREE.MeshStandardMaterial({ color: 0x62aa46, roughness: 0.68 });
    const cabCore = new THREE.MeshStandardMaterial({ color: 0x89c466, roughness: 0.72 });
    for (const cx of [-0.24, 0, 0.24]) {
      bins[3].add(rSphere(0.11, 12, 10, cabCore, cx, 0.16, 0));
      for (let l = 0; l < 4; l++) {
        const a = (l / 4) * Math.PI * 2;
        const lf = rSphere(0.088, 8, 6, cabLeaf, cx + Math.cos(a) * 0.045, 0.15, Math.sin(a) * 0.045);
        lf.scale.set(0.95, 1.08, 0.55);
        lf.rotation.y = a + Math.PI * 0.5;
        bins[3].add(lf);
      }
    }
    // 4: Golden corn ears with green husk collars
    const cobMat = new THREE.MeshStandardMaterial({ color: 0xf4c424, roughness: 0.48 });
    for (let i = 0; i < 8; i++) {
      const x = -0.28 + (i % 4) * 0.185;
      const z = Math.floor(i / 4) * 0.11 - 0.05;
      const cob = rCyl(0.025, 0.032, 0.21, 8, cobMat, x, 0.16, z);
      cob.rotation.z = Math.PI * 0.5 + (i % 2 - 0.5) * 0.18;
      bins[4].add(cob);
      const husk = rCyl(0.036, 0.028, 0.085, 8, stemMat, x - 0.075, 0.16, z);
      husk.rotation.z = Math.PI * 0.5;
      bins[4].add(husk);
    }
    // 5: Bundled orange carrots
    const carMat = new THREE.MeshStandardMaterial({ color: 0xee741c, roughness: 0.56 });
    const cGeo = raw(() => new THREE.ConeGeometry(0.022, 0.19, 7));
    const fGeo = raw(() => new THREE.ConeGeometry(0.024, 0.08, 5));
    const cars = [], frs = [];
    for (let i = 0; i < 18; i++) {
      const x = -0.30 + (i % 9) * 0.074;
      const y = 0.14 + Math.floor(i / 9) * 0.036;
      cars.push({ x, y, z: 0.02, rx: Math.PI * 0.48 });
      frs.push({ x, y: y + 0.01, z: -0.105, rx: -Math.PI * 0.52 });
    }
    addInstanced(bins[5], cGeo, carMat, cars);
    addInstanced(bins[5], fGeo, stemMat, frs);

    // Extra rustic pumpkins beside stall base
    const pA = makeMiniPumpkin(0.20, 0xe87018, stemMat);
    pA.position.set(-1.38, GROUND_Y, 1.02);
    const pB = makeMiniPumpkin(0.15, 0x3b7a38, stemMat);
    pB.position.set(1.36, GROUND_Y, 1.04);
    group.add(pA, pB);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 4. DAIRY MARKET STALL — Sky-blue & white awning, cheese, milk bottles & churns
  // =========================================================================
  function buildDairyMarketStall() {
    const s = buildMarketStallBase({
      seed: 3131,
      stripeA: "#2f82be",
      stripeB: "#f9fbfd",
      title: "DAIRY STALL",
      subTitle: "MILK · BUTTER · CHEESE",
      signBg: "#1d3d5c",
      buntingColors: ["#2f82be", "#f9fbfd", "#f3c638"]
    });
    const { group, idleParts, counterTopY, darkWood } = s;
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xd6dee6, roughness: 0.22, metalness: 0.90 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9ad42, roughness: 0.24, metalness: 0.88 });
    const boardMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#e0be8c", { seed: 3132 }), roughness: 0.72 });
    const waxRed = new THREE.MeshPhysicalMaterial({ color: 0xc22820, roughness: 0.34, clearcoat: 0.55 });
    const cheeseGold = new THREE.MeshStandardMaterial({ color: 0xf4be2c, roughness: 0.56 });
    const cheeseDeep = new THREE.MeshStandardMaterial({ color: 0xe69c1c, roughness: 0.52 });
    const milkMat = new THREE.MeshPhysicalMaterial({ color: 0xfcfaf4, roughness: 0.12, clearcoat: 0.96 });
    const foilBlue = new THREE.MeshStandardMaterial({ color: 0x3288c8, roughness: 0.26, metalness: 0.84 });
    const crockMat = new THREE.MeshPhysicalMaterial({ color: 0xefe6d4, roughness: 0.26, clearcoat: 0.65 });
    const cz = 0.60;

    // Wooden cheese boards with whole & cut wedges of golden-amber Swiss/cheddar cheese
    group.add(rCyl(0.38, 0.39, 0.032, 22, boardMat, -0.78, counterTopY + 0.044, cz));
    // Wheel with 60-degree wedge cut out
    group.add(new THREE.Mesh(raw(() => new THREE.CylinderGeometry(0.24, 0.24, 0.14, 24, 1, false, 0, Math.PI * 1.64)), cheeseGold));
    const cutWheel = group.children[group.children.length - 1];
    cutWheel.position.set(-0.82, counterTopY + 0.13, cz - 0.02);
    // Cut wedge pulled neatly forward
    const wShape = new THREE.Shape();
    wShape.moveTo(0, 0);
    wShape.lineTo(0.24, 0);
    wShape.lineTo(0.18, 0.15);
    wShape.closePath();
    const wGeo = raw(() => {
      const g = new THREE.ExtrudeGeometry(wShape, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 1 });
      g.rotateX(-Math.PI * 0.5);
      return g;
    });
    const wedge = new THREE.Mesh(wGeo, cheeseGold);
    wedge.position.set(-0.56, counterTopY + 0.06, cz + 0.14);
    wedge.rotation.y = 0.42;
    group.add(wedge);
    // Red-waxed gouda wheel stacked beside it
    group.add(rCyl(0.17, 0.17, 0.11, 20, waxRed, -0.34, counterTopY + 0.085, cz - 0.12));
    group.add(rCyl(0.13, 0.13, 0.09, 20, cheeseDeep, -0.34, counterTopY + 0.185, cz - 0.12));

    // Rows of white foil-capped glass milk bottles
    const botPts = [
      new THREE.Vector2(0.002, 0),
      new THREE.Vector2(0.044, 0),
      new THREE.Vector2(0.044, 0.15),
      new THREE.Vector2(0.024, 0.22),
      new THREE.Vector2(0.024, 0.27),
      new THREE.Vector2(0.029, 0.28)
    ];
    const botGeo = raw(() => new THREE.LatheGeometry(botPts, 14));
    const capGeo = raw(() => new THREE.CylinderGeometry(0.028, 0.031, 0.028, 12));
    const bots = [], caps = [];
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 6; c++) {
        const bx = -0.02 + c * 0.115;
        const bz = cz - 0.10 + r * 0.14;
        bots.push({ x: bx, y: counterTopY + 0.028, z: bz });
        caps.push({ x: bx, y: counterTopY + 0.305, z: bz });
      }
    }
    addInstanced(group, botGeo, milkMat, bots);
    addInstanced(group, capGeo, foilBlue, caps);

    // Glazed earthenware butter crocks with wooden paddle & pale butter mound
    const butterMat = new THREE.MeshStandardMaterial({ color: 0xfbe588, roughness: 0.42 });
    for (const [cx, czOff] of [[0.84, -0.08], [1.06, 0.06], [0.88, 0.16]]) {
      group.add(rCyl(0.082, 0.074, 0.13, 16, crockMat, cx, counterTopY + 0.092, cz + czOff));
      group.add(rCyl(0.090, 0.090, 0.022, 16, foilBlue, cx, counterTopY + 0.148, cz + czOff));
      group.add(rSphere(0.068, 10, 8, butterMat, cx, counterTopY + 0.156, cz + czOff));
    }

    // Twin gleaming stainless milk churns parked right beside counter
    const churn1 = makeCompactMilkChurn(0.86, steelMat, brassMat);
    churn1.position.set(1.52, GROUND_Y, 0.72);
    const churn2 = makeCompactMilkChurn(0.74, steelMat, brassMat);
    churn2.position.set(-1.50, GROUND_Y, 0.78);
    const churn3 = makeCompactMilkChurn(0.78, steelMat, brassMat);
    churn3.position.set(0.92, GROUND_Y + 0.97, -0.58);
    group.add(churn1, churn2, churn3);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 5. MEAT MARKET STALL — Burgundy & cream awning, butcher block & cured hams
  // =========================================================================
  function buildMeatMarketStall() {
    const s = buildMarketStallBase({
      seed: 3141,
      stripeA: "#7e1d26",
      stripeB: "#f6efe0",
      title: "BUTCHER SHOP",
      subTitle: "PRIME CUTS & CURED",
      signBg: "#2e1619",
      buntingColors: ["#7e1d26", "#f6efe0", "#b88a44"]
    });
    const { group, idleParts, counterTopY } = s;
    const mapleMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#e8cfa2", { seed: 3142, boards: 10 }), roughness: 0.68 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xd8e0e8, roughness: 0.18, metalness: 0.94 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2b2f35, roughness: 0.40, metalness: 0.86 });
    const walnutMat = new THREE.MeshStandardMaterial({ color: 0x522e18, roughness: 0.56 });
    const paperMat = new THREE.MeshStandardMaterial({ color: 0xf4ead4, roughness: 0.88 });
    const twineMat = new THREE.MeshStandardMaterial({ color: 0xa82820, roughness: 0.82 });
    const sausMat = new THREE.MeshPhysicalMaterial({ color: 0x9b3124, roughness: 0.34, clearcoat: 0.42 });
    const hamMat = new THREE.MeshPhysicalMaterial({ color: 0x8f3622, roughness: 0.42, clearcoat: 0.28 });
    const salamiMat = new THREE.MeshStandardMaterial({ color: 0xb67a68, roughness: 0.64 });
    const boneMat = new THREE.MeshStandardMaterial({ color: 0xf2e8cf, roughness: 0.72 });
    const cz = 0.60;

    // Thick heavy pale maple butcher-block chopping slab
    group.add(makeBox(0.92, 0.18, 0.64, mapleMat, -0.78, counterTopY + 0.115, cz));
    // Tilted gleaming silver butcher cleaver wedged into block
    const clv = new THREE.Group();
    clv.position.set(-0.74, counterTopY + 0.21, cz + 0.04);
    clv.rotation.set(0.08, 0.42, -0.34);
    clv.add(rBox(0.28, 0.15, 0.011, steelMat, 0.04, 0.075, 0));
    clv.add(rCyl(0.022, 0.024, 0.20, 12, walnutMat, -0.18, 0.125, 0));
    clv.children[clv.children.length - 1].rotation.z = Math.PI * 0.5;
    group.add(clv);

    // Parchment-wrapped twine-tied butcher parcels stacked cleanly
    const parcels = [
      [0.02, 0.075, -0.06, 0.34, 0.10, 0.24, 0.12],
      [0.04, 0.175, -0.06, 0.30, 0.095, 0.22, -0.18],
      [0.10, 0.072, 0.20, 0.32, 0.095, 0.22, 0.26]
    ];
    for (const [px, py, pz, pw, ph, pd, ry] of parcels) {
      const pGrp = new THREE.Group();
      pGrp.position.set(px, counterTopY + py, cz + pz);
      pGrp.rotation.y = ry;
      pGrp.add(bevBox(pw, ph, pd, 0.016, paperMat));
      pGrp.add(rBox(pw + 0.01, ph + 0.01, 0.014, twineMat));
      pGrp.add(rBox(0.014, ph + 0.01, pd + 0.01, twineMat));
      group.add(pGrp);
    }

    // Stainless display tray piled with plump linked spice sausages
    group.add(bevBox(0.84, 0.036, 0.52, 0.008, steelMat, 0.78, counterTopY + 0.046, cz));
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 4; i++) {
        const sx = 0.49 + i * 0.19;
        const sz = cz - 0.10 + row * 0.20;
        const link = rCyl(0.038, 0.038, 0.145, 10, sausMat, sx, counterTopY + 0.098, sz);
        link.rotation.z = Math.PI * 0.5 + (i % 2 - 0.5) * 0.22;
        group.add(link);
        for (const end of [-0.072, 0.072]) {
          group.add(rSphere(0.038, 8, 6, sausMat, sx + end, counterTopY + 0.098, sz));
        }
      }
    }

    // Overhead dark-iron hook rail suspending cured smoked hams & salami links
    const railY = GROUND_Y + 1.88;
    const rail = rCyl(0.018, 0.018, 2.58, 12, ironMat, 0, railY, 0.20);
    rail.rotation.z = Math.PI * 0.5;
    group.add(rail);
    const hangSpecs = [
      { x: -0.96, type: "ham", ph: 0.1 },
      { x: -0.58, type: "salami", ph: 0.9 },
      { x: -0.22, type: "ham", ph: 1.7 },
      { x:  0.18, type: "salami", ph: 2.3 },
      { x:  0.54, type: "salami", ph: 3.1 },
      { x:  0.94, type: "ham", ph: 3.9 }
    ];
    for (const hs of hangSpecs) {
      const piv = new THREE.Group();
      piv.position.set(hs.x, railY, 0.20);
      piv.add(rCyl(0.007, 0.007, 0.16, 6, ironMat, 0, -0.08, 0));
      if (hs.type === "ham") {
        const hPts = [
          new THREE.Vector2(0.002, -0.44),
          new THREE.Vector2(0.115, -0.34),
          new THREE.Vector2(0.125, -0.18),
          new THREE.Vector2(0.068, -0.04),
          new THREE.Vector2(0.032, 0.06),
          new THREE.Vector2(0.002, 0.065)
        ];
        const ham = new THREE.Mesh(raw(() => new THREE.LatheGeometry(hPts, 14)), hamMat);
        ham.position.y = -0.20;
        ham.scale.set(1.0, 1.0, 0.78);
        piv.add(ham);
        piv.add(rCyl(0.022, 0.026, 0.08, 8, boneMat, 0, -0.14, 0));
      } else {
        piv.add(rCyl(0.046, 0.048, 0.36, 10, salamiMat, 0, -0.34, 0));
        piv.add(rSphere(0.046, 8, 6, salamiMat, 0, -0.16, 0));
        piv.add(rSphere(0.048, 8, 6, salamiMat, 0, -0.52, 0));
      }
      group.add(piv);
      idleParts.push({ mesh: piv, axis: "z", base: 0, freq: 1.25, amp: 0.04, phase: hs.ph });
    }

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 6. FLOWER MARKET STALL — Lavender & cream awning, 3-tier flower risers
  // =========================================================================
  function buildFlowerMarketStall() {
    const s = buildMarketStallBase({
      seed: 3151,
      stripeA: "#7b5ea7",
      stripeB: "#faf4ea",
      title: "FLOWER STAND",
      subTitle: "FRESH CUT BLOOMS",
      signBg: "#38284e",
      noCounter: true,
      buntingColors: ["#7b5ea7", "#e8789a", "#f4c424", "#faf4ea"]
    });
    const { group, idleParts, cedarMat, darkWood } = s;
    const galvMat = new THREE.MeshStandardMaterial({ color: 0xbac4cd, roughness: 0.34, metalness: 0.78 });
    const terraMat = new THREE.MeshStandardMaterial({ color: 0xc26138, roughness: 0.80 });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x357c2c, roughness: 0.68 });
    const brownMat = new THREE.MeshStandardMaterial({ color: 0x4b2a14, roughness: 0.88 });

    // 3-tier stepped display risers
    const tiers = [
      { y: 0.30, z: 0.90, d: 0.44 },
      { y: 0.64, z: 0.48, d: 0.44 },
      { y: 0.98, z: 0.06, d: 0.44 }
    ];
    for (const tr of tiers) {
      group.add(makeBox(2.68, 0.06, tr.d, cedarMat, 0, GROUND_Y + tr.y, tr.z));
      for (const sx of [-1.18, 0, 1.18]) {
        group.add(rBox(0.08, tr.y, 0.08, darkWood, sx, GROUND_Y + tr.y * 0.5, tr.z));
      }
    }

    const rng = H.mulberry32(3152);
    const petalGeo = raw(() => new THREE.SphereGeometry(1, 7, 5));
    const folGeo = raw(() => new THREE.SphereGeometry(1, 7, 5));
    const stGeo = raw(() => new THREE.CylinderGeometry(0.009, 0.011, 1, 5));
    const petals = [], foliages = [], stems = [], centers = [];
    const roseCols = [0xe8527a, 0xf282a4, 0xd83462, 0xf9a4bc];
    const lavCols = [0x7e54b8, 0x9468ce, 0x6a42a2];
    const sunCols = [0xf6c41c, 0xeba814, 0xfbd43c];

    for (let ti = 0; ti < tiers.length; ti++) {
      const tr = tiers[ti];
      const count = 5;
      for (let i = 0; i < count; i++) {
        const bx = -1.04 + i * 0.52 + (rng() - 0.5) * 0.04;
        const bz = tr.z + (rng() - 0.5) * 0.04;
        const isBucket = (ti + i) % 2 === 0;
        const bh = isBucket ? 0.26 : 0.21;
        const base = GROUND_Y + tr.y + 0.03;
        group.add(rCyl(0.135, 0.098, bh, 14, isBucket ? galvMat : terraMat, bx, base + bh * 0.5, bz));
        group.add(rCyl(0.146, 0.142, 0.028, 14, isBucket ? galvMat : terraMat, bx, base + bh, bz));

        // Lush foliage bouquet collar
        for (let f = 0; f < 5; f++) {
          const a = (f / 5) * Math.PI * 2 + rng();
          foliages.push({ x: bx + Math.cos(a) * 0.095, y: base + bh + 0.06, z: bz + Math.sin(a) * 0.095, sx: 0.088, sy: 0.065, sz: 0.088, color: f % 2 ? 0x3b8630 : 0x2d6e26 });
        }

        const kind = ti === 2 ? "sunflower" : (ti === 1 ? (i % 2 === 0 ? "lavender" : "tulip") : (i % 2 === 0 ? "tulip" : "lavender"));
        const bloomCnt = kind === "sunflower" ? 4 : 6;
        for (let b = 0; b < bloomCnt; b++) {
          const a = (b / bloomCnt) * Math.PI * 2 + rng() * 0.4;
          const spr = b === 0 ? 0.02 : 0.09 + rng() * 0.04;
          const sh = 0.22 + rng() * 0.15;
          const fx = bx + Math.cos(a) * spr;
          const fz = bz + Math.sin(a) * spr;
          const fy = base + bh + sh;
          stems.push({ x: (bx + fx) * 0.5, y: base + bh + sh * 0.5, z: (bz + fz) * 0.5, sy: sh, rx: (fz - bz) * 1.4, rz: -(fx - bx) * 1.4 });
          if (kind === "sunflower") {
            centers.push({ x: fx, y: fy, z: fz + 0.02, sx: 0.056, sy: 0.056, sz: 0.028, rx: 0.35 });
            for (let p = 0; p < 8; p++) {
              const pa = (p / 8) * Math.PI * 2;
              petals.push({ x: fx + Math.cos(pa) * 0.072, y: fy + Math.sin(pa) * 0.072, z: fz + 0.01, sx: 0.036, sy: 0.024, sz: 0.016, rz: pa, color: sunCols[p % sunCols.length] });
            }
          } else if (kind === "tulip") {
            petals.push({ x: fx, y: fy, z: fz, sx: 0.052, sy: 0.068, sz: 0.052, color: roseCols[(i + b) % roseCols.length] });
          } else {
            for (let lv = 0; lv < 3; lv++) {
              petals.push({ x: fx, y: fy - 0.04 + lv * 0.052, z: fz, sx: 0.028 - lv * 0.005, sy: 0.042, sz: 0.028 - lv * 0.005, color: lavCols[(i + lv) % lavCols.length] });
            }
          }
        }
      }
    }
    addInstanced(group, stGeo, stemMat, stems);
    addInstanced(group, folGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68 }), foliages);
    addInstanced(group, petalGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.46 }), petals);
    addInstanced(group, petalGeo, brownMat, centers);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 7. GENERAL STORE — False-front parapet emporium, boardwalk & 3D shingled roof
  // =========================================================================
  function buildGeneralStore() {
    const group = new THREE.Group();
    const idleParts = [];
    const dirtMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#8a7456", { seed: 3161 }), roughness: 0.94 });
    const clapMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#dfd1b2", { horizontal: true, boards: 12, seed: 3162, repX: 2 }), roughness: 0.80 });
    const deckMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#8f6741", { horizontal: true, boards: 8, seed: 3163, repX: 2 }), roughness: 0.86 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x5c3620, roughness: 0.72 });
    const roofMat = new THREE.MeshStandardMaterial({ map: H.makeShingleTexture("#6d3b2c", { seed: 3164, repX: 3, repY: 2 }), roughness: 0.86 });
    const awningMat = new THREE.MeshStandardMaterial({ map: H.makeMetalTexture("#59686e", { seed: 3165, ribs: 18 }), roughness: 0.44, metalness: 0.62 });
    const glassMat = makeGlassMat(0x88bfd6, 0.95, 0xffd284, 0.42);
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x7c2d20, roughness: 0.62 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xdcb044, roughness: 0.24, metalness: 0.90 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xd4dce4, roughness: 0.22, metalness: 0.90 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.42, metalness: 0.85 });

    group.add(H.createTerrainPad(2.65, 2.55, { topY: GROUND_Y, skirtY: -0.12, bevel: 0.34, roundness: 0.42, mat: dirtMat, seed: 3166 }));

    // Raised timber boardwalk veranda
    const deckH = 0.26;
    const deckY = GROUND_Y + deckH;
    group.add(makeBox(4.36, deckH, 4.10, deckMat, 0, GROUND_Y + deckH * 0.5, 0.14));
    // Front entry steps
    group.add(rBox(1.42, 0.13, 0.28, deckMat, 0, GROUND_Y + 0.065, 2.30));

    // Main clapboard store body
    const bw = 3.88, bh = 2.38, bd = 2.86;
    const bodyZ = -0.34;
    group.add(makeBox(bw, bh, bd, clapMat, 0, deckY + bh * 0.5, bodyZ));
    // Corner trim pilasters
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        group.add(rBox(0.14, bh + 0.04, 0.14, trimMat, sx * (bw * 0.5), deckY + bh * 0.5, bodyZ + sz * (bd * 0.5)));
      }
    }

    // Pitched 3D shingled gable roof behind false-front parapet using H.createGableRoof!
    const roof = H.createGableRoof(bw, bd, 1.38, 0.22, roofMat, trimMat);
    roof.position.set(0, deckY + bh, bodyZ);
    group.add(roof);

    // Charismatic stepped false-front scalloped parapet pediment facing +Z
    const frontZ = bodyZ + bd * 0.5 + 0.06;
    const pShape = new THREE.Shape();
    const hw = bw * 0.5 + 0.08;
    pShape.moveTo(-hw, 0);
    pShape.lineTo(hw, 0);
    pShape.lineTo(hw, 0.88);
    pShape.lineTo(hw * 0.62, 0.88);
    pShape.lineTo(hw * 0.56, 1.24);
    pShape.quadraticCurveTo(0, 1.56, -hw * 0.56, 1.24);
    pShape.lineTo(-hw * 0.62, 0.88);
    pShape.lineTo(-hw, 0.88);
    pShape.closePath();
    const pGeo = raw(() => new THREE.ExtrudeGeometry(pShape, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2 }));
    const parapet = new THREE.Mesh(pGeo, clapMat);
    parapet.position.set(0, deckY + bh - 0.06, frontZ - 0.08);
    group.add(parapet);
    // Bold crown cornice moldings
    group.add(makeBox(bw + 0.30, 0.12, 0.26, trimMat, 0, deckY + bh + 0.82, frontZ + 0.02));
    group.add(makeBox(bw * 0.60, 0.11, 0.28, trimMat, 0, deckY + bh + 1.20, frontZ + 0.03));

    // Painted bold "GENERAL STORE" signboard
    const signTex = makeSignTex("GENERAL STORE", "DRY GOODS · FEED · PROVISIONS", "#274736", "#d9a940", "#fffaf0", "#f4d786", 640, 176);
    group.add(makeBox(3.16, 0.72, 0.08, trimMat, 0, deckY + bh + 0.38, frontZ + 0.11));
    group.add(rBox(3.00, 0.58, 0.02, new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.66 }), 0, deckY + bh + 0.38, frontZ + 0.154));

    // Full-width shaded front boardwalk veranda awning + 4 turned columns
    const porchRoof = makeBox(4.34, 0.08, 1.18, awningMat, 0, deckY + 2.08, 1.62);
    porchRoof.rotation.x = 0.24;
    group.add(porchRoof);
    group.add(rBox(4.38, 0.10, 0.07, trimMat, 0, deckY + 1.94, 2.18));
    const colPts = [
      new THREE.Vector2(0.072, 0), new THREE.Vector2(0.072, 0.24),
      new THREE.Vector2(0.052, 0.34), new THREE.Vector2(0.062, 1.05),
      new THREE.Vector2(0.048, 1.72), new THREE.Vector2(0.074, 1.88),
      new THREE.Vector2(0.074, 1.94)
    ];
    const colGeo = sharedGeo(raw(() => new THREE.LatheGeometry(colPts, 16)));
    for (const cx of [-2.02, -0.78, 0.78, 2.02]) {
      const col = new THREE.Mesh(colGeo, trimMat);
      col.position.set(cx, deckY, 2.06);
      group.add(col);
    }

    // Twin wide framed storefront windows (H.createFramedWindow) flanking recessed paneled door
    for (const sx of [-1.22, 1.22]) {
      const win = H.createFramedWindow(1.06, 1.08, trimMat, glassMat);
      win.position.set(sx, deckY + 1.14, frontZ - 0.02);
      group.add(win);
    }
    const door = makeBox(0.84, 1.66, 0.08, doorMat, 0, deckY + 0.83, frontZ - 0.04);
    group.add(door);
    group.add(rBox(0.98, 0.09, 0.12, trimMat, 0, deckY + 1.70, frontZ - 0.01));
    group.add(rBox(0.56, 0.62, 0.092, glassMat, 0, deckY + 1.24, frontZ - 0.04));
    group.add(rSphere(0.036, 10, 8, brassMat, 0.30, deckY + 0.80, frontZ + 0.02));

    // Side framed windows
    for (const sx of [-1, 1]) {
      const sw = H.createFramedWindow(0.84, 0.88, trimMat, glassMat);
      sw.rotation.y = sx * Math.PI * 0.5;
      sw.position.set(sx * (bw * 0.5 + 0.01), deckY + 1.22, bodyZ);
      group.add(sw);
    }

    // Exterior oak cracker barrel, milk cans & front porch bench
    const barrel = makeMiniBarrel(0.24, 0.60, deckMat, ironMat);
    barrel.position.set(-1.58, deckY, 1.56);
    group.add(barrel);
    const mc1 = makeCompactMilkChurn(0.62, steelMat, brassMat);
    mc1.position.set(-1.12, deckY, 1.50);
    const mc2 = makeCompactMilkChurn(0.54, steelMat, brassMat);
    mc2.position.set(-0.92, deckY, 1.72);
    group.add(mc1, mc2);
    // Porch bench on right
    group.add(rBox(0.96, 0.055, 0.34, deckMat, 1.38, deckY + 0.36, 1.54));
    group.add(rBox(0.96, 0.28, 0.045, deckMat, 1.38, deckY + 0.58, 1.39));
    for (const bx of [0.98, 1.78]) {
      group.add(rBox(0.06, 0.36, 0.30, trimMat, bx, deckY + 0.18, 1.54));
    }

    // Hanging porch lantern
    const glowMat = new THREE.MeshStandardMaterial({ color: 0xfff0b8, emissive: 0xffc64a, emissiveIntensity: 1.6, roughness: 0.2 });
    const lan = makeHangingLantern(ironMat, glowMat);
    lan.position.set(0, deckY + 1.94, 1.88);
    group.add(lan);
    idleParts.push({ mesh: lan, axis: "z", base: 0, freq: 1.3, amp: 0.045, phase: 0.5 });

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 8. DELIVERY TRUCK — Sage-green cab-over cream corrugated box farm truck
  // =========================================================================
  function buildDeliveryTruck() {
    const group = new THREE.Group();
    const roadMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#7e7b74", { seed: 3171 }), roughness: 0.92 });
    const sageMat = makePaintMat(0x567c62, 0.26, 0.80, 0.14);
    const ivoryMat = makePaintMat(0xf4ecd8, 0.34, 0.56, 0.08);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2d3238, roughness: 0.52, metalness: 0.72 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe6ecf2, roughness: 0.16, metalness: 0.94 });
    const glassMat = makeGlassMat(0x274759, 0.90);
    const headGlow = new THREE.MeshStandardMaterial({ color: 0xfff8dc, emissive: 0xffe48a, emissiveIntensity: 1.35, roughness: 0.12 });
    const tailRed = new THREE.MeshStandardMaterial({ color: 0xd4221c, emissive: 0x99120e, emissiveIntensity: 0.65, roughness: 0.2 });
    const amberMat = new THREE.MeshStandardMaterial({ color: 0xf29c1c, emissive: 0x8f5608, emissiveIntensity: 0.45, roughness: 0.22 });
    const badgeTex = makeSignTex("VALLEY FARMS", "FRESH LOCAL DELIVERY", "#3b664a", "#d9a93e", "#fffaf0", "#f4d786", 512, 144);
    const badgeMat = new THREE.MeshStandardMaterial({ map: badgeTex, roughness: 0.55 });

    group.add(H.createTerrainPad(1.92, 2.75, { topY: GROUND_Y, skirtY: -0.10, bevel: 0.30, roundness: 0.48, mat: roadMat, seed: 3172 }));

    const wR = 0.39, wW = 0.26;
    const wheelCoords = [[-0.84, 1.32], [0.84, 1.32], [-0.84, -1.04], [0.84, -1.04]];
    for (const [wx, wz] of wheelCoords) {
      const wh = buildVehicleWheel(wR, wW, { lugs: 18, chromeMat });
      wh.position.set(wx, GROUND_Y + wR, wz);
      group.add(wh);
    }
    // Horizontal chassis rails & steel axles rotated along X
    for (const sx of [-0.52, 0.52]) group.add(rBox(0.11, 0.14, 3.84, frameMat, sx, GROUND_Y + 0.48, 0.08));
    for (const az of [1.32, -1.04]) {
      const ax = rCyl(0.055, 0.055, 1.64, 10, frameMat, 0, GROUND_Y + wR, az);
      ax.rotation.z = Math.PI * 0.5;
      group.add(ax);
    }

    // Sculpted rounded cab-over sage-green front nose facing +Z
    const cabShape = new THREE.Shape();
    cabShape.moveTo(0.84, 0.54);
    cabShape.lineTo(2.04, 0.54);
    cabShape.quadraticCurveTo(2.22, 0.56, 2.22, 0.74);
    cabShape.lineTo(2.19, 1.24);
    cabShape.quadraticCurveTo(2.15, 1.66, 1.98, 1.92);
    cabShape.quadraticCurveTo(1.88, 2.02, 1.70, 2.02);
    cabShape.lineTo(0.84, 2.02);
    cabShape.closePath();
    const cabGeo = new THREE.ExtrudeGeometry(cabShape, { depth: 1.56, bevelEnabled: true, bevelThickness: 0.09, bevelSize: 0.07, bevelSegments: 4 });
    cabGeo.rotateY(-Math.PI * 0.5);
    cabGeo.translate(0.78, GROUND_Y, 0);
    group.add(new THREE.Mesh(cabGeo, sageMat));

    // Panoramic glossy tinted clearcoat windshield + twin wipers
    const wind = rBox(1.52, 0.58, 0.06, glassMat, 0, GROUND_Y + 1.56, 2.13);
    wind.rotation.x = -0.22;
    group.add(wind);
    for (const wx of [-0.36, 0.34]) {
      const wip = rBox(0.42, 0.018, 0.02, frameMat, wx, GROUND_Y + 1.32, 2.22);
      wip.rotation.z = 0.24;
      group.add(wip);
    }
    // Side cab door windows, wing mirrors & chrome handles
    for (const sx of [-1, 1]) {
      group.add(rBox(0.04, 0.52, 0.82, glassMat, sx * 0.86, GROUND_Y + 1.56, 1.48));
      group.add(rBox(0.04, 0.036, 0.14, chromeMat, sx * 0.88, GROUND_Y + 1.12, 1.18));
      // Mirror bracket & vertical housing
      group.add(rTube([
        new THREE.Vector3(sx * 0.87, GROUND_Y + 1.74, 1.84),
        new THREE.Vector3(sx * 1.08, GROUND_Y + 1.74, 1.88),
        new THREE.Vector3(sx * 1.08, GROUND_Y + 1.36, 1.88),
        new THREE.Vector3(sx * 0.87, GROUND_Y + 1.36, 1.84)
      ], 14, 0.014, 6, frameMat));
      group.add(bevBox(0.065, 0.28, 0.14, 0.015, frameMat, sx * 1.09, GROUND_Y + 1.56, 1.89));
      // Glowing headlights with chrome bezels + amber turn lamps
      const bez = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.115, 0.022, 8, 22)), chromeMat);
      bez.position.set(sx * 0.58, GROUND_Y + 0.90, 2.29);
      group.add(bez);
      const lamp = rCyl(0.102, 0.102, 0.03, 16, headGlow, sx * 0.58, GROUND_Y + 0.90, 2.285);
      lamp.rotation.x = Math.PI * 0.5;
      group.add(lamp);
      group.add(rBox(0.14, 0.055, 0.03, amberMat, sx * 0.58, GROUND_Y + 0.72, 2.29));
      // Wheel arch flare
      const arch = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.46, 0.052, 7, 20, Math.PI)), frameMat);
      arch.rotation.y = Math.PI * 0.5;
      arch.position.set(sx * 0.85, GROUND_Y + wR, 1.32);
      group.add(arch);
    }
    // Slatted front chrome grille & heavy bumper
    group.add(bevBox(0.84, 0.34, 0.04, 0.01, frameMat, 0, GROUND_Y + 0.90, 2.28));
    for (let g = 0; g < 4; g++) {
      group.add(rBox(0.76, 0.028, 0.045, chromeMat, 0, GROUND_Y + 0.79 + g * 0.072, 2.30));
    }
    group.add(makeBox(1.88, 0.16, 0.18, chromeMat, 0, GROUND_Y + 0.54, 2.34));

    // Gleaming framed corrugated ivory insulated cargo box
    const bxW = 1.94, bxH = 1.78, bxL = 2.94, bxZ = -0.72;
    const bxBotY = GROUND_Y + 0.62;
    group.add(makeBox(bxW, bxH, bxL, ivoryMat, 0, bxBotY + bxH * 0.5, bxZ));
    // Aerodynamic nose dome fairing atop front of box
    const fair = makeBox(1.78, 0.36, 0.52, sageMat, 0, bxBotY + bxH - 0.18, bxZ + bxL * 0.5 + 0.10);
    fair.rotation.x = 0.56;
    group.add(fair);
    // Repeating 3D vertical corrugated side ribs (InstancedMesh raw)
    const ribGeo = raw(() => new THREE.BoxGeometry(0.022, bxH - 0.22, 0.042));
    const ribs = [];
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 20; i++) {
        const rz = bxZ - bxL * 0.46 + (i / 19) * (bxL * 0.92);
        ribs.push({ x: sx * (bxW * 0.5 + 0.008), y: bxBotY + bxH * 0.5, z: rz });
      }
      // Accent lower trim band + painted farm badge emblem strip
      group.add(rBox(0.036, 0.24, bxL + 0.02, sageMat, sx * (bxW * 0.5 + 0.01), bxBotY + 0.16, bxZ));
      group.add(rBox(0.038, 0.54, 1.92, badgeMat, sx * (bxW * 0.5 + 0.016), bxBotY + 1.06, bxZ));
    }
    addInstanced(group, ribGeo, ivoryMat, ribs);
    // Perimeter brushed aluminum edge frames
    for (const sx of [-1, 1]) {
      group.add(rBox(0.065, 0.065, bxL + 0.04, chromeMat, sx * bxW * 0.5, bxBotY + bxH, bxZ));
      group.add(rBox(0.065, bxH + 0.04, 0.065, chromeMat, sx * bxW * 0.5, bxBotY + bxH * 0.5, bxZ - bxL * 0.5));
      group.add(rBox(0.065, bxH + 0.04, 0.065, chromeMat, sx * bxW * 0.5, bxBotY + bxH * 0.5, bxZ + bxL * 0.5));
    }
    // Twin rear swing latch doors + vertical locking rods + rear bumper + taillights
    const rearZ = bxZ - bxL * 0.5 - 0.02;
    group.add(rBox(0.024, bxH - 0.10, 0.03, frameMat, 0, bxBotY + bxH * 0.5, rearZ));
    for (const rx of [-0.24, 0.24]) {
      group.add(rCyl(0.015, 0.015, bxH - 0.16, 8, chromeMat, rx, bxBotY + bxH * 0.5, rearZ - 0.03));
    }
    group.add(makeBox(1.94, 0.16, 0.18, frameMat, 0, GROUND_Y + 0.52, rearZ - 0.06));
    for (const sx of [-0.72, 0.72]) {
      group.add(rBox(0.24, 0.085, 0.04, tailRed, sx, GROUND_Y + 0.54, rearZ - 0.15));
    }

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 9. PICKUP TRUCK — Cherry-red classic curved-fender farm pickup + hay & crate
  // =========================================================================
  function buildPickupTruck() {
    const group = new THREE.Group();
    const dirtMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#847157", { seed: 3181 }), roughness: 0.94 });
    const redMat = makePaintMat(0xb81f1a, 0.22, 0.88, 0.16);
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xeaf0f5, roughness: 0.14, metalness: 0.95 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2a2e34, roughness: 0.54, metalness: 0.74 });
    const oakMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#a87744", { horizontal: false, boards: 7, seed: 3182 }), roughness: 0.80 });
    const glassMat = makeGlassMat(0x28475a, 0.88);
    const headGlow = new THREE.MeshStandardMaterial({ color: 0xfff8dc, emissive: 0xffe48a, emissiveIntensity: 1.4, roughness: 0.12 });
    const tailRed = new THREE.MeshStandardMaterial({ color: 0xd4221c, emissive: 0xa0120e, emissiveIntensity: 0.7, roughness: 0.2 });

    group.add(H.createTerrainPad(1.88, 2.72, { topY: GROUND_Y, skirtY: -0.10, bevel: 0.30, roundness: 0.50, mat: dirtMat, seed: 3183 }));

    const wR = 0.41, wW = 0.28;
    for (const [wx, wz] of [[-0.84, 1.32], [0.84, 1.32], [-0.84, -1.10], [0.84, -1.10]]) {
      const wh = buildVehicleWheel(wR, wW, { lugs: 20, chromeMat });
      wh.position.set(wx, GROUND_Y + wR, wz);
      group.add(wh);
    }
    for (const az of [1.32, -1.10]) {
      const ax = rCyl(0.055, 0.055, 1.62, 10, frameMat, 0, GROUND_Y + wR, az);
      ax.rotation.z = Math.PI * 0.5;
      group.add(ax);
    }
    group.add(rBox(1.16, 0.14, 3.88, frameMat, 0, GROUND_Y + 0.46, 0.06));

    // Rounded beveled hood & front nose (+Z)
    const hoodShape = new THREE.Shape();
    hoodShape.moveTo(0.76, 0.52);
    hoodShape.lineTo(2.04, 0.52);
    hoodShape.quadraticCurveTo(2.22, 0.56, 2.22, 0.82);
    hoodShape.quadraticCurveTo(2.20, 1.18, 1.92, 1.24);
    hoodShape.lineTo(0.76, 1.30);
    hoodShape.closePath();
    const hoodGeo = new THREE.ExtrudeGeometry(hoodShape, { depth: 1.16, bevelEnabled: true, bevelThickness: 0.11, bevelSize: 0.08, bevelSegments: 4 });
    hoodGeo.rotateY(-Math.PI * 0.5);
    hoodGeo.translate(0.58, GROUND_Y, 0);
    group.add(new THREE.Mesh(hoodGeo, redMat));
    // Gleaming chrome center hood ornament strip
    group.add(bevBox(0.065, 0.045, 1.26, 0.015, chromeMat, 0, GROUND_Y + 1.35, 1.44));

    // Arched flared rounded classic fenders + running boards
    for (const sx of [-1, 1]) {
      for (const fz of [1.32, -1.10]) {
        const fnd = new THREE.Mesh(new THREE.TorusGeometry(0.49, 0.145, 12, 24, Math.PI), redMat);
        fnd.rotation.y = Math.PI * 0.5;
        fnd.scale.set(1.22, 0.92, 1);
        fnd.position.set(sx * 0.76, GROUND_Y + wR + 0.02, fz);
        group.add(fnd);
      }
      group.add(bevBox(0.28, 0.065, 1.46, 0.015, frameMat, sx * 0.86, GROUND_Y + 0.40, 0.11));
      // Twin round glowing fender headlights with chrome bezels
      const hlPod = rCyl(0.115, 0.132, 0.24, 16, redMat, sx * 0.68, GROUND_Y + 0.96, 1.96);
      hlPod.rotation.x = Math.PI * 0.5;
      group.add(hlPod);
      const hlFace = rCyl(0.105, 0.105, 0.03, 16, headGlow, sx * 0.68, GROUND_Y + 0.96, 2.085);
      hlFace.rotation.x = Math.PI * 0.5;
      group.add(hlFace);
      const hlRing = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.112, 0.020, 8, 20)), chromeMat);
      hlRing.position.set(sx * 0.68, GROUND_Y + 0.96, 2.09);
      group.add(hlRing);
    }

    // Bold horizontal chrome grille bars & wrap bumpers
    group.add(bevBox(0.98, 0.44, 0.05, 0.015, frameMat, 0, GROUND_Y + 0.84, 2.28));
    for (let i = 0; i < 4; i++) {
      group.add(bevBox(1.04 - i * 0.03, 0.048, 0.065, 0.014, chromeMat, 0, GROUND_Y + 0.69 + i * 0.10, 2.31));
    }
    group.add(makeBox(1.88, 0.15, 0.16, chromeMat, 0, GROUND_Y + 0.48, 2.36));
    group.add(makeBox(1.84, 0.14, 0.14, chromeMat, 0, GROUND_Y + 0.48, -2.14));

    // Cozy sculpted curved classic pickup cab
    const cabShape = new THREE.Shape();
    cabShape.moveTo(-0.22, 0.52);
    cabShape.lineTo(0.84, 0.52);
    cabShape.lineTo(0.84, 1.24);
    cabShape.lineTo(0.58, 1.86);
    cabShape.quadraticCurveTo(0.46, 1.98, 0.24, 1.98);
    cabShape.lineTo(-0.08, 1.96);
    cabShape.quadraticCurveTo(-0.22, 1.92, -0.22, 1.72);
    cabShape.closePath();
    const cabGeo = new THREE.ExtrudeGeometry(cabShape, { depth: 1.38, bevelEnabled: true, bevelThickness: 0.09, bevelSize: 0.07, bevelSegments: 4 });
    cabGeo.rotateY(-Math.PI * 0.5);
    cabGeo.translate(0.69, GROUND_Y, 0);
    group.add(new THREE.Mesh(cabGeo, redMat));

    const wf = rBox(1.28, 0.50, 0.05, glassMat, 0, GROUND_Y + 1.56, 0.77);
    wf.rotation.x = -0.38;
    group.add(wf);
    group.add(rBox(0.035, 0.50, 0.06, redMat, 0, GROUND_Y + 1.56, 0.78));
    group.children[group.children.length - 1].rotation.x = -0.38;
    group.add(rBox(1.16, 0.42, 0.05, glassMat, 0, GROUND_Y + 1.56, -0.29));
    for (const sx of [-1, 1]) {
      group.add(rBox(0.04, 0.44, 0.74, glassMat, sx * 0.77, GROUND_Y + 1.55, 0.26));
      group.add(rBox(0.04, 0.03, 0.14, chromeMat, sx * 0.79, GROUND_Y + 1.06, 0.02));
      // Chrome round side mirrors
      group.add(rCyl(0.011, 0.011, 0.24, 6, chromeMat, sx * 0.89, GROUND_Y + 1.42, 0.62));
      group.children[group.children.length - 1].rotation.z = sx * 1.15;
      const mir = rCyl(0.082, 0.082, 0.026, 14, chromeMat, sx * 1.01, GROUND_Y + 1.48, 0.62);
      mir.rotation.x = Math.PI * 0.5;
      group.add(mir);
    }

    // Open oak-plank-lined ribbed steel cargo bed
    const bedY = GROUND_Y + 0.58;
    group.add(makeBox(1.36, 0.07, 1.76, oakMat, 0, bedY, -1.16));
    for (let s = -2; s <= 2; s++) {
      group.add(rBox(0.024, 0.016, 1.72, chromeMat, s * 0.24, bedY + 0.04, -1.16));
    }
    for (const sx of [-1, 1]) {
      group.add(makeBox(0.09, 0.60, 1.80, redMat, sx * 0.68, bedY + 0.30, -1.16));
      // Rolled upper stake rail & wooden side slats
      const roll = rCyl(0.048, 0.048, 1.82, 10, redMat, sx * 0.68, bedY + 0.60, -1.16);
      roll.rotation.x = Math.PI * 0.5;
      group.add(roll);
      group.add(rBox(0.05, 0.11, 1.72, oakMat, sx * 0.68, bedY + 0.84, -1.16));
      for (const sz of [-0.42, -1.16, -1.88]) {
        group.add(rBox(0.055, 0.34, 0.055, oakMat, sx * 0.68, bedY + 0.74, sz));
      }
      group.add(rCyl(0.058, 0.058, 0.05, 12, tailRed, sx * 0.68, bedY + 0.16, -2.08));
      group.children[group.children.length - 1].rotation.x = Math.PI * 0.5;
    }
    group.add(makeBox(1.40, 0.60, 0.09, redMat, 0, bedY + 0.30, -2.04));
    group.add(rBox(1.22, 0.06, 0.04, chromeMat, 0, bedY + 0.44, -2.09));

    // Cargo: twine-tied golden hay bale + wooden apple crate!
    const hayMat = new THREE.MeshStandardMaterial({ map: makeHayTex(3184), roughness: 0.90 });
    const bale = makeBox(0.96, 0.48, 0.66, hayMat, -0.06, bedY + 0.27, -0.82);
    bale.rotation.y = 0.08;
    group.add(bale);
    for (const tx of [-0.26, 0.26]) {
      bale.add(rBox(0.022, 0.50, 0.68, new THREE.MeshStandardMaterial({ color: 0x7c5526, roughness: 0.9 }), tx, 0, 0));
    }
    const crate = buildMiniCrate(0.62, 0.32, 0.48, oakMat, frameMat);
    crate.position.set(0.12, bedY + 0.035, -1.56);
    crate.rotation.y = -0.18;
    fillCrateSpheres(crate, 0.58, 0.44, 0.24, 5, 3, 0.052, [0xd1201a, 0xe03a24, 0xb81a16], 0.24, 0.72, 0.92, 41);
    group.add(crate);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 10. FARM VAN — Buttercream & forest-green two-tone retro panel van + rack
  // =========================================================================
  function buildFarmVan() {
    const group = new THREE.Group();
    const roadMat = new THREE.MeshStandardMaterial({ map: makeCobbleTex(3191), roughness: 0.90 });
    const greenMat = makePaintMat(0x285b3a, 0.24, 0.86, 0.14);
    const creamMat = makePaintMat(0xf7ecd0, 0.26, 0.80, 0.08);
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xeaf0f5, roughness: 0.14, metalness: 0.95 });
    const glassMat = makeGlassMat(0x2c4f62, 0.88);
    const headGlow = new THREE.MeshStandardMaterial({ color: 0xfff8dc, emissive: 0xffe48a, emissiveIntensity: 1.4, roughness: 0.12 });
    const tailRed = new THREE.MeshStandardMaterial({ color: 0xd4221c, emissive: 0x99120e, emissiveIntensity: 0.65, roughness: 0.2 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x6f3e1e, roughness: 0.74 });
    const wickerMat = new THREE.MeshStandardMaterial({ color: 0xbe8b4c, roughness: 0.86 });
    const woodMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#c5945c", { seed: 3192 }), roughness: 0.82 });

    group.add(H.createTerrainPad(1.88, 2.62, { topY: GROUND_Y, skirtY: -0.10, bevel: 0.30, roundness: 0.52, mat: roadMat, seed: 3193 }));

    const wR = 0.37, wW = 0.24;
    for (const [wx, wz] of [[-0.78, 1.24], [0.78, 1.24], [-0.78, -1.14], [0.78, -1.14]]) {
      const wh = buildVehicleWheel(wR, wW, { lugs: 16, whitewall: true, chromeMat, rimMat: greenMat });
      wh.position.set(wx, GROUND_Y + wR, wz);
      group.add(wh);
    }

    // Lower forest-green rounded retro van hull
    const lowShape = new THREE.Shape();
    lowShape.moveTo(-1.82, 0.40);
    lowShape.lineTo(1.86, 0.40);
    lowShape.quadraticCurveTo(2.04, 0.42, 2.04, 0.62);
    lowShape.lineTo(2.00, 1.24);
    lowShape.lineTo(-1.98, 1.24);
    lowShape.lineTo(-2.00, 0.60);
    lowShape.quadraticCurveTo(-2.00, 0.40, -1.82, 0.40);
    const lowGeo = new THREE.ExtrudeGeometry(lowShape, { depth: 1.50, bevelEnabled: true, bevelThickness: 0.11, bevelSize: 0.08, bevelSegments: 4 });
    lowGeo.rotateY(-Math.PI * 0.5);
    lowGeo.translate(0.75, GROUND_Y, 0);
    group.add(new THREE.Mesh(lowGeo, greenMat));

    // Upper buttercream smooth domed upper cabin body
    const upShape = new THREE.Shape();
    upShape.moveTo(-1.94, 1.20);
    upShape.lineTo(1.96, 1.20);
    upShape.lineTo(1.78, 1.84);
    upShape.quadraticCurveTo(1.66, 2.08, 1.28, 2.10);
    upShape.lineTo(-1.34, 2.10);
    upShape.quadraticCurveTo(-1.74, 2.08, -1.86, 1.82);
    upShape.closePath();
    const upGeo = new THREE.ExtrudeGeometry(upShape, { depth: 1.42, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.09, bevelSegments: 4 });
    upGeo.rotateY(-Math.PI * 0.5);
    upGeo.translate(0.71, GROUND_Y, 0);
    group.add(new THREE.Mesh(upGeo, creamMat));

    // Classic chrome beltline trim stripe & front V-emblem nose
    group.add(rBox(1.72, 0.045, 4.10, chromeMat, 0, GROUND_Y + 1.23, 0.01));
    const med = rCyl(0.16, 0.16, 0.04, 20, chromeMat, 0, GROUND_Y + 0.94, 2.09);
    med.rotation.x = Math.PI * 0.5;
    group.add(med);
    for (const sx of [-1, 1]) {
      const vBar = rBox(0.76, 0.048, 0.036, chromeMat, sx * 0.40, GROUND_Y + 1.07, 2.09);
      vBar.rotation.z = sx * 0.36;
      group.add(vBar);
      // Twin round glowing headlights
      const hl = rCyl(0.12, 0.12, 0.04, 16, headGlow, sx * 0.58, GROUND_Y + 0.78, 2.09);
      hl.rotation.x = Math.PI * 0.5;
      group.add(hl);
      const hr = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.128, 0.022, 8, 20)), chromeMat);
      hr.position.set(sx * 0.58, GROUND_Y + 0.78, 2.10);
      group.add(hr);
      // Angled split windshield panes
      const ws = rBox(0.66, 0.50, 0.05, glassMat, sx * 0.36, GROUND_Y + 1.56, 1.94);
      ws.rotation.x = -0.27;
      group.add(ws);
      // Side cab & rear corner windows + sliding door crease molding
      group.add(rBox(0.04, 0.48, 0.82, glassMat, sx * 0.82, GROUND_Y + 1.58, 1.18));
      group.add(rBox(0.04, 0.46, 0.92, glassMat, sx * 0.82, GROUND_Y + 1.58, -1.04));
      group.add(rBox(0.04, 0.032, 0.16, chromeMat, sx * 0.86, GROUND_Y + 1.04, 0.38));
      // Retro chrome side mirrors
      const mArm = rCyl(0.011, 0.011, 0.22, 6, chromeMat, sx * 0.92, GROUND_Y + 1.48, 1.52);
      mArm.rotation.z = sx * 1.22;
      group.add(mArm);
      const mHead = rCyl(0.078, 0.078, 0.024, 14, chromeMat, sx * 1.02, GROUND_Y + 1.53, 1.52);
      mHead.rotation.x = Math.PI * 0.5;
      group.add(mHead);
      // Tail lamps
      const tl = rCyl(0.075, 0.075, 0.04, 12, tailRed, sx * 0.62, GROUND_Y + 0.78, -2.07);
      tl.rotation.x = Math.PI * 0.5;
      group.add(tl);
    }
    // Painted retro bakery/produce panel badges
    const panelTex = makeSignTex("SUNNY BAKERY", "FARM FRESH VAN", "#f7ecd0", "#285b3a", "#285b3a", "#c07a24", 384, 144);
    const panelMat = new THREE.MeshStandardMaterial({ map: panelTex, roughness: 0.42 });
    for (const sx of [-1, 1]) {
      group.add(rBox(0.032, 0.42, 1.12, panelMat, sx * 0.83, GROUND_Y + 1.58, 0.06));
    }
    // Rounded chrome front & rear bumpers
    group.add(makeBox(1.80, 0.15, 0.16, chromeMat, 0, GROUND_Y + 0.46, 2.16));
    group.add(makeBox(1.78, 0.15, 0.16, chromeMat, 0, GROUND_Y + 0.46, -2.14));

    // Gleaming chrome tubular rooftop luggage rack strapping wicker basket & wooden crate
    const rackY = GROUND_Y + 2.24;
    const rw = 1.24, rl = 2.04, rz = -0.18;
    for (const [sx, sz] of [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]]) {
      group.add(rCyl(0.014, 0.014, 0.14, 7, chromeMat, sx * rw * 0.5, rackY, rz + sz * rl * 0.44));
    }
    const railPts = [
      new THREE.Vector3(-rw * 0.5, rackY + 0.08, rz - rl * 0.5),
      new THREE.Vector3( rw * 0.5, rackY + 0.08, rz - rl * 0.5),
      new THREE.Vector3( rw * 0.5, rackY + 0.08, rz + rl * 0.5),
      new THREE.Vector3(-rw * 0.5, rackY + 0.08, rz + rl * 0.5)
    ];
    group.add(rTube(railPts, 36, 0.018, 8, chromeMat, true));
    for (let i = 0; i < 6; i++) {
      group.add(rBox(rw - 0.06, 0.022, 0.08, woodMat, 0, rackY - 0.02, rz - rl * 0.42 + (i / 5) * rl * 0.84));
    }
    const roofCrate = buildMiniCrate(0.76, 0.34, 0.62, woodMat, leatherMat);
    roofCrate.position.set(0, rackY, rz - 0.44);
    fillCrateSpheres(roofCrate, 0.72, 0.58, 0.25, 5, 4, 0.052, [0xd1201a, 0xf28d18, 0x7cb82e], 0.28, 0.58, 1.0, 51);
    group.add(roofCrate);
    const roofBsk = bevBox(0.72, 0.30, 0.54, 0.06, wickerMat, 0, rackY + 0.15, rz + 0.38);
    group.add(roofBsk);
    for (const sx of [-0.22, 0.22]) {
      group.add(rBox(0.04, 0.32, 0.56, leatherMat, sx, rackY + 0.15, rz + 0.38));
    }

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 11. HORSE CART — Tall 12-spoked two-wheeled timber country gig + shafts
  // =========================================================================
  function buildHorseCart() {
    const group = new THREE.Group();
    const dirtMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#887256", { seed: 3201 }), roughness: 0.94 });
    const oakMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#9e6b3b", { horizontal: true, boards: 5, seed: 3202 }), roughness: 0.78 });
    const darkOak = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#6d4624", { seed: 3203 }), roughness: 0.84 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.42, metalness: 0.86 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x62341c, roughness: 0.64 });
    const burlMat = new THREE.MeshStandardMaterial({ map: makeBurlapTex("#caa56f", 3204), roughness: 0.94 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xd4dce4, roughness: 0.22, metalness: 0.90 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9ad42, roughness: 0.24, metalness: 0.90 });

    group.add(H.createTerrainPad(1.78, 2.55, { topY: GROUND_Y, skirtY: -0.10, bevel: 0.28, roundness: 0.54, mat: dirtMat, seed: 3205 }));

    // Tall slender twin 12-spoked iron-rimmed oak wheels rotated horizontally along X!
    const wR = 0.76;
    const axY = GROUND_Y + wR;
    const axZ = -0.34;
    for (const sx of [-0.94, 0.94]) {
      const wh = buildSpokedWheel(wR, 0.036, 0.088, 12, oakMat, ironMat);
      wh.position.set(sx, axY, axZ);
      group.add(wh);
    }
    const axle = rCyl(0.044, 0.044, 1.88, 12, ironMat, 0, axY, axZ);
    axle.rotation.z = Math.PI * 0.5;
    group.add(axle);

    // Leaf-spring suspension arcs supporting bed
    for (const sx of [-0.72, 0.72]) {
      group.add(rTube([
        new THREE.Vector3(sx, axY + 0.08, axZ - 0.52),
        new THREE.Vector3(sx, axY + 0.02, axZ),
        new THREE.Vector3(sx, axY + 0.08, axZ + 0.52)
      ], 14, 0.026, 6, ironMat));
    }

    // Gently forward-tilted beveled arched slatted oak plank bed
    const bedGrp = new THREE.Group();
    bedGrp.position.set(0, axY + 0.14, axZ);
    bedGrp.rotation.x = 0.08;
    group.add(bedGrp);

    const bw = 1.48, bl = 1.78;
    bedGrp.add(makeBox(bw, 0.08, bl, darkOak, 0, 0, 0));
    for (const sx of [-1, 1]) {
      // Lower paneled flare + twin slatted upper side rails + corner stanchions
      const panel = makeBox(0.06, 0.28, bl, oakMat, sx * (bw * 0.5 + 0.02), 0.17, 0);
      panel.rotation.z = -sx * 0.12;
      bedGrp.add(panel);
      for (const ry of [0.39, 0.52]) {
        bedGrp.add(rBox(0.048, 0.065, bl + 0.02, oakMat, sx * (bw * 0.5 + 0.055), ry, 0));
      }
      for (let p = 0; p < 5; p++) {
        bedGrp.add(rBox(0.055, 0.56, 0.055, darkOak, sx * (bw * 0.5 + 0.04), 0.28, -bl * 0.46 + (p / 4) * bl * 0.92));
      }
    }
    bedGrp.add(makeBox(bw + 0.08, 0.44, 0.06, oakMat, 0, 0.24, -bl * 0.5));
    bedGrp.add(makeBox(bw + 0.04, 0.26, 0.06, oakMat, 0, 0.15, bl * 0.5));

    // Elevated driver bench seat with iron side grab rails
    bedGrp.add(makeBox(bw + 0.02, 0.08, 0.40, seatMat, 0, 0.62, 0.48));
    bedGrp.add(makeBox(bw + 0.02, 0.26, 0.07, seatMat, 0, 0.78, 0.30));
    for (const sx of [-0.66, 0.66]) {
      bedGrp.add(rTube([
        new THREE.Vector3(sx, 0.64, 0.64),
        new THREE.Vector3(sx + Math.sign(sx) * 0.06, 0.84, 0.56),
        new THREE.Vector3(sx, 0.88, 0.30)
      ], 14, 0.016, 6, ironMat));
    }

    // Twin long curved tapering parallel hardwood horse shafts extending forward (+Z)
    for (const sx of [-0.54, 0.54]) {
      const shPts = [
        new THREE.Vector3(sx, -0.02, 0.82),
        new THREE.Vector3(sx * 0.96, 0.04, 1.48),
        new THREE.Vector3(sx * 0.84, -0.02, 2.08),
        new THREE.Vector3(sx * 0.74, -0.14, 2.58)
      ];
      bedGrp.add(makeTube(shPts, 24, 0.036, 10, darkOak));
      bedGrp.add(rSphere(0.038, 8, 6, brassMat, sx * 0.74, -0.14, 2.58));
    }
    // Iron whiffletree singletree bar with hooked ends
    bedGrp.add(makeBox(1.16, 0.062, 0.068, darkOak, 0, 0.05, 1.18));
    bedGrp.add(rCyl(0.022, 0.022, 0.09, 8, ironMat, 0, 0.05, 1.16));
    for (const sx of [-0.58, 0.58]) {
      bedGrp.add(new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.035, 0.010, 6, 14)), ironMat));
      bedGrp.children[bedGrp.children.length - 1].position.set(sx, 0.05, 1.21);
    }

    // Cargo: grain sacks & gleaming milk churn
    const s1 = makeCompactSack(0.26, 0.64, burlMat, darkOak);
    s1.position.set(-0.34, 0.04, -0.34);
    const s2 = makeCompactSack(0.24, 0.60, burlMat, darkOak);
    s2.position.set(0.06, 0.04, -0.44);
    s2.rotation.z = 0.14;
    const churn = makeCompactMilkChurn(0.68, steelMat, brassMat);
    churn.position.set(0.42, 0.04, -0.26);
    bedGrp.add(s1, s2, churn);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 12. DONKEY CART — Compact terracotta-accented 10-spoked rustic peasant cart
  // =========================================================================
  function buildDonkeyCart() {
    const group = new THREE.Group();
    const sandMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#b99c72", { seed: 3211 }), roughness: 0.94 });
    const woodMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#9c7b56", { horizontal: true, boards: 4, seed: 3212 }), roughness: 0.88 });
    const terraPaint = new THREE.MeshStandardMaterial({ color: 0xb64a2d, roughness: 0.78 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x35393f, roughness: 0.48, metalness: 0.80 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9ad42, roughness: 0.28, metalness: 0.88 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xc2a06c, roughness: 0.92 });
    const wickerMat = new THREE.MeshStandardMaterial({ color: 0xc28e4c, roughness: 0.86 });

    group.add(H.createTerrainPad(1.62, 2.24, { topY: GROUND_Y, skirtY: -0.10, bevel: 0.28, roundness: 0.56, mat: sandMat, seed: 3213 }));

    // Stout shorter 10-spoked iron-banded wooden wheels (axle along X!)
    const wR = 0.54;
    const axY = GROUND_Y + wR;
    const axZ = -0.22;
    for (const sx of [-0.78, 0.78]) {
      const wh = buildSpokedWheel(wR, 0.034, 0.084, 10, woodMat, ironMat);
      wh.position.set(sx, axY, axZ);
      group.add(wh);
    }
    const axle = rCyl(0.042, 0.042, 1.56, 12, woodMat, 0, axY, axZ);
    axle.rotation.z = Math.PI * 0.5;
    group.add(axle);

    const body = new THREE.Group();
    body.position.set(0, axY + 0.09, axZ);
    body.rotation.x = 0.14;
    group.add(body);

    const bw = 1.18, bl = 1.44;
    body.add(makeBox(bw, 0.075, bl, woodMat, 0, 0, 0));
    // Terracotta painted perimeter chassis trim rails
    for (const sx of [-1, 1]) {
      body.add(rBox(0.075, 0.11, bl + 0.08, terraPaint, sx * (bw * 0.5 + 0.01), 0.01, 0));
      // Flared angled ladder-rail sides lashed at corners
      const side = new THREE.Group();
      side.position.set(sx * (bw * 0.5), 0.04, 0);
      side.rotation.z = -sx * 0.26;
      for (const ry of [0.22, 0.44]) {
        side.add(rBox(0.042, 0.068, bl + 0.04, ry > 0.35 ? terraPaint : woodMat, 0, ry, 0));
      }
      for (let i = 0; i < 6; i++) {
        side.add(rCyl(0.019, 0.022, 0.50, 7, woodMat, 0, 0.25, -bl * 0.45 + (i / 5) * bl * 0.90));
      }
      body.add(side);
      // Corner hemp lashings
      for (const sz of [-bl * 0.45, bl * 0.45]) {
        body.add(rSphere(0.044, 7, 6, ropeMat, sx * (bw * 0.5 + 0.11), 0.46, sz));
      }
    }
    body.add(makeBox(bw + 0.18, 0.38, 0.055, woodMat, 0, 0.22, -bl * 0.5));
    body.add(rBox(bw + 0.24, 0.075, 0.068, terraPaint, 0, 0.44, -bl * 0.5));
    body.add(makeBox(bw + 0.06, 0.24, 0.05, woodMat, 0, 0.15, bl * 0.5));

    // Twin low slender front draft shafts with notched brass harness hooks + resting peg leg
    for (const sx of [-0.42, 0.42]) {
      body.add(makeTube([
        new THREE.Vector3(sx, -0.01, bl * 0.46),
        new THREE.Vector3(sx * 0.88, -0.04, bl * 0.46 + 0.78),
        new THREE.Vector3(sx * 0.78, -0.10, bl * 0.46 + 1.44)
      ], 18, 0.028, 8, woodMat));
      for (const hz of [0.95, 1.32]) {
        body.add(rCyl(0.012, 0.012, 0.075, 6, brassMat, sx * 0.84, 0.01, bl * 0.46 + hz));
      }
    }
    // Resting belly prop leg seated cleanly to pad
    group.add(rCyl(0.026, 0.030, 0.48, 8, woodMat, 0, GROUND_Y + 0.24, 0.92));

    // Cargo: woven produce baskets of oranges, olives & twin-handled terracotta amphora jug
    const b1 = rCyl(0.28, 0.21, 0.30, 16, wickerMat, -0.28, 0.18, 0.22);
    const b2 = rCyl(0.25, 0.19, 0.28, 16, wickerMat, 0.28, 0.17, 0.18);
    body.add(b1, b2);
    const orGrp = new THREE.Group(); orGrp.position.set(-0.28, 0, 0.22); fillCrateSpheres(orGrp, 0.44, 0.38, 0.33, 4, 3, 0.048, [0xf48a16, 0xf8a024, 0xe67210], 0.38, 0.38, 1.0, 61); body.add(orGrp);
    const oGeo = raw(() => new THREE.SphereGeometry(0.026, 7, 6));
    const oMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.24, clearcoat: 0.7 });
    const olives = [];
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 * 2;
      const rad = (i / 20) * 0.19;
      olives.push({ x: 0.28 + Math.cos(a) * rad, y: 0.33 + (1 - rad / 0.21) * 0.05, z: 0.18 + Math.sin(a) * rad, sy: 1.35, color: i % 3 === 0 ? 0x2f3b1e : 0x5c7230 });
    }
    addInstanced(body, oGeo, oMat, olives);

    // Classic lathed twin-handled terracotta amphora jug
    const ampPts = [
      new THREE.Vector2(0.002, 0), new THREE.Vector2(0.10, 0),
      new THREE.Vector2(0.21, 0.22), new THREE.Vector2(0.22, 0.38),
      new THREE.Vector2(0.085, 0.56), new THREE.Vector2(0.082, 0.68),
      new THREE.Vector2(0.118, 0.72), new THREE.Vector2(0.095, 0.73)
    ];
    const amp = new THREE.Mesh(new THREE.LatheGeometry(ampPts, 24), terraPaint);
    amp.position.set(0.02, 0.04, -0.34);
    amp.rotation.set(-0.18, 0.2, 0.08);
    for (const sx of [-1, 1]) {
      amp.add(rTube([
        new THREE.Vector3(sx * 0.088, 0.66, 0),
        new THREE.Vector3(sx * 0.19, 0.58, 0),
        new THREE.Vector3(sx * 0.17, 0.40, 0)
      ], 12, 0.018, 6, terraPaint));
    }
    body.add(amp);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 13. WOODEN HANDCART — Artisan street vendor push-bar handcart
  // =========================================================================
  function buildWoodenHandcart() {
    const group = new THREE.Group();
    const cobMat = new THREE.MeshStandardMaterial({ map: makeCobbleTex(3221), roughness: 0.90 });
    const pineMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#c5945c", { horizontal: true, boards: 4, seed: 3222 }), roughness: 0.78 });
    const trimMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#7d512a", { seed: 3223 }), roughness: 0.82 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x30353b, roughness: 0.42, metalness: 0.86 });
    const burlMat = new THREE.MeshStandardMaterial({ map: makeBurlapTex("#e0cfa8", 3224), roughness: 0.92 });
    const terraMat = new THREE.MeshStandardMaterial({ color: 0xc25f36, roughness: 0.80 });

    group.add(H.createTerrainPad(1.48, 1.92, { topY: GROUND_Y, skirtY: -0.10, bevel: 0.26, roundness: 0.56, mat: cobMat, seed: 3225 }));

    // Paired medium 10-spoked iron-trimmed side wheels (axle strictly along X!)
    const wR = 0.44;
    const axY = GROUND_Y + wR;
    const axZ = 0.28;
    for (const sx of [-0.62, 0.62]) {
      const wh = buildSpokedWheel(wR, 0.028, 0.068, 10, trimMat, ironMat);
      wh.position.set(sx, axY, axZ);
      group.add(wh);
    }
    const axle = rCyl(0.032, 0.032, 1.28, 10, ironMat, 0, axY, axZ);
    axle.rotation.z = Math.PI * 0.5;
    group.add(axle);

    // Twin rear braced wooden resting legs grounded squarely on cobble pad
    const trayY = axY + 0.14;
    for (const sx of [-0.42, 0.42]) {
      group.add(makeBox(0.062, trayY - GROUND_Y, 0.062, trimMat, sx, GROUND_Y + (trayY - GROUND_Y) * 0.5, -0.58));
      const brace = rBox(0.044, 0.48, 0.044, trimMat, sx, GROUND_Y + 0.34, -0.34);
      brace.rotation.x = 0.78;
      group.add(brace);
    }
    group.add(rBox(0.86, 0.052, 0.052, trimMat, 0, GROUND_Y + 0.18, -0.58));

    // Open flanged paneled pine tray box
    const tw = 1.04, td = 1.38, th = 0.38;
    group.add(makeBox(tw, 0.065, td, trimMat, 0, trayY, 0));
    for (const sx of [-1, 1]) {
      const side = makeBox(0.052, th, td, pineMat, sx * (tw * 0.5 + 0.03), trayY + th * 0.5, 0);
      side.rotation.z = -sx * 0.18;
      group.add(side);
      const lip = rBox(0.075, 0.042, td + 0.04, trimMat, sx * (tw * 0.5 + 0.068), trayY + th, 0);
      group.add(lip);
    }
    for (const sz of [-1, 1]) {
      const end = makeBox(tw + 0.12, th, 0.052, pineMat, 0, trayY + th * 0.5, sz * (td * 0.5 + 0.02));
      end.rotation.x = sz * 0.12;
      group.add(end);
    }
    // Iron corner angle brackets
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        group.add(rBox(0.075, th * 0.85, 0.075, ironMat, sx * (tw * 0.5 + 0.045), trayY + th * 0.5, sz * (td * 0.5 + 0.02)));
      }
    }

    // Twin sculpted curved turned rear push handles linked by smooth crossgrip rung (-Z)
    for (const sx of [-0.46, 0.46]) {
      group.add(makeTube([
        new THREE.Vector3(sx, trayY + 0.04, 0.56),
        new THREE.Vector3(sx, trayY + 0.06, -0.68),
        new THREE.Vector3(sx, trayY + 0.24, -1.04),
        new THREE.Vector3(sx, trayY + 0.34, -1.36)
      ], 26, 0.030, 10, trimMat));
      group.add(rSphere(0.036, 10, 8, trimMat, sx, trayY + 0.34, -1.36));
    }
    const crossGrip = rCyl(0.028, 0.028, 0.94, 14, pineMat, 0, trayY + 0.34, -1.30);
    crossGrip.rotation.z = Math.PI * 0.5;
    group.add(crossGrip);

    // Overflowing cargo: crimson apples, flour sacks & bright potted blooms
    fillCrateSpheres(group, 0.90, 0.52, trayY + 0.34, 6, 4, 0.055, [0xd1201a, 0xdf3624, 0xb81816], 0.24, 0.70, 0.92, 71);
    const fs1 = makeCompactSack(0.21, 0.54, burlMat, trimMat);
    fs1.position.set(-0.24, trayY + 0.04, -0.36);
    fs1.rotation.z = 0.08;
    const fs2 = makeCompactSack(0.19, 0.48, burlMat, trimMat);
    fs2.position.set(0.18, trayY + 0.04, -0.40);
    fs2.rotation.z = -0.14;
    group.add(fs1, fs2);
    for (const [px, pz, col] of [[-0.26, 0.44, 0xea5882], [0.02, 0.48, 0xf6c622], [0.28, 0.42, 0x865cc0]]) {
      group.add(rCyl(0.11, 0.08, 0.18, 12, terraMat, px, trayY + 0.36, pz));
      group.add(rSphere(0.11, 9, 7, new THREE.MeshStandardMaterial({ color: 0x3b842e, roughness: 0.7 }), px, trayY + 0.47, pz));
      for (let b = 0; b < 5; b++) {
        const a = (b / 5) * Math.PI * 2;
        group.add(rSphere(0.045, 7, 6, new THREE.MeshStandardMaterial({ color: col, roughness: 0.44 }), px + Math.cos(a) * 0.068, trayY + 0.55, pz + Math.sin(a) * 0.068));
      }
    }

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 14. DELIVERY WAGON — Four-wheeled deep-navy canvas-hooded farm freight wagon
  // =========================================================================
  function buildDeliveryWagon() {
    const group = new THREE.Group();
    const idleParts = [];
    const dirtMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#857054", { seed: 3231 }), roughness: 0.94 });
    const navyMat = makePaintMat(0x1f3654, 0.36, 0.52, 0.10);
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd9aa3c, roughness: 0.30, metalness: 0.84 });
    const oakMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#8f5f36", { seed: 3232 }), roughness: 0.82 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.42, metalness: 0.86 });
    const canvasMat = new THREE.MeshStandardMaterial({ color: 0xf4ebd6, roughness: 0.88, side: THREE.DoubleSide });
    const glowMat = new THREE.MeshStandardMaterial({ color: 0xfff0b4, emissive: 0xffc646, emissiveIntensity: 1.5, roughness: 0.16 });

    group.add(H.createTerrainPad(1.98, 2.86, { topY: GROUND_Y, skirtY: -0.10, bevel: 0.32, roundness: 0.48, mat: dirtMat, seed: 3233 }));

    // Larger rear 12-spoked & smaller front 10-spoked iron-rimmed wheels (all axles along X!)
    const rRear = 0.62, rFront = 0.48;
    for (const sx of [-0.90, 0.90]) {
      const rw = buildSpokedWheel(rRear, 0.036, 0.088, 12, oakMat, ironMat);
      rw.position.set(sx, GROUND_Y + rRear, -0.96);
      group.add(rw);
      const fw = buildSpokedWheel(rFront, 0.032, 0.082, 10, oakMat, ironMat);
      fw.position.set(sx, GROUND_Y + rFront, 0.96);
      group.add(fw);
    }
    const rearAx = rCyl(0.048, 0.048, 1.82, 12, ironMat, 0, GROUND_Y + rRear, -0.96);
    rearAx.rotation.z = Math.PI * 0.5;
    const frontAx = rCyl(0.044, 0.044, 1.80, 12, ironMat, 0, GROUND_Y + rFront, 0.96);
    frontAx.rotation.z = Math.PI * 0.5;
    group.add(rearAx, frontAx);
    // Axle bolsters & fifth-wheel steering block
    group.add(rBox(1.52, 0.12, 0.14, oakMat, 0, GROUND_Y + rRear + 0.08, -0.96));
    group.add(rBox(1.48, 0.24, 0.14, oakMat, 0, GROUND_Y + rFront + 0.14, 0.96));
    group.add(rCyl(0.32, 0.32, 0.05, 18, ironMat, 0, GROUND_Y + rFront + 0.27, 0.96));
    // Hinged front steering hitch tongue
    const tongue = rCyl(0.032, 0.042, 1.72, 10, oakMat, 0, GROUND_Y + 0.40, 1.86);
    tongue.rotation.x = Math.PI * 0.5 + 0.14;
    group.add(tongue);
    group.add(rBox(0.96, 0.055, 0.068, oakMat, 0, GROUND_Y + 0.50, 1.24));

    // Painted deep-navy beveled paneled timber body with gold pinstripe trim
    const bedY = GROUND_Y + rRear + 0.18;
    const bw = 1.56, bl = 2.84, bh = 0.68;
    group.add(makeBox(bw, 0.09, bl, oakMat, 0, bedY, -0.06));
    for (const sx of [-1, 1]) {
      group.add(makeBox(0.075, bh, bl, navyMat, sx * (bw * 0.5), bedY + bh * 0.5, -0.06));
      group.add(rBox(0.092, 0.036, bl + 0.02, goldMat, sx * (bw * 0.5), bedY + bh - 0.10, -0.06));
      group.add(rBox(0.092, 0.036, bl + 0.02, goldMat, sx * (bw * 0.5), bedY + 0.14, -0.06));
      for (let i = 0; i < 6; i++) {
        group.add(rBox(0.09, bh, 0.052, navyMat, sx * (bw * 0.5), bedY + bh * 0.5, -0.06 - bl * 0.46 + (i / 5) * bl * 0.92));
      }
    }
    group.add(makeBox(bw + 0.06, 0.38, 0.065, navyMat, 0, bedY + 0.22, -0.06 - bl * 0.5));
    // Front angled dashboard & elevated wooden buckboard driver bench
    const dash = makeBox(bw, 0.52, 0.06, navyMat, 0, bedY + 0.28, 1.38);
    dash.rotation.x = 0.24;
    group.add(dash);
    group.add(makeBox(bw - 0.06, 0.09, 0.42, oakMat, 0, bedY + 0.68, 0.96));
    group.add(makeBox(bw - 0.06, 0.28, 0.065, oakMat, 0, bedY + 0.86, 0.78));
    // Twin brass carriage side lamps flanking buckboard
    for (const sx of [-1, 1]) {
      group.add(rCyl(0.012, 0.012, 0.18, 6, goldMat, sx * (bw * 0.5 + 0.10), bedY + 0.82, 1.08));
      const lamp = makeHangingLantern(goldMat, glowMat);
      lamp.position.set(sx * (bw * 0.5 + 0.14), bedY + 1.06, 1.08);
      lamp.scale.setScalar(0.84);
      group.add(lamp);
      idleParts.push({ mesh: lamp, axis: "z", base: 0, freq: 1.5, amp: 0.04, phase: sx });
    }

    // Sculpted ribbed cream canvas barrel-arch cover hoop canopy open at front & rear
    const hoodL = 2.26, hoodZ = -0.36, hoodR = bw * 0.51;
    const segU = 30, segV = 24;
    const pos = new Float32Array((segU + 1) * (segV + 1) * 3);
    const uv = new Float32Array((segU + 1) * (segV + 1) * 2);
    const idx = new Uint32Array(segU * segV * 6);
    const ribsCount = 5;
    let vi = 0, ui = 0;
    for (let v = 0; v <= segV; v++) {
      const vt = v / segV;
      const z = hoodZ - hoodL * 0.5 + vt * hoodL;
      // Scalloped sag between the 5 arched wooden cover bows
      const ribWave = Math.abs(Math.sin(vt * (ribsCount - 1) * Math.PI));
      const flare = (1 - Math.sin(vt * Math.PI)) * 0.055;
      const rMod = 1 - ribWave * 0.045 + flare;
      for (let u = 0; u <= segU; u++) {
        const ut = u / segU;
        const a = ut * Math.PI;
        const x = Math.cos(a) * hoodR * rMod;
        const y = bedY + bh + Math.sin(a) * (hoodR * 1.18) * rMod;
        pos[vi++] = x; pos[vi++] = y; pos[vi++] = z;
        uv[ui++] = ut; uv[ui++] = vt;
      }
    }
    let ii = 0;
    const st = segU + 1;
    for (let v = 0; v < segV; v++) {
      for (let u = 0; u < segU; u++) {
        const a = v * st + u, b = a + 1, c = a + st, d = c + 1;
        idx[ii++] = a; idx[ii++] = c; idx[ii++] = b;
        idx[ii++] = b; idx[ii++] = c; idx[ii++] = d;
      }
    }
    const cGeo = new THREE.BufferGeometry();
    cGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    cGeo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    setIdx(cGeo, idx);
    cGeo.computeVertexNormals();
    group.add(new THREE.Mesh(cGeo, canvasMat));

    // Visible interior curved oak support hoops
    for (let i = 0; i < ribsCount; i++) {
      const z = hoodZ - hoodL * 0.5 + (i / (ribsCount - 1)) * hoodL;
      const bow = new THREE.Mesh(raw(() => new THREE.TorusGeometry(hoodR * 0.97, 0.024, 6, 26, Math.PI)), oakMat);
      bow.scale.set(1, 1.18, 1);
      bow.position.set(0, bedY + bh, z);
      group.add(bow);
    }

    // Cargo crates & burlap sack tucked visibly inside open canopy
    const crateWood = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#c89860", { seed: 3234 }), roughness: 0.82 });
    const burlMat = new THREE.MeshStandardMaterial({ map: makeBurlapTex("#caa56f", 3235), roughness: 0.94 });
    const cr1 = buildMiniCrate(0.60, 0.42, 0.52, crateWood, oakMat);
    cr1.position.set(-0.34, bedY + 0.04, -0.92);
    const cr2 = buildMiniCrate(0.56, 0.38, 0.48, crateWood, oakMat);
    cr2.position.set(0.32, bedY + 0.04, -0.98);
    const cr3 = buildMiniCrate(0.54, 0.34, 0.46, crateWood, oakMat);
    cr3.position.set(-0.18, bedY + 0.46, -0.96);
    cr3.rotation.y = 0.22;
    const sk = makeCompactSack(0.26, 0.62, burlMat, oakMat);
    sk.position.set(0.28, bedY + 0.04, -0.22);
    group.add(cr1, cr2, cr3, sk);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 15. SHIPPING CRATES — 4 diagonal-X-braced export freight crates on pallets
  // =========================================================================
  function makeExportCrate(w, h, d, panelMat, battenMat, strapMat, stencilTex) {
    const grp = new THREE.Group();
    const bt = 0.055;
    const bd = 0.036;
    // Recessed horizontal board panel core
    grp.add(makeBox(w - bd * 1.4, h - bd * 1.4, d - bd * 1.4, panelMat, 0, h * 0.5, 0));

    // Proud outer beveled corner frame battens & diagonal X-braces on all 4 faces
    for (const sz of [-1, 1]) {
      const fz = sz * (d * 0.5 - bd * 0.5);
      grp.add(rBox(w, bt, bd, battenMat, 0, bt * 0.5, fz));
      grp.add(rBox(w, bt, bd, battenMat, 0, h - bt * 0.5, fz));
      for (const sx of [-1, 1]) grp.add(rBox(bt, h, bd, battenMat, sx * (w * 0.5 - bt * 0.5), h * 0.5, fz));
      const diagLen = Math.hypot(w - bt * 1.6, h - bt * 1.6);
      const ang = Math.atan2(h - bt * 1.6, w - bt * 1.6);
      for (const s of [-1, 1]) {
        const dg = bevBox(diagLen, bt * 0.78, bd * 0.76, 0.006, battenMat, 0, h * 0.5, fz);
        dg.rotation.z = s * ang;
        grp.add(dg);
      }
      if (sz === 1 && stencilTex) {
        grp.add(rBox(w * 0.56, h * 0.24, 0.01, new THREE.MeshStandardMaterial({ map: stencilTex, roughness: 0.76 }), 0, h * 0.5, d * 0.5 + 0.004));
      }
    }
    for (const sx of [-1, 1]) {
      const fx = sx * (w * 0.5 - bd * 0.5);
      grp.add(bevBox(bd, bt, d, 0.006, battenMat, fx, bt * 0.5, 0));
      grp.add(bevBox(bd, bt, d, 0.006, battenMat, fx, h - bt * 0.5, 0));
      const diagLen = Math.hypot(d - bt * 1.6, h - bt * 1.6);
      const ang = Math.atan2(h - bt * 1.6, d - bt * 1.6);
      for (const s of [-1, 1]) {
        const dg = bevBox(bd * 0.76, bt * 0.78, diagLen, 0.006, battenMat, fx, h * 0.5, 0);
        dg.rotation.x = s * ang;
        grp.add(dg);
      }
    }
    // Top perimeter battens & dark steel corner strapping bands
    for (const sz of [-1, 1]) grp.add(bevBox(w, bd * 0.7, bt, 0.005, battenMat, 0, h - bd * 0.25, sz * (d * 0.5 - bt * 0.5)));
    for (const sx of [-1, 1]) grp.add(bevBox(bt, bd * 0.7, d, 0.005, battenMat, sx * (w * 0.5 - bt * 0.5), h - bd * 0.25, 0));
    for (const sx of [-1, 1]) {
      for (const sy of [0.10, h - 0.10]) {
        grp.add(bevBox(0.11, 0.036, d + 0.016, 0.004, strapMat, sx * (w * 0.5 - 0.045), sy, 0));
      }
    }
    return grp;
  }

  function buildShippingCrates() {
    const group = new THREE.Group();
    const concMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#8a867e", { seed: 3241 }), roughness: 0.92 });
    const panelA = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#c79d66", { horizontal: true, boards: 6, seed: 3242 }), roughness: 0.84 });
    const panelB = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#b68b54", { horizontal: true, boards: 6, seed: 3243 }), roughness: 0.86 });
    const battenMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#a47944", { seed: 3244 }), roughness: 0.82 });
    const palMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#866848", { seed: 3245 }), roughness: 0.90 });
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x2d3238, roughness: 0.36, metalness: 0.88 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xc5a26d, roughness: 0.90 });

    const stFragile = makeSignTex("↑ FRAGILE ↑", "THIS SIDE UP", "#d8b47c", "#98241e", "#98241e", "#362412", 288, 128);
    const stFresh = makeSignTex("FARM FRESH", "EXPORT GRADE A", "#cfb07a", "#265a30", "#1f4c28", "#362412", 288, 128);

    group.add(H.createTerrainPad(1.96, 1.62, { topY: GROUND_Y, skirtY: -0.10, bevel: 0.26, roundness: 0.44, segsX: 76, segsZ: 64, mat: concMat, seed: 3246 }));

    // Dual slatted forklift pallets side-by-side
    const palH = 0.14;
    for (const px of [-0.72, 0.72]) {
      for (const sz of [-0.54, 0, 0.54]) group.add(makeBox(1.32, 0.10, 0.09, palMat, px, GROUND_Y + 0.06, sz));
      for (let i = 0; i < 6; i++) group.add(bevBox(0.18, 0.028, 1.24, 0.004, palMat, px - 0.55 + i * 0.22, GROUND_Y + palH - 0.014, 0));
    }
    const y0 = GROUND_Y + palH;

    // 4 heavy closed-panel diagonal-X-braced export crates of varying heights
    const c1 = makeExportCrate(1.12, 1.12, 1.02, panelA, battenMat, strapMat, stFresh);
    c1.position.set(-0.66, y0, -0.06);
    c1.rotation.y = 0.06;
    const c2 = makeExportCrate(1.16, 0.78, 0.98, panelB, battenMat, strapMat, stFragile);
    c2.position.set(0.62, y0, 0.06);
    c2.rotation.y = -0.09;
    const c3 = makeExportCrate(0.84, 0.72, 0.78, panelA, battenMat, strapMat, stFragile);
    c3.position.set(0.56, y0 + 0.78, -0.02);
    c3.rotation.y = 0.18;
    const c4 = makeExportCrate(0.66, 0.54, 0.62, panelB, battenMat, strapMat, stFresh);
    c4.position.set(-0.22, GROUND_Y, 0.96);
    c4.rotation.y = -0.22;
    group.add(c1, c2, c3, c4);

    // Coiled hemp rope resting atop tall left crate
    const coilPts = [];
    for (let i = 0; i <= 72; i++) {
      const t = i / 72;
      const a = t * Math.PI * 2 * 4.5;
      const r = 0.12 + (t % 0.5) * 0.28;
      const y = y0 + 1.14 + Math.floor(t * 2) * 0.04;
      coilPts.push(new THREE.Vector3(-0.68 + Math.cos(a) * r, y, -0.06 + Math.sin(a) * r));
    }
    group.add(makeTube(coilPts, 64, 0.022, 8, ropeMat));

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 16. MARKET SCALES — Antique emerald cast-iron & brass twin-pan balance scale
  // =========================================================================
  function buildMarketScales() {
    const group = new THREE.Group();
    const idleParts = [];
    const woodPad = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#9e764e", { horizontal: true, boards: 7, seed: 3251 }), roughness: 0.84 });
    const blockMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#d9b47e", { seed: 3252, boards: 8 }), roughness: 0.66 });
    const emeraldIron = makePaintMat(0x1f5c43, 0.30, 0.74, 0.42);
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xe2b644, roughness: 0.18, metalness: 0.94 });
    const chainMat = new THREE.MeshStandardMaterial({ color: 0xd9a838, roughness: 0.24, metalness: 0.92 });
    const darkNeedle = new THREE.MeshStandardMaterial({ color: 0x202428, roughness: 0.35, metalness: 0.85 });
    const glassMat = makeGlassMat(0xdff2fa, 0.32);

    const dialTex = H.makeCanvasTex(256, 256, (ctx, w, h) => {
      const cx = w * 0.5, cy = h * 0.5;
      ctx.fillStyle = "#faf1d8";
      ctx.beginPath(); ctx.arc(cx, cy, 124, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#8a6418";
      ctx.lineWidth = 8;
      ctx.stroke();
      for (let i = 0; i < 40; i++) {
        const a = -Math.PI * 0.5 + (i / 40) * Math.PI * 2;
        const maj = i % 5 === 0;
        ctx.strokeStyle = "#2b2010";
        ctx.lineWidth = maj ? 3.5 : 1.5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (maj ? 88 : 100), cy + Math.sin(a) * (maj ? 88 : 100));
        ctx.lineTo(cx + Math.cos(a) * 112, cy + Math.sin(a) * 112);
        ctx.stroke();
        if (maj) {
          ctx.fillStyle = "#1f4d38";
          ctx.font = "bold 20px Georgia, serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(String(i / 5), cx + Math.cos(a) * 68, cy + Math.sin(a) * 68);
        }
      }
      ctx.fillStyle = "#8a6418";
      ctx.font = "bold 14px sans-serif";
      ctx.fillText("LBS · EXACT", cx, cy + 32);
    });
    const dialMat = new THREE.MeshStandardMaterial({ map: dialTex, roughness: 0.45 });

    group.add(H.createTerrainPad(1.24, 1.10, { topY: GROUND_Y, skirtY: -0.09, bevel: 0.24, roundness: 0.82, mat: woodPad, seed: 3253 }));

    // Thick butcher-block plinth
    const plH = 0.20;
    group.add(makeBox(1.56, plH, 0.94, blockMat, 0, GROUND_Y + plH * 0.5, 0));
    const topY = GROUND_Y + plH;

    // Ornate emerald cast-iron sculpted pedestal base with 4 brass claw feet
    const basePts = [
      new THREE.Vector2(0.002, 0.04),
      new THREE.Vector2(0.36, 0.04),
      new THREE.Vector2(0.34, 0.14),
      new THREE.Vector2(0.24, 0.22),
      new THREE.Vector2(0.15, 0.38),
      new THREE.Vector2(0.125, 0.66),
      new THREE.Vector2(0.165, 0.76),
      new THREE.Vector2(0.105, 0.92),
      new THREE.Vector2(0.095, 1.12),
      new THREE.Vector2(0.13, 1.18),
      new THREE.Vector2(0.002, 1.24)
    ];
    const ped = new THREE.Mesh(HP.createSmoothLathe(basePts, 40, 3), emeraldIron);
    ped.position.y = topY;
    ped.scale.set(1.18, 1, 0.86);
    group.add(ped);
    for (const a of [0.55, Math.PI - 0.55, Math.PI + 0.55, -0.55]) {
      group.add(rSphere(0.056, 14, 10, brassMat, Math.cos(a) * 0.39, topY + 0.048, Math.sin(a) * 0.29));
    }
    for (const [ry, rr] of [[0.14, 0.35], [0.76, 0.17], [1.14, 0.11]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.012, 8, 34), brassMat);
      ring.rotation.x = Math.PI * 0.5;
      ring.scale.set(1.18, 0.86, 1);
      ring.position.y = topY + ry;
      group.add(ring);
    }

    // Calibrated round printed brass dial housing face
    const dialY = topY + 0.88;
    const bezel = makeCyl(0.22, 0.22, 0.14, 30, brassMat, 0, dialY, 0.10);
    bezel.rotation.x = Math.PI * 0.5;
    group.add(bezel);
    const face = rCyl(0.192, 0.192, 0.016, 26, dialMat, 0, dialY, 0.168);
    face.rotation.x = Math.PI * 0.5;
    group.add(face);
    const cover = rCyl(0.196, 0.196, 0.008, 24, glassMat, 0, dialY, 0.180);
    cover.rotation.x = Math.PI * 0.5;
    group.add(cover);

    const needlePiv = new THREE.Group();
    needlePiv.position.set(0, dialY, 0.176);
    needlePiv.add(rCyl(0.003, 0.013, 0.155, 6, darkNeedle, 0, 0.068, 0));
    needlePiv.add(rSphere(0.018, 8, 6, brassMat));
    group.add(needlePiv);
    idleParts.push({ mesh: needlePiv, axis: "z", base: 0.04, freq: 1.6, amp: 0.16, phase: 0 });

    // Ornate balanced double-scroll crossbar beam
    const beamY = topY + 1.24;
    const beamPiv = new THREE.Group();
    beamPiv.position.set(0, beamY, 0);
    group.add(beamPiv);
    const bCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.62, -0.02, 0),
      new THREE.Vector3(-0.38, 0.075, 0),
      new THREE.Vector3(-0.14, 0.01, 0),
      new THREE.Vector3(0, 0.06, 0),
      new THREE.Vector3(0.14, 0.01, 0),
      new THREE.Vector3(0.38, 0.075, 0),
      new THREE.Vector3(0.62, -0.02, 0)
    ]);
    beamPiv.add(makeTube(bCurve, 44, 0.025, 14, brassMat));
    beamPiv.add(makeTube([
      new THREE.Vector3(-0.56, -0.04, 0),
      new THREE.Vector3(-0.30, -0.085, 0),
      new THREE.Vector3(0, -0.03, 0),
      new THREE.Vector3(0.30, -0.085, 0),
      new THREE.Vector3(0.56, -0.04, 0)
    ], 32, 0.013, 10, emeraldIron));
    // Ornate central finial spire atop fulcrum
    const finial = makeCyl(0.006, 0.032, 0.18, 16, brassMat, 0, 0.14, 0);
    beamPiv.add(finial);
    beamPiv.add(rSphere(0.034, 14, 10, brassMat, 0, 0.23, 0));

    // Twin shiny dished brass weighing pans suspended by triple delicate gold chains
    const panPts = [
      new THREE.Vector2(0.002, 0),
      new THREE.Vector2(0.18, 0.008),
      new THREE.Vector2(0.275, 0.048),
      new THREE.Vector2(0.305, 0.088),
      new THREE.Vector2(0.318, 0.094)
    ];
    const panMat = brassMat.clone();
    panMat.side = THREE.DoubleSide;
    const panGeo = sharedGeo(HP.createSmoothLathe(panPts, 36, 2));

    function makeSuspendedPan(sideX) {
      const piv = new THREE.Group();
      piv.position.set(sideX, -0.035, 0);
      piv.add(new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.028, 0.008, 8, 16)), brassMat));
      const dropY = -0.68;
      const pan = new THREE.Mesh(panGeo, panMat);
      pan.position.y = dropY;
      piv.add(pan);
      for (let c = 0; c < 3; c++) {
        const a = (c / 3) * Math.PI * 2 + 0.3;
        const px = Math.cos(a) * 0.292;
        const pz = Math.sin(a) * 0.292;
        // Chain represented by crisp slender gold wire & tiny bead links
        piv.add(rTube([new THREE.Vector3(0, -0.02, 0), new THREE.Vector3(px, dropY + 0.088, pz)], 6, 0.0055, 6, chainMat));
        const linkGeo = raw(() => new THREE.TorusGeometry(0.011, 0.0032, 5, 8));
        const links = [];
        for (let l = 1; l <= 12; l++) {
          const t = l / 13;
          links.push({ x: px * t, y: THREE.MathUtils.lerp(-0.02, dropY + 0.088, t), z: pz * t, ry: a + (l % 2) * Math.PI * 0.5 });
        }
        addInstanced(piv, linkGeo, chainMat, links);
      }
      return { piv, dropY };
    }

    const leftPan = makeSuspendedPan(-0.62);
    const rightPan = makeSuspendedPan(0.62);
    beamPiv.add(leftPan.piv, rightPan.piv);

    // Left pan: 3 glossy rosy apples + stems
    const appMat = new THREE.MeshPhysicalMaterial({ color: 0xd6241d, roughness: 0.20, clearcoat: 0.80 });
    const appStem = new THREE.MeshStandardMaterial({ color: 0x4b2f16, roughness: 0.88 });
    for (const [ax, ay, az, ar] of [[-0.095, 0.092, 0.045, 0.088], [0.092, 0.092, 0.042, 0.086], [0.0, 0.098, -0.095, 0.090]]) {
      const ap = new THREE.Mesh(new THREE.SphereGeometry(ar, 18, 14), appMat);
      ap.position.set(ax, leftPan.dropY + ay, az);
      ap.scale.set(1.04, 0.92, 1.02);
      leftPan.piv.add(ap);
      leftPan.piv.add(rCyl(0.007, 0.008, 0.045, 6, appStem, ax, leftPan.dropY + ay + ar * 0.92, az));
    }

    // Right pan: stepped cylindrical brass calibration weights
    for (const [wx, wz, wr, wh] of [[-0.08, -0.02, 0.072, 0.145], [0.085, 0.03, 0.056, 0.115], [0.01, 0.115, 0.042, 0.088], [0.06, -0.105, 0.032, 0.068]]) {
      rightPan.piv.add(makeCyl(wr * 0.92, wr, wh, 18, brassMat, wx, rightPan.dropY + 0.018 + wh * 0.5, wz));
      rightPan.piv.add(rSphere(wr * 0.42, 10, 8, brassMat, wx, rightPan.dropY + 0.024 + wh + wr * 0.34, wz));
    }

    idleParts.push({ mesh: beamPiv, axis: "z", base: 0.015, freq: 1.6, amp: 0.045, phase: 0 });
    idleParts.push({ mesh: leftPan.piv, axis: "z", base: -0.015, freq: 1.6, amp: -0.045, phase: 0 });
    idleParts.push({ mesh: rightPan.piv, axis: "z", base: -0.015, freq: 1.6, amp: -0.045, phase: 0 });

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 17. CASH REGISTER — Ornate polished brass & walnut register, open drawer
  // =========================================================================
  function buildCashRegister() {
    const group = new THREE.Group();
    const counterMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#a4794e", { horizontal: true, boards: 7, seed: 3261 }), roughness: 0.80 });
    const walnutMat = new THREE.MeshPhysicalMaterial({ map: H.makePlankTexture("#4e2a15", { horizontal: true, boards: 4, seed: 3262 }), roughness: 0.34, clearcoat: 0.62 });
    const brassMat = new THREE.MeshPhysicalMaterial({ color: 0xe4b846, roughness: 0.18, metalness: 0.94, clearcoat: 0.42 });
    const brassDeep = new THREE.MeshStandardMaterial({ color: 0xb98b28, roughness: 0.30, metalness: 0.88 });
    const glassMat = makeGlassMat(0xdbf0f8, 0.36);
    const keyCream = new THREE.MeshStandardMaterial({ color: 0xfbf5e6, roughness: 0.42 });
    const billGreen = new THREE.MeshStandardMaterial({ color: 0x5c8b52, roughness: 0.78 });
    const coinGold = new THREE.MeshStandardMaterial({ color: 0xebc248, roughness: 0.22, metalness: 0.92 });
    const coinSilv = new THREE.MeshStandardMaterial({ color: 0xd4dce4, roughness: 0.22, metalness: 0.92 });
    const paperMat = new THREE.MeshStandardMaterial({ color: 0xfbf6ea, roughness: 0.88 });

    const flagTex = makeSignTex("$12.50", "AMOUNT PURCHASED", "#1b1d20", "#e4b846", "#fffaf0", "#f4d060", 384, 128);
    const marqTex = makeSignTex("NATIONAL", "COUNTRY REGISTER", "#b88824", "#4b3208", "#fff6d6", "#2c1b04", 384, 96);
    const embossTex = H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#dfb240";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(92,58,12,0.45)";
      ctx.lineWidth = 4;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      for (let y = 38; y < h - 24; y += 36) {
        for (let x = 38; x < w - 24; x += 36) {
          ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.stroke();
        }
      }
    });
    const embossMat = new THREE.MeshStandardMaterial({ map: embossTex, roughness: 0.26, metalness: 0.90 });

    group.add(H.createTerrainPad(1.26, 1.24, { topY: GROUND_Y, skirtY: -0.09, bevel: 0.24, roundness: 0.76, segsX: 88, segsZ: 88, mat: counterMat, seed: 3263 }));

    // Heavy beveled mahogany/walnut base plinth
    const bw = 1.28, bh = 0.28, bd = 1.04;
    group.add(makeBox(bw, bh, bd, walnutMat, 0, GROUND_Y + bh * 0.5, -0.08));
    group.add(makeBox(bw + 0.08, 0.048, bd + 0.08, walnutMat, 0, GROUND_Y + 0.024, -0.08));
    group.add(makeBox(bw + 0.06, 0.036, bd + 0.06, brassDeep, 0, GROUND_Y + bh, -0.08));

    // Popped-slightly-open brass-handled cash drawer with divided bill & coin tray slots
    const drw = new THREE.Group();
    drw.position.set(0, GROUND_Y + 0.14, 0.44);
    group.add(drw);
    drw.add(makeBox(1.12, 0.20, 0.56, walnutMat, 0, -0.01, 0));
    drw.add(rBox(1.04, 0.14, 0.48, new THREE.MeshStandardMaterial({ color: 0x351c0e, roughness: 0.85 }), 0, 0.03, 0));
    // Front decorative brass pull plates & curved handle
    drw.add(bevBox(1.16, 0.22, 0.045, 0.008, walnutMat, 0, 0, 0.28));
    drw.add(makeBox(0.38, 0.095, 0.018, brassMat, 0, 0, 0.308));
    drw.add(rTube([
      new THREE.Vector3(-0.12, 0, 0.31),
      new THREE.Vector3(-0.10, -0.01, 0.39),
      new THREE.Vector3(0.10, -0.01, 0.39),
      new THREE.Vector3(0.12, 0, 0.31)
    ], 32, 0.016, 16, brassMat));
    // Tray dividers, folded green banknotes & gleaming coin stacks
    for (const dx of [-0.26, 0, 0.26]) drw.add(rBox(0.024, 0.09, 0.44, walnutMat, dx, 0.065, 0.02));
    for (const bx of [-0.39, -0.13]) {
      for (let s = 0; s < 4; s++) drw.add(rBox(0.20, 0.014, 0.34, billGreen, bx, 0.045 + s * 0.016, 0.02));
      const clipBar = rCyl(0.008, 0.008, 0.20, 12, brassMat, bx, 0.112, 0.02);
      clipBar.rotation.z = Math.PI * 0.5;
      drw.add(clipBar);
    }
    for (const [cx, cm] of [[0.13, coinGold], [0.39, coinSilv]]) {
      for (const cz of [-0.08, 0.10]) {
        drw.add(rCyl(0.062, 0.062, 0.048, 14, cm, cx, 0.065, cz));
      }
    }

    // Stepped sloped ornate brass chassis body
    const baseY = GROUND_Y + bh + 0.018;
    const bodyShape = new THREE.Shape();
    bodyShape.moveTo(-0.46, 0);
    bodyShape.lineTo(0.46, 0);
    bodyShape.lineTo(0.46, 0.18);
    bodyShape.lineTo(0.08, 0.64);
    bodyShape.lineTo(0.06, 0.88);
    bodyShape.lineTo(-0.46, 0.88);
    bodyShape.closePath();
    const bGeo = new THREE.ExtrudeGeometry(bodyShape, { depth: 1.02, bevelEnabled: true, bevelThickness: 0.032, bevelSize: 0.026, bevelSegments: 3 });
    bGeo.rotateY(-Math.PI * 0.5);
    bGeo.translate(0.51, baseY, -0.08);
    group.add(new THREE.Mesh(bGeo, embossMat));

    // Brass shelf strip below keys + ornate side scroll trims
    group.add(makeBox(1.12, 0.052, 0.14, brassMat, 0, baseY + 0.16, 0.42));
    // Left brass receipt roller hood & protruding white paper strip
    const hood = makeCyl(0.18, 0.18, 0.22, 24, brassMat, -0.58, baseY + 0.36, -0.10);
    hood.rotation.z = Math.PI * 0.5;
    group.add(hood);
    const slip = rBox(0.14, 0.22, 0.012, paperMat, -0.58, baseY + 0.58, -0.04);
    slip.rotation.x = 0.28;
    group.add(slip);

    // 4 tiered rows of tiny round cream-topped numbered keys (HP.raw InstancedMesh)
    const stemGeo = raw(() => new THREE.CylinderGeometry(0.014, 0.014, 0.10, 8));
    const capGeo = raw(() => new THREE.CylinderGeometry(0.040, 0.044, 0.024, 14));
    const faceGeo = raw(() => new THREE.CylinderGeometry(0.032, 0.032, 0.028, 12));
    const stems = [], caps = [], faces = [];
    const cols = 8, rows = 4;
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1);
      const ky = baseY + 0.28 + t * 0.34;
      const kz = 0.31 - t * 0.30;
      for (let c = 0; c < cols; c++) {
        const kx = -0.39 + (c / (cols - 1)) * 0.78;
        stems.push({ x: kx, y: ky - 0.04, z: kz - 0.02, rx: 0.48 });
        caps.push({ x: kx, y: ky, z: kz, rx: 0.48 });
        faces.push({ x: kx, y: ky + 0.003, z: kz + 0.002, rx: 0.48 });
      }
    }
    addInstanced(group, stemGeo, brassDeep, stems);
    addInstanced(group, capGeo, brassMat, caps);
    addInstanced(group, faceGeo, keyCream, faces);

    // Glass-framed top "$12.50" pop-up price flag marquee box
    const topBoxY = baseY + 1.04;
    group.add(makeBox(1.08, 0.055, 0.52, brassMat, 0, baseY + 0.90, -0.28));
    group.add(makeBox(1.08, 0.068, 0.54, brassMat, 0, topBoxY + 0.16, -0.28));
    for (const sx of [-0.50, 0.50]) {
      for (const sz of [-0.50, -0.06]) {
        group.add(rCyl(0.026, 0.026, 0.28, 12, brassMat, sx, topBoxY, sz));
      }
    }
    group.add(rBox(0.94, 0.26, 0.38, glassMat, 0, topBoxY, -0.28));
    group.add(rBox(0.84, 0.20, 0.028, new THREE.MeshStandardMaterial({ map: flagTex, roughness: 0.42 }), 0, topBoxY, -0.28));
    // Crest marquee ornament atop lid
    group.add(makeBox(0.92, 0.15, 0.045, brassMat, 0, topBoxY + 0.26, -0.08));
    group.add(rBox(0.84, 0.11, 0.052, new THREE.MeshStandardMaterial({ map: marqTex, roughness: 0.35 }), 0, topBoxY + 0.26, -0.08));

    // Sculpted curved wooden-knobbed right-side crank handle
    const hub = makeCyl(0.095, 0.11, 0.09, 20, brassMat, 0.57, baseY + 0.38, -0.14);
    hub.rotation.z = Math.PI * 0.5;
    group.add(hub);
    group.add(makeTube([
      new THREE.Vector3(0.61, baseY + 0.38, -0.14),
      new THREE.Vector3(0.70, baseY + 0.52, -0.08),
      new THREE.Vector3(0.72, baseY + 0.68, 0.04)
    ], 18, 0.024, 10, brassMat));
    const knob = makeCyl(0.036, 0.044, 0.19, 16, walnutMat, 0.81, baseY + 0.68, 0.04);
    knob.rotation.z = Math.PI * 0.5;
    group.add(knob);
    group.add(rSphere(0.036, 12, 8, brassMat, 0.905, baseY + 0.68, 0.04));

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 18. LOADING DOCK — Concrete shipping bay, ramp, stairs, bumpers & dolly
  // =========================================================================
  function buildLoadingDock() {
    const group = new THREE.Group();
    const asphMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#5e6166", { seed: 3271 }), roughness: 0.94 });
    const concMat = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#aba79e", { seed: 3272, rows: 4, cols: 4, mortar: "#8c8880" }), roughness: 0.90 });
    const concSmooth = new THREE.MeshStandardMaterial({ color: 0xb4b0a7, roughness: 0.88 });
    const wallMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#8f533b", { horizontal: true, boards: 10, seed: 3273, repX: 2 }), roughness: 0.84 });
    const shutterMat = new THREE.MeshStandardMaterial({ map: H.makeMetalTexture("#c0c7ce", { seed: 3274, ribs: 20, repX: 1, repY: 2 }), roughness: 0.42, metalness: 0.72 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x363d45, roughness: 0.42, metalness: 0.84 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.90 });
    const stripeMat = new THREE.MeshStandardMaterial({ map: makeSafetyStripeTex(), roughness: 0.66 });
    const roofMat = new THREE.MeshStandardMaterial({ map: H.makeShingleTexture("#49535c", { seed: 3275, repX: 3, repY: 2 }), roughness: 0.86 });
    const dollyBlue = makePaintMat(0x1f5ea6, 0.30, 0.68, 0.35);
    const gripRed = new THREE.MeshStandardMaterial({ color: 0xc6241e, roughness: 0.45 });
    const woodMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#c2935b", { seed: 3276 }), roughness: 0.82 });
    const palMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#886949", { seed: 3277 }), roughness: 0.90 });

    group.add(H.createTerrainPad(2.85, 2.15, { topY: GROUND_Y, skirtY: -0.12, bevel: 0.34, roundness: 0.32, mat: asphMat, seed: 3278 }));

    // Elevated reinforced concrete shipping bay deck
    const dw = 3.16, dh = 0.78, dd = 1.96;
    const deckY = GROUND_Y + dh;
    group.add(makeBox(dw, dh, dd, concMat, 0, GROUND_Y + dh * 0.5, -0.22));
    // Heavy timber rub bumper beam + yellow-black safety curb striping along truck face
    group.add(makeBox(dw + 0.06, 0.14, 0.10, stripeMat, 0, deckY - 0.05, 0.76));
    // Thick paired matte-black rubber dock impact bumpers bolted along truck face
    for (const bx of [-1.18, -0.82, 0.82, 1.18]) {
      group.add(bevBox(0.20, 0.46, 0.14, 0.025, rubberMat, bx, deckY - 0.24, 0.84));
    }

    // Warehouse bay backdrop facade wall with corrugated roll-up freight door
    const wallZ = -1.16;
    group.add(makeBox(dw + 0.04, 2.28, 0.28, wallMat, 0, deckY + 1.14, wallZ));
    group.add(rBox(1.88, 1.72, 0.10, steelMat, 0, deckY + 0.86, wallZ + 0.14));
    const doorTexMat = shutterMat.clone();
    group.add(rBox(1.72, 1.60, 0.08, doorTexMat, 0, deckY + 0.82, wallZ + 0.16));
    const baySign = makeSignTex("LOADING BAY 01", "SHIPPING & RECEIVING", "#222930", "#e8b61e", "#fffaf0", "#e8b61e", 448, 112);
    group.add(rBox(1.76, 0.34, 0.04, new THREE.MeshStandardMaterial({ map: baySign, roughness: 0.6 }), 0, deckY + 1.96, wallZ + 0.16));

    // Overhanging 3D shingled steel-truss canopy awning (rotated H.createGableRoof / H.addShingledSlope)
    const canopyGrp = new THREE.Group();
    canopyGrp.rotation.y = Math.PI * 0.5;
    canopyGrp.position.set(0, deckY + 2.02, -0.18);
    // Solid pitched deck board sloping forward from wallZ (-1.02 local X) to front (+0.96 local X)
    const cBoard = rBox(2.14, 0.08, dw + 0.36, steelMat, 0, 0.18, 0);
    cBoard.rotation.z = -0.22;
    canopyGrp.add(cBoard);
    H.addShingledSlope(canopyGrp, 1.02, -0.02, -1.02, 0.44, dw + 0.34, roofMat, 3280, steelMat, true);
    group.add(canopyGrp);
    // Triangular steel-truss support brackets under canopy
    for (const tx of [-1.42, 0, 1.42]) {
      group.add(rBox(0.075, 0.075, 1.88, steelMat, tx, deckY + 1.98, -0.14));
      const diag = rBox(0.065, 0.065, 1.42, steelMat, tx, deckY + 1.56, -0.52);
      diag.rotation.x = 0.62;
      group.add(diag);
    }

    // Angled textured concrete vehicle ramp on left flank (-X)
    const rampLen = 1.62;
    const rampShape = new THREE.Shape();
    rampShape.moveTo(0, 0);
    rampShape.lineTo(rampLen, 0);
    rampShape.lineTo(rampLen, dh);
    rampShape.closePath();
    const rampGeo = raw(() => new THREE.ExtrudeGeometry(rampShape, { depth: 1.32, bevelEnabled: false }));
    rampGeo.translate(-dw * 0.5 - rampLen, GROUND_Y, -0.88);
    group.add(new THREE.Mesh(rampGeo, concSmooth));
    // Low safety curb edging on ramp front edge
    const curb = rBox(Math.hypot(rampLen, dh), 0.14, 0.08, stripeMat, -dw * 0.5 - rampLen * 0.5, GROUND_Y + dh * 0.5 + 0.06, 0.40);
    curb.rotation.z = Math.atan2(dh, rampLen);
    group.add(curb);

    // Stepped handrail stairs on right flank (+X)
    const steps = 4;
    for (let i = 0; i < steps; i++) {
      const sh = ((steps - i) / steps) * dh;
      group.add(rBox(0.28, sh, 0.96, concSmooth, dw * 0.5 + 0.14 + i * 0.28, GROUND_Y + sh * 0.5, -0.22));
    }
    for (const sz of [-0.66, 0.22]) {
      group.add(rCyl(0.022, 0.022, 0.78, 8, steelMat, dw * 0.5 + 0.08, deckY + 0.39, sz));
      group.add(rCyl(0.022, 0.022, 0.78, 8, steelMat, dw * 0.5 + 1.04, GROUND_Y + 0.39, sz));
      const rail = rCyl(0.024, 0.024, 1.32, 8, steelMat, dw * 0.5 + 0.56, GROUND_Y + dh * 0.5 + 0.74, sz);
      rail.rotation.z = Math.PI * 0.5 - Math.atan2(dh, 1.0);
      group.add(rail);
    }

    // Pallet stack of loaded produce crates on deck left
    const px = -0.82, pz = -0.02;
    group.add(rBox(0.96, 0.10, 0.86, palMat, px, deckY + 0.05, pz));
    const c1 = buildMiniCrate(0.56, 0.36, 0.44, woodMat, palMat);
    c1.position.set(px - 0.14, deckY + 0.10, pz);
    fillCrateSpheres(c1, 0.52, 0.40, 0.28, 4, 3, 0.048, [0xd1201a, 0xe23824], 0.26, 0.65, 1.0, 81);
    const c2 = buildMiniCrate(0.48, 0.32, 0.40, woodMat, palMat);
    c2.position.set(px + 0.12, deckY + 0.46, pz - 0.02);
    c2.rotation.y = 0.22;
    fillCrateSpheres(c2, 0.44, 0.36, 0.25, 4, 3, 0.044, [0xf48c18, 0xf8a626], 0.38, 0.4, 1.0, 82);
    group.add(c1, c2);

    // Upright blue steel two-wheel hand dolly truck (tiny X-axle rubber wheels!)
    const dolly = new THREE.Group();
    dolly.position.set(0.96, deckY, 0.12);
    dolly.rotation.y = -0.36;
    for (const sx of [-0.19, 0.19]) {
      const w = rCyl(0.11, 0.11, 0.052, 14, rubberMat, sx, 0.11, -0.10);
      w.rotation.z = Math.PI * 0.5;
      dolly.add(w);
      dolly.add(rTube([
        new THREE.Vector3(sx, 0.11, -0.02),
        new THREE.Vector3(sx, 0.96, -0.08),
        new THREE.Vector3(sx, 1.12, -0.22)
      ], 14, 0.018, 8, dollyBlue));
      dolly.add(rCyl(0.023, 0.023, 0.12, 8, gripRed, sx, 1.11, -0.21));
      dolly.children[dolly.children.length - 1].rotation.x = -0.78;
    }
    const dAx = rCyl(0.014, 0.014, 0.42, 8, steelMat, 0, 0.11, -0.10);
    dAx.rotation.z = Math.PI * 0.5;
    dolly.add(dAx);
    for (const ry of [0.28, 0.52, 0.76, 0.94]) dolly.add(rBox(0.38, 0.026, 0.018, dollyBlue, 0, ry, -0.05));
    dolly.add(rBox(0.42, 0.022, 0.26, dollyBlue, 0, 0.02, 0.10));
    group.add(dolly);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 19. STORAGE CONTAINER — Corrugated rust-blue intermodal 20-ft container
  // =========================================================================
  function buildStorageContainer() {
    const group = new THREE.Group();
    const gravMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#837d72", { seed: 3281 }), roughness: 0.94 });
    const concMat = new THREE.MeshStandardMaterial({ color: 0x9f9b92, roughness: 0.90 });
    const bodyTex = H.makeCanvasTex(256, 256, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#3d5e73");
      g.addColorStop(0.76, "#365468");
      g.addColorStop(1, "#7c452c"); // weathered rust patina near base rail
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      const r = H.mulberry32(3282);
      for (let i = 0; i < 240; i++) {
        ctx.fillStyle = r() < 0.65 ? "rgba(148,72,36,0.22)" : "rgba(210,224,235,0.10)";
        ctx.fillRect(r() * w, r() * h, 4 + r() * 14, 2 + r() * 8);
      }
    }, 2, 1);
    const steelBody = new THREE.MeshStandardMaterial({ map: bodyTex, roughness: 0.58, metalness: 0.56 });
    const rustTrim = new THREE.MeshStandardMaterial({ color: 0x2f495a, roughness: 0.54, metalness: 0.64 });
    const cornerCast = new THREE.MeshStandardMaterial({ color: 0x262c32, roughness: 0.48, metalness: 0.80 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd4dce4, roughness: 0.24, metalness: 0.92 });
    const latchRed = new THREE.MeshStandardMaterial({ color: 0xb62d20, roughness: 0.52 });
    const floorWood = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#6e5338", { horizontal: true, boards: 8, seed: 3283 }), roughness: 0.90 });

    group.add(H.createTerrainPad(1.88, 2.98, { topY: GROUND_Y, skirtY: -0.12, bevel: 0.30, roundness: 0.34, segsX: 88, segsZ: 116, mat: gravMat, seed: 3284 }));

    const cw = 1.94, ch = 2.02, cl = 4.46;
    const pierH = 0.16;
    const baseY = GROUND_Y + pierH;
    // 4 concrete pier foundation blocks
    for (const sx of [-0.82, 0.82]) {
      for (const sz of [-2.02, 2.02]) {
        group.add(makeBox(0.38, pierH, 0.44, concMat, sx, GROUND_Y + pierH * 0.5, sz));
      }
    }

    // Hollow container shell (floor, ceiling, rear bulkhead, left & right walls) so open door peeks cleanly inside!
    group.add(rBox(cw - 0.08, 0.09, cl - 0.08, floorWood, 0, baseY + 0.045, 0));
    group.add(rBox(cw - 0.04, 0.07, cl - 0.04, steelBody, 0, baseY + ch - 0.035, 0));
    group.add(rBox(cw - 0.04, ch - 0.08, 0.06, steelBody, 0, baseY + ch * 0.5, -cl * 0.5 + 0.03));
    for (const sx of [-1, 1]) {
      group.add(rBox(0.05, ch - 0.08, cl - 0.08, steelBody, sx * (cw * 0.5 - 0.025), baseY + ch * 0.5, 0));
    }

    // Repeating 3D trapezoidal corrugated wall ribs along both flanks, rear & roof (HP.raw InstancedMesh)
    const trapShape = new THREE.Shape();
    trapShape.moveTo(-0.048, 0);
    trapShape.lineTo(0.048, 0);
    trapShape.lineTo(0.028, 0.038);
    trapShape.lineTo(-0.028, 0.038);
    trapShape.closePath();
    const sideRibGeo = raw(() => {
      const g = new THREE.ExtrudeGeometry(trapShape, { depth: ch - 0.24, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 2 });
      g.rotateX(-Math.PI * 0.5);
      g.rotateY(Math.PI * 0.5);
      return g;
    });
    const sideRibs = [];
    const ribCnt = 26;
    for (let i = 0; i < ribCnt; i++) {
      const rz = -cl * 0.46 + (i / (ribCnt - 1)) * (cl * 0.92);
      sideRibs.push({ x: cw * 0.5, y: baseY + 0.12, z: rz });
      sideRibs.push({ x: -cw * 0.5, y: baseY + 0.12, z: rz, ry: Math.PI });
    }
    addInstanced(group, sideRibGeo, steelBody, sideRibs);

    const roofRibGeo = raw(() => {
      const g = new THREE.ExtrudeGeometry(trapShape, { depth: cw - 0.24, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 2 });
      g.rotateY(Math.PI * 0.5);
      return g;
    });
    const roofRibs = [];
    for (let i = 0; i < 24; i++) {
      const rz = -cl * 0.45 + (i / 23) * (cl * 0.90);
      roofRibs.push({ x: -(cw - 0.24) * 0.5, y: baseY + ch, z: rz });
    }
    addInstanced(group, roofRibGeo, steelBody, roofRibs);

    // Heavy perimeter structural rails & 8 cast ISO corner locking-block castings
    for (const sx of [-1, 1]) {
      for (const sy of [0.06, ch - 0.06]) {
        group.add(makeBox(0.11, 0.12, cl, rustTrim, sx * (cw * 0.5), baseY + sy, 0));
      }
      for (const sz of [-1, 1]) {
        group.add(makeBox(0.12, ch, 0.12, rustTrim, sx * (cw * 0.5), baseY + ch * 0.5, sz * (cl * 0.5)));
        for (const sy of [0.065, ch - 0.065]) {
          group.add(makeBox(0.165, 0.165, 0.165, cornerCast, sx * (cw * 0.5), baseY + sy, sz * (cl * 0.5)));
        }
      }
    }
    for (const sz of [-1, 1]) {
      for (const sy of [0.06, ch - 0.06]) {
        group.add(makeBox(cw, 0.12, 0.12, rustTrim, 0, baseY + sy, sz * (cl * 0.5)));
      }
    }

    // Subtle weathered stencil identification code badge on both flanks
    const stTex = makeSignTex("FMGU 204891", "22G1 · MAX 30,480 KG", "#38566a", "#e8e0cf", "#f5efe2", "#ebd5b0", 384, 128);
    const stMat = new THREE.MeshStandardMaterial({ map: stTex, roughness: 0.68 });
    for (const sx of [-1, 1]) {
      group.add(rBox(0.015, 0.34, 1.04, stMat, sx * (cw * 0.5 + 0.042), baseY + ch - 0.44, 1.05));
    }

    // Double steel end cargo doors (+Z), right door cracked gently open ~34° revealing stacked crates inside!
    const doorW = (cw - 0.16) * 0.5;
    const doorH = ch - 0.22;
    function buildCargoDoor(sideSign) {
      const piv = new THREE.Group();
      piv.position.set(sideSign * (cw * 0.5 - 0.06), baseY + 0.11 + doorH * 0.5, cl * 0.5 - 0.02);
      const offX = -sideSign * doorW * 0.5;
      piv.add(rBox(doorW - 0.015, doorH, 0.065, steelBody, offX, 0, 0));
      for (let i = 0; i < 4; i++) {
        piv.add(rBox(doorW - 0.14, 0.11, 0.028, rustTrim, offX, -0.58 + i * 0.38, 0.04));
      }
      // 2 vertical chrome cam-locking push rods + rubber-sleeved latch levers per door (4 total!)
      for (const rx of [-0.20, 0.20]) {
        piv.add(rCyl(0.017, 0.017, doorH + 0.04, 8, chromeMat, offX + rx, 0, 0.068));
        for (const ky of [-0.66, 0, 0.66]) piv.add(rBox(0.056, 0.042, 0.052, cornerCast, offX + rx, ky, 0.05));
        const lever = rBox(0.19, 0.032, 0.024, latchRed, offX + rx - sideSign * 0.08, -0.18, 0.09);
        lever.rotation.z = sideSign * 0.12;
        piv.add(lever);
      }
      return piv;
    }
    const leftDoor = buildCargoDoor(-1);
    const rightDoor = buildCargoDoor(1);
    rightDoor.rotation.y = 0.64; // cracked open invitingly!
    group.add(leftDoor, rightDoor);

    // Peek-inside stacked storage crates sitting on hardwood deck
    const crateMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#b98c56", { seed: 3285 }), roughness: 0.86 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x6c4c2b, roughness: 0.9 });
    const in1 = buildMiniCrate(0.68, 0.58, 0.68, crateMat, darkMat);
    in1.position.set(0.32, baseY + 0.09, 1.38);
    in1.rotation.y = 0.14;
    const in2 = buildMiniCrate(0.62, 0.52, 0.60, crateMat, darkMat);
    in2.position.set(-0.34, baseY + 0.09, 1.04);
    group.add(in1, in2);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 20. TRADING POST — Stacked notched-log frontier trading cabin + porch
  // =========================================================================
  function buildTradingPost() {
    const group = new THREE.Group();
    const idleParts = [];
    const grassMat = new THREE.MeshStandardMaterial({ map: H.makeGrassPadTexture("#5c7438", { seed: 3291 }), roughness: 0.92 });
    const logMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#7c5332", { horizontal: true, boards: 3, seed: 3292, repX: 2 }), roughness: 0.88 });
    const logEnd = new THREE.MeshStandardMaterial({ color: 0xc29562, roughness: 0.84 });
    const deckMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#86603c", { horizontal: true, boards: 7, seed: 3293 }), roughness: 0.88 });
    const roofMat = new THREE.MeshStandardMaterial({ map: H.makeShingleTexture("#58402e", { seed: 3294, repX: 3, repY: 2 }), roughness: 0.88 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x4b311d, roughness: 0.84 });
    const glassMat = makeGlassMat(0xffe198, 0.96, 0xffbe48, 0.62);
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.44, metalness: 0.84 });
    const glowMat = new THREE.MeshStandardMaterial({ color: 0xfff0b2, emissive: 0xffc240, emissiveIntensity: 1.7, roughness: 0.18 });
    const peltTex = makeStripeAwningTex("#a83424", "#e6d2a4", 7, 3295);
    const peltMat = new THREE.MeshStandardMaterial({ map: peltTex, roughness: 0.88 });

    group.add(H.createTerrainPad(2.72, 2.64, { topY: GROUND_Y, skirtY: -0.12, bevel: 0.34, roundness: 0.48, mat: grassMat, seed: 3296 }));

    // Raised timber veranda porch deck
    const deckH = 0.24;
    const deckY = GROUND_Y + deckH;
    group.add(makeBox(4.12, deckH, 4.16, deckMat, 0, GROUND_Y + deckH * 0.5, 0.08));
    group.add(rBox(1.32, 0.12, 0.28, deckMat, 0, GROUND_Y + 0.06, 2.28));

    // Horizontal stacked saddle-notched cedar logs with protruding crossed corners (HP.raw InstancedMesh)
    const cw = 3.24, cd = 2.52, bodyZ = -0.52;
    const courses = 9;
    const logR = 0.132;
    const stepY = logR * 1.72;
    const wallH = courses * stepY + logR * 0.5;
    const fbLogGeo = raw(() => {
      const g = new THREE.CylinderGeometry(logR, logR, cw + 0.68, 12);
      g.rotateZ(Math.PI * 0.5);
      return g;
    });
    const lrLogGeo = raw(() => {
      const g = new THREE.CylinderGeometry(logR, logR, cd + 0.68, 12);
      g.rotateX(Math.PI * 0.5);
      return g;
    });
    const fbLogs = [], lrLogs = [];
    for (let i = 0; i < courses; i++) {
      const y = deckY + logR * 0.85 + i * stepY;
      fbLogs.push({ x: 0, y, z: bodyZ + cd * 0.5 });
      fbLogs.push({ x: 0, y, z: bodyZ - cd * 0.5 });
      lrLogs.push({ x: -cw * 0.5, y: y + stepY * 0.5, z: bodyZ });
      lrLogs.push({ x:  cw * 0.5, y: y + stepY * 0.5, z: bodyZ });
    }
    const logMats = [logMat, logEnd, logEnd];
    addInstanced(group, fbLogGeo, logMats, fbLogs);
    addInstanced(group, lrLogGeo, logMats, lrLogs);

    // Gable end filler triangles so roof closes solidly
    const triShape = new THREE.Shape();
    triShape.moveTo(-cw * 0.5 - 0.04, 0);
    triShape.lineTo(cw * 0.5 + 0.04, 0);
    triShape.lineTo(0, 1.38);
    triShape.closePath();
    const triGeo = raw(() => new THREE.ExtrudeGeometry(triShape, { depth: 0.16, bevelEnabled: false }));
    for (const gz of [bodyZ - cd * 0.5 - 0.06, bodyZ + cd * 0.5 - 0.08]) {
      const tm = new THREE.Mesh(triGeo, logMat);
      tm.position.set(0, deckY + wallH - 0.04, gz);
      group.add(tm);
    }

    // Projecting 3D shingled gable porch overhang roof via H.createGableRoof!
    const roof = H.createGableRoof(cw + 0.34, cd + 1.48, 1.44, 0.30, roofMat, trimMat);
    roof.position.set(0, deckY + wallH - 0.02, bodyZ + 0.72);
    group.add(roof);

    // Rough peeled timber veranda pillars & diagonal twig knee braces
    const porchZ = bodyZ + cd * 0.5 + 1.24;
    for (const px of [-1.72, -0.68, 0.68, 1.72]) {
      group.add(rCyl(0.082, 0.096, wallH, 12, logMat, px, deckY + wallH * 0.5, porchZ));
      const br = rCyl(0.036, 0.038, 0.52, 8, trimMat, px + (px < 0 ? 0.18 : -0.18), deckY + wallH - 0.28, porchZ);
      br.rotation.z = px < 0 ? -0.78 : 0.78;
      group.add(br);
    }
    group.add(rCyl(0.095, 0.095, 3.74, 12, logMat, 0, deckY + wallH - 0.04, porchZ));
    group.children[group.children.length - 1].rotation.z = Math.PI * 0.5;

    // Carved wood "TRADING POST" log crest board mounted boldly across gable front
    const signTex = makeSignTex("TRADING POST", "FURS · TOOLS · BARTER", "#5b391e", "#d4a442", "#fbf1d6", "#e8c470", 576, 152);
    group.add(makeBox(2.58, 0.58, 0.09, trimMat, 0, deckY + wallH + 0.34, porchZ + 0.12));
    group.add(rBox(2.44, 0.46, 0.022, new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.72 }), 0, deckY + wallH + 0.34, porchZ + 0.168));

    // Glowing framed storefront windows (H.createFramedWindow) & heavy plank door
    const frontZ = bodyZ + cd * 0.5 + 0.11;
    for (const sx of [-1.04, 1.04]) {
      const win = H.createFramedWindow(0.84, 0.86, trimMat, glassMat);
      win.position.set(sx, deckY + 1.08, frontZ);
      group.add(win);
    }
    group.add(makeBox(0.82, 1.56, 0.09, trimMat, 0, deckY + 0.78, frontZ));
    group.add(rBox(0.68, 1.42, 0.105, deckMat, 0, deckY + 0.78, frontZ));
    for (const hy of [0.42, 1.18]) group.add(rBox(0.56, 0.05, 0.125, ironMat, 0, deckY + hy, frontZ));

    // Twin glowing hanging porch lanterns
    for (const sx of [-0.68, 0.68]) {
      const lan = makeHangingLantern(ironMat, glowMat);
      lan.position.set(sx, deckY + wallH - 0.08, porchZ + 0.06);
      group.add(lan);
      idleParts.push({ mesh: lan, axis: "z", base: 0, freq: 1.35, amp: 0.05, phase: sx });
    }

    // Outdoor hanging woven blanket/pelts draped over porch side rail
    group.add(rCyl(0.032, 0.032, 1.18, 8, trimMat, 1.72, deckY + 0.92, bodyZ + cd * 0.5 + 0.62));
    group.children[group.children.length - 1].rotation.x = Math.PI * 0.5;
    group.add(bevBox(0.14, 0.68, 0.72, 0.04, peltMat, 1.72, deckY + 0.60, bodyZ + cd * 0.5 + 0.62));

    // Rustic hitching rail bar out front-right + stacked barrels & wooden supply crates
    for (const hx of [1.18, 2.24]) group.add(rCyl(0.052, 0.058, 0.88, 10, logMat, hx, GROUND_Y + 0.44, 2.30));
    const hBar = rCyl(0.042, 0.042, 1.24, 10, logMat, 1.71, GROUND_Y + 0.82, 2.30);
    hBar.rotation.z = Math.PI * 0.5;
    group.add(hBar);

    const b1 = makeMiniBarrel(0.24, 0.58, deckMat, ironMat);
    b1.position.set(-1.38, deckY, 1.42);
    const b2 = makeMiniBarrel(0.22, 0.54, deckMat, ironMat);
    b2.position.set(-1.02, deckY, 1.66);
    const crateWood = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#c29258", { seed: 3297 }), roughness: 0.84 });
    const sc1 = buildMiniCrate(0.54, 0.40, 0.46, crateWood, trimMat);
    sc1.position.set(1.22, deckY, 1.48);
    sc1.rotation.y = -0.18;
    group.add(b1, b2, sc1);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 21. AUCTION STAND — Covered agricultural podium, gavel, mic & lot easel
  // =========================================================================
  function buildAuctionStand() {
    const group = new THREE.Group();
    const grassMat = new THREE.MeshStandardMaterial({ map: H.makeGrassPadTexture("#547b35", { seed: 3301 }), roughness: 0.92 });
    const oakMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#9e6c3d", { horizontal: true, boards: 6, seed: 3302 }), roughness: 0.78 });
    const walnutMat = new THREE.MeshPhysicalMaterial({ map: H.makePlankTexture("#583219", { seed: 3303 }), roughness: 0.36, clearcoat: 0.52 });
    const whiteTrim = new THREE.MeshStandardMaterial({ color: 0xf5f0e2, roughness: 0.62 });
    const roofMat = new THREE.MeshStandardMaterial({ map: H.makeShingleTexture("#6c3a2b", { seed: 3304, repX: 2, repY: 2 }), roughness: 0.86 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce4ec, roughness: 0.20, metalness: 0.94 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xdcb044, roughness: 0.24, metalness: 0.90 });

    group.add(H.createTerrainPad(2.18, 1.92, { topY: GROUND_Y, skirtY: -0.10, bevel: 0.30, roundness: 0.56, mat: grassMat, seed: 3305 }));

    // Raised beveled oak platform with twin broad front access steps
    const pw = 2.48, pd = 1.94, ph = 0.48;
    const deckY = GROUND_Y + ph;
    group.add(makeBox(pw, ph, pd, oakMat, -0.16, GROUND_Y + ph * 0.5, 0));
    group.add(makeBox(pw + 0.14, 0.065, pd + 0.14, whiteTrim, -0.16, deckY, 0));
    group.add(makeBox(1.18, 0.24, 0.34, oakMat, -0.16, GROUND_Y + 0.12, pd * 0.5 + 0.34));
    group.add(makeBox(1.18, 0.14, 0.32, oakMat, -0.16, GROUND_Y + 0.31, pd * 0.5 + 0.10));

    // White-trimmed balustrade railing wrapping left, right & rear + front flank wings
    const cx = -0.16;
    const postCoords = [
      [cx - 1.14, -0.88], [cx + 1.14, -0.88],
      [cx - 1.14,  0.88], [cx + 1.14,  0.88]
    ];
    for (const [px, pz] of postCoords) {
      group.add(makeBox(0.115, 2.08, 0.115, whiteTrim, px, deckY + 1.04, pz));
      // Decorative curved corner braces up to roof beam
      const bx = px < cx ? 1 : -1;
      group.add(rTube([
        new THREE.Vector3(px, deckY + 1.66, pz),
        new THREE.Vector3(px + bx * 0.14, deckY + 1.90, pz),
        new THREE.Vector3(px + bx * 0.34, deckY + 2.02, pz)
      ], 10, 0.028, 7, whiteTrim));
    }
    const balGeo = raw(() => new THREE.CylinderGeometry(0.018, 0.022, 0.68, 7));
    const bals = [];
    // Back rail + balusters
    group.add(rBox(2.28, 0.055, 0.07, whiteTrim, cx, deckY + 0.74, -0.88));
    for (let i = 1; i <= 11; i++) bals.push({ x: cx - 1.14 + (i / 12) * 2.28, y: deckY + 0.38, z: -0.88 });
    // Side rails + balusters
    for (const sx of [-1.14, 1.14]) {
      group.add(rBox(0.07, 0.055, 1.76, whiteTrim, cx + sx, deckY + 0.74, 0));
      for (let i = 1; i <= 8; i++) bals.push({ x: cx + sx, y: deckY + 0.38, z: -0.88 + (i / 9) * 1.76 });
    }
    // Front short flanking rails framing step opening
    for (const sx of [-1, 1]) {
      group.add(rBox(0.56, 0.055, 0.07, whiteTrim, cx + sx * 0.86, deckY + 0.74, 0.88));
      group.add(rBox(0.085, 0.82, 0.085, whiteTrim, cx + sx * 0.58, deckY + 0.41, 0.88));
      group.add(rSphere(0.062, 10, 8, brassMat, cx + sx * 0.58, deckY + 0.86, 0.88));
      for (let i = 1; i <= 3; i++) bals.push({ x: cx + sx * (0.58 + (i / 4) * 0.56), y: deckY + 0.38, z: 0.88 });
    }
    addInstanced(group, balGeo, whiteTrim, bals);

    // 3D shingled pitched gazebo canopy roof via H.createGableRoof!
    const roof = H.createGableRoof(2.44, 1.98, 0.98, 0.28, roofMat, whiteTrim);
    roof.position.set(cx, deckY + 2.06, 0);
    group.add(roof);
    // Header plaque across gable fascia
    const headTex = makeSignTex("LIVE AUCTION", "RING #1 · LIVESTOCK & CROP", "#6c241e", "#e2b644", "#fffaf0", "#f6d880", 448, 120);
    group.add(makeBox(1.88, 0.42, 0.065, whiteTrim, cx, deckY + 2.12, 1.18));
    group.add(rBox(1.76, 0.33, 0.018, new THREE.MeshStandardMaterial({ map: headTex, roughness: 0.60 }), cx, deckY + 2.12, 1.216));

    // Carved slanted oak auctioneer's desk lectern
    const lec = new THREE.Group();
    lec.position.set(cx, deckY + 0.03, 0.28);
    lec.add(makeBox(0.76, 0.09, 0.54, walnutMat, 0, 0.045, 0));
    lec.add(makeBox(0.62, 0.96, 0.42, oakMat, 0, 0.54, 0));
    const crestTex = makeSignTex("AUCTION", "BIDDER PADDLES", "#4f2c16", "#dfb244", "#fbf2d8", "#f0cf72", 256, 128);
    lec.add(rBox(0.48, 0.24, 0.02, new THREE.MeshStandardMaterial({ map: crestTex, roughness: 0.52 }), 0, 0.68, 0.214));
    const deskTop = makeBox(0.86, 0.065, 0.60, walnutMat, 0, 1.05, 0.03);
    deskTop.rotation.x = 0.22;
    lec.add(deskTop);
    // Turned walnut gavel & round sounding block
    lec.add(rCyl(0.11, 0.125, 0.036, 18, walnutMat, -0.18, 1.10, 0.02));
    const gavel = new THREE.Group();
    gavel.position.set(0.08, 1.12, 0.04);
    gavel.rotation.set(0.22, -0.46, 0);
    const gHead = rCyl(0.044, 0.044, 0.17, 14, walnutMat, 0.11, 0.02, 0);
    gHead.rotation.x = Math.PI * 0.5;
    gavel.add(gHead);
    for (const sz of [-0.055, 0.055]) {
      const band = new THREE.Mesh(raw(() => new THREE.TorusGeometry(0.045, 0.006, 6, 16)), brassMat);
      band.position.set(0.11, 0.02, sz);
      gavel.add(band);
    }
    const gShaft = rCyl(0.014, 0.018, 0.30, 10, walnutMat, -0.03, 0.02, 0);
    gShaft.rotation.z = Math.PI * 0.5;
    gavel.add(gShaft);
    lec.add(gavel);

    // Vintage silver coiled gooseneck microphone with perforated pill grille head
    lec.add(rCyl(0.052, 0.064, 0.026, 14, chromeMat, 0.26, 1.10, -0.10));
    lec.add(rTube([
      new THREE.Vector3(0.26, 1.11, -0.10),
      new THREE.Vector3(0.28, 1.32, -0.14),
      new THREE.Vector3(0.16, 1.44, -0.02),
      new THREE.Vector3(0.06, 1.42, 0.04)
    ], 22, 0.011, 8, chromeMat));
    const micHead = rSphere(0.042, 12, 10, chromeMat, 0.04, 1.41, 0.055);
    micHead.scale.set(0.85, 1.25, 0.85);
    micHead.rotation.x = 0.6;
    lec.add(micHead);
    group.add(lec);

    // Numbered standing chalkboard lot easel angled neatly beside front-right step
    const easel = new THREE.Group();
    easel.position.set(1.38, GROUND_Y, 0.88);
    easel.rotation.y = -0.38;
    for (const sx of [-0.30, 0.30]) {
      const fl = rBox(0.044, 1.38, 0.044, oakMat, sx, 0.67, 0.08);
      fl.rotation.x = -0.16;
      fl.rotation.z = sx * 0.32;
      easel.add(fl);
    }
    const bl = rBox(0.044, 1.40, 0.044, oakMat, 0, 0.67, -0.26);
    bl.rotation.x = 0.34;
    easel.add(bl);
    const lotTex = makeSignTex("LOT #14", "PRIZE HARVEST · $50", "#1e2622", "#d8ab40", "#fffaf0", "#f4d062", 320, 224);
    const board = bevBox(0.76, 0.56, 0.042, 0.008, oakMat, 0, 0.88, 0.08);
    board.rotation.x = -0.16;
    board.add(rBox(0.68, 0.48, 0.048, new THREE.MeshStandardMaterial({ map: lotTex, roughness: 0.74 }), 0, 0, 0));
    easel.add(board);
    group.add(easel);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 22. ORDER BOARD — Twin-post 3D shingled noticeboard kiosk w/ 9 flyers & bell
  // =========================================================================
  function makeFlyerTex(title, colorHex, line1, line2) {
    return H.makeCanvasTex(160, 192, (ctx, w, h) => {
      ctx.fillStyle = colorHex;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(72,54,32,0.34)";
      ctx.lineWidth = 4;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.fillStyle = "#5c2e18";
      ctx.font = "bold 19px Georgia, serif";
      ctx.textAlign = "center";
      ctx.fillText(title, w * 0.5, 42);
      ctx.fillStyle = "rgba(60,46,30,0.45)";
      ctx.fillRect(22, 58, w - 44, 3);
      ctx.font = "bold 14px sans-serif";
      ctx.fillStyle = "#362a1d";
      ctx.fillText(line1, w * 0.5, 92);
      ctx.fillText(line2, w * 0.5, 118);
      for (let y = 140; y <= 166; y += 12) {
        ctx.fillStyle = "rgba(60,46,30,0.32)";
        ctx.fillRect(26, y, w - 52, 4);
      }
    });
  }

  function buildOrderBoard() {
    const group = new THREE.Group();
    const idleParts = [];
    const cobMat = new THREE.MeshStandardMaterial({ map: makeCobbleTex(3311), roughness: 0.90 });
    const cedarMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#8f6239", { seed: 3312 }), roughness: 0.84 });
    const darkSlate = new THREE.MeshStandardMaterial({ color: 0x353c42, roughness: 0.62, metalness: 0.25 });
    const corkMat = new THREE.MeshStandardMaterial({ map: makeCorkTex(3313), roughness: 0.94 });
    const roofMat = new THREE.MeshStandardMaterial({ map: H.makeShingleTexture("#6d3b2b", { seed: 3314, repX: 2, repY: 2 }), roughness: 0.86 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x55361e, roughness: 0.82 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xe2b644, roughness: 0.20, metalness: 0.94 });
    const pinRed = new THREE.MeshStandardMaterial({ color: 0xd0221c, roughness: 0.28 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x827d73, roughness: 0.90 });
    const crateWood = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#c2935a", { seed: 3315 }), roughness: 0.84 });

    group.add(H.createTerrainPad(1.78, 1.32, { topY: GROUND_Y, skirtY: -0.09, bevel: 0.26, roundness: 0.62, mat: cobMat, seed: 3316 }));

    // Twin sturdy notched cedar upright posts with flanged stone boots & splayed feet
    const postH = 2.06;
    for (const sx of [-1.06, 1.06]) {
      group.add(makeBox(0.28, 0.16, 0.34, stoneMat, sx, GROUND_Y + 0.08, 0));
      group.add(makeBox(0.145, postH, 0.145, cedarMat, sx, GROUND_Y + postH * 0.5, 0));
      group.add(rBox(0.15, 0.09, 0.72, trimMat, sx, GROUND_Y + 0.045, 0));
      for (const sz of [-1, 1]) {
        const ft = rBox(0.08, 0.42, 0.08, trimMat, sx, GROUND_Y + 0.24, sz * 0.18);
        ft.rotation.x = sz * 0.68;
        group.add(ft);
      }
      const kb = rBox(0.072, 0.38, 0.072, trimMat, sx - Math.sign(sx) * 0.16, GROUND_Y + postH - 0.26, 0);
      kb.rotation.z = Math.sign(sx) * 0.76;
      group.add(kb);
    }

    // Wide dark-slate framed cork bulletin face
    const bw = 2.02, bh = 1.18, by = GROUND_Y + 1.32;
    group.add(makeBox(bw, bh, 0.12, darkSlate, 0, by, 0));
    group.add(rBox(bw - 0.16, bh - 0.16, 0.132, corkMat, 0, by, 0));
    // Slender chalk ledge carrying tiny white/yellow chalk sticks & felt eraser
    group.add(makeBox(bw + 0.08, 0.065, 0.18, trimMat, 0, by - bh * 0.5 - 0.02, 0.09));
    for (const [cx, col] of [[-0.58, 0xfafaf6], [-0.44, 0xf6df78], [-0.31, 0xf6b8b8]]) {
      const ch = rCyl(0.011, 0.011, 0.09, 7, new THREE.MeshStandardMaterial({ color: col, roughness: 0.9 }), cx, by - bh * 0.5 + 0.022, 0.13);
      ch.rotation.z = Math.PI * 0.5 + cx * 0.4;
      group.add(ch);
    }
    group.add(rBox(0.14, 0.042, 0.062, new THREE.MeshStandardMaterial({ color: 0x3b3530, roughness: 0.9 }), 0.48, by - bh * 0.5 + 0.032, 0.125));

    // 9 colorful slightly tilted crisp cream/pastel parchment order flyers pinned with bright red & brass pushpins!
    const flyers = [
      ["APPLES",    "#fcf2d4", "Need 12 Crates",  "Reward: 40g",  -0.60,  0.29,  0.07],
      ["FRESH MILK","#e6f2fa", "6 Steel Churns",  "Dairy Stall",   0.00,  0.30, -0.04],
      ["HAY BALES", "#f9ecc8", "8 Golden Bales",  "North Barn",    0.60,  0.28,  0.09],
      ["EGG ORDER", "#fce8dc", "3 Dozen Brown",   "Bakery Van",   -0.58, -0.01, -0.06],
      ["SEED SWAP", "#e8f5df", "Corn & Tomato",   "Sat Morning",   0.02,  0.00,  0.05],
      ["FLOUR 4x",  "#f7eedc", "Stone Ground",    "Mill Gate",     0.59, -0.02, -0.08],
      ["PUMPKINS",  "#fde9cf", "5 Large Orange",  "Market Sq",    -0.59, -0.31,  0.04],
      ["HONEY JARS","#fbf0c4", "4 Clover Jars",   "Gen. Store",    0.00, -0.30, -0.07],
      ["AUCTION!",  "#f4e4f8", "Prize Lot #14",   "Ring #1 · Fri", 0.60, -0.30,  0.06]
    ];
    for (let i = 0; i < flyers.length; i++) {
      const [ttl, bg, l1, l2, fx, fy, rot] = flyers[i];
      const fMat = new THREE.MeshStandardMaterial({ map: makeFlyerTex(ttl, bg, l1, l2), roughness: 0.84 });
      const card = rBox(0.42, 0.25, 0.008, fMat, fx, by + fy, 0.072 + (i % 3) * 0.002);
      card.rotation.z = rot;
      group.add(card);
      const pin = rSphere(0.019, 8, 6, i % 2 === 0 ? pinRed : brassMat, fx, by + fy + 0.095, 0.084);
      group.add(pin);
    }

    // Steep protective 3D shingled gable rain cap roof via H.createGableRoof (rotated so ridge spans X!)
    const roof = H.createGableRoof(1.06, 2.38, 0.68, 0.20, roofMat, trimMat);
    roof.rotation.y = Math.PI * 0.5;
    roof.position.set(0, GROUND_Y + postH, 0);
    group.add(roof);
    // Carved crest signboard plaque centered on roof front eave
    const crestTex = makeSignTex("VILLAGE ORDERS", null, "#4f3119", "#dfb244", "#fff8e2", "", 384, 96);
    group.add(makeBox(1.36, 0.28, 0.06, trimMat, 0, GROUND_Y + postH + 0.05, 0.64));
    group.add(rBox(1.26, 0.21, 0.018, new THREE.MeshStandardMaterial({ map: crestTex, roughness: 0.64 }), 0, GROUND_Y + postH + 0.05, 0.674));

    // Hanging brass call bell suspended under right roof arm bracket
    const bArm = rCyl(0.014, 0.014, 0.34, 8, darkSlate, 1.24, GROUND_Y + postH - 0.14, 0);
    bArm.rotation.z = Math.PI * 0.5;
    group.add(bArm);
    const bellPiv = new THREE.Group();
    bellPiv.position.set(1.34, GROUND_Y + postH - 0.14, 0);
    const bellPts = [
      new THREE.Vector2(0.002, 0),
      new THREE.Vector2(0.048, -0.02),
      new THREE.Vector2(0.068, -0.10),
      new THREE.Vector2(0.112, -0.18),
      new THREE.Vector2(0.122, -0.20),
      new THREE.Vector2(0.098, -0.20)
    ];
    const bellMat = brassMat.clone(); bellMat.side = THREE.DoubleSide;
    bellPiv.add(new THREE.Mesh(raw(() => new THREE.LatheGeometry(bellPts.slice().reverse(), 24)), bellMat));
    bellPiv.add(rSphere(0.026, 8, 6, brassMat, 0, -0.21, 0));
    bellPiv.add(rCyl(0.006, 0.006, 0.28, 6, new THREE.MeshStandardMaterial({ color: 0xc5a26d, roughness: 0.9 }), 0, -0.35, 0));
    group.add(bellPiv);
    idleParts.push({ mesh: bellPiv, axis: "z", base: 0, freq: 1.8, amp: 0.09, phase: 0.4 });

    // Wooden drop-box crate sitting neatly beside base
    const drop = buildMiniCrate(0.68, 0.40, 0.46, crateWood, trimMat);
    drop.position.set(-0.56, GROUND_Y, 0.42);
    drop.rotation.y = 0.16;
    fillCrateSpheres(drop, 0.62, 0.42, 0.28, 5, 3, 0.048, [0xd1201a, 0xf28d18, 0x7cb82e], 0.28, 0.58, 0.95, 91);
    group.add(drop);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // REGISTER 22 NEW SPECIES INTO window.MARKET_SPECIES
  // =========================================================================
  Object.assign(window.MARKET_SPECIES, {
    farmers_market_stall: {
      name: "Farmers Market Stall",
      latin: "Country Mixed-Produce Canopy Booth",
      color: "#be2420",
      sub: "Market Stall · Crimson Stripes, Produce & Honey",
      camera: { theta: 0.40, phi: 1.20, radius: 5.2, target: [0, 1.18, 0.12] },
      build: buildFarmersMarketStall
    },
    fruit_market_stall: {
      name: "Fruit Market Stall",
      latin: "Orchard & Citrus Canopy Stand",
      color: "#e47218",
      sub: "Market Stall · Orange Stripes & 6 Fruit Bins",
      camera: { theta: 0.42, phi: 1.18, radius: 5.2, target: [0.08, 1.18, 0.12] },
      build: buildFruitMarketStall
    },
    vegetable_market_stall: {
      name: "Vegetable Market Stall",
      latin: "Organic Garden Produce Booth",
      color: "#2a7c42",
      sub: "Market Stall · Emerald Stripes & Garden Veggies",
      camera: { theta: 0.40, phi: 1.18, radius: 5.2, target: [0, 1.18, 0.12] },
      build: buildVegetableMarketStall
    },
    dairy_market_stall: {
      name: "Dairy Market Stall",
      latin: "Creamery Cheese & Milk Booth",
      color: "#2f82be",
      sub: "Market Stall · Sky-Blue Stripes, Cheese & Churns",
      camera: { theta: 0.40, phi: 1.18, radius: 5.2, target: [0, 1.18, 0.12] },
      build: buildDairyMarketStall
    },
    meat_market_stall: {
      name: "Meat Market Stall",
      latin: "Butcher Block & Smokehouse Booth",
      color: "#7e1d26",
      sub: "Market Stall · Burgundy Stripes & Hanging Hams",
      camera: { theta: 0.40, phi: 1.18, radius: 5.2, target: [0, 1.18, 0.12] },
      build: buildMeatMarketStall
    },
    flower_market_stall: {
      name: "Flower Market Stall",
      latin: "Tiered Botanical Florist Stand",
      color: "#7b5ea7",
      sub: "Market Stall · Lavender Stripes & Cut Blooms",
      camera: { theta: 0.40, phi: 1.18, radius: 5.2, target: [0, 1.18, 0.15] },
      build: buildFlowerMarketStall
    },
    general_store: {
      name: "General Store",
      latin: "False-Front Country Clapboard Emporium",
      color: "#274736",
      sub: "Building · Scalloped Parapet, Porch & Shingles",
      camera: { theta: 0.44, phi: 1.22, radius: 7.4, target: [0, 1.78, 0.15] },
      build: buildGeneralStore
    },
    delivery_truck: {
      name: "Delivery Truck",
      latin: "Cab-Over Insulated Box Farm Truck",
      color: "#567c62",
      sub: "Vehicle · Sage Cab & Corrugated Ivory Box",
      camera: { theta: 0.72, phi: 1.20, radius: 6.0, target: [0, 1.22, 0.05] },
      build: buildDeliveryTruck
    },
    pickup_truck: {
      name: "Pickup Truck",
      latin: "Classic Curved-Fender Farm Pickup",
      color: "#b81f1a",
      sub: "Vehicle · Cherry-Red Cab, Oak Bed & Hay Bale",
      camera: { theta: 0.72, phi: 1.20, radius: 5.8, target: [0, 1.05, 0.05] },
      build: buildPickupTruck
    },
    farm_van: {
      name: "Farm Van",
      latin: "Two-Tone Retro Bakery Panel Van",
      color: "#285b3a",
      sub: "Vehicle · Whitewalls, Split Glass & Roof Rack",
      camera: { theta: 0.72, phi: 1.20, radius: 5.8, target: [0, 1.25, 0] },
      build: buildFarmVan
    },
    horse_cart: {
      name: "Horse Cart",
      latin: "12-Spoked Two-Wheeled Country Gig",
      color: "#9e6b3b",
      sub: "Cart · Curved Shafts, Bench, Sacks & Churn",
      camera: { theta: 0.74, phi: 1.20, radius: 5.6, target: [0, 1.02, 0.25] },
      build: buildHorseCart
    },
    donkey_cart: {
      name: "Donkey Cart",
      latin: "10-Spoked Rustic Peasant Ladder Cart",
      color: "#b64a2d",
      sub: "Cart · Terracotta Trim, Baskets & Amphora",
      camera: { theta: 0.72, phi: 1.18, radius: 4.8, target: [0, 0.85, 0.20] },
      build: buildDonkeyCart
    },
    wooden_handcart: {
      name: "Wooden Handcart",
      latin: "Artisan Street-Vendor Push Cart",
      color: "#c5945c",
      sub: "Cart · Spoked Wheels, Push Bar & Produce",
      camera: { theta: 0.88, phi: 1.16, radius: 4.2, target: [0, 0.76, -0.08] },
      build: buildWoodenHandcart
    },
    delivery_wagon: {
      name: "Delivery Wagon",
      latin: "Canvas-Hooded Four-Wheel Freight Wagon",
      color: "#1f3654",
      sub: "Transport · Navy Body, Hoop Canopy & Lamps",
      camera: { theta: 0.70, phi: 1.18, radius: 6.4, target: [0, 1.38, 0.08] },
      build: buildDeliveryWagon
    },
    shipping_crates: {
      name: "Shipping Crates",
      latin: "Diagonal-X-Braced Export Freight Stack",
      color: "#c79d66",
      sub: "Logistics · Stenciled Crates, Pallets & Rope",
      camera: { theta: 0.48, phi: 1.16, radius: 4.5, target: [0, 0.88, 0.12] },
      build: buildShippingCrates
    },
    market_scales: {
      name: "Market Scales",
      latin: "Antique Emerald & Brass Balance Scale",
      color: "#1f5c43",
      sub: "Fixture · Twin Chained Pans, Dial & Weights",
      camera: { theta: 0.30, phi: 1.16, radius: 3.1, target: [0, 0.94, 0] },
      build: buildMarketScales
    },
    cash_register: {
      name: "Cash Register",
      latin: "Vintage Embossed Brass & Walnut Register",
      color: "#e4b846",
      sub: "Fixture · Open Drawer, 32 Keys & Crank",
      camera: { theta: 0.42, phi: 1.14, radius: 3.1, target: [0.06, 0.88, 0.04] },
      build: buildCashRegister
    },
    loading_dock: {
      name: "Delivery Loading Dock",
      latin: "Concrete Shipping Bay & Canopy Deck",
      color: "#59626b",
      sub: "Logistics · Ramp, Stairs, Bumpers & Hand Dolly",
      camera: { theta: 0.44, phi: 1.18, radius: 6.8, target: [0, 1.36, -0.15] },
      build: buildLoadingDock
    },
    storage_container: {
      name: "Storage Container",
      latin: "20-ft Corrugated Intermodal Freight Box",
      color: "#3d5e73",
      sub: "Logistics · 3D Ribs, Cam Rods & Open Door",
      camera: { theta: 0.68, phi: 1.20, radius: 6.6, target: [0, 1.24, 0.12] },
      build: buildStorageContainer
    },
    trading_post: {
      name: "Trading Post",
      latin: "Notched-Log Frontier Trading Cabin",
      color: "#7c5332",
      sub: "Building · Stacked Logs, Porch, Pelts & Rail",
      camera: { theta: 0.46, phi: 1.22, radius: 7.4, target: [0, 1.68, 0.22] },
      build: buildTradingPost
    },
    auction_stand: {
      name: "Auction Stand",
      latin: "Covered Agricultural Ring Auction Podium",
      color: "#9e6c3d",
      sub: "Market · Shingled Gazebo, Gavel & Lot Easel",
      camera: { theta: 0.40, phi: 1.20, radius: 5.6, target: [0.10, 1.46, 0.16] },
      build: buildAuctionStand
    },
    order_board: {
      name: "Order Board",
      latin: "Twin-Post Shingled Village Noticeboard",
      color: "#8f6239",
      sub: "Market · 9 Pinned Flyers, Brass Bell & Crate",
      camera: { theta: 0.30, phi: 1.20, radius: 4.5, target: [0.04, 1.38, 0.06] },
      build: buildOrderBoard
    }
  });
})();

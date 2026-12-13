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

  function makeCanvasTex(w, h, drawFn, repeatX = 1, repeatY = 1) {
    const scale = (w <= 256 && h <= 256) ? 2 : 1;
    const c = document.createElement("canvas");
    c.width = w * scale;
    c.height = h * scale;
    const ctx = c.getContext("2d");
    if (!ctx.roundRect) {
      ctx.roundRect = function (x, y, rw, rh, rad) {
        const rr = Math.min(typeof rad === "number" ? rad : 4, rw * 0.5, rh * 0.5);
        this.moveTo(x + rr, y);
        this.lineTo(x + rw - rr, y);
        this.quadraticCurveTo(x + rw, y, x + rw, y + rr);
        this.lineTo(x + rw, y + rh - rr);
        this.quadraticCurveTo(x + rw, y + rh, x + rw - rr, y + rh);
        this.lineTo(x + rr, y + rh);
        this.quadraticCurveTo(x, y + rh, x, y + rh - rr);
        this.lineTo(x, y + rr);
        this.quadraticCurveTo(x, y, x + rr, y);
        this.closePath();
      };
    }
    ctx.clearRect(0, 0, c.width, c.height);
    if (scale > 1) ctx.scale(scale, scale);
    drawFn(ctx, w, h);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    if (repeatX !== 1 || repeatY !== 1) {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
    }
    return tex;
  }

  function makePlankTexture(baseHex, opts = {}) {
    const r = mulberry32(opts.seed || 701);
    const horizontal = opts.horizontal === true;
    const boards = opts.boards || 8;
    return makeCanvasTex(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = baseHex;
        ctx.fillRect(0, 0, w, h);
        const span = (horizontal ? h : w) / boards;
        for (let i = 0; i < boards; i++) {
          const delta = Math.round((r() - 0.5) * 26);
          ctx.fillStyle = delta >= 0 ? `rgba(255,255,255,${delta / 255})` : `rgba(0,0,0,${-delta / 255})`;
          if (horizontal) {
            ctx.fillRect(0, i * span, w, span - 1);
            ctx.fillStyle = "rgba(18, 12, 8, 0.38)";
            ctx.fillRect(0, i * span, w, 2);
          } else {
            ctx.fillRect(i * span, 0, span - 1, h);
            ctx.fillStyle = "rgba(18, 12, 8, 0.38)";
            ctx.fillRect(i * span, 0, 2, h);
          }
        }
        // Wood grain streaks
        for (let i = 0; i < 420; i++) {
          ctx.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.05)";
          if (horizontal) {
            ctx.fillRect(r() * w, r() * h, 14 + r() * 34, 1.5);
          } else {
            ctx.fillRect(r() * w, r() * h, 1.5, 14 + r() * 34);
          }
        }
      },
      opts.repX || 1,
      opts.repY || 1
    );
  }

  function makeShingleTexture(baseHex, opts = {}) {
    const r = mulberry32(opts.seed || 702);
    const rows = opts.rows || 10;
    const cols = opts.cols || 8;
    return makeCanvasTex(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = baseHex;
        ctx.fillRect(0, 0, w, h);
        const rh = h / rows;
        const cw = w / cols;
        for (let row = 0; row < rows; row++) {
          const offset = (row % 2) * (cw * 0.5);
          for (let col = -1; col <= cols; col++) {
            const x = col * cw + offset;
            const y = row * rh;
            ctx.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.07)";
            ctx.fillRect(x + 1, y + 1, cw - 2, rh - 2);
            ctx.strokeStyle = "rgba(15, 12, 10, 0.42)";
            ctx.lineWidth = 1.6;
            ctx.strokeRect(x, y, cw, rh);
          }
        }
      },
      opts.repX || 2,
      opts.repY || 2
    );
  }

  function makeStoneTexture(baseHex, opts = {}) {
    const r = mulberry32(opts.seed || 703);
    return makeCanvasTex(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = opts.mortar || "#7c776d";
        ctx.fillRect(0, 0, w, h);
        const rows = opts.rows || 7;
        const cols = opts.cols || 5;
        const rh = h / rows;
        const cw = w / cols;
        for (let row = 0; row < rows; row++) {
          const offset = (row % 2) * (cw * 0.48);
          for (let col = -1; col <= cols; col++) {
            const x = col * cw + offset + 3;
            const y = row * rh + 3;
            const bw = cw - 6;
            const bh = rh - 6;
            ctx.fillStyle = baseHex;
            ctx.beginPath();
            ctx.roundRect(x, y, bw, bh, 6);
            ctx.fill();
            ctx.fillStyle = r() < 0.5 ? `rgba(255,255,255,${0.04 + r() * 0.1})` : `rgba(0,0,0,${0.05 + r() * 0.14})`;
            ctx.beginPath();
            ctx.roundRect(x, y, bw, bh, 6);
            ctx.fill();
          }
        }
      },
      opts.repX || 1,
      opts.repY || 1
    );
  }

  function makeMetalTexture(baseHex, opts = {}) {
    const r = mulberry32(opts.seed || 704);
    const ribs = opts.ribs || 16;
    return makeCanvasTex(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = baseHex;
        ctx.fillRect(0, 0, w, h);
        const rw = w / ribs;
        for (let i = 0; i < ribs; i++) {
          const g = ctx.createLinearGradient(i * rw, 0, (i + 1) * rw, 0);
          g.addColorStop(0, "rgba(0,0,0,0.22)");
          g.addColorStop(0.45, "rgba(255,255,255,0.18)");
          g.addColorStop(1, "rgba(0,0,0,0.24)");
          ctx.fillStyle = g;
          ctx.fillRect(i * rw, 0, rw, h);
        }
        // Subtle weathered flecks
        for (let i = 0; i < 160; i++) {
          ctx.fillStyle = "rgba(115, 76, 48, 0.08)";
          ctx.fillRect(r() * w, r() * h, 4 + r() * 8, 2 + r() * 4);
        }
      },
      opts.repX || 2,
      opts.repY || 1
    );
  }

  function makeSoilTexture(baseHex, opts = {}) {
    const r = mulberry32(opts.seed || 705);
    return makeCanvasTex(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = baseHex;
        ctx.fillRect(0, 0, w, h);
        if (opts.furrows) {
          const count = opts.furrows;
          const step = w / count;
          for (let i = 0; i < count; i++) {
            const g = ctx.createLinearGradient(i * step, 0, (i + 1) * step, 0);
            g.addColorStop(0, "rgba(0,0,0,0.32)");
            g.addColorStop(0.5, "rgba(255,230,190,0.12)");
            g.addColorStop(1, "rgba(0,0,0,0.34)");
            ctx.fillStyle = g;
            ctx.fillRect(i * step, 0, step, h);
          }
        }
        for (let i = 0; i < 1200; i++) {
          ctx.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.16)" : "rgba(180,145,100,0.12)";
          ctx.beginPath();
          ctx.arc(r() * w, r() * h, 1 + r() * 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      opts.repX || 1,
      opts.repY || 1
    );
  }

  function makeGrassPadTexture(baseHex = "#4f7432", opts = {}) {
    const r = mulberry32(opts.seed || 706);
    return makeCanvasTex(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = baseHex;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 1600; i++) {
          ctx.fillStyle = r() < 0.45 ? "rgba(125,168,68,0.22)" : "rgba(32,58,20,0.18)";
          ctx.beginPath();
          ctx.ellipse(r() * w, r() * h, 2 + r() * 5, 1 + r() * 2.5, r() * Math.PI, 0, Math.PI * 2);
          ctx.fill();
        }
      },
      opts.repX || 2,
      opts.repY || 2
    );
  }

  function makeWaterTexture(baseHex = "#2e6e7c", opts = {}) {
    const r = mulberry32(opts.seed || 707);
    return makeCanvasTex(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = baseHex;
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 95; i++) {
          ctx.strokeStyle = "rgba(180, 232, 240, 0.22)";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          const cx = r() * w;
          const cy = r() * h;
          ctx.ellipse(cx, cy, 8 + r() * 20, 4 + r() * 9, r() * 0.4, 0, Math.PI * 2);
          ctx.stroke();
        }
      },
      opts.repX || 1,
      opts.repY || 1
    );
  }

  // Sculpted beveled ground plinth so buildings & land plots seat solidly into the sloped mound
  function createTerrainPad(rx, rz, opts = {}) {
    const topY = opts.topY ?? 0.16;
    const skirtY = opts.skirtY ?? -0.14;
    const bevel = opts.bevel ?? 0.35;
    const segMul = window.HP ? Math.min(1.35, Math.max(0.75, window.HP.preset().segScale * 0.62)) : 1.0;
    const segsX = Math.round((opts.segsX || 52) * segMul);
    const segsZ = Math.round((opts.segsZ || 52) * segMul);
    const w = rx * 2;
    const d = rz * 2;
    const geo = new THREE.PlaneGeometry(w, d, segsX, segsZ);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const roundness = opts.roundness ?? 0.35;
    const rNoise = mulberry32(opts.seed || 777);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const nx = Math.abs(x) / Math.max(0.01, rx - bevel);
      const nz = Math.abs(z) / Math.max(0.01, rz - bevel);
      const boxDist = Math.max(nx, nz);
      const euclid = Math.hypot(nx, nz);
      const edgeT = THREE.MathUtils.lerp(boxDist, euclid * 0.85, roundness);
      let y = topY;
      if (edgeT > 1.0) {
        const drop = Math.min(1.0, (edgeT - 1.0) / Math.max(0.08, bevel / Math.min(rx, rz)));
        const smooth = drop * drop * (3 - 2 * drop);
        y = THREE.MathUtils.lerp(topY, skirtY, smooth);
      } else if (opts.bumpAmp) {
        y += (Math.sin(x * 1.8) * Math.cos(z * 1.8) * 0.5 + (rNoise() - 0.5)) * opts.bumpAmp;
      }
      pos.setY(i, y);
    }
    geo.computeVertexNormals();
    const mat = opts.mat || new THREE.MeshStandardMaterial({
      map: makeGrassPadTexture(),
      roughness: 0.94,
      metalness: 0.0
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    return mesh;
  }

  let _shingleUnitGeo = null;
  function getShingleUnitGeo() {
    if (_shingleUnitGeo) return _shingleUnitGeo;
    if (window.HP && window.HP.createBeveledBox) {
      _shingleUnitGeo = window.HP.createBeveledBox(1.0, 1.0, 1.0, 0.14, 1);
    } else {
      _shingleUnitGeo = new THREE.BoxGeometry(1.0, 1.0, 1.0);
    }
    return _shingleUnitGeo;
  }

  function addShingledSlope(grp, xBot, yBot, xTop, yTop, len, roofMat, seed, trimMat, addRafters) {
    if (roofMat && (roofMat.transparent || roofMat.opacity < 0.85)) return;
    const dx = xTop - xBot;
    const dy = yTop - yBot;
    const slopeLen = Math.hypot(dx, dy);
    if (slopeLen < 0.14 || len < 0.14) return;
    // Unit tangent along slope (bottom -> top) & outward upward normal
    const tx = dx / slopeLen;
    const ty = dy / slopeLen;
    let nx = -ty;
    let ny = tx;
    if (ny < 0) { nx = -nx; ny = -ny; }

    const instScale = window.HP ? Math.min(1.25, Math.max(0.65, window.HP.preset().instScale)) : 1.0;
    const targetRow = THREE.MathUtils.clamp(Math.min(slopeLen, len) * 0.115, 0.055, 0.185) / Math.sqrt(instScale);
    const rows = Math.max(4, Math.min(18, Math.round(slopeLen / targetRow)));
    const rowStep = slopeLen / rows;
    const targetCol = rowStep * 1.18;
    const cols = Math.max(4, Math.min(28, Math.round(len / targetCol)));
    const colStep = len / cols;
    const thick = THREE.MathUtils.clamp(rowStep * 0.17, 0.010, 0.026);
    const tileLen = rowStep * 1.24;

    const total = rows * cols;
    const sMat = roofMat.clone();
    sMat.vertexColors = false;
    const inst = new THREE.InstancedMesh(getShingleUnitGeo(), sMat, total);
    inst.castShadow = true;
    inst.receiveShadow = true;

    const rng = mulberry32(seed);
    const dummy = new THREE.Object3D();
    const basis = new THREE.Matrix4();
    const xAxis = new THREE.Vector3(tx, ty, 0);
    const yAxis = new THREE.Vector3(nx, ny, 0);
    const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();
    xAxis.crossVectors(yAxis, zAxis).normalize();
    const tiltQ = new THREE.Quaternion();
    const col = new THREE.Color();
    const baseQ = new THREE.Quaternion();
    let idx = 0;

    for (let rIdx = 0; rIdx < rows; rIdx++) {
      const sFrac = (rIdx + 0.5) / rows;
      const stagger = (rIdx % 2) * 0.5;
      const sx = xBot + dx * sFrac;
      const sy = yBot + dy * sFrac;
      const layerLift = thick * 0.96 + tileLen * 0.048 + (rIdx % 2) * 0.002;
      for (let cIdx = 0; cIdx < cols; cIdx++) {
        let zPos = -len * 0.5 + (cIdx + stagger + 0.5) * colStep;
        let wTile = colStep * 0.93;
        if (zPos + wTile * 0.5 > len * 0.5 + 0.012) {
          const over = (zPos + wTile * 0.5) - (len * 0.5 + 0.012);
          wTile = Math.max(colStep * 0.25, wTile - over);
          zPos -= over * 0.5;
        }
        const pitchJit = (rng() - 0.5) * 0.045;
        const yawJit = (rng() - 0.5) * 0.025;
        const lift = layerLift + (rng() - 0.5) * thick * 0.16;
        basis.makeBasis(xAxis, yAxis, zAxis);
        baseQ.setFromRotationMatrix(basis);
        // Lap overlap slight upward cant at bottom edge of each shingle
        tiltQ.setFromEuler(new THREE.Euler(yawJit, 0, -0.075 + pitchJit));
        dummy.quaternion.copy(baseQ).multiply(tiltQ);
        dummy.position.set(sx + nx * lift, sy + ny * lift, zPos);
        dummy.scale.set(tileLen, thick, wTile);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
        const shade = 0.85 + rng() * 0.26 - (rIdx / rows) * 0.04;
        col.setRGB(shade, shade * (0.985 + rng() * 0.02), shade * (0.97 + rng() * 0.03));
        inst.setColorAt(idx, col);
        idx++;
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    grp.add(inst);

    // Sculpted beveled rafter tails neatly lining the lower eave soffit
    if (addRafters && trimMat && slopeLen >= 0.45 && len >= 0.65) {
      const rCount = Math.max(4, Math.min(14, Math.round(len / 0.36)));
      const rGeo = getShingleUnitGeo();
      const rInst = new THREE.InstancedMesh(rGeo, trimMat, rCount);
      rInst.castShadow = true;
      basis.makeBasis(xAxis, yAxis, zAxis);
      baseQ.setFromRotationMatrix(basis);
      for (let i = 0; i < rCount; i++) {
        const z = -len * 0.46 + (i / Math.max(1, rCount - 1)) * (len * 0.92);
        dummy.position.set(xBot + tx * 0.11 - nx * 0.068, yBot + ty * 0.11 - ny * 0.068, z);
        dummy.quaternion.copy(baseQ);
        dummy.scale.set(0.18, 0.048, 0.038);
        dummy.updateMatrix();
        rInst.setMatrixAt(i, dummy.matrix);
      }
      rInst.instanceMatrix.needsUpdate = true;
      grp.add(rInst);
    }
  }

  function addRidgeCapTiles(grp, yRidge, len, mat, scaleW = 0.13) {
    if (!mat || len < 0.2) return;
    const step = THREE.MathUtils.clamp(len * 0.075, 0.065, 0.21);
    const cnt = Math.max(4, Math.min(26, Math.round(len / step)));
    const geo = getShingleUnitGeo();
    const inst = new THREE.InstancedMesh(geo, mat, cnt);
    inst.castShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < cnt; i++) {
      const z = -len * 0.5 + (i + 0.5) * (len / cnt);
      dummy.position.set(0, yRidge + scaleW * 0.32 + (i % 2) * 0.002, z);
      dummy.rotation.set(0.05, 0, 0);
      dummy.scale.set(scaleW, scaleW * 0.36, (len / cnt) * 1.18);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    grp.add(inst);
  }

  // Extruded solid pitched gable roof along Z with overhang, 3D overlapping shingles, rafter tails & ridge tiles
  function createGableRoof(width, length, height, overhang, roofMat, trimMat) {
    const grp = new THREE.Group();
    const hw = width * 0.5 + overhang;
    const len = length + overhang * 2;
    const shape = new THREE.Shape();
    shape.moveTo(-hw, 0);
    shape.lineTo(0, height);
    shape.lineTo(hw, 0);
    shape.lineTo(hw - 0.08, -0.06);
    shape.lineTo(0, height - 0.09);
    shape.lineTo(-hw + 0.08, -0.06);
    shape.closePath();

    const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false });
    roofGeo.translate(0, 0, -len * 0.5);
    const roofMesh = new THREE.Mesh(roofGeo, roofMat);
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    grp.add(roofMesh);

    const seedBase = Math.round(width * 131 + length * 257 + height * 97) + 4100;
    addShingledSlope(grp, -hw, 0, 0, height, len, roofMat, seedBase, trimMat, true);
    addShingledSlope(grp, hw, 0, 0, height, len, roofMat, seedBase + 19, trimMat, true);

    if (trimMat) {
      const rSz = THREE.MathUtils.clamp(width * 0.042, 0.045, 0.105);
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(rSz, rSz, len + 0.04), trimMat);
      ridge.position.set(0, height + 0.01, 0);
      grp.add(ridge);
      addRidgeCapTiles(grp, height + rSz * 0.46, len + 0.05, trimMat, rSz * 1.32);
    } else {
      addRidgeCapTiles(grp, height, len + 0.03, roofMat, THREE.MathUtils.clamp(width * 0.05, 0.055, 0.13));
    }
    return grp;
  }

  // Extruded solid Dutch gambrel barn roof along Z with 4-slope 3D overlapping shingles, rafter tails & ridge tiles
  function createGambrelRoof(width, length, h1, h2, overhang, roofMat, trimMat) {
    const grp = new THREE.Group();
    const hw = width * 0.5 + overhang;
    const midX = width * 0.30;
    const len = length + overhang * 2;
    const shape = new THREE.Shape();
    shape.moveTo(-hw, 0);
    shape.lineTo(-midX, h1);
    shape.lineTo(0, h1 + h2);
    shape.lineTo(midX, h1);
    shape.lineTo(hw, 0);
    shape.lineTo(hw - 0.07, -0.06);
    shape.lineTo(midX - 0.03, h1 - 0.08);
    shape.lineTo(0, h1 + h2 - 0.09);
    shape.lineTo(-midX + 0.03, h1 - 0.08);
    shape.lineTo(-hw + 0.07, -0.06);
    shape.closePath();

    const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false });
    roofGeo.translate(0, 0, -len * 0.5);
    const roofMesh = new THREE.Mesh(roofGeo, roofMat);
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    grp.add(roofMesh);

    const seedBase = Math.round(width * 173 + length * 311) + 5200;
    addShingledSlope(grp, -hw, 0, -midX, h1, len, roofMat, seedBase, trimMat, true);
    addShingledSlope(grp, -midX, h1, 0, h1 + h2, len, roofMat, seedBase + 11, trimMat, false);
    addShingledSlope(grp, hw, 0, midX, h1, len, roofMat, seedBase + 23, trimMat, true);
    addShingledSlope(grp, midX, h1, 0, h1 + h2, len, roofMat, seedBase + 37, trimMat, false);

    // Crisp hip-break flashing strips at gambrel knees
    for (const sx of [-1, 1]) {
      const knee = new THREE.Mesh(
        window.HP ? window.HP.createBeveledBox(0.065, 0.048, len + 0.03, 0.012, 1) : new THREE.BoxGeometry(0.065, 0.048, len + 0.03),
        trimMat || roofMat
      );
      knee.position.set(sx * midX, h1 + 0.012, 0);
      grp.add(knee);
    }

    if (trimMat) {
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.10, len + 0.04), trimMat);
      ridge.position.set(0, h1 + h2 + 0.01, 0);
      grp.add(ridge);
      addRidgeCapTiles(grp, h1 + h2 + 0.055, len + 0.05, trimMat, 0.155);
    }
    return grp;
  }

  // Solid recessed framed window with panes
  function createFramedWindow(w, h, frameMat, glassMat) {
    const grp = new THREE.Group();
    let gMat = glassMat;
    if (glassMat && glassMat.isMeshStandardMaterial && !glassMat.isMeshPhysicalMaterial && THREE.MeshPhysicalMaterial) {
      gMat = new THREE.MeshPhysicalMaterial({
        color: glassMat.color ? glassMat.color.clone() : 0x8ec5dc,
        emissive: glassMat.emissive ? glassMat.emissive.clone() : 0x000000,
        emissiveIntensity: glassMat.emissiveIntensity || 0,
        roughness: 0.10,
        metalness: 0.08,
        clearcoat: 0.95,
        clearcoatRoughness: 0.06,
        transparent: !!glassMat.transparent,
        opacity: glassMat.opacity ?? 1.0
      });
    }
    const pane = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, h * 0.88, 0.03), gMat);
    grp.add(pane);
    const frameT = 0.045;
    const frameD = 0.065;
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(w + frameT, frameT, frameD), frameMat);
    topBar.position.y = h * 0.5;
    const botBar = new THREE.Mesh(new THREE.BoxGeometry(w + frameT * 1.4, frameT * 1.15, frameD * 1.4), frameMat);
    botBar.position.y = -h * 0.5;
    const leftBar = new THREE.Mesh(new THREE.BoxGeometry(frameT, h, frameD), frameMat);
    leftBar.position.x = -w * 0.5;
    const rightBar = new THREE.Mesh(new THREE.BoxGeometry(frameT, h, frameD), frameMat);
    rightBar.position.x = w * 0.5;
    const vMid = new THREE.Mesh(new THREE.BoxGeometry(frameT * 0.65, h, frameD * 0.8), frameMat);
    const hMid = new THREE.Mesh(new THREE.BoxGeometry(w, frameT * 0.65, frameD * 0.8), frameMat);
    const headerCap = new THREE.Mesh(new THREE.BoxGeometry(w + frameT * 2.1, frameT * 0.72, frameD * 1.48), frameMat);
    headerCap.position.set(0, h * 0.5 + frameT * 0.76, frameD * 0.14);
    grp.add(topBar, botBar, leftBar, rightBar, vMid, hMid, headerCap);
    for (const sx of [-1, 1]) {
      const corbel = new THREE.Mesh(new THREE.BoxGeometry(frameT * 0.85, frameT * 1.05, frameD * 1.15), frameMat);
      corbel.position.set(sx * (w * 0.42), -h * 0.5 - frameT * 0.88, frameD * 0.12);
      grp.add(corbel);
    }
    return grp;
  }

  // Rustic wooden post-and-rail fence run between two XZ points
  function createFenceRun(x0, z0, x1, z1, baseY, postCount, mat, opts = {}) {
    const grp = new THREE.Group();
    const postH = opts.postH ?? 0.62;
    const postR = opts.postR ?? 0.045;
    const rails = opts.rails ?? 2;
    const dx = x1 - x0;
    const dz = z1 - z0;
    const dist = Math.hypot(dx, dz);
    const ang = Math.atan2(dx, dz);

    for (let i = 0; i <= postCount; i++) {
      const t = i / postCount;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(postR * 0.9, postR, postH, 8), mat);
      post.position.set(x0 + dx * t, baseY + postH * 0.45, z0 + dz * t);
      post.castShadow = true;
      grp.add(post);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(postR * 0.62, postR * 1.04, postR * 0.48, 8), mat);
      cap.position.set(x0 + dx * t, baseY + postH * 0.95 + postR * 0.22, z0 + dz * t);
      grp.add(cap);
    }

    const railGeo = new THREE.BoxGeometry(postR * 0.9, 0.055, dist);
    for (let rIdx = 0; rIdx < rails; rIdx++) {
      const frac = rails === 1 ? 0.6 : 0.34 + (rIdx / (rails - 1)) * 0.44;
      const rail = new THREE.Mesh(railGeo, mat);
      rail.position.set((x0 + x1) * 0.5, baseY + postH * frac, (z0 + z1) * 0.5);
      rail.rotation.y = ang;
      rail.castShadow = true;
      grp.add(rail);
    }
    return grp;
  }

  function enableShadows(group) {
    group.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
  }

  const GROUND_Y = 0.16;

  window.PLACE_HELPERS = {
    mulberry32,
    makeCanvasTex,
    makePlankTexture,
    makeShingleTexture,
    makeStoneTexture,
    makeMetalTexture,
    makeSoilTexture,
    makeGrassPadTexture,
    makeWaterTexture,
    createTerrainPad,
    createGableRoof,
    createGambrelRoof,
    createFramedWindow,
    createFenceRun,
    addShingledSlope,
    addRidgeCapTiles,
    getShingleUnitGeo,
    enableShadows,
    GROUND_Y
  };

  window.PLACE_SPECIES = window.PLACE_SPECIES || {};
})();

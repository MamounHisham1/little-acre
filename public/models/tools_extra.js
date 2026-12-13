(() => {
  "use strict";

  const H = window.PLACE_HELPERS;
  const HP = window.HP;
  const GROUND_Y = H.GROUND_Y;
  window.ELEMENT_SPECIES = window.ELEMENT_SPECIES || {};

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
    if (ArrayBuffer.isView(arr)) {
      geo.setIndex(new THREE.BufferAttribute(arr, 1));
    } else {
      geo.setIndex(arr);
    }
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

  function makeCyl(rt, rb, h, segs, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), mat);
    m.position.set(x, y, z);
    return m;
  }

  function makeSphere(r, ws, hs, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, ws, hs), mat);
    m.position.set(x, y, z);
    return m;
  }

  function makeTorus(r, tube, rs, ts, mat, x = 0, y = 0, z = 0, arc = Math.PI * 2) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, rs, ts, arc), mat);
    m.position.set(x, y, z);
    return m;
  }

  function makeTube(pts, tubularSegs, r, radialSegs, mat, closed = false) {
    const curve = pts instanceof THREE.Curve ? pts : new THREE.CatmullRomCurve3(pts, closed);
    return new THREE.Mesh(new THREE.TubeGeometry(curve, tubularSegs, r, radialSegs, closed), mat);
  }

  function makeTaperedTubeGeo(curve, segU, segV, rFn, squareRatio = 0) {
    const frames = curve.computeFrenetFrames(segU, false);
    const positions = new Float32Array((segU + 1) * (segV + 1) * 3);
    const uvs = new Float32Array((segU + 1) * (segV + 1) * 2);
    const indices = new Uint32Array(segU * segV * 6);
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const b = new THREE.Vector3();

    let vi = 0;
    let ui = 0;
    for (let i = 0; i <= segU; i++) {
      const t = i / segU;
      curve.getPointAt(t, p);
      n.copy(frames.normals[i]);
      b.copy(frames.binormals[i]);
      const rr = rFn(t);
      const rx = typeof rr === "number" ? rr : rr[0];
      const ry = typeof rr === "number" ? rr : rr[1];
      for (let j = 0; j <= segV; j++) {
        const v = j / segV;
        const ang = v * Math.PI * 2 + (squareRatio > 0 ? Math.PI * 0.25 : 0);
        let cx = Math.cos(ang);
        let cy = Math.sin(ang);
        if (squareRatio > 0) {
          const sx = Math.sign(cx) * Math.pow(Math.abs(cx), 1 - squareRatio * 0.68);
          const sy = Math.sign(cy) * Math.pow(Math.abs(cy), 1 - squareRatio * 0.68);
          cx = sx;
          cy = sy;
        }
        positions[vi++] = p.x + n.x * cx * rx + b.x * cy * ry;
        positions[vi++] = p.y + n.y * cx * rx + b.y * cy * ry;
        positions[vi++] = p.z + n.z * cx * rx + b.z * cy * ry;
        uvs[ui++] = v;
        uvs[ui++] = t;
      }
    }
    let ii = 0;
    const stride = segV + 1;
    for (let i = 0; i < segU; i++) {
      for (let j = 0; j < segV; j++) {
        const a = i * stride + j;
        const c = a + stride;
        indices[ii++] = a;
        indices[ii++] = a + 1;
        indices[ii++] = c;
        indices[ii++] = c;
        indices[ii++] = a + 1;
        indices[ii++] = c + 1;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    setIdx(geo, indices);
    geo.computeVertexNormals();
    return geo;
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
      if (it.q) {
        dummy.quaternion.copy(it.q);
      } else {
        dummy.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0);
      }
      if (typeof it.s === "number") {
        dummy.scale.set(it.s, it.s, it.s);
      } else {
        dummy.scale.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1);
      }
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

  // ---------- Procedural Canvas Textures ----------
  function makeTurnedWoodTex(baseHex = "#c9a472", grainHex = "#7f5930", seed = 1101) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 320; i++) {
        ctx.strokeStyle = grainHex;
        ctx.globalAlpha = 0.08 + r() * 0.16;
        ctx.lineWidth = 0.9 + r() * 1.9;
        const x = r() * w;
        const drift = (r() - 0.5) * 14;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.bezierCurveTo(x + drift, h * 0.33, x - drift, h * 0.66, x + drift * 0.3, h);
        ctx.stroke();
      }
      for (let i = 0; i < 120; i++) {
        ctx.fillStyle = "#fff6e5";
        ctx.globalAlpha = 0.04 + r() * 0.06;
        ctx.fillRect(r() * w, r() * h, 1.5, 22 + r() * 40);
      }
      ctx.globalAlpha = 1;
    }, 1, 2);
  }

  function makeWoodEndGrainTex(baseHex = "#d3aa72", ringHex = "#84582c", seed = 1102) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      const cx = w * 0.5 + (r() - 0.5) * 10;
      const cy = h * 0.5 + (r() - 0.5) * 10;
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, w * 0.5);
      grad.addColorStop(0, "rgba(110,68,30,0.34)");
      grad.addColorStop(0.55, "rgba(180,130,72,0.06)");
      grad.addColorStop(0.88, "rgba(235,205,155,0.22)");
      grad.addColorStop(1, "rgba(72,48,24,0.45)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      for (let rad = 6; rad < 124; rad += 5.5 + r() * 3) {
        ctx.strokeStyle = ringHex;
        ctx.globalAlpha = 0.25 + r() * 0.26;
        ctx.lineWidth = 1.1 + r() * 1.3;
        ctx.beginPath();
        for (let a = 0; a <= 48; a++) {
          const th = (a / 48) * Math.PI * 2;
          const wob = 1 + 0.035 * Math.sin(th * 3 + rad * 0.2) + 0.02 * Math.cos(th * 5 - rad * 0.13);
          const px = cx + Math.cos(th) * rad * wob;
          const py = cy + Math.sin(th) * rad * wob;
          if (a === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(42,26,14,0.52)";
      ctx.globalAlpha = 0.7;
      for (let c = 0; c < 4; c++) {
        const ang = r() * Math.PI * 2;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * 5, cy + Math.sin(ang) * 5);
        ctx.lineTo(cx + Math.cos(ang + 0.06) * (60 + r() * 58), cy + Math.sin(ang + 0.06) * (60 + r() * 58));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    });
  }

  function makeBarkTex(baseHex = "#513b29", seed = 1103) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 340; i++) {
        ctx.fillStyle = r() < 0.55 ? "rgba(22,14,8,0.44)" : "rgba(122,96,68,0.28)";
        ctx.fillRect(r() * w, r() * h, 2.5 + r() * 5.5, 18 + r() * 56);
      }
      for (let i = 0; i < 40; i++) {
        ctx.fillStyle = "rgba(76,108,46,0.26)";
        ctx.beginPath();
        ctx.ellipse(r() * w, r() * h, 5 + r() * 14, 3 + r() * 8, r() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }, 2, 1);
  }

  function makeGalvanizedTex(baseHex = "#b4bec6", seed = 1104) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 240; i++) {
        const cx = r() * w;
        const cy = r() * h;
        const sides = 5 + Math.floor(r() * 3);
        const rad = 6 + r() * 16;
        const shade = r() < 0.5 ? `rgba(255,255,255,${0.05 + r() * 0.14})` : `rgba(48,58,68,${0.05 + r() * 0.13})`;
        ctx.fillStyle = shade;
        ctx.beginPath();
        for (let s = 0; s < sides; s++) {
          const a = (s / sides) * Math.PI * 2 + r() * 0.3;
          const px = cx + Math.cos(a) * rad;
          const py = cy + Math.sin(a) * rad;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      }
      for (let i = 0; i < 160; i++) {
        ctx.fillStyle = "rgba(255,255,255,0.08)";
        ctx.fillRect(r() * w, r() * h, 10 + r() * 26, 1.2);
      }
    }, 2, 2);
  }

  function makeBrushedSteelTex(baseHex = "#c6ced6", seed = 1105, smudgeBottom = false) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 650; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(255,255,255,0.12)" : "rgba(38,44,52,0.11)";
        ctx.fillRect(r() * w, r() * h, 18 + r() * 68, 1.2);
      }
      if (smudgeBottom) {
        const g = ctx.createLinearGradient(0, h * 0.62, 0, h);
        g.addColorStop(0, "rgba(62,44,28,0)");
        g.addColorStop(1, "rgba(56,39,24,0.52)");
        ctx.fillStyle = g;
        ctx.fillRect(0, h * 0.62, w, h * 0.38);
      }
    });
  }

  function makeRopeTex(baseHex = "#c8a772", darkHex = "#785a30", seed = 1106) {
    return H.makeCanvasTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = darkHex;
      ctx.lineWidth = 4.5;
      for (let i = -h; i < w + h; i += 14) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + h, h);
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(252,238,205,0.34)";
      ctx.lineWidth = 2.2;
      for (let i = -h + 5; i < w + h; i += 14) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + h, h);
        ctx.stroke();
      }
    }, 6, 1);
  }

  function makeBurlapTex(baseHex = "#c7a36e", seed = 1107) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < w; i += 7) {
        ctx.fillStyle = (i / 7) % 2 === 0 ? "rgba(72,49,22,0.22)" : "rgba(248,232,196,0.14)";
        ctx.fillRect(i, 0, 2.6, h);
        ctx.fillStyle = (i / 7) % 2 === 0 ? "rgba(72,49,22,0.19)" : "rgba(248,232,196,0.12)";
        ctx.fillRect(0, i, w, 2.6);
      }
      for (let i = 0; i < 600; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(48,32,16,0.09)" : "rgba(255,244,218,0.08)";
        ctx.fillRect(r() * w, r() * h, 3, 3);
      }
    }, 2, 2);
  }

  function makeGrainStampTex(label, accentHex = "#7a2c1c") {
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#d9ba86";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(92,64,32,0.22)";
      ctx.lineWidth = 2;
      for (let i = 0; i < w; i += 8) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
      }
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 7;
      ctx.beginPath();
      safeRoundRect(ctx, 18, 22, w - 36, h - 44, 18);
      ctx.stroke();
      ctx.strokeStyle = "#3c2a18";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      safeRoundRect(ctx, 29, 33, w - 58, h - 66, 12);
      ctx.stroke();

      // Drawn wheat sheaf emblem
      ctx.save();
      ctx.translate(w * 0.5, 102);
      for (const tilt of [-0.42, -0.2, 0, 0.2, 0.42]) {
        ctx.save();
        ctx.rotate(tilt);
        ctx.strokeStyle = "#6c4814";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, 34);
        ctx.lineTo(0, -34);
        ctx.stroke();
        ctx.fillStyle = "#c88d22";
        for (let k = -28; k <= 4; k += 10) {
          ctx.beginPath();
          ctx.ellipse(-5, k, 3.8, 6.2, -0.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.ellipse(5, k, 3.8, 6.2, 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.fillStyle = accentHex;
      ctx.fillRect(-16, 18, 32, 7);
      ctx.restore();

      ctx.fillStyle = accentHex;
      ctx.font = "bold 40px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, w * 0.5, 178);
      ctx.fillStyle = "#48331c";
      ctx.font = "bold 15px sans-serif";
      ctx.fillText("STONE GROUND · 50 LB", w * 0.5, 210);
    });
  }

  function makeSeedBadgeTex(title, bgHex, accentHex, kind) {
    return H.makeCanvasTex(256, 320, (ctx, w, h) => {
      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = accentHex;
      ctx.fillRect(0, 0, w, 62);
      ctx.fillRect(0, h - 42, w, 42);
      ctx.strokeStyle = "#3f2e1d";
      ctx.lineWidth = 5;
      ctx.beginPath();
      safeRoundRect(ctx, 12, 12, w - 24, h - 24, 14);
      ctx.stroke();

      ctx.fillStyle = "#fffaf0";
      ctx.font = "bold 30px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(title, w * 0.5, 36);

      ctx.fillStyle = "rgba(255,252,244,0.88)";
      ctx.beginPath();
      ctx.arc(w * 0.5, 166, 76, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.save();
      ctx.translate(w * 0.5, 168);
      if (kind === "corn") {
        ctx.fillStyle = "#eab922";
        ctx.beginPath();
        ctx.ellipse(0, -8, 24, 48, 0.08, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#b87c10";
        ctx.lineWidth = 2;
        for (let y = -42; y <= 26; y += 11) {
          ctx.beginPath(); ctx.moveTo(-20, y); ctx.lineTo(20, y); ctx.stroke();
        }
        ctx.fillStyle = "#3e8b38";
        ctx.beginPath();
        ctx.moveTo(0, 48); ctx.quadraticCurveTo(-48, 12, -26, -28); ctx.quadraticCurveTo(-18, 18, 0, 34); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(0, 48); ctx.quadraticCurveTo(48, 12, 26, -24); ctx.quadraticCurveTo(18, 18, 0, 34); ctx.fill();
      } else if (kind === "tomato") {
        ctx.fillStyle = "#d92a22";
        ctx.beginPath();
        ctx.ellipse(-6, 8, 38, 34, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(12, 10, 32, 31, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.28)";
        ctx.beginPath();
        ctx.ellipse(-18, -6, 11, 7, -0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#2f7d32";
        for (let i = 0; i < 5; i++) {
          ctx.save();
          ctx.translate(2, -20);
          ctx.rotate((i / 5) * Math.PI * 2);
          ctx.beginPath();
          ctx.ellipse(0, -11, 5, 14, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else if (kind === "sunflower") {
        for (let i = 0; i < 14; i++) {
          ctx.save();
          ctx.rotate((i / 14) * Math.PI * 2);
          ctx.fillStyle = i % 2 === 0 ? "#f4be1c" : "#e39f14";
          ctx.beginPath();
          ctx.ellipse(0, -40, 10, 22, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = "#4c2c16";
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === "wheat") {
        for (const t of [-0.36, -0.14, 0.14, 0.36]) {
          ctx.save();
          ctx.rotate(t);
          ctx.strokeStyle = "#7a5216";
          ctx.lineWidth = 4;
          ctx.beginPath(); ctx.moveTo(0, 44); ctx.lineTo(0, -44); ctx.stroke();
          ctx.fillStyle = "#dfa326";
          for (let y = -36; y <= 6; y += 11) {
            ctx.beginPath(); ctx.ellipse(-6, y, 4.5, 7, -0.45, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.ellipse(6, y, 4.5, 7, 0.45, 0, Math.PI * 2); ctx.fill();
          }
          ctx.restore();
        }
      } else {
        ctx.fillStyle = "#e86e1c";
        ctx.beginPath();
        ctx.moveTo(-22, -26);
        ctx.lineTo(22, -26);
        ctx.lineTo(0, 48);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#3c8b34";
        for (const t of [-0.45, 0, 0.45]) {
          ctx.save();
          ctx.translate(0, -26);
          ctx.rotate(t);
          ctx.beginPath(); ctx.ellipse(0, -18, 7, 20, 0, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
      }
      ctx.restore();

      ctx.fillStyle = "#fff8e8";
      ctx.font = "bold 17px sans-serif";
      ctx.fillText("HEIRLOOM SEEDS", w * 0.5, h - 22);
    });
  }

  function makeFertilizerTex() {
    return H.makeCanvasTex(512, 320, (ctx, w, h) => {
      ctx.fillStyle = "#ece5d4";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(95,88,72,0.14)";
      ctx.lineWidth = 2;
      for (let i = 0; i < w; i += 10) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
      }
      for (let j = 0; j < h; j += 10) {
        ctx.beginPath(); ctx.moveTo(0, j); ctx.lineTo(w, j); ctx.stroke();
      }
      ctx.fillStyle = "#266434";
      ctx.fillRect(24, 24, w - 48, 86);
      ctx.fillStyle = "#d9a728";
      ctx.fillRect(24, 108, w - 48, 12);
      ctx.fillStyle = "#266434";
      ctx.fillRect(24, h - 56, w - 48, 32);

      ctx.strokeStyle = "#1d4c28";
      ctx.lineWidth = 6;
      ctx.beginPath();
      safeRoundRect(ctx, 20, 20, w - 40, h - 40, 14);
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 46px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("N-P-K ORGANIC", w * 0.5, 68);

      // Golden-green leaf crest
      ctx.save();
      ctx.translate(106, 192);
      ctx.fillStyle = "#317f3e";
      ctx.beginPath();
      ctx.ellipse(-12, 0, 16, 30, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#56a64b";
      ctx.beginPath();
      ctx.ellipse(14, -4, 15, 28, 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = "#1f4f2a";
      ctx.font = "bold 42px sans-serif";
      ctx.fillText("10 - 10 - 10", w * 0.58, 174);
      ctx.fillStyle = "#5c4a2a";
      ctx.font = "bold 22px sans-serif";
      ctx.fillText("ALL-NATURAL PLANT FOOD", w * 0.58, 218);

      ctx.fillStyle = "#f9e3a0";
      ctx.font = "bold 18px sans-serif";
      ctx.fillText("SLOW RELEASE · NET WT 40 LB", w * 0.5, h - 40);
    });
  }

  function makeHayTex(seed = 1108) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = "#d5a93c";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1100; i++) {
        ctx.strokeStyle = r() < 0.5 ? "rgba(248,225,134,0.58)" : "rgba(148,104,22,0.46)";
        ctx.lineWidth = 1.2 + r() * 1.6;
        const x = r() * w;
        const y = r() * h;
        const a = r() * Math.PI;
        const l = 12 + r() * 30;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
        ctx.stroke();
      }
    }, 2, 2);
  }

  function makeWickerTex(baseHex = "#b88446", darkHex = "#6c471f", seed = 1109) {
    return H.makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = darkHex;
      ctx.fillRect(0, 0, w, h);
      const rh = 16;
      const cw = 32;
      for (let row = 0; row < h / rh; row++) {
        const off = (row % 2) * (cw * 0.5);
        for (let col = -1; col <= w / cw; col++) {
          const x = col * cw + off;
          const y = row * rh;
          const g = ctx.createLinearGradient(x, y, x + cw, y);
          g.addColorStop(0, darkHex);
          g.addColorStop(0.5, baseHex);
          g.addColorStop(1, darkHex);
          ctx.fillStyle = g;
          ctx.beginPath();
          safeRoundRect(ctx, x + 1, y + 2, cw - 2, rh - 4, 4);
          ctx.fill();
        }
      }
    }, 3, 2);
  }

  function makeEggTex(baseHex, speckleHex, seed = 1110) {
    const r = H.mulberry32(seed);
    return H.makeCanvasTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 160; i++) {
        ctx.fillStyle = speckleHex;
        ctx.globalAlpha = 0.14 + r() * 0.36;
        ctx.beginPath();
        ctx.arc(r() * w, r() * h, 0.7 + r() * 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
  }

  function makeSmallPlaqueTex(line1, line2, bgHex = "#b89038", textHex = "#2a1c08") {
    return H.makeCanvasTex(256, 128, (ctx, w, h) => {
      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = textHex;
      ctx.lineWidth = 6;
      ctx.beginPath();
      safeRoundRect(ctx, 10, 10, w - 20, h - 20, 14);
      ctx.stroke();
      ctx.fillStyle = textHex;
      ctx.font = "bold 30px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(line1, w * 0.5, line2 ? 48 : 64);
      if (line2) {
        ctx.font = "bold 20px sans-serif";
        ctx.fillText(line2, w * 0.5, 86);
      }
    });
  }

  function makeCircularPad(rx, rz, opts = {}) {
    return H.createTerrainPad(rx, rz ?? rx, {
      topY: GROUND_Y,
      skirtY: -0.09,
      bevel: Math.min(rx, rz ?? rx) * 0.24,
      roundness: opts.roundness ?? 0.96,
      segsX: opts.segs ?? 46,
      segsZ: opts.segs ?? 46,
      seed: opts.seed || 1200,
      bumpAmp: opts.bumpAmp ?? 0.008,
      mat: opts.mat
    });
  }

  function addScatteredPebbles(parent, count, rMin, rMax, seed, yBase = GROUND_Y, mat) {
    const rng = H.mulberry32(seed);
    const pMat = mat || new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.04 });
    const rockGeo = HP.createDisplacedRock(1, 2, seed + 51, 0.06, 0.14);
    const palette = [0x8b857b, 0x726d64, 0x9f9688, 0x625d55, 0xa89d8b];
    const items = [];
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const rad = rMin + Math.sqrt(rng()) * (rMax - rMin);
      const s = 0.022 + rng() * 0.042;
      items.push({
        x: Math.cos(a) * rad,
        y: yBase + s * 0.34,
        z: Math.sin(a) * rad,
        rx: rng() * Math.PI,
        ry: rng() * Math.PI,
        rz: rng() * Math.PI,
        sx: s * (0.9 + rng() * 0.5),
        sy: s * (0.48 + rng() * 0.3),
        sz: s * (0.85 + rng() * 0.45),
        color: palette[Math.floor(rng() * palette.length)]
      });
    }
    addInstanced(parent, rockGeo, pMat, items);
  }

  function addGrassTufts(parent, centers, seed, yBase = GROUND_Y) {
    const rng = H.mulberry32(seed);
    const bladeGeo = raw(() => {
      const g = new THREE.ConeGeometry(0.014, 0.14, 5, 3);
      g.translate(0, 0.07, 0);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        pos.setZ(i, pos.getZ(i) + y * y * 1.45);
      }
      g.computeVertexNormals();
      return g;
    });
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
    const greens = [0x4c7a2d, 0x5d8f34, 0x3e6824, 0x6fa03b];
    const items = [];
    for (const [cx, cz, scale = 1] of centers) {
      const blades = 9 + Math.floor(rng() * 5);
      for (let i = 0; i < blades; i++) {
        const a = (i / blades) * Math.PI * 2 + (rng() - 0.5) * 0.35;
        const dist = rng() * 0.045 * scale;
        items.push({
          x: cx + Math.cos(a) * dist,
          y: yBase - 0.008,
          z: cz + Math.sin(a) * dist,
          rx: 0.18 + rng() * 0.42,
          ry: a,
          rz: (rng() - 0.5) * 0.18,
          sx: (0.75 + rng() * 0.5) * scale,
          sy: (0.7 + rng() * 0.75) * scale,
          sz: (0.75 + rng() * 0.5) * scale,
          color: greens[Math.floor(rng() * greens.length)]
        });
      }
    }
    addInstanced(parent, bladeGeo, mat, items);
  }

  function addStrawWisps(parent, cx, cz, yBase, count, radX, radZ, lenBase, seed, spreadY = 0.06) {
    const rng = H.mulberry32(seed);
    const strawGeo = raw(() => {
      const c = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.5, 0, 0),
        new THREE.Vector3(-0.18, 0.08, 0.04),
        new THREE.Vector3(0.2, 0.06, -0.04),
        new THREE.Vector3(0.5, -0.02, 0.02)
      ]);
      return new THREE.TubeGeometry(c, 7, 0.018, 5, false);
    });
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 });
    const palette = [0xe4be4e, 0xd4a638, 0xf0cf6d, 0xc3942c];
    const items = [];
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng());
      const l = lenBase * (0.7 + rng() * 0.65);
      items.push({
        x: cx + Math.cos(a) * d * radX,
        y: yBase + rng() * spreadY,
        z: cz + Math.sin(a) * d * radZ,
        rx: (rng() - 0.5) * 0.75,
        ry: rng() * Math.PI * 2,
        rz: (rng() - 0.5) * 0.75,
        sx: l,
        sy: 0.42 + rng() * 0.35,
        sz: 0.42 + rng() * 0.35,
        color: palette[Math.floor(rng() * palette.length)]
      });
    }
    addInstanced(parent, strawGeo, mat, items);
  }

  function makeSoilMound(rx, ry, rz, seed, mat) {
    const geo = new THREE.SphereGeometry(1, 34, 20, 0, Math.PI * 2, 0, Math.PI * 0.54);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const n = HP.fbm3(x * 2.8 + seed, y * 2.8, z * 2.8 - seed, 3);
      const rScale = 1 + n * 0.16 * (1 - y * 0.55);
      pos.setXYZ(i, x * rx * rScale, y * ry * (1 + n * 0.14), z * rz * rScale);
    }
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, mat);
  }

  function makeWoodMaterial(baseHex, grainHex, seed, roughness = 0.62) {
    return new THREE.MeshStandardMaterial({
      map: makeTurnedWoodTex(baseHex, grainHex, seed),
      roughness,
      metalness: 0.02
    });
  }

  function makeAppleGeo() {
    return raw(() => {
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        const a = t * Math.PI;
        let r = Math.sin(a) * (0.94 + 0.12 * Math.sin(a * 2));
        let y = -Math.cos(a) * 0.88;
        if (t < 0.14) y += (0.14 - t) * 1.1;
        if (t > 0.86) y -= (t - 0.86) * 1.3;
        pts.push(new THREE.Vector2(Math.max(0.002, r), y));
      }
      return new THREE.LatheGeometry(pts, 14);
    });
  }

  function makePearGeo() {
    return raw(() => {
      const pts = [
        new THREE.Vector2(0.002, -0.95),
        new THREE.Vector2(0.55, -0.88),
        new THREE.Vector2(0.86, -0.52),
        new THREE.Vector2(0.82, -0.05),
        new THREE.Vector2(0.54, 0.40),
        new THREE.Vector2(0.40, 0.78),
        new THREE.Vector2(0.18, 1.02),
        new THREE.Vector2(0.002, 1.06)
      ];
      return new THREE.LatheGeometry(pts, 14);
    });
  }

  function makeLemonGeo() {
    return raw(() => {
      const pts = [
        new THREE.Vector2(0.002, -1.16),
        new THREE.Vector2(0.18, -1.02),
        new THREE.Vector2(0.32, -0.86),
        new THREE.Vector2(0.66, -0.45),
        new THREE.Vector2(0.75, 0.0),
        new THREE.Vector2(0.66, 0.45),
        new THREE.Vector2(0.32, 0.86),
        new THREE.Vector2(0.18, 1.02),
        new THREE.Vector2(0.002, 1.16)
      ];
      return new THREE.LatheGeometry(pts, 14);
    });
  }

  function makeEggGeo() {
    return raw(() => {
      const pts = [];
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        const th = t * Math.PI;
        const y = -Math.cos(th);
        const asym = 1 - 0.21 * y - 0.04 * y * y;
        const r = Math.sin(th) * 0.74 * asym;
        pts.push(new THREE.Vector2(Math.max(0.002, r), y));
      }
      return new THREE.LatheGeometry(pts, 16);
    });
  }

  function makeSlattedCrate(w, h, d, plankMat, postMat, nailMat, slats = 3) {
    const grp = new THREE.Group();
    const postGeo = sharedGeo(raw(() => new THREE.CylinderGeometry(0.028, 0.028, h - 0.015, 3)));
    const pAngles = [Math.PI * 0.25, -Math.PI * 0.25, Math.PI * 0.75, -Math.PI * 0.75];
    const corners = [
      [-w * 0.5 + 0.028, -d * 0.5 + 0.028],
      [w * 0.5 - 0.028, -d * 0.5 + 0.028],
      [-w * 0.5 + 0.028, d * 0.5 - 0.028],
      [w * 0.5 - 0.028, d * 0.5 - 0.028]
    ];
    for (let i = 0; i < 4; i++) {
      const p = new THREE.Mesh(postGeo, postMat);
      p.position.set(corners[i][0], h * 0.5, corners[i][1]);
      p.rotation.y = pAngles[i];
      grp.add(p);
    }

    // Bottom planks
    const bBoards = 4;
    const bStep = (d - 0.04) / bBoards;
    const bGeo = sharedGeo(raw(() => HP.createBeveledBox(w - 0.02, 0.018, bStep * 0.86, 0.003, 1)));
    for (let i = 0; i < bBoards; i++) {
      const bm = new THREE.Mesh(bGeo, plankMat);
      bm.position.set(0, 0.011, -(d - 0.04) * 0.5 + (i + 0.5) * bStep);
      grp.add(bm);
    }

    const gap = 0.022;
    const slatH = (h - gap * (slats + 0.5)) / slats;
    const t = 0.017;
    const fbGeo = sharedGeo(raw(() => HP.createBeveledBox(w, slatH, t, 0.003, 1)));
    const lrGeo = sharedGeo(raw(() => HP.createBeveledBox(t, slatH, d - t * 1.4, 0.003, 1)));
    const nails = [];
    for (let s = 0; s < slats; s++) {
      const y = gap * 0.65 + slatH * 0.5 + s * (slatH + gap);
      for (const sz of [-1, 1]) {
        const sm = new THREE.Mesh(fbGeo, plankMat);
        sm.position.set(0, y, sz * (d * 0.5 - t * 0.5));
        grp.add(sm);
        for (const sx of [-1, 1]) {
          nails.push({ x: sx * (w * 0.5 - 0.024), y: y + slatH * 0.22, z: sz * (d * 0.5 + 0.002), rx: Math.PI * 0.5 });
          nails.push({ x: sx * (w * 0.5 - 0.024), y: y - slatH * 0.22, z: sz * (d * 0.5 + 0.002), rx: Math.PI * 0.5 });
        }
      }
      for (const sx of [-1, 1]) {
        const sm = new THREE.Mesh(lrGeo, plankMat);
        sm.position.set(sx * (w * 0.5 - t * 0.5), y, 0);
        grp.add(sm);
      }
    }
    // End grip cleats
    const cleatGeo = sharedGeo(raw(() => HP.createBeveledBox(0.022, 0.028, d * 0.42, 0.004, 1)));
    for (const sx of [-1, 1]) {
      const cl = new THREE.Mesh(cleatGeo, postMat);
      cl.position.set(sx * (w * 0.5 + 0.006), h - 0.055, 0);
      grp.add(cl);
    }
    const nailGeo = raw(() => new THREE.CylinderGeometry(0.0045, 0.0045, 0.006, 6));
    addInstanced(grp, nailGeo, nailMat, nails);
    return grp;
  }

  function makeWickerBasket(rBot, rTop, h, coils, ribs, weaveMat, rimMat, handleMode = "arch", seed = 10) {
    const grp = new THREE.Group();
    const rng = H.mulberry32(seed);

    // Recessed solid woven core liner for zero see-through leaks
    const corePts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const bulge = Math.sin(t * Math.PI) * (rTop - rBot) * 0.26;
      corePts.push(new THREE.Vector2(THREE.MathUtils.lerp(rBot, rTop, t) + bulge - 0.011, t * h));
    }
    const coreGeo = raw(() => new THREE.LatheGeometry(corePts, 28));
    const innerMat = weaveMat.clone();
    innerMat.side = THREE.DoubleSide;
    grp.add(new THREE.Mesh(coreGeo, innerMat));
    const baseDisc = new THREE.Mesh(raw(() => new THREE.CylinderGeometry(rBot, rBot * 0.96, 0.022, 24)), rimMat);
    baseDisc.position.y = 0.011;
    grp.add(baseDisc);

    // Stacked horizontal ribbed torus weave courses
    const tubeR = (h / coils) * 0.54;
    for (let c = 0; c < coils; c++) {
      const t = (c + 0.5) / coils;
      const bulge = Math.sin(t * Math.PI) * (rTop - rBot) * 0.26;
      const r = THREE.MathUtils.lerp(rBot, rTop, t) + bulge;
      const torusGeo = raw(() => new THREE.TorusGeometry(r, tubeR * (0.94 + rng() * 0.12), 7, 30));
      const mesh = new THREE.Mesh(torusGeo, weaveMat);
      mesh.rotation.x = Math.PI * 0.5;
      mesh.position.y = t * h;
      grp.add(mesh);
    }

    // Thick braided upper rim lip
    const rimGeo = new THREE.TorusGeometry(rTop + 0.006, tubeR * 1.38, 10, 36);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.rotation.x = Math.PI * 0.5;
    rim.position.y = h + tubeR * 0.2;
    grp.add(rim);

    // Vertical rib staves
    const ribPts = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const bulge = Math.sin(t * Math.PI) * (rTop - rBot) * 0.26;
      ribPts.push(new THREE.Vector3(THREE.MathUtils.lerp(rBot, rTop, t) + bulge + tubeR * 0.52, t * (h + 0.01), 0));
    }
    const ribCurve = new THREE.CatmullRomCurve3(ribPts);
    const ribGeo = raw(() => new THREE.TubeGeometry(ribCurve, 10, tubeR * 0.44, 5, false));
    const ribItems = [];
    for (let i = 0; i < ribs; i++) {
      ribItems.push({ ry: (i / ribs) * Math.PI * 2 });
    }
    addInstanced(grp, ribGeo, rimMat, ribItems);

    // Braided arched curved carrying handles
    if (handleMode === "arch") {
      const hPts = [
        new THREE.Vector3(-rTop - 0.005, h, 0),
        new THREE.Vector3(-rTop * 0.92, h + rTop * 0.78, 0),
        new THREE.Vector3(-rTop * 0.42, h + rTop * 1.18, 0),
        new THREE.Vector3(0, h + rTop * 1.26, 0),
        new THREE.Vector3(rTop * 0.42, h + rTop * 1.18, 0),
        new THREE.Vector3(rTop * 0.92, h + rTop * 0.78, 0),
        new THREE.Vector3(rTop + 0.005, h, 0)
      ];
      const baseCurve = new THREE.CatmullRomCurve3(hPts);
      for (const phase of [0, Math.PI]) {
        const twistPts = [];
        for (let i = 0; i <= 32; i++) {
          const t = i / 32;
          const pt = baseCurve.getPointAt(t);
          const ang = t * Math.PI * 14 + phase;
          pt.z += Math.sin(ang) * 0.009;
          pt.y += Math.cos(ang) * 0.007;
          twistPts.push(pt);
        }
        grp.add(makeTube(twistPts, 34, 0.011, 7, rimMat));
      }
    } else if (handleMode === "ears") {
      for (const sx of [-1, 1]) {
        const ePts = [
          new THREE.Vector3(sx * rTop, h - 0.01, -0.095),
          new THREE.Vector3(sx * (rTop + 0.065), h + 0.075, -0.058),
          new THREE.Vector3(sx * (rTop + 0.082), h + 0.105, 0),
          new THREE.Vector3(sx * (rTop + 0.065), h + 0.075, 0.058),
          new THREE.Vector3(sx * rTop, h - 0.01, 0.095)
        ];
        grp.add(makeTube(ePts, 18, 0.014, 7, rimMat));
      }
    }
    return grp;
  }

  // =========================================================================
  // 1. SHOVEL — Upright round-point digging spade in dark loam mound
  // =========================================================================
  function buildShovel() {
    const group = new THREE.Group();
    const grassMat = new THREE.MeshStandardMaterial({ map: H.makeGrassPadTexture("#547834", { seed: 2001 }), roughness: 0.92 });
    const loamMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#4b3522", { seed: 2002 }), roughness: 0.96 });
    const ashMat = makeWoodMaterial("#d7b581", "#8d683b", 2003, 0.56);
    const steelMat = new THREE.MeshStandardMaterial({ map: makeBrushedSteelTex("#c4ccd4", 2004, true), roughness: 0.30, metalness: 0.84 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.44, metalness: 0.78 });
    const crimsonMat = new THREE.MeshPhysicalMaterial({ color: 0xb5241e, roughness: 0.32, metalness: 0.18, clearcoat: 0.55 });
    const rivetMat = new THREE.MeshStandardMaterial({ color: 0xd8dfe6, roughness: 0.25, metalness: 0.9 });

    group.add(makeCircularPad(1.06, 1.06, { mat: grassMat, seed: 2005, segs: 54 }));

    // Sculpted mound of loose dark loam + clods + pebbles
    const mound = makeSoilMound(0.58, 0.21, 0.54, 20.4, loamMat);
    mound.position.set(0.02, GROUND_Y - 0.02, 0.02);
    group.add(mound);
    addScatteredPebbles(group, 28, 0.26, 0.82, 2006, GROUND_Y);
    addScatteredPebbles(group, 16, 0.08, 0.42, 2007, GROUND_Y + 0.11, loamMat);
    addGrassTufts(group, [[-0.64, 0.36, 1.0], [0.62, -0.34, 0.95], [-0.46, -0.58, 0.9], [0.55, 0.48, 0.85]], 2008);

    const spade = new THREE.Group();
    spade.position.set(0, GROUND_Y + 0.12, 0.02);
    spade.rotation.set(0.14, 0.24, -0.17);
    group.add(spade);

    // Dished concave tapered brushed-steel round-point blade (thickened double-sided surface)
    const segU = 22;
    const segV = 24;
    const bladeLen = 0.52;
    const maxHalfW = 0.195;
    const thick = 0.011;
    const vertCount = (segU + 1) * (segV + 1) * 2;
    const pos = new Float32Array(vertCount * 3);
    const uv = new Float32Array(vertCount * 2);
    const frontCount = (segU + 1) * (segV + 1);

    for (let v = 0; v <= segV; v++) {
      const vt = v / segV; // 0 = top shoulder, 1 = tip
      const widthEnv = vt < 0.32
        ? 1.0 - vt * 0.12
        : Math.pow(Math.max(0, 1 - (vt - 0.32) / 0.68), 0.58) * 0.962;
      const hw = maxHalfW * widthEnv;
      const y = bladeLen * (1 - vt) - 0.08;
      const curveZ = Math.pow(vt, 1.65) * 0.068;
      const dishDepth = 0.044 * Math.sin(Math.pow(vt, 0.72) * Math.PI);
      const tCur = thick * (1 - vt * 0.66);
      for (let u = 0; u <= segU; u++) {
        const ut = u / segU;
        const s = ut * 2 - 1; // -1..1
        const x = s * hw;
        const dish = s * s * dishDepth;
        const frogRidge = Math.exp(-s * s * 10) * Math.exp(-vt * 5.2) * 0.028;
        const zMid = curveZ + dish - frogRidge;
        const idxF = v * (segU + 1) + u;
        const idxB = frontCount + idxF;
        pos[idxF * 3] = x;
        pos[idxF * 3 + 1] = y;
        pos[idxF * 3 + 2] = zMid + tCur * 0.5;
        uv[idxF * 2] = ut;
        uv[idxF * 2 + 1] = 1 - vt;

        pos[idxB * 3] = x;
        pos[idxB * 3 + 1] = y;
        pos[idxB * 3 + 2] = zMid - tCur * 0.5;
        uv[idxB * 2] = ut;
        uv[idxB * 2 + 1] = 1 - vt;
      }
    }
    const idxList = [];
    const st = segU + 1;
    for (let v = 0; v < segV; v++) {
      for (let u = 0; u < segU; u++) {
        const a = v * st + u;
        const b = a + 1;
        const c = a + st;
        const d = c + 1;
        idxList.push(a, c, b, c, d, b);
        const af = frontCount + a, bf = frontCount + b, cf = frontCount + c, df = frontCount + d;
        idxList.push(af, bf, cf, cf, bf, df);
      }
    }
    // Stitch perimeter edge wall
    for (let u = 0; u < segU; u++) {
      idxList.push(u, u + 1, frontCount + u, u + 1, frontCount + u + 1, frontCount + u);
      const bv = segV * st + u;
      idxList.push(bv, frontCount + bv, bv + 1, bv + 1, frontCount + bv, frontCount + bv + 1);
    }
    for (let v = 0; v < segV; v++) {
      const lv = v * st;
      idxList.push(lv, frontCount + lv, lv + st, lv + st, frontCount + lv, frontCount + lv + st);
      const rv = v * st + segU;
      idxList.push(rv, rv + st, frontCount + rv, rv + st, frontCount + rv + st, frontCount + rv);
    }
    const bladeGeo = new THREE.BufferGeometry();
    bladeGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    bladeGeo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    setIdx(bladeGeo, new Uint32Array(idxList));
    bladeGeo.computeVertexNormals();
    spade.add(new THREE.Mesh(bladeGeo, steelMat));

    // Rolled foot-step shoulder flanges
    for (const sx of [-1, 1]) {
      const fPts = [
        new THREE.Vector3(sx * 0.038, 0.442, -0.008),
        new THREE.Vector3(sx * 0.115, 0.446, 0.012),
        new THREE.Vector3(sx * 0.194, 0.441, 0.018)
      ];
      spade.add(makeTube(fPts, 16, 0.014, 12, steelMat));
    }

    // Riveted conical iron ferrule socket
    const ferrPts = [
      new THREE.Vector2(0.016, 0.24),
      new THREE.Vector2(0.029, 0.36),
      new THREE.Vector2(0.036, 0.46),
      new THREE.Vector2(0.034, 0.62),
      new THREE.Vector2(0.031, 0.72),
      new THREE.Vector2(0.028, 0.73)
    ];
    const ferr = new THREE.Mesh(new THREE.LatheGeometry(ferrPts, 28), ironMat);
    ferr.position.set(0, 0, -0.012);
    ferr.rotation.x = 0.04;
    spade.add(ferr);
    spade.add(makeTorus(0.0315, 0.0055, 10, 28, crimsonMat, 0, 0.70, 0.014));
    const ferrRing = spade.children[spade.children.length - 1];
    ferrRing.rotation.x = Math.PI * 0.5 + 0.04;
    for (const ry of [0.39, 0.51, 0.63]) {
      const bolt = makeCyl(0.007, 0.007, 0.076, 12, rivetMat, 0, ry, -0.01 + (ry - 0.24) * 0.04);
      bolt.rotation.x = Math.PI * 0.5;
      spade.add(bolt);
    }

    // Gracefully turned ash hardwood shaft
    const shaftPts = [
      new THREE.Vector2(0.027, 0.69),
      new THREE.Vector2(0.0255, 0.88),
      new THREE.Vector2(0.028, 1.18),
      new THREE.Vector2(0.0265, 1.48),
      new THREE.Vector2(0.029, 1.62)
    ];
    const shaft = new THREE.Mesh(new THREE.LatheGeometry(shaftPts, 28), ashMat);
    shaft.position.set(0, 0, 0.016);
    spade.add(shaft);

    // Arched crimson-trimmed D-grip wooden handle
    const dBase = new THREE.Group();
    dBase.position.set(0, 1.60, 0.016);
    spade.add(dBase);
    dBase.add(makeCyl(0.033, 0.031, 0.068, 22, crimsonMat, 0, 0.025, 0));
    for (const sx of [-1, 1]) {
      const armPts = [
        new THREE.Vector3(sx * 0.016, 0.04, 0),
        new THREE.Vector3(sx * 0.072, 0.095, 0),
        new THREE.Vector3(sx * 0.105, 0.175, 0),
        new THREE.Vector3(sx * 0.096, 0.255, 0)
      ];
      dBase.add(makeTube(armPts, 22, 0.0145, 14, ironMat));
      const cap = makeCyl(0.021, 0.021, 0.036, 18, crimsonMat, sx * 0.096, 0.258, 0);
      cap.rotation.z = Math.PI * 0.5;
      dBase.add(cap);
      const endRiv = makeSphere(0.012, 14, 10, rivetMat, sx * 0.115, 0.258, 0);
      dBase.add(endRiv);
    }
    const gripPts = [
      new THREE.Vector2(0.017, -0.092),
      new THREE.Vector2(0.021, -0.05),
      new THREE.Vector2(0.0235, 0),
      new THREE.Vector2(0.021, 0.05),
      new THREE.Vector2(0.017, 0.092)
    ];
    const grip = new THREE.Mesh(new THREE.LatheGeometry(gripPts, 24), ashMat);
    grip.rotation.z = Math.PI * 0.5;
    grip.position.set(0, 0.258, 0);
    dBase.add(grip);
    for (const sx of [-0.07, 0.07]) {
      const trimRing = makeTorus(0.0205, 0.004, 10, 22, crimsonMat, sx, 0.258, 0);
      trimRing.rotation.y = Math.PI * 0.5;
      dBase.add(trimRing);
    }
    const strapRiv = makeCyl(0.006, 0.006, 0.072, 10, rivetMat, 0, 0.028, 0);
    strapRiv.rotation.x = Math.PI * 0.5;
    dBase.add(strapRiv);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 2. HOE — Oak handle on mossy timber chock, swan-neck & rectangular blade
  // =========================================================================
  function buildHoe() {
    const group = new THREE.Group();
    const soilMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#5c4128", { seed: 2011, furrows: 10 }), roughness: 0.95 });
    const oakMat = makeWoodMaterial("#b98952", "#6f4922", 2012, 0.60);
    const barkMat = new THREE.MeshStandardMaterial({ map: makeBarkTex("#4c3725", 2013), roughness: 0.94 });
    const endMat = new THREE.MeshStandardMaterial({ map: makeWoodEndGrainTex("#c49660", "#764c24", 2014), roughness: 0.86 });
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x4d7a30, roughness: 0.92 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a63f, roughness: 0.26, metalness: 0.88 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x35393f, roughness: 0.46, metalness: 0.80 });
    const edgeMat = new THREE.MeshStandardMaterial({ map: makeBrushedSteelTex("#d2dae2", 2015), roughness: 0.20, metalness: 0.92 });

    const pad = makeCircularPad(1.10, 1.10, { mat: soilMat, seed: 2016, segs: 88, bumpAmp: 0.004 });
    const pPos = pad.geometry.attributes.position;
    for (let i = 0; i < pPos.count; i++) {
      const x = pPos.getX(i);
      const z = pPos.getZ(i);
      const y = pPos.getY(i);
      const dist = Math.hypot(x, z);
      if (dist < 0.86 && y > GROUND_Y - 0.02) {
        const fade = THREE.MathUtils.smoothstep(0.86 - dist, 0, 0.24);
        pPos.setY(i, y + Math.sin(z * 18.5) * 0.028 * fade);
      }
    }
    pad.geometry.computeVertexNormals();
    group.add(pad);
    addScatteredPebbles(group, 46, 0.22, 0.88, 2017, GROUND_Y + 0.01);
    addGrassTufts(group, [[-0.72, -0.32, 0.95], [0.70, -0.38, 1.0], [-0.58, 0.54, 0.85]], 2018);

    // Mossy weathered timber chock
    const chock = new THREE.Group();
    chock.position.set(0.06, GROUND_Y + 0.145, -0.06);
    chock.rotation.set(0.04, 0.32, Math.PI * 0.5 + 0.03);
    const logMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.16, 0.68, 26), [barkMat, endMat, endMat]);
    chock.add(logMesh);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(HP.createDisplacedRock(0.055 + (i % 3) * 0.014, 2, 2020 + i, 0.05, 0.12), mossMat);
      m.position.set(-0.11, -0.22 + i * 0.088, (i % 2 ? 0.06 : -0.04));
      m.scale.set(0.55, 1.25, 0.95);
      chock.add(m);
    }
    group.add(chock);

    // Turned tapered oak hoe leaning securely over mossy chock, blade angled crisply forward at front-lower display spot
    const hoe = new THREE.Group();
    hoe.position.set(-0.08, GROUND_Y + 0.28, 0.24);
    hoe.rotation.set(-0.62, 0.34, -0.14);
    group.add(hoe);

    const handlePts = [
      new THREE.Vector2(0.023, 0.02),
      new THREE.Vector2(0.026, 0.38),
      new THREE.Vector2(0.0285, 0.98),
      new THREE.Vector2(0.027, 1.56),
      new THREE.Vector2(0.024, 1.82),
      new THREE.Vector2(0.016, 1.86),
      new THREE.Vector2(0.001, 1.87)
    ];
    hoe.add(new THREE.Mesh(new THREE.LatheGeometry(handlePts, 28), oakMat));

    // Leather top lanyard loop
    const loopPts = [
      new THREE.Vector3(-0.018, 1.78, 0),
      new THREE.Vector3(-0.045, 1.87, 0.02),
      new THREE.Vector3(0, 1.94, 0.035),
      new THREE.Vector3(0.045, 1.87, 0.02),
      new THREE.Vector3(0.018, 1.78, 0)
    ];
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x6c3d1e, roughness: 0.78 });
    hoe.add(makeTube(loopPts, 18, 0.0055, 8, leatherMat));

    // Brass reinforcement ferrule collar ring
    const bPts = [
      new THREE.Vector2(0.021, -0.01),
      new THREE.Vector2(0.029, 0.0),
      new THREE.Vector2(0.028, 0.065),
      new THREE.Vector2(0.031, 0.078),
      new THREE.Vector2(0.0305, 0.135),
      new THREE.Vector2(0.027, 0.145)
    ];
    hoe.add(new THREE.Mesh(new THREE.LatheGeometry(bPts, 28), brassMat));
    for (const ry of [0.035, 0.105]) {
      const rPin = makeCyl(0.005, 0.005, 0.064, 10, ironMat, 0, ry, 0);
      rPin.rotation.z = Math.PI * 0.5;
      hoe.add(rPin);
    }

    // Curved forged swan-neck iron shank
    const neckCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.01, 0),
      new THREE.Vector3(0, -0.105, -0.015),
      new THREE.Vector3(0, -0.185, 0.038),
      new THREE.Vector3(0, -0.195, 0.135),
      new THREE.Vector3(0, -0.132, 0.192)
    ]);
    const neckGeo = makeTaperedTubeGeo(neckCurve, 30, 14, (t) => THREE.MathUtils.lerp(0.0155, 0.0105, t), 0.45);
    hoe.add(new THREE.Mesh(neckGeo, ironMat));

    // Sharp flat rectangular garden weeding blade angled crisply forward
    const bladeGrp = new THREE.Group();
    bladeGrp.position.set(0, -0.105, 0.215);
    bladeGrp.rotation.x = 0.46;
    hoe.add(bladeGrp);

    // Forged upper dark plate
    bladeGrp.add(makeBox(0.36, 0.145, 0.013, ironMat, 0, 0, 0));
    // Rear riveted frog gusset plate
    const frog = makeCyl(0.016, 0.052, 0.075, 4, ironMat, 0, -0.015, -0.011);
    frog.rotation.y = Math.PI * 0.25;
    frog.scale.set(1.25, 1, 0.35);
    bladeGrp.add(frog);
    for (const rx of [-0.036, 0.036]) {
      const rv = makeCyl(0.0065, 0.0065, 0.022, 10, edgeMat, rx, -0.012, 0);
      rv.rotation.x = Math.PI * 0.5;
      bladeGrp.add(rv);
    }
    // Gleaming honed beveled cutting edge strip
    const edgeShape = new THREE.Shape();
    edgeShape.moveTo(-0.0065, 0.024);
    edgeShape.lineTo(0.0065, 0.024);
    edgeShape.lineTo(0.006, 0.005);
    edgeShape.lineTo(0.0004, -0.026);
    edgeShape.lineTo(-0.0022, -0.024);
    edgeShape.closePath();
    const edgeGeo = new THREE.ExtrudeGeometry(edgeShape, { depth: 0.362, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.001, bevelSegments: 2 });
    edgeGeo.rotateY(Math.PI * 0.5);
    edgeGeo.translate(-0.181, 0.09, 0);
    edgeGeo.rotateX(Math.PI);
    const edgeMesh = new THREE.Mesh(edgeGeo, edgeMat);
    edgeMesh.position.y = -0.002;
    bladeGrp.add(edgeMesh);

    // Secondary chock stone stabilizing angle visually
    const rock = new THREE.Mesh(HP.createDisplacedRock(0.11, 3, 2031, 0.07, 0.14), new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#888276", { seed: 2032 }), roughness: 0.9 }));
    rock.position.set(-0.24, GROUND_Y + 0.06, -0.18);
    rock.scale.set(1.2, 0.72, 1.0);
    group.add(rock);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 3. PITCHFORK — Curved ash shaft, Y-grip, 4 sweeping square-section tines
  // =========================================================================
  function buildPitchfork() {
    const group = new THREE.Group();
    const grassMat = new THREE.MeshStandardMaterial({ map: H.makeGrassPadTexture("#5b7e34", { seed: 2041 }), roughness: 0.92 });
    const strawMat = new THREE.MeshStandardMaterial({ map: makeHayTex(2042), roughness: 0.88 });
    const ashMat = makeWoodMaterial("#d9b984", "#926c3e", 2043, 0.55);
    const steelMat = new THREE.MeshStandardMaterial({ map: makeBrushedSteelTex("#bcc6d0", 2044), roughness: 0.28, metalness: 0.88 });
    const darkIron = new THREE.MeshStandardMaterial({ color: 0x3b4148, roughness: 0.42, metalness: 0.82 });
    const rivetMat = new THREE.MeshStandardMaterial({ color: 0xdce3ea, roughness: 0.24, metalness: 0.92 });

    group.add(makeCircularPad(1.08, 1.08, { mat: grassMat, seed: 2045, segs: 54 }));

    // Cozy golden straw tuft at base
    const tuft = makeSoilMound(0.46, 0.19, 0.42, 41.2, strawMat);
    tuft.position.set(0.14, GROUND_Y - 0.015, 0.06);
    group.add(tuft);
    const tuft2 = makeSoilMound(0.28, 0.13, 0.26, 42.9, strawMat);
    tuft2.position.set(-0.18, GROUND_Y - 0.015, 0.18);
    group.add(tuft2);
    addStrawWisps(group, 0.08, 0.08, GROUND_Y + 0.08, 92, 0.50, 0.44, 0.40, 2046, 0.14);
    addScatteredPebbles(group, 22, 0.38, 0.84, 2047, GROUND_Y);

    const fork = new THREE.Group();
    fork.position.set(-0.04, GROUND_Y + 0.06, 0.0);
    fork.rotation.set(0.09, 0.26, -0.10);
    group.add(fork);

    // 4 gracefully sweeping slender curved square-section spring-steel tines
    const tineXs = [-0.21, -0.072, 0.072, 0.21];
    for (const tx of tineXs) {
      const outerBoost = Math.abs(tx) > 0.15 ? 0.016 : 0;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(tx, 0.595 - outerBoost, -0.025),
        new THREE.Vector3(tx * 1.03, 0.41, -0.055),
        new THREE.Vector3(tx * 1.04, 0.21, -0.008),
        new THREE.Vector3(tx * 1.02, 0.055, 0.095),
        new THREE.Vector3(tx * 1.00, -0.02, 0.185)
      ]);
      const tGeo = makeTaperedTubeGeo(curve, 32, 4, (t) => THREE.MathUtils.lerp(0.0115, 0.0018, Math.pow(t, 1.35)), 0.72);
      fork.add(new THREE.Mesh(tGeo, steelMat));
      // Reinforcement shoulder boss
      fork.add(makeSphere(0.0165, 14, 12, darkIron, tx, 0.592 - outerBoost, -0.024));
    }

    // Bowed crossbar shoulder
    const barCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.215, 0.576, -0.025),
      new THREE.Vector3(-0.11, 0.602, -0.024),
      new THREE.Vector3(0, 0.618, -0.022),
      new THREE.Vector3(0.11, 0.602, -0.024),
      new THREE.Vector3(0.215, 0.576, -0.025)
    ]);
    const barGeo = makeTaperedTubeGeo(barCurve, 28, 12, (t) => {
      const mid = 1 - Math.abs(t * 2 - 1);
      return 0.0125 + mid * 0.0075;
    }, 0.4);
    fork.add(new THREE.Mesh(barGeo, darkIron));

    // Riveted tapered steel strap ferrule
    const ferrPts = [
      new THREE.Vector2(0.014, 0.605),
      new THREE.Vector2(0.021, 0.68),
      new THREE.Vector2(0.030, 0.77),
      new THREE.Vector2(0.029, 0.90),
      new THREE.Vector2(0.0265, 0.96)
    ];
    const ferr = new THREE.Mesh(new THREE.LatheGeometry(ferrPts, 28), darkIron);
    ferr.position.z = -0.022;
    fork.add(ferr);
    for (const sz of [-1, 1]) {
      const strap = makeBox(0.020, 0.16, 0.006, darkIron, 0, 1.02, -0.022 + sz * 0.025);
      fork.add(strap);
    }
    for (const ry of [0.79, 0.88, 0.98, 1.06]) {
      const rv = makeCyl(0.0055, 0.0055, 0.060, 10, rivetMat, 0, ry, -0.022);
      rv.rotation.x = Math.PI * 0.5;
      fork.add(rv);
    }

    // Tall smooth curved ergonomic ash shaft
    const shaftCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.76, -0.022),
      new THREE.Vector3(0, 1.12, -0.026),
      new THREE.Vector3(0, 1.48, -0.004),
      new THREE.Vector3(0, 1.84, 0.024)
    ]);
    const shaftGeo = makeTaperedTubeGeo(shaftCurve, 34, 22, (t) => 0.0245 + Math.sin(t * Math.PI) * 0.0032);
    fork.add(new THREE.Mesh(shaftGeo, ashMat));

    // Ergonomic forged Y-grip top
    const yGrp = new THREE.Group();
    yGrp.position.set(0, 1.82, 0.024);
    fork.add(yGrp);
    yGrp.add(makeCyl(0.029, 0.0265, 0.062, 22, darkIron, 0, 0.022, 0));
    for (const sx of [-1, 1]) {
      const yp = [
        new THREE.Vector3(sx * 0.013, 0.036, 0),
        new THREE.Vector3(sx * 0.056, 0.105, 0.008),
        new THREE.Vector3(sx * 0.098, 0.195, 0.012)
      ];
      yGrp.add(makeTube(yp, 20, 0.0125, 12, darkIron));
      const lug = makeCyl(0.019, 0.019, 0.028, 16, darkIron, sx * 0.098, 0.20, 0.012);
      lug.rotation.z = Math.PI * 0.5;
      yGrp.add(lug);
      yGrp.add(makeSphere(0.010, 12, 10, rivetMat, sx * 0.114, 0.20, 0.012));
    }
    const gLathe = new THREE.LatheGeometry([
      new THREE.Vector2(0.0155, -0.094),
      new THREE.Vector2(0.0215, -0.04),
      new THREE.Vector2(0.023, 0),
      new THREE.Vector2(0.0215, 0.04),
      new THREE.Vector2(0.0155, 0.094)
    ], 24);
    const grip = new THREE.Mesh(gLathe, ashMat);
    grip.rotation.z = Math.PI * 0.5;
    grip.position.set(0, 0.20, 0.012);
    yGrp.add(grip);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 4. RAKE — Hickory handle, twin bow struts & 14 hooked curving steel tines
  // =========================================================================
  function buildRake() {
    const group = new THREE.Group();
    const soilMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#644930", { seed: 2051, furrows: 14 }), roughness: 0.95 });
    const hickoryMat = makeWoodMaterial("#cfa266", "#7e5226", 2052, 0.44);
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x3b424a, roughness: 0.38, metalness: 0.84 });
    const tineMat = new THREE.MeshStandardMaterial({ map: makeBrushedSteelTex("#b8c2cc", 2053), roughness: 0.28, metalness: 0.88 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd6a93f, roughness: 0.28, metalness: 0.88 });

    const pad = makeCircularPad(1.18, 1.18, { mat: soilMat, seed: 2054, segs: 60, bumpAmp: 0.003 });
    const pPos = pad.geometry.attributes.position;
    const headW = 1.04;
    const tineCount = 14;
    const spacing = (headW - 0.08) / (tineCount - 1);
    for (let i = 0; i < pPos.count; i++) {
      const x = pPos.getX(i);
      const z = pPos.getZ(i);
      const y = pPos.getY(i);
      const dist = Math.hypot(x, z);
      if (dist < 0.92 && z > -0.18 && Math.abs(x) < headW * 0.54 && y > GROUND_Y - 0.02) {
        const fx = THREE.MathUtils.smoothstep(headW * 0.54 - Math.abs(x), 0, 0.12);
        const fz = THREE.MathUtils.smoothstep(z + 0.18, 0, 0.16) * THREE.MathUtils.smoothstep(0.92 - dist, 0, 0.2);
        const ridge = Math.cos((x / spacing) * Math.PI * 2) * 0.017 * fx * fz;
        pPos.setY(i, y + ridge);
      }
    }
    pad.geometry.computeVertexNormals();
    group.add(pad);
    addScatteredPebbles(group, 28, 0.25, 0.92, 2055, GROUND_Y + 0.008);
    addGrassTufts(group, [[-0.78, -0.44, 0.95], [0.76, -0.46, 0.9], [0.04, -0.84, 0.8]], 2056);

    const rake = new THREE.Group();
    rake.position.set(0, GROUND_Y + 0.145, -0.02);
    rake.rotation.set(-0.34, 0.14, 0);
    group.add(rake);

    // Wide horizontal steel bow head bar
    rake.add(makeBox(headW, 0.036, 0.032, ironMat, 0, 0, 0));
    for (const sx of [-1, 1]) {
      rake.add(makeSphere(0.018, 14, 10, ironMat, sx * headW * 0.5, 0, 0));
    }

    // 14 evenly spaced crisp beveled slightly-hooked curving steel tines
    const tineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.01, 0),
      new THREE.Vector3(0, -0.085, 0.016),
      new THREE.Vector3(0, -0.155, 0.056),
      new THREE.Vector3(0, -0.195, 0.105)
    ]);
    const tineGeo = raw(() => makeTaperedTubeGeo(tineCurve, 18, 4, (t) => THREE.MathUtils.lerp(0.0085, 0.0022, t), 0.72));
    const tineItems = [];
    for (let i = 0; i < tineCount; i++) {
      const tx = -((tineCount - 1) * 0.5) * spacing + i * spacing;
      tineItems.push({ x: tx, y: 0, z: 0 });
    }
    addInstanced(rake, tineGeo, tineMat, tineItems);

    // Twin angled tubular iron brace struts arcing from ferrule collar to wide bow head
    for (const sx of [-1, 1]) {
      const bowPts = [
        new THREE.Vector3(sx * 0.019, 0.34, 0),
        new THREE.Vector3(sx * 0.16, 0.295, -0.018),
        new THREE.Vector3(sx * 0.31, 0.185, -0.016),
        new THREE.Vector3(sx * 0.37, 0.065, -0.005),
        new THREE.Vector3(sx * 0.37, 0.01, 0)
      ];
      rake.add(makeTube(bowPts, 28, 0.0115, 14, ironMat));
      // Secondary inner support tangent diagonal
      const strutPts = [
        new THREE.Vector3(sx * 0.018, 0.25, 0),
        new THREE.Vector3(sx * 0.135, 0.012, 0)
      ];
      rake.add(makeTube(strutPts, 14, 0.0085, 10, ironMat));
      // Bolted flange bracket plates on head bar
      rake.add(makeBox(0.052, 0.048, 0.046, ironMat, sx * 0.37, 0.005, 0));
      const nut = makeCyl(0.011, 0.011, 0.058, 6, brassMat, sx * 0.37, 0.005, 0);
      nut.rotation.x = Math.PI * 0.5;
      rake.add(nut);
      rake.add(makeBox(0.040, 0.044, 0.042, ironMat, sx * 0.135, 0.004, 0));
    }

    // Center socket & stepped ferrule
    const ferr = new THREE.Mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0.016, 0.22),
      new THREE.Vector2(0.027, 0.27),
      new THREE.Vector2(0.029, 0.42),
      new THREE.Vector2(0.0255, 0.45)
    ], 26), ironMat);
    rake.add(ferr);
    const collar = makeTorus(0.0275, 0.005, 10, 24, brassMat, 0, 0.435, 0);
    collar.rotation.x = Math.PI * 0.5;
    rake.add(collar);
    for (const ry of [0.31, 0.39]) {
      const rv = makeCyl(0.005, 0.005, 0.062, 10, brassMat, 0, ry, 0);
      rv.rotation.z = Math.PI * 0.5;
      rake.add(rv);
    }

    // Tall slender varnished hickory handle with brass hanging cap
    const hPts = [
      new THREE.Vector2(0.024, 0.42),
      new THREE.Vector2(0.023, 0.95),
      new THREE.Vector2(0.0245, 1.55),
      new THREE.Vector2(0.0225, 2.02),
      new THREE.Vector2(0.014, 2.07),
      new THREE.Vector2(0.001, 2.08)
    ];
    rake.add(new THREE.Mesh(new THREE.LatheGeometry(hPts, 28), hickoryMat));
    const eyeRing = makeTorus(0.022, 0.0045, 10, 20, brassMat, 0, 2.095, 0);
    rake.add(eyeRing);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 5. WATERING CAN — Vintage galvanized zinc & sage-enamel with copper rose
  // =========================================================================
  function buildWateringCan() {
    const group = new THREE.Group();
    const grassMat = new THREE.MeshStandardMaterial({ map: H.makeGrassPadTexture("#527b35", { seed: 2061 }), roughness: 0.92 });
    const stoneMat = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#9e998e", { seed: 2062 }), roughness: 0.88 });
    const sageMat = new THREE.MeshPhysicalMaterial({ color: 0x5c7f67, roughness: 0.28, metalness: 0.22, clearcoat: 0.68, clearcoatRoughness: 0.2 });
    const galvMat = new THREE.MeshStandardMaterial({ map: makeGalvanizedTex("#bcc6cf", 2063), roughness: 0.34, metalness: 0.80 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9ad42, roughness: 0.24, metalness: 0.90 });
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xd67e4a, roughness: 0.22, metalness: 0.92 });
    const waterMat = new THREE.MeshPhysicalMaterial({ color: 0x2f8599, roughness: 0.06, metalness: 0.05, clearcoat: 1.0, transparent: true, opacity: 0.88 });
    const darkHoleMat = new THREE.MeshStandardMaterial({ color: 0x261208, roughness: 0.9 });

    group.add(makeCircularPad(1.16, 1.16, { mat: grassMat, seed: 2064, segs: 52 }));
    // Stepping stones underfoot
    for (const [sx, sz, sr] of [[0, 0, 0.56], [-0.52, 0.42, 0.26], [0.58, -0.36, 0.24]]) {
      const st = makeCyl(sr, sr * 1.05, 0.05, 18, stoneMat, sx, GROUND_Y + 0.018, sz);
      st.scale.set(1.15, 1, 0.9);
      group.add(st);
    }
    addGrassTufts(group, [[-0.68, -0.38, 1.0], [0.68, 0.42, 0.95], [-0.28, 0.72, 0.85], [0.36, -0.68, 0.9]], 2065);

    const can = new THREE.Group();
    can.position.set(-0.08, GROUND_Y + 0.042, 0);
    can.rotation.y = 0.22;
    group.add(can);

    // Classic bulbous-tapered lathed sage-enamel body (open top so water gleams inside)
    const bodyPts = [
      new THREE.Vector2(0.002, 0.02),
      new THREE.Vector2(0.32, 0.02),
      new THREE.Vector2(0.355, 0.04),
      new THREE.Vector2(0.388, 0.22),
      new THREE.Vector2(0.372, 0.44),
      new THREE.Vector2(0.325, 0.64),
      new THREE.Vector2(0.285, 0.76),
      new THREE.Vector2(0.296, 0.785)
    ];
    const bodyMat = sageMat.clone();
    bodyMat.side = THREE.DoubleSide;
    can.add(new THREE.Mesh(new THREE.LatheGeometry(bodyPts, 42), bodyMat));

    // Recessed galvanized foot chime skirt + crisp rolled rim beading rings
    can.add(new THREE.Mesh(new THREE.CylinderGeometry(0.358, 0.372, 0.085, 40, 1, true), galvMat));
    can.children[can.children.length - 1].position.y = 0.042;
    for (const [ry, rr, tr] of [[0.014, 0.372, 0.016], [0.09, 0.364, 0.012], [0.32, 0.386, 0.010], [0.64, 0.326, 0.011], [0.785, 0.295, 0.016]]) {
      const bead = makeTorus(rr, tr, 12, 42, galvMat, 0, ry, 0);
      bead.rotation.x = Math.PI * 0.5;
      can.add(bead);
    }

    // Shimmering water surface visible inside mouth
    can.add(makeCyl(0.30, 0.30, 0.02, 30, waterMat, 0, 0.63, 0));

    // Galvanized arched hooded splash shield over front half of opening
    const hoodGeo = new THREE.LatheGeometry([
      new THREE.Vector2(0.295, 0.785),
      new THREE.Vector2(0.26, 0.855),
      new THREE.Vector2(0.16, 0.885),
      new THREE.Vector2(0.002, 0.892)
    ], 30, -Math.PI * 0.06, Math.PI * 1.12);
    const hoodMat = galvMat.clone();
    hoodMat.side = THREE.DoubleSide;
    const hood = new THREE.Mesh(hoodGeo, hoodMat);
    can.add(hood);
    const hoodRim = makeTube([
      new THREE.Vector3(0, 0.785, -0.292),
      new THREE.Vector3(0.02, 0.865, -0.18),
      new THREE.Vector3(0.03, 0.892, 0),
      new THREE.Vector3(0.02, 0.865, 0.18),
      new THREE.Vector3(0, 0.785, 0.292)
    ], 24, 0.012, 10, brassMat);
    can.add(hoodRim);

    // Embossed brass oval front/side medallion badges
    const plaqueMat = new THREE.MeshStandardMaterial({ map: makeSmallPlaqueTex("GARDEN", "EST. 1928", "#d7ab46", "#2c1d06"), roughness: 0.34, metalness: 0.72 });
    for (const sz of [-1, 1]) {
      const badge = makeCyl(0.105, 0.105, 0.012, 22, plaqueMat, 0, 0.46, sz * 0.365);
      badge.rotation.x = Math.PI * 0.5 + sz * 0.20;
      badge.scale.set(1.28, 1, 0.76);
      can.add(badge);
    }

    // Sweeping high rear tilting loop handle + sweeping top carrying bow handle
    const rearPts = [
      new THREE.Vector3(-0.29, 0.76, 0),
      new THREE.Vector3(-0.56, 0.84, 0),
      new THREE.Vector3(-0.68, 0.62, 0),
      new THREE.Vector3(-0.66, 0.34, 0),
      new THREE.Vector3(-0.52, 0.16, 0),
      new THREE.Vector3(-0.36, 0.12, 0)
    ];
    can.add(makeTube(rearPts, 38, 0.021, 14, galvMat));
    const topPts = [
      new THREE.Vector3(-0.46, 0.82, 0),
      new THREE.Vector3(-0.32, 1.14, 0),
      new THREE.Vector3(-0.02, 1.24, 0),
      new THREE.Vector3(0.24, 1.10, 0),
      new THREE.Vector3(0.25, 0.84, 0)
    ];
    can.add(makeTube(topPts, 36, 0.019, 14, galvMat));
    // Turned brass center hand sleeve on top arch
    const sleevePts = [
      new THREE.Vector3(-0.15, 1.22, 0),
      new THREE.Vector3(-0.02, 1.24, 0),
      new THREE.Vector3(0.10, 1.205, 0)
    ];
    can.add(makeTube(sleevePts, 16, 0.027, 14, brassMat));

    // Long diagonal tapered brass-collared pouring spout
    const spoutCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.34, 0.19, 0),
      new THREE.Vector3(0.56, 0.42, 0),
      new THREE.Vector3(0.78, 0.69, 0),
      new THREE.Vector3(0.96, 0.90, 0)
    ]);
    can.add(new THREE.Mesh(makeTaperedTubeGeo(spoutCurve, 30, 22, (t) => THREE.MathUtils.lerp(0.088, 0.032, t)), galvMat));
    // Flared base flange
    const baseCollar = makeCyl(0.092, 0.122, 0.055, 24, brassMat, 0.36, 0.21, 0);
    baseCollar.rotation.z = -0.74;
    can.add(baseCollar);
    // Brass brace strut linking upper neck to spout
    const strut = makeCyl(0.010, 0.010, 0.47, 12, brassMat, 0.51, 0.695, 0);
    strut.rotation.z = Math.PI * 0.5 + 0.18;
    can.add(strut);
    // Threaded brass union collar at spout tip
    const union = makeCyl(0.043, 0.041, 0.056, 22, brassMat, 0.955, 0.892, 0);
    union.rotation.z = -0.71;
    can.add(union);

    // Flared perforated domed gleaming copper sprinkler rose head
    const roseGrp = new THREE.Group();
    roseGrp.position.set(0.975, 0.916, 0);
    roseGrp.rotation.z = -0.72;
    can.add(roseGrp);
    const rosePts = [
      new THREE.Vector2(0.035, 0),
      new THREE.Vector2(0.058, 0.055),
      new THREE.Vector2(0.118, 0.135),
      new THREE.Vector2(0.156, 0.185),
      new THREE.Vector2(0.148, 0.205),
      new THREE.Vector2(0.105, 0.232),
      new THREE.Vector2(0.048, 0.246),
      new THREE.Vector2(0.001, 0.250)
    ];
    roseGrp.add(new THREE.Mesh(new THREE.LatheGeometry(rosePts, 34), copperMat));
    const roseRing = makeTorus(0.155, 0.012, 12, 34, brassMat, 0, 0.19, 0);
    roseRing.rotation.x = Math.PI * 0.5;
    roseGrp.add(roseRing);
    // Concentric spray perforations
    const holeGeo = raw(() => new THREE.CylinderGeometry(0.0055, 0.0055, 0.008, 7));
    const holes = [{ x: 0, y: 0.249, z: 0 }];
    for (const [rad, cnt, dy, tilt] of [[0.038, 8, 0.245, 0.16], [0.076, 14, 0.234, 0.34], [0.114, 20, 0.216, 0.52]]) {
      for (let i = 0; i < cnt; i++) {
        const a = (i / cnt) * Math.PI * 2;
        holes.push({ x: Math.cos(a) * rad, y: dy, z: Math.sin(a) * rad, rx: Math.sin(a) * tilt, rz: -Math.cos(a) * tilt });
      }
    }
    addInstanced(roseGrp, holeGeo, darkHoleMat, holes);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 6. PRUNING SHEARS — Hero bypass orchard secateurs on sawn timber workblock
  // =========================================================================
  function buildPruningShears() {
    const group = new THREE.Group();
    const grassMat = new THREE.MeshStandardMaterial({ map: H.makeGrassPadTexture("#557c34", { seed: 2071 }), roughness: 0.92 });
    const barkMat = new THREE.MeshStandardMaterial({ map: makeBarkTex("#563e2a", 2072), roughness: 0.94 });
    const endMat = new THREE.MeshStandardMaterial({ map: makeWoodEndGrainTex("#d7b078", "#885c2e", 2073), roughness: 0.82 });
    const chromeMat = new THREE.MeshStandardMaterial({ map: makeBrushedSteelTex("#e2e8ee", 2074), roughness: 0.14, metalness: 0.95 });
    const anvilMat = new THREE.MeshStandardMaterial({ color: 0x32373e, roughness: 0.40, metalness: 0.84 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xdfb144, roughness: 0.22, metalness: 0.92 });
    const springMat = new THREE.MeshStandardMaterial({ color: 0xc9d2db, roughness: 0.26, metalness: 0.90 });
    const scarletMat = new THREE.MeshPhysicalMaterial({ color: 0xc91e1a, roughness: 0.22, metalness: 0.04, clearcoat: 0.88, clearcoatRoughness: 0.14 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x458630, roughness: 0.52, side: THREE.DoubleSide });

    group.add(makeCircularPad(1.06, 1.06, { mat: grassMat, seed: 2075, segs: 52 }));
    addScatteredPebbles(group, 22, 0.56, 0.86, 2076, GROUND_Y);

    // Sawn timber orchard workblock
    const blockH = 0.44;
    const block = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.61, blockH, 34), [barkMat, endMat, endMat]);
    block.position.set(0, GROUND_Y + blockH * 0.5 - 0.02, 0);
    group.add(block);
    const blockTop = GROUND_Y + blockH - 0.02;

    // Freshly snipped green twigs resting beside the secateurs
    for (const [tx, tz, ry] of [[-0.24, 0.34, 0.52], [0.28, -0.30, -0.82]]) {
      const tw = new THREE.Group();
      tw.position.set(tx, blockTop + 0.015, tz);
      tw.rotation.y = ry;
      tw.add(makeTube([
        new THREE.Vector3(-0.18, 0, 0),
        new THREE.Vector3(0, 0.016, 0.025),
        new THREE.Vector3(0.20, 0.008, -0.012)
      ], 14, 0.011, 8, barkMat));
      const pGeo = HP.createSculptedPetalGeo(0.11, 0.062, 0.012, 0.018, 8, 5);
      for (const [lx, lz, la] of [[-0.04, 0.018, 0.9], [0.06, 0.012, -0.85], [0.15, -0.005, 0.4]]) {
        const lf = new THREE.Mesh(pGeo, leafMat);
        lf.position.set(lx, 0.014, lz);
        lf.rotation.set(1.32, la, 0.25);
        tw.add(lf);
      }
      group.add(tw);
    }

    // Small angled wedge prop underneath so secateurs catch light cleanly
    const wedge = makeBox(0.22, 0.08, 0.14, new THREE.MeshStandardMaterial({ map: endMat.map, roughness: 0.85 }), 0, blockTop + 0.04, -0.10);
    group.add(wedge);

    // Hero display-scaled bypass orchard secateurs
    const shears = new THREE.Group();
    shears.position.set(0.02, blockTop + 0.18, 0.02);
    shears.rotation.set(0.56, 0.28, -0.16);
    shears.scale.setScalar(1.22);
    group.add(shears);

    // Curved crescent-ground polished chrome cutting blade
    const cutShape = new THREE.Shape();
    cutShape.moveTo(-0.08, -0.055);
    cutShape.lineTo(0.05, -0.065);
    cutShape.quadraticCurveTo(0.24, -0.068, 0.39, 0.045);
    cutShape.quadraticCurveTo(0.45, 0.095, 0.48, 0.145);
    cutShape.quadraticCurveTo(0.32, 0.155, 0.16, 0.095);
    cutShape.quadraticCurveTo(0.04, 0.065, -0.08, 0.055);
    cutShape.closePath();
    const cutGeo = new THREE.ExtrudeGeometry(cutShape, { depth: 0.018, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 2 });
    cutGeo.translate(0, 0, 0.003);
    const cutBlade = new THREE.Mesh(cutGeo, chromeMat);
    cutBlade.rotation.z = 0.22;
    shears.add(cutBlade);

    // Thick beveled dark forged anvil hook blade crossing underneath
    const hookShape = new THREE.Shape();
    hookShape.moveTo(-0.08, -0.06);
    hookShape.quadraticCurveTo(0.10, -0.09, 0.28, -0.135);
    hookShape.quadraticCurveTo(0.41, -0.155, 0.46, -0.065);
    hookShape.quadraticCurveTo(0.47, 0.015, 0.39, 0.065);
    hookShape.quadraticCurveTo(0.36, 0.01, 0.28, -0.025);
    hookShape.quadraticCurveTo(0.14, -0.05, 0.01, 0.02);
    hookShape.lineTo(-0.08, 0.052);
    hookShape.closePath();
    const hookGeo = new THREE.ExtrudeGeometry(hookShape, { depth: 0.026, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.004, bevelSegments: 2 });
    hookGeo.translate(0, 0, -0.028);
    const anvilHook = new THREE.Mesh(hookGeo, anvilMat);
    anvilHook.rotation.z = -0.14;
    shears.add(anvilHook);

    // Central recessed brass pivot bolt & serrated locking nut
    const pivotBolt = makeCyl(0.042, 0.042, 0.072, 26, brassMat, 0.0, 0.0, 0.0);
    pivotBolt.rotation.x = Math.PI * 0.5;
    shears.add(pivotBolt);
    const capDome = makeSphere(0.036, 18, 12, brassMat, 0, 0, 0.031);
    capDome.scale.set(1, 1, 0.36);
    shears.add(capDome);
    // Serrated ratchet nut teeth on front rim
    const toothGeo = raw(() => new THREE.BoxGeometry(0.011, 0.014, 0.018));
    const nutTeeth = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      nutTeeth.push({ x: Math.cos(a) * 0.044, y: Math.sin(a) * 0.044, z: -0.031, rz: a });
    }
    addInstanced(shears, toothGeo, brassMat, nutTeeth);
    // Small brass lock-clip retaining screw
    const clip = makeBox(0.048, 0.018, 0.01, chromeMat, -0.052, 0.032, 0.030);
    clip.rotation.z = -0.5;
    shears.add(clip);

    // Thumb lock latch
    const latch = makeBox(0.095, 0.030, 0.024, brassMat, -0.105, 0.078, 0.022);
    latch.rotation.z = 0.28;
    shears.add(latch);
    shears.add(makeCyl(0.016, 0.016, 0.032, 14, anvilMat, -0.148, 0.090, 0.022));
    shears.children[shears.children.length - 1].rotation.x = Math.PI * 0.5;

    // Ergonomically curved glossy scarlet rubber-dipped handles + metallic throats
    const topThroat = makeTube([
      new THREE.Vector3(-0.04, 0.025, 0.01),
      new THREE.Vector3(-0.14, 0.072, 0.008),
      new THREE.Vector3(-0.21, 0.115, 0.004)
    ], 14, 0.025, 12, anvilMat);
    const botThroat = makeTube([
      new THREE.Vector3(-0.04, -0.025, -0.01),
      new THREE.Vector3(-0.14, -0.078, -0.008),
      new THREE.Vector3(-0.21, -0.125, -0.004)
    ], 14, 0.025, 12, anvilMat);
    shears.add(topThroat, botThroat);

    const hTopCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.19, 0.105, 0),
      new THREE.Vector3(-0.34, 0.185, 0),
      new THREE.Vector3(-0.50, 0.205, 0),
      new THREE.Vector3(-0.62, 0.175, 0)
    ]);
    shears.add(new THREE.Mesh(makeTaperedTubeGeo(hTopCurve, 28, 18, (t) => [0.036 + Math.sin(t * Math.PI) * 0.011, 0.022 + Math.sin(t * Math.PI) * 0.005]), scarletMat));
    shears.add(makeSphere(0.034, 16, 12, scarletMat, -0.625, 0.174, 0));

    const hBotCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.19, -0.112, 0),
      new THREE.Vector3(-0.34, -0.195, 0),
      new THREE.Vector3(-0.50, -0.228, 0),
      new THREE.Vector3(-0.63, -0.205, 0)
    ]);
    shears.add(new THREE.Mesh(makeTaperedTubeGeo(hBotCurve, 28, 18, (t) => [0.037 + Math.sin(t * Math.PI) * 0.010, 0.022 + Math.sin(t * Math.PI) * 0.005]), scarletMat));
    shears.add(makeSphere(0.035, 16, 12, scarletMat, -0.635, -0.204, 0));

    // Coiled helical volute steel return spring tucked inside handles
    const sPts = [];
    const turns = 7.5;
    const steps = 68;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = THREE.MathUtils.lerp(-0.145, 0.135, t);
      const rad = 0.015 + Math.sin(t * Math.PI) * 0.022;
      const ang = t * turns * Math.PI * 2;
      sPts.push(new THREE.Vector3(-0.275 + Math.cos(ang) * rad, y, Math.sin(ang) * rad));
    }
    shears.add(makeTube(sPts, 64, 0.0058, 8, springMat));
    shears.add(makeCyl(0.010, 0.010, 0.045, 10, anvilMat, -0.275, 0.132, 0));
    shears.add(makeCyl(0.010, 0.010, 0.045, 10, anvilMat, -0.275, -0.142, 0));

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 7. HAND SAW — Walnut pistol-grip, 4 brass split-nuts & 28 beveled teeth
  // =========================================================================
  function buildHandSaw() {
    const group = new THREE.Group();
    const grassMat = new THREE.MeshStandardMaterial({ map: H.makeGrassPadTexture("#567936", { seed: 2081 }), roughness: 0.92 });
    const pineMat = makeWoodMaterial("#dcb982", "#a57d47", 2082, 0.74);
    const pineEnd = new THREE.MeshStandardMaterial({ map: makeWoodEndGrainTex("#e2c28e", "#aa8048", 2083), roughness: 0.82 });
    const walnutMat = new THREE.MeshPhysicalMaterial({ map: makeTurnedWoodTex("#5d341a", "#2f1608", 2084), roughness: 0.34, clearcoat: 0.56 });
    const steelTex = H.makeCanvasTex(512, 160, (ctx, w, h) => {
      ctx.fillStyle = "#c8d1da";
      ctx.fillRect(0, 0, w, h);
      const r = H.mulberry32(2085);
      for (let i = 0; i < 600; i++) {
        ctx.fillStyle = r() < 0.5 ? "rgba(255,255,255,0.14)" : "rgba(42,50,60,0.11)";
        ctx.fillRect(r() * w, r() * h, 26 + r() * 76, 1.3);
      }
      ctx.strokeStyle = "rgba(50,58,68,0.42)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      safeRoundRect(ctx, 130, 52, 220, 56, 24);
      ctx.stroke();
      ctx.fillStyle = "rgba(44,50,58,0.52)";
      ctx.font = "bold 20px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("CROSSCUT · 28T", 240, 80);
    });
    const steelMat = new THREE.MeshStandardMaterial({ map: steelTex, roughness: 0.24, metalness: 0.90 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xe2b444, roughness: 0.22, metalness: 0.92 });
    const slotMat = new THREE.MeshStandardMaterial({ color: 0x3a260a, roughness: 0.8 });
    const darkKerf = new THREE.MeshStandardMaterial({ color: 0x2b1d10, roughness: 0.95 });

    group.add(makeCircularPad(1.16, 1.16, { mat: grassMat, seed: 2086, segs: 92 }));
    addScatteredPebbles(group, 30, 0.62, 0.98, 2087, GROUND_Y);
    addGrassTufts(group, [[-0.78, -0.34, 1.0], [0.76, -0.38, 1.05], [-0.66, 0.54, 0.9], [0.66, 0.50, 0.92]], 2088);

    // Sawn pine beam across two low timber sleepers
    for (const sx of [-0.46, 0.46]) {
      group.add(makeBox(0.18, 0.12, 0.42, pineMat, sx, GROUND_Y + 0.055, 0.02));
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.24, 0.28), [pineEnd, pineEnd, pineMat, pineMat, pineMat, pineMat]);
    beam.position.set(0, GROUND_Y + 0.23, 0.02);
    group.add(beam);
    // Partial saw kerf notch in beam
    group.add(makeBox(0.018, 0.09, 0.286, darkKerf, -0.02, GROUND_Y + 0.31, 0.02));

    // Scattered curly sawdust shavings around cut
    const shavGeo = raw(() => new THREE.BoxGeometry(0.024, 0.006, 0.014));
    const shavMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    const rng = H.mulberry32(2087);
    const shavs = [];
    for (let i = 0; i < 65; i++) {
      const a = rng() * Math.PI * 2;
      const d = rng() * 0.28;
      const onBeam = i < 24 && Math.abs(Math.sin(a) * d) < 0.12;
      shavs.push({
        x: -0.02 + Math.cos(a) * d * (onBeam ? 0.65 : 1.15),
        y: onBeam ? GROUND_Y + 0.354 : GROUND_Y + 0.006,
        z: 0.02 + Math.sin(a) * d * (onBeam ? 0.9 : 1.1),
        rx: (rng() - 0.5) * 0.5,
        ry: rng() * Math.PI,
        rz: (rng() - 0.5) * 0.5,
        s: 0.7 + rng() * 0.9,
        color: rng() < 0.5 ? 0xf0d7a4 : 0xe0be80
      });
    }
    addInstanced(group, shavGeo, shavMat, shavs);

    // Carpenter's yellow pencil on beam
    const penMat = new THREE.MeshStandardMaterial({ color: 0xe6a81c, roughness: 0.52 });
    const pencil = makeBox(0.32, 0.018, 0.026, penMat, 0.42, GROUND_Y + 0.359, 0.06);
    pencil.rotation.y = 0.26;
    group.add(pencil);

    // Classic carpenter's crosscut panel saw leaning upright in kerf
    const saw = new THREE.Group();
    saw.position.set(0.02, GROUND_Y + 0.34, 0.02);
    saw.rotation.set(0.05, 0.16, 1.06);
    group.add(saw);

    // Gently tapered skew-back brushed high-carbon steel blade
    const bLen = 1.38;
    const bShape = new THREE.Shape();
    bShape.moveTo(0, -0.02);
    bShape.lineTo(bLen, -0.02);
    bShape.lineTo(bLen, 0.115);
    bShape.quadraticCurveTo(bLen * 0.52, 0.175, 0, 0.335);
    bShape.closePath();
    const bGeo = new THREE.ExtrudeGeometry(bShape, { depth: 0.0085, bevelEnabled: false, hpNoBevel: true });
    bGeo.translate(0, 0, -0.00425);
    // Normalize UV to 0..1 across blade span for logo texture
    const bPos = bGeo.attributes.position;
    const bUv = bGeo.attributes.uv;
    for (let i = 0; i < bPos.count; i++) {
      bUv.setXY(i, bPos.getX(i) / bLen, (bPos.getY(i) + 0.02) / 0.36);
    }
    bUv.needsUpdate = true;
    saw.add(new THREE.Mesh(bGeo, steelMat));

    // 28 crisp triangular beveled jagged saw teeth along bottom cutting edge
    const toothCount = 28;
    const tSpan = bLen - 0.14;
    const tPitch = tSpan / toothCount;
    const tShape = new THREE.Shape();
    tShape.moveTo(0, 0.004);
    tShape.lineTo(tPitch * 0.28, -0.036);
    tShape.lineTo(tPitch * 0.98, 0.004);
    tShape.closePath();
    const toothGeo = raw(() => {
      const g = new THREE.ExtrudeGeometry(tShape, { depth: 0.007, bevelEnabled: true, bevelThickness: 0.0014, bevelSize: 0.0008, bevelSegments: 1 });
      g.translate(0, 0, -0.0035);
      return g;
    });
    const teeth = [];
    for (let i = 0; i < toothCount; i++) {
      const setSign = i % 2 === 0 ? 1 : -1;
      teeth.push({ x: 0.09 + i * tPitch, y: -0.02, z: setSign * 0.0022, rx: setSign * 0.14 });
    }
    addInstanced(saw, toothGeo, steelMat, teeth);

    // Rich carved contoured varnished walnut pistol-grip handle with oval finger cutout
    const hShape = new THREE.Shape();
    hShape.moveTo(-0.24, 0.03);
    hShape.quadraticCurveTo(-0.18, -0.05, -0.04, -0.04);
    hShape.quadraticCurveTo(0.08, -0.025, 0.15, 0.03);
    hShape.quadraticCurveTo(0.11, 0.11, 0.15, 0.22);
    hShape.quadraticCurveTo(0.18, 0.30, 0.12, 0.365);
    hShape.quadraticCurveTo(0.01, 0.39, -0.11, 0.36);
    hShape.quadraticCurveTo(-0.25, 0.32, -0.27, 0.21);
    hShape.quadraticCurveTo(-0.28, 0.11, -0.24, 0.03);
    const hole = new THREE.Path();
    hole.absellipse(-0.075, 0.165, 0.088, 0.118, 0, Math.PI * 2, true, -0.18);
    hShape.holes.push(hole);

    const hGeo = new THREE.ExtrudeGeometry(hShape, {
      depth: 0.044,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.012,
      bevelSegments: 4
    });
    hGeo.translate(0, 0, -0.022);
    saw.add(new THREE.Mesh(hGeo, walnutMat));

    // 4 gleaming domed brass medallion split-nut screws on both faces
    const screwCoords = [
      [0.068, 0.045, 0.017],
      [0.062, 0.145, 0.022], // larger medallion screw
      [0.078, 0.238, 0.017],
      [0.058, 0.318, 0.017]
    ];
    for (const [sx, sy, sr] of screwCoords) {
      const shaftBolt = makeCyl(sr, sr, 0.072, 20, brassMat, sx, sy, 0);
      shaftBolt.rotation.x = Math.PI * 0.5;
      saw.add(shaftBolt);
      for (const sz of [-1, 1]) {
        const slot = makeBox(sr * 1.55, 0.0038, 0.005, slotMat, sx, sy, sz * 0.037);
        slot.rotation.z = sx * 6;
        saw.add(slot);
      }
    }

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 8. PICKAXE — Heavy excavation mattock propped against mossy boulder
  // =========================================================================
  function buildPickaxe() {
    const group = new THREE.Group();
    const soilMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#66513c", { seed: 2091 }), roughness: 0.95 });
    const rockMat = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#7e7b74", { seed: 2092 }), roughness: 0.90 });
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x4c7930, roughness: 0.93 });
    const hickoryMat = makeWoodMaterial("#caa068", "#794f24", 2093, 0.58);
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2f343a, roughness: 0.44, metalness: 0.84 });
    const tipMat = new THREE.MeshStandardMaterial({ map: makeBrushedSteelTex("#cfd7df", 2094), roughness: 0.22, metalness: 0.92 });

    group.add(makeCircularPad(1.18, 1.18, { mat: soilMat, seed: 2095, segs: 84 }));

    // Mossy displaced boulder (seed is 3rd argument!)
    const boulder = new THREE.Mesh(HP.createDisplacedRock(0.46, 4, 2096, 0.09, 0.16), rockMat);
    boulder.position.set(0.22, GROUND_Y + 0.30, -0.12);
    boulder.scale.set(1.22, 0.88, 1.05);
    group.add(boulder);
    const subRock = new THREE.Mesh(HP.createDisplacedRock(0.22, 3, 2097, 0.07, 0.14), rockMat);
    subRock.position.set(-0.28, GROUND_Y + 0.12, -0.34);
    subRock.scale.set(1.25, 0.76, 1.0);
    group.add(subRock);
    for (const [mx, my, mz, s] of [[0.14, 0.64, -0.18, 0.16], [0.38, 0.58, -0.02, 0.13], [0.24, 0.62, 0.08, 0.11]]) {
      const mp = new THREE.Mesh(HP.createDisplacedRock(s, 2, Math.round(mx * 1000) + 2100, 0.04, 0.10), mossMat);
      mp.position.set(mx, GROUND_Y + my, mz);
      mp.scale.set(1.3, 0.42, 1.15);
      group.add(mp);
    }
    addScatteredPebbles(group, 50, 0.26, 0.94, 2098, GROUND_Y);
    addGrassTufts(group, [[-0.66, 0.36, 0.95], [0.72, 0.28, 0.9], [0.44, -0.64, 0.85]], 2099);

    // Heavy rugged pickaxe / mattock propped boldly against the boulder
    const pick = new THREE.Group();
    pick.position.set(-0.32, GROUND_Y + 0.04, 0.28);
    pick.rotation.set(-0.22, 0.38, -0.34);
    group.add(pick);

    // Gently swelled oval hickory shaft flaring into tall forged eye socket
    const sPts = [
      new THREE.Vector2(0.028, 0.0),
      new THREE.Vector2(0.036, 0.06),
      new THREE.Vector2(0.031, 0.35),
      new THREE.Vector2(0.034, 0.88),
      new THREE.Vector2(0.042, 1.28),
      new THREE.Vector2(0.048, 1.48),
      new THREE.Vector2(0.044, 1.54)
    ];
    const shaft = new THREE.Mesh(new THREE.LatheGeometry(sPts, 28), hickoryMat);
    shaft.scale.set(1.26, 1, 0.82);
    pick.add(shaft);
    // Steel safety wedge driven into top of oval shaft
    pick.add(makeBox(0.068, 0.016, 0.012, tipMat, 0, 1.542, 0));

    // Tall forged oval eye socket collar
    const headGrp = new THREE.Group();
    headGrp.position.set(0, 1.41, 0);
    pick.add(headGrp);

    const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.064, 0.165, 24), ironMat);
    eye.scale.set(1.32, 1, 0.88);
    headGrp.add(eye);
    for (const sy of [-0.072, 0.072]) {
      const collar = makeTorus(0.064, 0.012, 10, 26, ironMat, 0, sy, 0);
      collar.rotation.x = Math.PI * 0.5;
      collar.scale.set(1.32, 0.88, 1);
      headGrp.add(collar);
    }

    // Left arm: sharp square-tapered piercing point pike
    const pikeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.075, 0.008, 0),
      new THREE.Vector3(-0.24, -0.005, 0),
      new THREE.Vector3(-0.42, -0.055, 0),
      new THREE.Vector3(-0.56, -0.135, 0)
    ]);
    const pikeGeo = makeTaperedTubeGeo(pikeCurve, 28, 4, (t) => [THREE.MathUtils.lerp(0.038, 0.003, t), THREE.MathUtils.lerp(0.034, 0.003, t)], 0.78);
    headGrp.add(new THREE.Mesh(pikeGeo, ironMat));
    // Honed bright piercing tip cap
    const pTipCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.46, -0.075, 0),
      new THREE.Vector3(-0.565, -0.138, 0)
    ]);
    headGrp.add(new THREE.Mesh(makeTaperedTubeGeo(pTipCurve, 12, 4, (t) => THREE.MathUtils.lerp(0.016, 0.002, t), 0.78), tipMat));

    // Right arm: broad beveled chisel adze blade
    const adzeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.075, 0.008, 0),
      new THREE.Vector3(0.24, -0.008, 0),
      new THREE.Vector3(0.41, -0.062, 0),
      new THREE.Vector3(0.52, -0.128, 0)
    ]);
    const adzeGeo = makeTaperedTubeGeo(adzeCurve, 28, 12, (t) => [
      THREE.MathUtils.lerp(0.034, 0.007, t),
      THREE.MathUtils.lerp(0.036, 0.098, Math.pow(t, 0.78))
    ], 0.65);
    headGrp.add(new THREE.Mesh(adzeGeo, ironMat));
    // Gleaming honed chisel edge strip
    const cEdge = makeBox(0.056, 0.009, 0.194, tipMat, 0.515, -0.125, 0);
    cEdge.rotation.z = -0.56;
    headGrp.add(cEdge);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 9. WOODEN CRATES — 4 slatted open-gap pine crates w/ apples, oranges, carrots
  // =========================================================================
  function buildWoodenCrates() {
    const group = new THREE.Group();
    const grassMat = new THREE.MeshStandardMaterial({ map: H.makeGrassPadTexture("#577e35", { seed: 2101 }), roughness: 0.92 });
    const pineA = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#c99960", { horizontal: true, boards: 4, seed: 2102 }), roughness: 0.80 });
    const pineB = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#ba8950", { horizontal: true, boards: 4, seed: 2103 }), roughness: 0.83 });
    const postMat = makeWoodMaterial("#a27442", "#6c4824", 2104, 0.86);
    const nailMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.45, metalness: 0.8 });

    group.add(makeCircularPad(1.34, 1.34, { mat: grassMat, seed: 2105, segs: 52 }));
    addScatteredPebbles(group, 20, 0.72, 1.08, 2106, GROUND_Y);

    const appleGeo = makeAppleGeo();
    const orangeGeo = raw(() => new THREE.SphereGeometry(1, 14, 10));
    const stemGeo = raw(() => new THREE.CylinderGeometry(0.005, 0.006, 0.036, 5));
    const carrotGeo = raw(() => new THREE.ConeGeometry(0.026, 0.22, 10));
    const frondGeo = raw(() => new THREE.ConeGeometry(0.028, 0.095, 6));
    const appleMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.26, clearcoat: 0.65 });
    const orangeMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.42, clearcoat: 0.35 });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x4b3119, roughness: 0.9 });
    const carrotMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.56 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x3b862c, roughness: 0.64 });

    const cw = 0.72, ch = 0.40, cd = 0.52;
    const rng = H.mulberry32(2107);

    // Crate 1 (front-left): overflowing crimson apples
    const c1 = makeSlattedCrate(cw, ch, cd, pineA, postMat, nailMat, 3);
    c1.position.set(-0.36, GROUND_Y, 0.14);
    c1.rotation.y = 0.22;
    const apples = [];
    const stems = [];
    const aCols = [0xc81f1a, 0xd93224, 0xb21a18, 0xe04828, 0xc0261e];
    for (let layer = 0; layer < 2; layer++) {
      const y = layer === 0 ? 0.27 : 0.375;
      const nx = layer === 0 ? 5 : 4;
      const nz = layer === 0 ? 4 : 3;
      for (let ix = 0; ix < nx; ix++) {
        for (let iz = 0; iz < nz; iz++) {
          const x = -0.25 + (ix / (nx - 1)) * 0.50 * (layer === 0 ? 1 : 0.82) + (rng() - 0.5) * 0.025;
          const z = -0.16 + (iz / (nz - 1)) * 0.32 * (layer === 0 ? 1 : 0.78) + (rng() - 0.5) * 0.025;
          const s = 0.062 + rng() * 0.011;
          const lift = layer === 1 ? Math.cos(x * 4) * Math.cos(z * 5) * 0.042 : 0;
          apples.push({ x, y: y + lift, z, rx: (rng() - 0.5) * 0.4, ry: rng() * Math.PI, rz: (rng() - 0.5) * 0.4, s, color: aCols[Math.floor(rng() * aCols.length)] });
          stems.push({ x, y: y + lift + s * 0.86, z, rz: (rng() - 0.5) * 0.35 });
        }
      }
    }
    addInstanced(c1, appleGeo, appleMat, apples);
    addInstanced(c1, stemGeo, stemMat, stems);
    group.add(c1);

    // Crate 2 (back-right): plump golden oranges
    const c2 = makeSlattedCrate(cw, ch, cd, pineB, postMat, nailMat, 3);
    c2.position.set(0.38, GROUND_Y, -0.06);
    c2.rotation.y = -0.28;
    const oranges = [];
    const oCols = [0xf28714, 0xf69b1e, 0xe87510, 0xf8a828];
    for (let layer = 0; layer < 2; layer++) {
      const y = layer === 0 ? 0.27 : 0.375;
      const nx = layer === 0 ? 5 : 4;
      const nz = layer === 0 ? 4 : 3;
      for (let ix = 0; ix < nx; ix++) {
        for (let iz = 0; iz < nz; iz++) {
          const x = -0.24 + (ix / (nx - 1)) * 0.48 * (layer === 0 ? 1 : 0.80) + (rng() - 0.5) * 0.024;
          const z = -0.15 + (iz / (nz - 1)) * 0.30 * (layer === 0 ? 1 : 0.78) + (rng() - 0.5) * 0.024;
          const s = 0.060 + rng() * 0.010;
          const lift = layer === 1 ? Math.cos(x * 4) * Math.cos(z * 5) * 0.04 : 0;
          oranges.push({ x, y: y + lift, z, s, color: oCols[Math.floor(rng() * oCols.length)] });
        }
      }
    }
    addInstanced(c2, orangeGeo, orangeMat, oranges);
    group.add(c2);

    // Crate 3 (angled upper third): packed with fresh carrots & feathery green tops
    const c3 = makeSlattedCrate(cw * 0.94, ch * 0.92, cd * 0.94, pineA, postMat, nailMat, 3);
    c3.position.set(-0.02, GROUND_Y + ch, -0.04);
    c3.rotation.y = -0.14;
    const carrots = [];
    const fronds = [];
    const carCols = [0xea6d1a, 0xf17d24, 0xdf5f14];
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 26; i++) {
      const col = i % 7;
      const row = Math.floor(i / 7);
      const x = -0.22 + col * 0.072 + (rng() - 0.5) * 0.02;
      const y = 0.25 + row * 0.036 + (rng() - 0.5) * 0.012;
      const z = -0.05 + (row - 1.5) * 0.045 + (rng() - 0.5) * 0.03;
      dummy.rotation.set(Math.PI * 0.5 + (rng() - 0.5) * 0.28, (rng() - 0.5) * 0.42, (rng() - 0.5) * 0.2);
      dummy.updateMatrix();
      carrots.push({ x, y, z, q: dummy.quaternion.clone(), s: 0.92 + rng() * 0.24, color: carCols[i % carCols.length] });
      const topDir = new THREE.Vector3(0, 0.145, 0).applyQuaternion(dummy.quaternion);
      fronds.push({ x: x + topDir.x, y: y + topDir.y, z: z + topDir.z, q: dummy.quaternion.clone(), s: 0.95 + rng() * 0.25 });
    }
    addInstanced(c3, carrotGeo, carrotMat, carrots);
    addInstanced(c3, frondGeo, greenMat, fronds);
    group.add(c3);

    // Crate 4 (tilted leaning fourth crate on right-front)
    const c4 = makeSlattedCrate(cw * 0.80, ch * 0.84, cd * 0.82, pineB, postMat, nailMat, 3);
    c4.position.set(0.54, GROUND_Y + 0.16, 0.50);
    c4.rotation.set(0.46, -0.68, 0.52);
    group.add(c4);

    // A few stray spilled apples & oranges beside crates
    addInstanced(group, appleGeo, appleMat, [
      { x: 0.16, y: GROUND_Y + 0.056, z: 0.58, s: 0.062, color: 0xcf241c },
      { x: 0.04, y: GROUND_Y + 0.052, z: 0.66, rz: 0.4, s: 0.058, color: 0xb91b18 }
    ]);
    addInstanced(group, orangeGeo, orangeMat, [
      { x: 0.28, y: GROUND_Y + 0.056, z: 0.69, s: 0.058, color: 0xf48d18 }
    ]);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 10. PRODUCE BASKETS — Trio of woven wicker baskets overflowing with harvest
  // =========================================================================
  function buildProduceBaskets() {
    const group = new THREE.Group();
    const grassMat = new THREE.MeshStandardMaterial({ map: H.makeGrassPadTexture("#5a8136", { seed: 2111 }), roughness: 0.92 });
    const wickerA = new THREE.MeshStandardMaterial({ map: makeWickerTex("#c48f4d", "#744c20", 2112), roughness: 0.86 });
    const wickerB = new THREE.MeshStandardMaterial({ map: makeWickerTex("#b17b3e", "#633f19", 2113), roughness: 0.88 });
    const wickerC = new THREE.MeshStandardMaterial({ map: makeWickerTex("#d09f5e", "#7d5528", 2114), roughness: 0.84 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x9b6830, roughness: 0.80 });
    const stoneApron = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#a49e92", { seed: 2115, rows: 6, cols: 6 }), roughness: 0.90 });

    group.add(makeCircularPad(1.28, 1.28, { mat: grassMat, seed: 2116, segs: 52 }));
    group.add(makeCyl(0.98, 1.02, 0.036, 36, stoneApron, 0, GROUND_Y + 0.012, 0));
    const topY = GROUND_Y + 0.03;

    const rng = H.mulberry32(2117);
    const sphGeo = raw(() => new THREE.SphereGeometry(1, 14, 10));
    const capGeo = raw(() => new THREE.ConeGeometry(0.022, 0.022, 5));
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x2f7d2c, roughness: 0.56 });

    // Basket 1 (center-back, large): crimson tomatoes + emerald zucchini/peppers
    const b1 = makeWickerBasket(0.32, 0.44, 0.36, 9, 18, wickerA, rimMat, "arch", 21);
    b1.position.set(0, topY, -0.26);
    b1.rotation.y = 0.16;
    const tomMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.22, clearcoat: 0.72 });
    const toms = [], caps = [];
    for (let i = 0; i < 18; i++) {
      const ring = i < 11 ? 0.24 : (i < 16 ? 0.13 : 0.04);
      const a = (i / (i < 11 ? 11 : 5)) * Math.PI * 2 + rng() * 0.35;
      const y = i < 11 ? 0.34 : (i < 16 ? 0.42 : 0.47);
      const s = 0.068 + rng() * 0.012;
      const x = Math.cos(a) * ring - 0.06;
      const z = Math.sin(a) * ring;
      toms.push({ x, y, z, sx: s * 1.12, sy: s * 0.86, sz: s * 1.1, color: i % 2 === 0 ? 0xdc261e : 0xc61e19 });
      caps.push({ x, y: y + s * 0.82, z, rx: Math.PI });
    }
    addInstanced(b1, sphGeo, tomMat, toms);
    addInstanced(b1, capGeo, greenMat, caps);
    // Emerald zucchini poking playfully out right side
    const zucMat = new THREE.MeshPhysicalMaterial({ color: 0x266d2e, roughness: 0.34, clearcoat: 0.45 });
    for (let i = 0; i < 4; i++) {
      const zCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.08, 0.28, -0.10 + i * 0.07),
        new THREE.Vector3(0.22, 0.38 + (i % 2) * 0.04, -0.08 + i * 0.07),
        new THREE.Vector3(0.36, 0.45 + (i % 2) * 0.03, -0.05 + i * 0.06)
      ]);
      b1.add(new THREE.Mesh(raw(() => new THREE.TubeGeometry(zCurve, 12, 0.042, 10, false)), zucMat));
    }
    group.add(b1);

    // Basket 2 (front-left, medium): golden pears
    const b2 = makeWickerBasket(0.25, 0.36, 0.30, 8, 16, wickerB, rimMat, "ears", 22);
    b2.position.set(-0.46, topY, 0.34);
    b2.rotation.y = 0.48;
    const pearGeo = makePearGeo();
    const pearMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.36, clearcoat: 0.42 });
    const pears = [];
    const pCols = [0xd4be34, 0xc7b82e, 0xe2c444, 0xb8ad2e];
    for (let i = 0; i < 16; i++) {
      const layer = i < 10 ? 0 : 1;
      const a = (i / (layer === 0 ? 10 : 6)) * Math.PI * 2 + layer * 0.5;
      const rad = layer === 0 ? 0.19 : 0.095;
      pears.push({
        x: Math.cos(a) * rad,
        y: (layer === 0 ? 0.29 : 0.37) + rng() * 0.02,
        z: Math.sin(a) * rad,
        rx: (rng() - 0.5) * 0.7,
        ry: rng() * Math.PI,
        rz: (rng() - 0.5) * 0.7,
        s: 0.068 + rng() * 0.01,
        color: pCols[i % pCols.length]
      });
    }
    addInstanced(b2, pearGeo, pearMat, pears);
    group.add(b2);

    // Basket 3 (front-right, slightly smaller): rosy peaches
    const b3 = makeWickerBasket(0.23, 0.34, 0.27, 7, 15, wickerC, rimMat, "arch", 23);
    b3.position.set(0.45, topY, 0.36);
    b3.rotation.y = -0.38;
    const peachTex = H.makeCanvasTex(128, 128, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, "#f5b656");
      g.addColorStop(0.55, "#ee7a52");
      g.addColorStop(1, "#d94a48");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    });
    const peachMat = new THREE.MeshStandardMaterial({ map: peachTex, color: 0xffffff, roughness: 0.62 });
    const peaches = [];
    for (let i = 0; i < 15; i++) {
      const layer = i < 9 ? 0 : (i < 14 ? 1 : 2);
      const a = (i / (layer === 0 ? 9 : 5)) * Math.PI * 2 + layer * 0.4;
      const rad = layer === 0 ? 0.18 : (layer === 1 ? 0.09 : 0);
      const s = 0.068 + rng() * 0.009;
      peaches.push({
        x: Math.cos(a) * rad,
        y: layer === 0 ? 0.26 : (layer === 1 ? 0.34 : 0.40),
        z: Math.sin(a) * rad,
        rx: rng() * 0.9,
        ry: rng() * Math.PI * 2,
        sx: s * 1.04,
        sy: s * 0.96,
        sz: s * 1.0
      });
    }
    addInstanced(b3, sphGeo, peachMat, peaches);
    group.add(b3);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 11. GRAIN SACKS — 4 plump pinched-waist burlap sacks + open golden grain sack
  // =========================================================================
  function makeBurlapSack(rad, h, mat, ropeMat, open = false, seed = 1, stampMat = null) {
    const grp = new THREE.Group();
    const pts = open
      ? [
          new THREE.Vector2(0.003, 0),
          new THREE.Vector2(rad * 0.88, 0.01),
          new THREE.Vector2(rad * 1.08, h * 0.26),
          new THREE.Vector2(rad * 1.04, h * 0.56),
          new THREE.Vector2(rad * 0.92, h * 0.84),
          new THREE.Vector2(rad * 1.06, h * 0.96),
          new THREE.Vector2(rad * 1.12, h * 0.88),
          new THREE.Vector2(rad * 0.98, h * 0.78)
        ]
      : [
          new THREE.Vector2(0.003, 0),
          new THREE.Vector2(rad * 0.86, 0.01),
          new THREE.Vector2(rad * 1.10, h * 0.22),
          new THREE.Vector2(rad * 1.06, h * 0.46),
          new THREE.Vector2(rad * 0.84, h * 0.68),
          new THREE.Vector2(rad * 0.36, h * 0.80),
          new THREE.Vector2(rad * 0.64, h * 0.96),
          new THREE.Vector2(rad * 0.44, h * 1.02),
          new THREE.Vector2(0.003, h * 0.88)
        ];
    const geo = HP.createSmoothLathe(pts, 40, 3);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      const y = pos.getY(i);
      let z = pos.getZ(i);
      const t = THREE.MathUtils.clamp(y / h, 0, 1.05);
      const ang = Math.atan2(z, x);
      // Organic slightly flattened sagging belly
      z *= 0.82;
      const sag = Math.sin(t * Math.PI) * 0.04 * rad;
      const wr = HP.fbm3(Math.cos(ang) * 2.2 + seed, t * 4.5, Math.sin(ang) * 2.2 - seed, 2);
      const pleat = !open && t > 0.70 ? Math.sin(ang * 7 + seed) * 0.19 * ((t - 0.70) / 0.32) : 0;
      const cuffWave = open && t > 0.78 ? Math.sin(ang * 6 + seed) * 0.05 : 0;
      const mult = 1 + wr * 0.08 + pleat + cuffWave;
      x *= mult;
      z = z * mult + sag;
      pos.setXYZ(i, x, Math.max(0, y), z);
    }
    geo.computeVertexNormals();
    const sMat = open ? mat.clone() : mat;
    if (open) sMat.side = THREE.DoubleSide;
    grp.add(new THREE.Mesh(geo, sMat));

    if (!open) {
      // Double helical hemp twine cinch rope around pinched waist neck
      const ropePts = [];
      for (let i = 0; i <= 48; i++) {
        const u = i / 48;
        const a = u * Math.PI * 4;
        const ry = h * (0.782 + u * 0.036);
        ropePts.push(new THREE.Vector3(Math.cos(a) * rad * 0.39, ry, Math.sin(a) * rad * 0.33 + 0.02 * rad));
      }
      grp.add(makeTube(ropePts, 44, 0.011, 8, ropeMat));
      // Knot & dangling rope tails
      grp.add(makeSphere(0.019, 10, 8, ropeMat, 0, h * 0.80, rad * 0.34));
      for (const sx of [-1, 1]) {
        grp.add(makeTube([
          new THREE.Vector3(0, h * 0.80, rad * 0.34),
          new THREE.Vector3(sx * 0.055, h * 0.73, rad * 0.42),
          new THREE.Vector3(sx * 0.085, h * 0.65, rad * 0.45)
        ], 10, 0.0085, 6, ropeMat));
      }
    }

    if (stampMat) {
      const pGeo = new THREE.PlaneGeometry(rad * 1.18, h * 0.44, 10, 8);
      const pp = pGeo.attributes.position;
      for (let i = 0; i < pp.count; i++) {
        const px = pp.getX(i);
        const py = pp.getY(i);
        const nx = px / (rad * 0.95);
        const ny = py / (h * 0.32);
        const curveZ = Math.sqrt(Math.max(0.12, 1 - nx * nx * 0.56 - ny * ny * 0.20)) * rad * 0.90;
        pp.setZ(i, curveZ + 0.008);
      }
      pGeo.computeVertexNormals();
      const badge = new THREE.Mesh(pGeo, stampMat);
      badge.position.set(0, h * (open ? 0.44 : 0.41), 0.015 * rad);
      grp.add(badge);
    }
    return grp;
  }

  function buildGrainSacks() {
    const group = new THREE.Group();
    const plankMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#9e7950", { horizontal: true, boards: 7, seed: 2121 }), roughness: 0.88 });
    const burlA = new THREE.MeshStandardMaterial({ map: makeBurlapTex("#caa56f", 2122), roughness: 0.94 });
    const burlB = new THREE.MeshStandardMaterial({ map: makeBurlapTex("#bc955d", 2123), roughness: 0.94 });
    const burlC = new THREE.MeshStandardMaterial({ map: makeBurlapTex("#d3b380", 2124), roughness: 0.93 });
    const ropeMat = new THREE.MeshStandardMaterial({ map: makeRopeTex("#b99252", "#6c4e24", 2125), roughness: 0.90 });
    const flourStamp = new THREE.MeshStandardMaterial({ map: makeGrainStampTex("FLOUR", "#8c2c1c"), roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1 });
    const wheatStamp = new THREE.MeshStandardMaterial({ map: makeGrainStampTex("WHEAT", "#30642c"), roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1 });
    const grainMat = new THREE.MeshPhysicalMaterial({ map: makeHayTex(2126), color: 0xf4c442, roughness: 0.44, clearcoat: 0.22 });

    group.add(makeCircularPad(1.26, 1.26, { mat: plankMat, seed: 2127, segs: 52, bumpAmp: 0.002 }));

    // 4 plump sagging organic stitched burlap sacks
    const s1 = makeBurlapSack(0.32, 0.88, burlA, ropeMat, false, 11, flourStamp);
    s1.position.set(-0.26, GROUND_Y, -0.18);
    s1.rotation.set(0.05, 0.24, -0.05);
    group.add(s1);

    const s2 = makeBurlapSack(0.30, 0.84, burlB, ropeMat, false, 23, wheatStamp);
    s2.position.set(0.28, GROUND_Y, -0.22);
    s2.rotation.set(-0.04, -0.32, 0.08);
    group.add(s2);

    const s3 = makeBurlapSack(0.27, 0.76, burlC, ropeMat, false, 37, flourStamp);
    s3.position.set(-0.48, GROUND_Y + 0.04, 0.28);
    s3.rotation.set(0.18, 0.56, -0.46);
    group.add(s3);

    // Untied open sack brimming with glistening golden grain mound
    const s4 = makeBurlapSack(0.30, 0.62, burlA, ropeMat, true, 51, wheatStamp);
    s4.position.set(0.26, GROUND_Y, 0.28);
    s4.rotation.y = -0.22;
    const grainMound = makeSoilMound(0.29, 0.18, 0.24, 59.3, grainMat);
    grainMound.position.set(0, 0.49, 0.01);
    s4.add(grainMound);
    const kGeo = raw(() => new THREE.SphereGeometry(0.013, 6, 5));
    const rng = H.mulberry32(2128);
    const kernels = [];
    for (let i = 0; i < 85; i++) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng()) * 0.26;
      const dome = Math.cos((d / 0.27) * Math.PI * 0.48) * 0.165;
      kernels.push({ x: Math.cos(a) * d, y: 0.50 + dome, z: Math.sin(a) * d * 0.82 + 0.01, ry: rng() * Math.PI, sx: 1.5, sy: 0.72, sz: 0.85, color: i % 2 === 0 ? 0xf6ca48 : 0xe0aa28 });
    }
    const kMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.40 });
    addInstanced(s4, kGeo, kMat, kernels);
    group.add(s4);

    // Spilled pinch of glistening grain & loose straws on deck front
    const spill = [];
    for (let i = 0; i < 45; i++) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng()) * 0.24;
      spill.push({ x: 0.14 + Math.cos(a) * d, y: GROUND_Y + 0.008, z: 0.62 + Math.sin(a) * d * 0.7, ry: rng() * Math.PI, sx: 1.4, sy: 0.65, sz: 0.8, color: 0xf2c240 });
    }
    addInstanced(group, kGeo, kMat, spill);
    addStrawWisps(group, -0.05, 0.58, GROUND_Y + 0.01, 22, 0.45, 0.22, 0.34, 2129, 0.02);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 12. SEED BAGS — 5 colorful gusseted farm seed pouches, crate & wooden scoop
  // =========================================================================
  function makeSeedPouch(w, h, d, badgeTex, bodyHex, seamHex) {
    const grp = new THREE.Group();
    const geo = new THREE.BoxGeometry(w, h, d, 18, 22, 10);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      const y = pos.getY(i);
      let z = pos.getZ(i);
      const ty = THREE.MathUtils.clamp((y + h * 0.5) / h, 0, 1); // 0 bottom .. 1 top
      const nx = x / (w * 0.5);
      const nz = z / (d * 0.5);
      // Taper depth sharply into crimped top seam; puff plumply in lower belly
      const belly = Math.sin(Math.pow(1 - ty, 0.72) * Math.PI * 0.88);
      const zScale = THREE.MathUtils.lerp(0.14, 1.0, belly) * (1 - nx * nx * 0.16);
      // Subtle gusset V-pleat indent along sides
      const gusset = Math.abs(nx) > 0.82 ? (1 - Math.abs(nz)) * 0.14 * w * (1 - ty * 0.4) : 0;
      x -= Math.sign(x) * gusset;
      z *= zScale;
      pos.setXYZ(i, x, y + h * 0.5, z);
    }
    geo.computeVertexNormals();
    const sideMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.86 });
    const frontMat = new THREE.MeshStandardMaterial({ map: badgeTex, roughness: 0.76 });
    grp.add(new THREE.Mesh(geo, [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat]));

    // Crimped folded top seam cuff + cotton stitch dashes
    const crimp = makeBox(w * 1.02, h * 0.09, d * 0.24, new THREE.MeshStandardMaterial({ color: seamHex, roughness: 0.84 }), 0, h * 0.96, 0);
    grp.add(crimp);
    const stGeo = raw(() => new THREE.BoxGeometry(w * 0.08, 0.008, d * 0.28));
    const stMat = new THREE.MeshStandardMaterial({ color: 0xfbf5e6, roughness: 0.9 });
    const stitches = [];
    for (let i = 0; i < 6; i++) {
      stitches.push({ x: -w * 0.36 + i * (w * 0.72 / 5), y: h * 0.925, z: 0 });
    }
    addInstanced(grp, stGeo, stMat, stitches);
    return grp;
  }

  function buildSeedBags() {
    const group = new THREE.Group();
    const soilMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#6c5238", { seed: 2131 }), roughness: 0.94 });
    const pineMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#c59760", { horizontal: true, boards: 4, seed: 2132 }), roughness: 0.82 });
    const postMat = makeWoodMaterial("#9b6f40", "#654320", 2133, 0.86);
    const nailMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.45, metalness: 0.8 });

    group.add(makeCircularPad(1.22, 1.22, { mat: soilMat, seed: 2134, segs: 78 }));

    // Low rustic wooden display crate elevating back pouches
    const crate = makeSlattedCrate(1.18, 0.28, 0.54, pineMat, postMat, nailMat, 2);
    crate.position.set(0, GROUND_Y, -0.18);
    group.add(crate);

    const specs = [
      { title: "SUNFLOWER", bg: "#f4e3b2", acc: "#c87e12", body: "#d9b97e", kind: "sunflower", x: -0.30, y: GROUND_Y + 0.08, z: -0.20, rx: -0.14, ry: 0.12, w: 0.42, h: 0.62, d: 0.21 },
      { title: "WHEAT",     bg: "#efe1c0", acc: "#8d6320", body: "#cfb07a", kind: "wheat",     x:  0.26, y: GROUND_Y + 0.08, z: -0.22, rx: -0.12, ry: -0.14, w: 0.44, h: 0.64, d: 0.22 },
      { title: "CORN",      bg: "#f7ebc2", acc: "#3a7d32", body: "#d7b97c", kind: "corn",      x: -0.46, y: GROUND_Y,        z:  0.30, rx: -0.18, ry: 0.34, w: 0.36, h: 0.50, d: 0.18 },
      { title: "TOMATO",    bg: "#f9e8dc", acc: "#c42820", body: "#d6b092", kind: "tomato",    x:  0.00, y: GROUND_Y,        z:  0.34, rx: -0.16, ry: 0.04, w: 0.36, h: 0.52, d: 0.18 },
      { title: "CARROT",    bg: "#f8ead8", acc: "#d96518", body: "#d5ae86", kind: "carrot",    x:  0.46, y: GROUND_Y,        z:  0.28, rx: -0.18, ry: -0.32, w: 0.35, h: 0.48, d: 0.18 }
    ];
    for (const s of specs) {
      const tex = makeSeedBadgeTex(s.title, s.bg, s.acc, s.kind);
      const pouch = makeSeedPouch(s.w, s.h, s.d, tex, s.body, s.acc);
      pouch.position.set(s.x, s.y, s.z);
      pouch.rotation.set(s.rx, s.ry, 0);
      group.add(pouch);
    }

    // Tiny turned wooden scoop beside spilled pinch of mixed seeds
    const scoop = new THREE.Group();
    scoop.position.set(-0.08, GROUND_Y + 0.036, 0.70);
    scoop.rotation.set(0.08, 0.48, 0.16);
    const bowlMat = makeWoodMaterial("#dcb680", "#956c3b", 2135, 0.58);
    bowlMat.side = THREE.DoubleSide;
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.044, 0.14, 18, 1, true, 0, Math.PI * 1.35), bowlMat);
    bowl.rotation.z = Math.PI * 0.5;
    bowl.rotation.x = Math.PI * 0.82;
    scoop.add(bowl);
    const backCap = makeCyl(0.044, 0.044, 0.012, 16, bowlMat, -0.068, 0, 0);
    backCap.rotation.z = Math.PI * 0.5;
    scoop.add(backCap);
    const sHandle = makeCyl(0.014, 0.018, 0.11, 14, bowlMat, -0.125, 0.008, 0);
    sHandle.rotation.z = Math.PI * 0.5;
    scoop.add(sHandle);
    group.add(scoop);

    const seedGeo = raw(() => new THREE.SphereGeometry(0.012, 6, 5));
    const seedMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62 });
    const rng = H.mulberry32(2136);
    const spill = [];
    const sCols = [0xf2c646, 0x3b352c, 0xd4a456, 0xe8d59a];
    for (let i = 0; i < 48; i++) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng()) * 0.19;
      spill.push({ x: 0.10 + Math.cos(a) * d, y: GROUND_Y + 0.008, z: 0.72 + Math.sin(a) * d * 0.72, ry: rng() * Math.PI, sx: 1.5, sy: 0.62, sz: 0.9, color: sCols[i % sCols.length] });
    }
    addInstanced(group, seedGeo, seedMat, spill);
    addScatteredPebbles(group, 18, 0.68, 0.98, 2137, GROUND_Y);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 13. FERTILIZER BAGS — Cross-stacked pallet with 6 plump N-P-K ORGANIC sacks
  // =========================================================================
  function makePillowSack(w, h, d, topMat, sideMat, ropeMat, gromMat) {
    const grp = new THREE.Group();
    const geo = new THREE.BoxGeometry(w, h, d, 18, 8, 12);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      const nx = x / (w * 0.5); // -1..1
      const nz = z / (d * 0.5); // -1..1
      const envX = Math.cos(nx * Math.PI * 0.48);
      const envZ = Math.cos(nz * Math.PI * 0.48);
      // Slight gentle indent under twin rope tie bands at nx = +-0.44
      const ropeDip = 1 - 0.13 * (Math.exp(-Math.pow((nx - 0.44) * 9, 2)) + Math.exp(-Math.pow((nx + 0.44) * 9, 2)));
      const puff = (0.18 + 0.82 * Math.pow(Math.max(0, envX * envZ), 0.56)) * ropeDip;
      // Subtle protruding reinforced triangular corner ears
      const cornerBoost = Math.pow(Math.abs(nx * nz), 2.4) * 0.065;
      x *= 1 + cornerBoost;
      z *= 1 + cornerBoost;
      y *= puff;
      pos.setXYZ(i, x, y + h * 0.5, z);
    }
    geo.computeVertexNormals();
    grp.add(new THREE.Mesh(geo, [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]));

    // Twin encircling rope tie bands
    for (const sx of [-1, 1]) {
      const rx = sx * w * 0.22;
      const pts = [];
      for (let i = 0; i <= 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        pts.push(new THREE.Vector3(rx, h * 0.5 + Math.sin(a) * h * 0.42, Math.cos(a) * d * 0.49));
      }
      grp.add(makeTube(pts, 24, 0.0085, 6, ropeMat, true));
    }
    // Corner seam grommets/rivets
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        grp.add(makeCyl(0.011, 0.011, 0.022, 8, gromMat, sx * w * 0.47, h * 0.5, sz * d * 0.46));
      }
    }
    return grp;
  }

  function makePallet(w, d, h, mat, nailMat) {
    const grp = new THREE.Group();
    const beamH = h - 0.044;
    for (const sz of [-1, 0, 1]) {
      grp.add(makeBox(w, beamH, 0.085, mat, 0, 0.022 + beamH * 0.5, sz * (d * 0.5 - 0.055)));
    }
    const topBoards = 6;
    const step = (w - 0.04) / topBoards;
    for (let i = 0; i < topBoards; i++) {
      const bx = -(w - 0.04) * 0.5 + (i + 0.5) * step;
      grp.add(makeBox(step * 0.84, 0.024, d, mat, bx, h - 0.012, 0));
    }
    for (const bx of [-w * 0.44, 0, w * 0.44]) {
      grp.add(makeBox(0.14, 0.020, d, mat, bx, 0.010, 0));
    }
    const nGeo = raw(() => new THREE.CylinderGeometry(0.005, 0.005, 0.005, 6));
    const nails = [];
    for (let i = 0; i < topBoards; i++) {
      const bx = -(w - 0.04) * 0.5 + (i + 0.5) * step;
      for (const sz of [-1, 0, 1]) {
        nails.push({ x: bx, y: h + 0.002, z: sz * (d * 0.5 - 0.055) });
      }
    }
    addInstanced(grp, nGeo, nailMat, nails);
    return grp;
  }

  function buildFertilizerBags() {
    const group = new THREE.Group();
    const gravMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#8a8376", { seed: 2141 }), roughness: 0.94 });
    const palMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#8f7352", { horizontal: false, boards: 5, seed: 2142 }), roughness: 0.90 });
    const nailMat = new THREE.MeshStandardMaterial({ color: 0x3a3e44, roughness: 0.5, metalness: 0.8 });
    const topMat = new THREE.MeshStandardMaterial({ map: makeFertilizerTex(), roughness: 0.68 });
    const sideMat = new THREE.MeshStandardMaterial({ color: 0xe3dbc8, roughness: 0.78 });
    const ropeMat = new THREE.MeshStandardMaterial({ map: makeRopeTex("#2d6636", "#1a3c20", 2143), roughness: 0.86 });
    const gromMat = new THREE.MeshStandardMaterial({ color: 0xc9a03e, roughness: 0.32, metalness: 0.84 });

    group.add(makeCircularPad(1.38, 1.38, { mat: gravMat, seed: 2144, segs: 52 }));
    addScatteredPebbles(group, 28, 0.82, 1.15, 2145, GROUND_Y);

    const palH = 0.145;
    const pal = makePallet(1.48, 1.32, palH, palMat, nailMat);
    pal.position.set(0, GROUND_Y, 0);
    group.add(pal);
    const y0 = GROUND_Y + palH;

    const bw = 0.68, bh = 0.21, bd = 0.41;
    // Bottom tier: 3 sacks side-by-side (cross-stacked grid)
    const placements = [
      { x: -0.34, y: y0, z: -0.40, ry: 0.03 },
      { x:  0.34, y: y0, z: -0.39, ry: -0.04 },
      { x: -0.02, y: y0, z:  0.22, ry: 0.02 },
      // Wait: neatly 3 parallel lengthwise rows on bottom fits 3 * 0.42 = 1.26 inside 1.32!
    ];
    placements.length = 0;
    placements.push(
      { x: -0.02, y: y0,            z: -0.41, ry: 0.02,  sx: 1.45 },
      { x:  0.02, y: y0,            z:  0.00, ry: -0.02, sx: 1.45 },
      { x: -0.01, y: y0,            z:  0.41, ry: 0.03,  sx: 1.45 },
      // Middle tier: 2 crosswise plump sacks
      { x: -0.31, y: y0 + bh * 0.80, z: 0.00, ry: Math.PI * 0.5 + 0.04, sx: 1.42 },
      { x:  0.31, y: y0 + bh * 0.80, z: 0.01, ry: Math.PI * 0.5 - 0.03, sx: 1.42 },
      // Top crown sack angled invitingly forward
      { x:  0.00, y: y0 + bh * 1.58, z: 0.02, ry: 0.16, sx: 1.38 }
    );
    for (const p of placements) {
      const sack = makePillowSack(bw * p.sx, bh, bd, topMat, sideMat, ropeMat, gromMat);
      sack.position.set(p.x, p.y, p.z);
      sack.rotation.y = p.ry;
      group.add(sack);
    }

    // Small resting sack label strip front display accent
    const leanSack = makeBox(0.001, 0.001, 0.001, sideMat);
    leanSack.visible = false;
    group.add(leanSack);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 14. FEEDING TROUGH — V-bottom slatted oak feed bunk on 3 bolted X-trestles
  // =========================================================================
  function buildFeedingTrough() {
    const group = new THREE.Group();
    const dirtMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#735a3e", { seed: 2151 }), roughness: 0.95 });
    const oakMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#8f6239", { horizontal: true, boards: 4, seed: 2152 }), roughness: 0.84 });
    const oakDark = makeWoodMaterial("#6f4929", "#462c16", 2153, 0.86);
    const rimMetal = new THREE.MeshStandardMaterial({ map: makeGalvanizedTex("#aeb8c2", 2154), roughness: 0.36, metalness: 0.82 });
    const boltMat = new THREE.MeshStandardMaterial({ color: 0x2f343a, roughness: 0.42, metalness: 0.85 });
    const hayMat = new THREE.MeshStandardMaterial({ map: makeHayTex(2155), roughness: 0.90 });

    group.add(makeCircularPad(1.56, 1.08, { mat: dirtMat, seed: 2156, roundness: 0.84, segs: 52 }));

    const len = 2.18;
    const trestleXs = [-0.88, 0.0, 0.88];
    const bolts = [];

    // 3 bolted cross-legged X-frame timber trestles
    for (const tx of trestleXs) {
      for (const s of [-1, 1]) {
        const leg = makeBox(0.085, 0.94, 0.075, oakDark, tx, GROUND_Y + 0.39, 0);
        leg.rotation.x = s * 0.54;
        group.add(leg);
        bolts.push({ x: tx + 0.048, y: GROUND_Y + 0.32, z: 0, rz: Math.PI * 0.5 });
        bolts.push({ x: tx - 0.048, y: GROUND_Y + 0.32, z: 0, rz: Math.PI * 0.5 });
      }
      // Horizontal saddle tie crossbar + bottom cleat
      group.add(makeBox(0.072, 0.065, 0.58, oakDark, tx, GROUND_Y + 0.24, 0));
      group.add(makeBox(0.095, 0.068, 0.22, oakDark, tx, GROUND_Y + 0.36, 0));
    }
    // Lengthwise bottom stretcher tie bar
    group.add(makeBox(len - 0.20, 0.072, 0.072, oakDark, 0, GROUND_Y + 0.24, 0));
    // Heavy bottom keel beam
    group.add(makeBox(len + 0.02, 0.07, 0.14, oakDark, 0, GROUND_Y + 0.40, 0));

    // Angled V-bottom slatted heavy oak walls (4 distinct beveled oak planks each side)
    const plankCount = 4;
    const wallSlope = 0.52; // tilted outward from bottom keel
    for (const sz of [-1, 1]) {
      const wallGrp = new THREE.Group();
      wallGrp.position.set(0, GROUND_Y + 0.41, sz * 0.06);
      wallGrp.rotation.x = sz * wallSlope;
      for (let p = 0; p < plankCount; p++) {
        const py = 0.065 + p * 0.118;
        wallGrp.add(makeBox(len, 0.108, 0.036, oakMat, 0, py, 0));
        for (const tx of trestleXs) {
          bolts.push({ x: tx, y: GROUND_Y + 0.41 + py * Math.cos(wallSlope), z: sz * (0.06 + py * Math.sin(wallSlope) + 0.022), rx: Math.PI * 0.5 });
        }
      }
      // Metal-wrapped anti-chew rim angle iron along top lip
      const topY = 0.065 + (plankCount - 1) * 0.118 + 0.056;
      wallGrp.add(makeBox(len + 0.02, 0.036, 0.054, rimMetal, 0, topY, 0));
      group.add(wallGrp);
    }

    // End trapezoidal bulkhead boards
    const endShape = new THREE.Shape();
    endShape.moveTo(-0.08, 0);
    endShape.lineTo(0.08, 0);
    endShape.lineTo(0.32, 0.42);
    endShape.lineTo(-0.32, 0.42);
    endShape.closePath();
    const endGeo = new THREE.ExtrudeGeometry(endShape, { depth: 0.042, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 2 });
    endGeo.rotateY(Math.PI * 0.5);
    for (const sx of [-1, 1]) {
      const em = new THREE.Mesh(endGeo, oakMat);
      em.position.set(sx * (len * 0.5 - 0.021) - 0.021, GROUND_Y + 0.40, 0);
      group.add(em);
    }

    const boltGeo = raw(() => new THREE.CylinderGeometry(0.012, 0.012, 0.014, 6));
    addInstanced(group, boltGeo, boltMat, bolts);

    // Tousled sculpted golden hay & corn-grain ration bed inside trough
    const hayGeo = new THREE.BoxGeometry(len - 0.12, 0.22, 0.52, 24, 4, 10);
    const hp = hayGeo.attributes.position;
    for (let i = 0; i < hp.count; i++) {
      const x = hp.getX(i);
      const y = hp.getY(i);
      const z = hp.getZ(i);
      const nz = z / 0.26;
      const nx = x / (len * 0.48);
      if (y > 0) {
        const dome = (1 - nz * nz * 0.72) * (1 - nx * nx * 0.14) * 0.11;
        const n = HP.fbm3(x * 3.8 + 7, y * 4, z * 4.5 - 3, 3) * 0.048;
        hp.setY(i, y + dome + n);
      } else {
        hp.setZ(i, z * 0.36);
      }
    }
    hayGeo.computeVertexNormals();
    const hayBed = new THREE.Mesh(hayGeo, hayMat);
    hayBed.position.set(0, GROUND_Y + 0.67, 0);
    group.add(hayBed);

    addStrawWisps(group, 0, 0, GROUND_Y + 0.79, 130, len * 0.45, 0.22, 0.28, 2157, 0.09);
    // Crushed golden corn-grain ration nuggets sprinkled over hay
    const cGeo = raw(() => new THREE.SphereGeometry(0.015, 6, 5));
    const cMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42 });
    const rng = H.mulberry32(2158);
    const corn = [];
    for (let i = 0; i < 80; i++) {
      corn.push({
        x: (rng() - 0.5) * (len - 0.28),
        y: GROUND_Y + 0.80 + rng() * 0.08,
        z: (rng() - 0.5) * 0.36,
        sx: 1.25, sy: 0.75, sz: 1.0,
        ry: rng() * Math.PI,
        color: i % 3 === 0 ? 0xf2b51d : (i % 3 === 1 ? 0xe59c14 : 0xf9cf48)
      });
    }
    addInstanced(group, cGeo, cMat, corn);

    // Stray ground hay & pebbles
    addStrawWisps(group, 0, 0.42, GROUND_Y + 0.01, 28, 0.92, 0.26, 0.32, 2159, 0.02);
    addScatteredPebbles(group, 22, 0.65, 1.15, 2160, GROUND_Y);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 15. ANIMAL WATER TROUGH — Stadium-oval corrugated galvanized steel tank
  // =========================================================================
  function stadiumPoint(t, straightHalf, endR) {
    const perim = straightHalf * 4 + Math.PI * 2 * endR;
    let d = ((t % 1) + 1) % 1 * perim;
    const s1 = straightHalf * 2;
    const c1 = Math.PI * endR;
    if (d < s1) {
      return { x: -straightHalf + d, z: endR, nx: 0, nz: 1 };
    }
    d -= s1;
    if (d < c1) {
      const a = Math.PI * 0.5 - d / endR;
      return { x: straightHalf + Math.cos(a) * endR, z: Math.sin(a) * endR, nx: Math.cos(a), nz: Math.sin(a) };
    }
    d -= c1;
    if (d < s1) {
      return { x: straightHalf - d, z: -endR, nx: 0, nz: -1 };
    }
    d -= s1;
    const a = -Math.PI * 0.5 - d / endR;
    return { x: -straightHalf + Math.cos(a) * endR, z: Math.sin(a) * endR, nx: Math.cos(a), nz: Math.sin(a) };
  }

  function buildAnimalWaterTrough() {
    const group = new THREE.Group();
    const idleParts = [];
    const grassMat = new THREE.MeshStandardMaterial({ map: H.makeGrassPadTexture("#537a36", { seed: 2161 }), roughness: 0.92 });
    const galvTex = makeGalvanizedTex("#bec8d1", 2162);
    galvTex.repeat.set(4, 1);
    const galvMat = new THREE.MeshStandardMaterial({ map: galvTex, roughness: 0.30, metalness: 0.84, side: THREE.DoubleSide });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xd0d9e1, roughness: 0.24, metalness: 0.90 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd8aa3e, roughness: 0.24, metalness: 0.90 });
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xcf7342, roughness: 0.26, metalness: 0.88 });
    const valveRed = new THREE.MeshStandardMaterial({ color: 0xb9221c, roughness: 0.36, metalness: 0.24 });
    const waterMat = new THREE.MeshPhysicalMaterial({
      map: H.makeWaterTexture("#1f7d91", { seed: 2163, repX: 2, repY: 1 }),
      color: 0x3eaac0,
      roughness: 0.06,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.88
    });
    const rippleMat = new THREE.MeshStandardMaterial({ color: 0xd8f8ff, roughness: 0.1, transparent: true, opacity: 0.52 });

    group.add(makeCircularPad(1.58, 1.12, { mat: grassMat, seed: 2164, roundness: 0.86, segs: 52 }));
    addScatteredPebbles(group, 30, 0.72, 1.18, 2165, GROUND_Y);

    const straightHalf = 0.56;
    const endR = 0.44;
    const wallH = 0.58;
    const segU = 84;
    const segV = 28;
    const pos = new Float32Array((segU + 1) * (segV + 1) * 3);
    const uv = new Float32Array((segU + 1) * (segV + 1) * 2);
    const idx = new Uint32Array(segU * segV * 6);

    let vi = 0, ui = 0;
    for (let v = 0; v <= segV; v++) {
      const vt = v / segV;
      const y = GROUND_Y + vt * wallH;
      const flare = vt * 0.042;
      const ribEnv = Math.sin(vt * Math.PI);
      const rib = Math.sin(vt * Math.PI * 13) * 0.0145 * Math.pow(Math.max(0, ribEnv), 0.35);
      for (let u = 0; u <= segU; u++) {
        const ut = u / segU;
        const sp = stadiumPoint(ut, straightHalf, endR);
        pos[vi++] = sp.x + sp.nx * (flare + rib);
        pos[vi++] = y;
        pos[vi++] = sp.z + sp.nz * (flare + rib);
        uv[ui++] = ut * 4;
        uv[ui++] = vt;
      }
    }
    let ii = 0;
    const st = segU + 1;
    for (let v = 0; v < segV; v++) {
      for (let u = 0; u < segU; u++) {
        const a = v * st + u;
        const b = a + 1;
        const c = a + st;
        const d = c + 1;
        idx[ii++] = a; idx[ii++] = b; idx[ii++] = c;
        idx[ii++] = b; idx[ii++] = d; idx[ii++] = c;
      }
    }
    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    wallGeo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    setIdx(wallGeo, idx);
    wallGeo.computeVertexNormals();
    group.add(new THREE.Mesh(wallGeo, galvMat));

    // Thick rolled tubular safety top rim & bottom chime ring
    const topPts = [];
    const botPts = [];
    for (let i = 0; i < 64; i++) {
      const sp = stadiumPoint(i / 64, straightHalf, endR);
      topPts.push(new THREE.Vector3(sp.x + sp.nx * 0.042, GROUND_Y + wallH, sp.z + sp.nz * 0.042));
      botPts.push(new THREE.Vector3(sp.x + sp.nx * 0.008, GROUND_Y + 0.015, sp.z + sp.nz * 0.008));
    }
    group.add(makeTube(topPts, 72, 0.025, 14, rimMat, true));
    group.add(makeTube(botPts, 64, 0.018, 10, rimMat, true));

    // Bottom interior galvanized floor & glistening cerulean-teal water fill
    const stadShape = new THREE.Shape();
    stadShape.absarc(straightHalf, 0, endR + 0.028, -Math.PI * 0.5, Math.PI * 0.5, false);
    stadShape.absarc(-straightHalf, 0, endR + 0.028, Math.PI * 0.5, Math.PI * 1.5, false);
    stadShape.closePath();

    const floorGeo = raw(() => new THREE.ShapeGeometry(stadShape, 24));
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorDark = new THREE.MeshStandardMaterial({ color: 0x26525c, roughness: 0.45, metalness: 0.45 });
    const floor = new THREE.Mesh(floorGeo, floorDark);
    floor.position.y = GROUND_Y + 0.06;
    floor.scale.set(0.95, 1, 0.94);
    group.add(floor);

    const wGeo = raw(() => new THREE.ShapeGeometry(stadShape, 32));
    wGeo.rotateX(-Math.PI * 0.5);
    const waterY = GROUND_Y + wallH * 0.84;
    const water = new THREE.Mesh(wGeo, waterMat);
    water.position.y = waterY;
    group.add(water);

    // Subtle concentric ripple rings radiating near float valve end
    for (const [rx, rr, ph] of [[0.62, 0.11, 0], [0.62, 0.21, 1.4], [0.62, 0.31, 2.8], [-0.28, 0.16, 0.9]]) {
      const rp = makeTorus(rr, 0.005, 8, 36, rippleMat, rx, waterY + 0.005, 0);
      rp.rotation.x = Math.PI * 0.5;
      group.add(rp);
      idleParts.push({ mesh: rp, axis: "z", base: 0, freq: 1.8, amp: 0.08, phase: ph });
    }

    // Vertical riveted side seam strips
    for (const sz of [-1, 1]) {
      group.add(makeBox(0.032, wallH - 0.04, 0.018, rimMat, 0, GROUND_Y + wallH * 0.5, sz * (endR + 0.024)));
    }

    // Brass side float-valve inlet box & copper riser elbow pipe on right end
    const vx = straightHalf + endR + 0.03;
    group.add(makeBox(0.19, 0.16, 0.24, brassMat, vx - 0.05, GROUND_Y + wallH + 0.03, 0));
    group.add(makeBox(0.16, 0.025, 0.26, rimMat, vx - 0.05, GROUND_Y + wallH + 0.11, 0));
    // Copper float ball peeking inside water surface
    group.add(makeSphere(0.062, 18, 12, copperMat, vx - 0.24, waterY + 0.008, 0));
    group.add(makeCyl(0.008, 0.008, 0.15, 10, brassMat, vx - 0.16, waterY + 0.05, 0));
    group.children[group.children.length - 1].rotation.z = 1.05;
    // Copper riser supply elbow dropping to base flange
    const pipeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(vx + 0.04, GROUND_Y + wallH + 0.02, 0),
      new THREE.Vector3(vx + 0.16, GROUND_Y + wallH + 0.02, 0),
      new THREE.Vector3(vx + 0.19, GROUND_Y + wallH - 0.04, 0),
      new THREE.Vector3(vx + 0.19, GROUND_Y + 0.02, 0)
    ]);
    group.add(makeTube(pipeCurve, 26, 0.022, 14, copperMat));
    group.add(makeCyl(0.056, 0.064, 0.032, 18, rimMat, vx + 0.19, GROUND_Y + 0.016, 0));
    // Brass union nut + miniature scarlet shutoff handwheel
    group.add(makeCyl(0.034, 0.034, 0.032, 6, brassMat, vx + 0.19, GROUND_Y + 0.34, 0));
    const wheelStem = makeCyl(0.009, 0.009, 0.075, 10, brassMat, vx + 0.23, GROUND_Y + 0.34, 0);
    wheelStem.rotation.z = Math.PI * 0.5;
    group.add(wheelStem);
    const vWheel = makeTorus(0.046, 0.009, 10, 22, valveRed, vx + 0.27, GROUND_Y + 0.34, 0);
    vWheel.rotation.y = Math.PI * 0.5;
    group.add(vWheel);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 16. MILK CHURN — Showcase pair of vintage stainless milk churns & dipper
  // =========================================================================
  function buildSingleMilkChurn(steelMat, chromeMat, brassMat, plaqueMat, withLid = true) {
    const grp = new THREE.Group();
    const pts = [
      new THREE.Vector2(0.002, 0.025),
      new THREE.Vector2(0.245, 0.025),
      new THREE.Vector2(0.268, 0.0),
      new THREE.Vector2(0.278, 0.02),
      new THREE.Vector2(0.260, 0.09),
      new THREE.Vector2(0.262, 0.58),
      new THREE.Vector2(0.242, 0.68),
      new THREE.Vector2(0.185, 0.77),
      new THREE.Vector2(0.146, 0.84),
      new THREE.Vector2(0.146, 0.96),
      new THREE.Vector2(0.172, 1.01),
      new THREE.Vector2(0.182, 1.025),
      new THREE.Vector2(0.168, 1.032),
      new THREE.Vector2(0.136, 0.965),
      new THREE.Vector2(0.134, 0.84)
    ];
    const body = new THREE.Mesh(HP.createSmoothLathe(pts, 44, 3), steelMat);
    grp.add(body);

    // Rolled reinforcement bumper bands
    for (const [ry, rr, tr] of [[0.022, 0.274, 0.017], [0.10, 0.266, 0.015], [0.58, 0.267, 0.016], [0.84, 0.151, 0.010], [1.022, 0.178, 0.013]]) {
      const band = makeTorus(rr, tr, 12, 42, chromeMat, 0, ry, 0);
      band.rotation.x = Math.PI * 0.5;
      grp.add(band);
    }

    // Twin arched curved side grip handles anchored on teardrop lugs
    for (const sx of [-1, 1]) {
      const hPts = [
        new THREE.Vector3(sx * 0.242, 0.65, -0.068),
        new THREE.Vector3(sx * 0.345, 0.72, -0.055),
        new THREE.Vector3(sx * 0.368, 0.75, 0),
        new THREE.Vector3(sx * 0.345, 0.72, 0.055),
        new THREE.Vector3(sx * 0.242, 0.65, 0.068)
      ];
      grp.add(makeTube(hPts, 24, 0.0155, 12, chromeMat));
      for (const sz of [-0.068, 0.068]) {
        grp.add(makeSphere(0.024, 12, 10, chromeMat, sx * 0.238, 0.652, sz));
      }
      // Latch toggle clip flanking neck
      const clip = makeBox(0.018, 0.095, 0.028, brassMat, sx * 0.156, 0.93, 0);
      grp.add(clip);
      grp.add(makeSphere(0.013, 10, 8, brassMat, sx * 0.168, 0.888, 0));
    }

    // Embossed brass dairy medallion plaque
    const badge = makeBox(0.20, 0.095, 0.012, plaqueMat, 0, 0.38, 0.262);
    grp.add(badge);

    if (withLid) {
      grp.add(buildChurnLid(chromeMat, brassMat, 0, 1.015, 0));
    } else {
      const milkTop = makeCyl(0.135, 0.135, 0.02, 24, new THREE.MeshPhysicalMaterial({ color: 0xfbf7ee, roughness: 0.18, clearcoat: 0.7 }), 0, 0.86, 0);
      grp.add(milkTop);
    }
    return grp;
  }

  function buildChurnLid(chromeMat, brassMat, x, y, z) {
    const lid = new THREE.Group();
    lid.position.set(x, y, z);
    const lPts = [
      new THREE.Vector2(0.145, -0.025),
      new THREE.Vector2(0.194, 0.008),
      new THREE.Vector2(0.196, 0.036),
      new THREE.Vector2(0.162, 0.088),
      new THREE.Vector2(0.095, 0.118),
      new THREE.Vector2(0.001, 0.126)
    ];
    lid.add(new THREE.Mesh(HP.createSmoothLathe(lPts, 38, 3), chromeMat));
    const strap = makeTube([
      new THREE.Vector3(-0.088, 0.112, 0),
      new THREE.Vector3(-0.068, 0.175, 0),
      new THREE.Vector3(0, 0.188, 0),
      new THREE.Vector3(0.068, 0.175, 0),
      new THREE.Vector3(0.088, 0.112, 0)
    ], 22, 0.014, 12, brassMat);
    lid.add(strap);
    return lid;
  }

  function buildMilkChurn() {
    const group = new THREE.Group();
    const stoneMat = new THREE.MeshStandardMaterial({ map: H.makeStoneTexture("#9e998e", { seed: 2171, rows: 6, cols: 6 }), roughness: 0.88 });
    const woodMat = makeWoodMaterial("#b98d58", "#745028", 2172, 0.74);
    const steelMat = new THREE.MeshStandardMaterial({ map: makeBrushedSteelTex("#cfd7df", 2173), roughness: 0.24, metalness: 0.90 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8ee, roughness: 0.16, metalness: 0.94 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd9ad42, roughness: 0.24, metalness: 0.90 });
    const plaqueMat = new THREE.MeshStandardMaterial({ map: makeSmallPlaqueTex("PURE DAIRY", "40 LITERS", "#d8ad46", "#2c1d06"), roughness: 0.34, metalness: 0.72 });

    group.add(makeCircularPad(1.16, 1.16, { mat: stoneMat, seed: 2174, segs: 52, bumpAmp: 0.004 }));

    // Low slatted oak duckboard plinth
    for (const sz of [-0.34, 0.34]) {
      group.add(makeBox(1.12, 0.036, 0.075, woodMat, 0, GROUND_Y + 0.018, sz));
    }
    for (let i = 0; i < 6; i++) {
      group.add(makeBox(0.155, 0.024, 0.84, woodMat, -0.45 + i * 0.18, GROUND_Y + 0.048, 0));
    }
    const deckY = GROUND_Y + 0.06;

    // Upright hero tall milk churn
    const c1 = buildSingleMilkChurn(steelMat, chromeMat, brassMat, plaqueMat, true);
    c1.position.set(-0.27, deckY, -0.06);
    c1.rotation.y = 0.24;
    c1.scale.setScalar(1.06);
    group.add(c1);

    // Second churn tilted slightly against a low oak chock wedge with mushroom lid resting beside it
    group.add(makeBox(0.14, 0.08, 0.26, woodMat, 0.12, deckY + 0.04, 0.06));
    const c2 = buildSingleMilkChurn(steelMat, chromeMat, brassMat, plaqueMat, false);
    c2.position.set(0.32, deckY + 0.045, 0.08);
    c2.rotation.set(0.14, -0.36, -0.26);
    c2.scale.setScalar(0.92);
    group.add(c2);

    const looseLid = buildChurnLid(chromeMat, brassMat, 0.56, GROUND_Y + 0.14, 0.52);
    looseLid.rotation.set(1.18, -0.48, 0.25);
    group.add(looseLid);

    // Small wooden dairy dipper ladle resting in foreground
    const ladle = new THREE.Group();
    ladle.position.set(-0.18, deckY + 0.075, 0.44);
    ladle.rotation.set(0.08, 0.58, 0.22);
    const lWood = makeWoodMaterial("#dcb67c", "#956b38", 2175, 0.52);
    lWood.side = THREE.DoubleSide;
    const cupPts = [
      new THREE.Vector2(0.002, 0),
      new THREE.Vector2(0.064, 0.004),
      new THREE.Vector2(0.082, 0.065),
      new THREE.Vector2(0.088, 0.115),
      new THREE.Vector2(0.076, 0.115),
      new THREE.Vector2(0.070, 0.065),
      new THREE.Vector2(0.056, 0.015),
      new THREE.Vector2(0.002, 0.014)
    ];
    ladle.add(new THREE.Mesh(new THREE.LatheGeometry(cupPts, 28), lWood));
    ladle.add(makeTube([
      new THREE.Vector3(0.078, 0.095, 0),
      new THREE.Vector3(0.24, 0.115, 0),
      new THREE.Vector3(0.42, 0.125, 0),
      new THREE.Vector3(0.48, 0.095, 0)
    ], 22, 0.0135, 12, lWood));
    group.add(ladle);

    addScatteredPebbles(group, 14, 0.72, 0.98, 2176, GROUND_Y);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 17. EGG BASKET — Wire-and-wicker woven basket, straw nest & 22 farm eggs
  // =========================================================================
  function buildEggBasket() {
    const group = new THREE.Group();
    const plankMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#b48958", { horizontal: true, boards: 7, seed: 2181 }), roughness: 0.84 });
    const wickerMat = new THREE.MeshStandardMaterial({ map: makeWickerTex("#c48e4c", "#744c20", 2182), roughness: 0.84 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x99652d, roughness: 0.78 });
    const wireMat = new THREE.MeshStandardMaterial({ color: 0x52565b, roughness: 0.34, metalness: 0.86 });
    const gripMat = makeWoodMaterial("#d7ae74", "#8b5f32", 2183, 0.50);
    const strawMat = new THREE.MeshStandardMaterial({ map: makeHayTex(2184), roughness: 0.90 });

    group.add(makeCircularPad(1.10, 1.10, { mat: plankMat, seed: 2185, segs: 52, bumpAmp: 0.002 }));

    const bsk = new THREE.Group();
    bsk.position.set(0, GROUND_Y, 0);
    group.add(bsk);

    const rBot = 0.33, rTop = 0.52, h = 0.42;
    // Wicker woven flat bottom disc + 3 lower wicker belly courses
    bsk.add(makeCyl(rBot, rBot * 0.94, 0.032, 32, rimMat, 0, 0.016, 0));
    for (let c = 0; c < 4; c++) {
      const t = (c + 0.5) / 10;
      const r = THREE.MathUtils.lerp(rBot, rTop, Math.pow(t, 0.72));
      const ring = new THREE.Mesh(raw(() => new THREE.TorusGeometry(r, 0.022, 8, 36)), wickerMat);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.y = 0.024 + t * h;
      bsk.add(ring);
    }

    // Upper braided wicker + dark iron rim hoops
    const topWicker = makeTorus(rTop, 0.026, 12, 42, rimMat, 0, h, 0);
    topWicker.rotation.x = Math.PI * 0.5;
    bsk.add(topWicker);
    for (const frac of [0.58, 0.80]) {
      const r = THREE.MathUtils.lerp(rBot, rTop, Math.pow(frac, 0.72));
      const hoop = new THREE.Mesh(raw(() => new THREE.TorusGeometry(r, 0.0085, 7, 38)), wireMat);
      hoop.rotation.x = Math.PI * 0.5;
      hoop.position.y = frac * h;
      bsk.add(hoop);
    }

    // Airy curved crisscrossed diamond wire-mesh ribs encircling bowl
    const strandCount = 16;
    for (const dir of [-1, 1]) {
      const pts = [];
      for (let s = 0; s <= 10; s++) {
        const u = s / 10;
        const frac = 0.22 + u * 0.78;
        const r = THREE.MathUtils.lerp(rBot, rTop, Math.pow(frac, 0.72)) + 0.004;
        const a = dir * u * 0.78;
        pts.push(new THREE.Vector3(Math.cos(a) * r, frac * h, Math.sin(a) * r));
      }
      const wGeo = raw(() => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.0068, 6, false));
      const items = [];
      for (let i = 0; i < strandCount; i++) {
        items.push({ ry: (i / strandCount) * Math.PI * 2 });
      }
      addInstanced(bsk, wGeo, wireMat, items);
    }

    // Cozy curled golden straw nest bed & ring of 3D straw wisps
    const nestBase = makeSoilMound(0.45, 0.14, 0.45, 71.1, strawMat);
    nestBase.position.y = 0.16;
    bsk.add(nestBase);
    const nestRing = makeTorus(0.39, 0.065, 10, 32, strawMat, 0, 0.32, 0);
    nestRing.rotation.x = Math.PI * 0.5;
    bsk.add(nestRing);
    addStrawWisps(bsk, 0, 0, 0.29, 115, 0.43, 0.43, 0.29, 2186, 0.13);

    // 22 plump smooth asymmetrical egg-shaped ovoids in mottled brown, cream ivory, speckled tan & robin's-egg blue
    const eggGeo = makeEggGeo();
    const eggMats = [
      new THREE.MeshPhysicalMaterial({ map: makeEggTex("#b77a4d", "#6e401e", 2190), roughness: 0.38, clearcoat: 0.25 }), // warm brown
      new THREE.MeshPhysicalMaterial({ map: makeEggTex("#f6eedc", "#cbbba0", 2191), roughness: 0.36, clearcoat: 0.28 }), // cream ivory
      new THREE.MeshPhysicalMaterial({ map: makeEggTex("#d4b48a", "#7f5b34", 2192), roughness: 0.40, clearcoat: 0.22 }), // speckled tan
      new THREE.MeshPhysicalMaterial({ map: makeEggTex("#a9d4d2", "#689896", 2193), roughness: 0.36, clearcoat: 0.28 }), // robin's-egg blue
      new THREE.MeshPhysicalMaterial({ map: makeEggTex("#9c5d36", "#582f16", 2194), roughness: 0.40, clearcoat: 0.22 })  // rich russet brown
    ];
    const rng = H.mulberry32(2187);
    const coords = [];
    // Bottom ring: 11 eggs
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + 0.1;
      coords.push([Math.cos(a) * 0.285, 0.345 + (rng() - 0.5) * 0.018, Math.sin(a) * 0.285]);
    }
    // Middle ring: 7 eggs
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.45;
      coords.push([Math.cos(a) * 0.175, 0.425 + (rng() - 0.5) * 0.018, Math.sin(a) * 0.175]);
    }
    // Top crown: 3 tight + 1 peak = 4 (total = 11 + 7 + 4 = 22 exact eggs!)
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.2;
      coords.push([Math.cos(a) * 0.088, 0.495, Math.sin(a) * 0.088]);
    }
    coords.push([0, 0.545, 0]);

    const buckets = eggMats.map(() => []);
    for (let i = 0; i < coords.length; i++) {
      const [ex, ey, ez] = coords[i];
      buckets[i % eggMats.length].push({
        x: ex,
        y: ey,
        z: ez,
        rx: (rng() - 0.5) * 1.15,
        ry: rng() * Math.PI * 2,
        rz: (rng() - 0.5) * 1.15,
        s: 0.086 + rng() * 0.008
      });
    }
    for (let m = 0; m < eggMats.length; m++) {
      addInstanced(bsk, eggGeo, eggMats[m], buckets[m]);
    }

    // Arched twisted dual-wire handle wrapped in contoured turned wooden grip
    const hCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-rTop - 0.005, h, 0),
      new THREE.Vector3(-rTop * 0.92, h + 0.38, 0),
      new THREE.Vector3(-rTop * 0.44, h + 0.60, 0),
      new THREE.Vector3(0, h + 0.64, 0),
      new THREE.Vector3(rTop * 0.44, h + 0.60, 0),
      new THREE.Vector3(rTop * 0.92, h + 0.38, 0),
      new THREE.Vector3(rTop + 0.005, h, 0)
    ]);
    for (const ph of [0, Math.PI]) {
      const pts = [];
      for (let i = 0; i <= 36; i++) {
        const t = i / 36;
        const p = hCurve.getPointAt(t);
        const a = t * Math.PI * 16 + ph;
        p.z += Math.sin(a) * 0.008;
        p.y += Math.cos(a) * 0.006;
        pts.push(p);
      }
      bsk.add(makeTube(pts, 36, 0.0085, 7, wireMat));
    }
    for (const sx of [-1, 1]) {
      const eye = makeTorus(0.026, 0.007, 8, 16, wireMat, sx * (rTop + 0.01), h + 0.012, 0);
      bsk.add(eye);
    }
    const grip = new THREE.Mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0.018, -0.155),
      new THREE.Vector2(0.029, -0.09),
      new THREE.Vector2(0.034, 0),
      new THREE.Vector2(0.029, 0.09),
      new THREE.Vector2(0.018, 0.155)
    ], 26), gripMat);
    grip.rotation.z = Math.PI * 0.5;
    grip.position.set(0, h + 0.64, 0);
    bsk.add(grip);

    addStrawWisps(group, 0.16, 0.56, GROUND_Y + 0.008, 22, 0.42, 0.18, 0.28, 2188, 0.018);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 18. HARVEST BINS — Pair of orchard bulk pallet bins w/ apples & lemons
  // =========================================================================
  function buildBulkHarvestBin(w, h, d, plankMat, slateMat, boltMat, badgeMat) {
    const grp = new THREE.Group();
    const skidH = 0.13;
    // 3 heavy forklift skid runners
    for (const sz of [-1, 0, 1]) {
      grp.add(makeBox(w, skidH, 0.095, plankMat, 0, skidH * 0.5, sz * (d * 0.5 - 0.055)));
    }
    // Lower deck floor plate
    grp.add(makeBox(w - 0.02, 0.032, d - 0.02, plankMat, 0, skidH + 0.016, 0));

    // 5 spaced slatted horizontal aeration boards on all 4 sides
    const bodyH = h - skidH - 0.03;
    const slats = 5;
    const gap = 0.018;
    const sH = (bodyH - gap * slats) / slats;
    const fbGeo = sharedGeo(raw(() => HP.createBeveledBox(w - 0.02, sH, 0.026, 0.004, 1)));
    const lrGeo = sharedGeo(raw(() => HP.createBeveledBox(0.026, sH, d - 0.04, 0.004, 1)));
    for (let i = 0; i < slats; i++) {
      const y = skidH + 0.035 + gap * 0.5 + sH * 0.5 + i * (sH + gap);
      for (const sz of [-1, 1]) {
        const m = new THREE.Mesh(fbGeo, plankMat);
        m.position.set(0, y, sz * (d * 0.5 - 0.018));
        grp.add(m);
      }
      for (const sx of [-1, 1]) {
        const m = new THREE.Mesh(lrGeo, plankMat);
        m.position.set(sx * (w * 0.5 - 0.018), y, 0);
        grp.add(m);
      }
    }
    // Vertical mid-stiffeners
    for (const sz of [-1, 1]) {
      grp.add(makeBox(0.055, bodyH, 0.018, plankMat, 0, skidH + 0.03 + bodyH * 0.5, sz * (d * 0.5 + 0.002)));
    }

    // Beveled slate-steel corner angle brackets + interlocking stacking lugs + hex bolts
    const brLen = 0.095;
    const bolts = [];
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cx = sx * (w * 0.5 - 0.002);
        const cz = sz * (d * 0.5 - 0.002);
        grp.add(makeBox(brLen, h - 0.01, 0.018, slateMat, cx - sx * brLen * 0.45, h * 0.5, cz + sz * 0.006));
        grp.add(makeBox(0.018, h - 0.01, brLen, slateMat, cx + sx * 0.006, h * 0.5, cz - sz * brLen * 0.45));
        // Interlocking corner stacking lug on top
        grp.add(makeBox(0.088, 0.042, 0.088, slateMat, sx * (w * 0.5 - 0.036), h + 0.02, sz * (d * 0.5 - 0.036)));
        for (let i = 0; i < slats; i++) {
          const y = skidH + 0.035 + gap * 0.5 + sH * 0.5 + i * (sH + gap);
          bolts.push({ x: cx - sx * 0.048, y, z: cz + sz * 0.018, rx: Math.PI * 0.5 });
          bolts.push({ x: cx + sx * 0.018, y, z: cz - sz * 0.048, rz: Math.PI * 0.5 });
        }
      }
    }
    addInstanced(grp, raw(() => new THREE.CylinderGeometry(0.009, 0.009, 0.012, 6)), boltMat, bolts);

    // Subtle front stencil nameplate
    grp.add(makeBox(0.38, 0.14, 0.008, badgeMat, 0, skidH + 0.42, d * 0.5 + 0.014));
    return grp;
  }

  function buildHarvestBins() {
    const group = new THREE.Group();
    const gravMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#80786a", { seed: 2201 }), roughness: 0.94 });
    const pineA = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#c79b64", { horizontal: true, boards: 5, seed: 2202 }), roughness: 0.82 });
    const pineB = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#b98e58", { horizontal: true, boards: 5, seed: 2203 }), roughness: 0.84 });
    const slateMat = new THREE.MeshStandardMaterial({ color: 0x3b444d, roughness: 0.42, metalness: 0.78 });
    const boltMat = new THREE.MeshStandardMaterial({ color: 0xcad2da, roughness: 0.28, metalness: 0.90 });
    const badgeA = new THREE.MeshStandardMaterial({ map: makeSmallPlaqueTex("ORCHARD", "APPLES · #04", "#c59860", "#2f1e0e"), roughness: 0.84 });
    const badgeB = new THREE.MeshStandardMaterial({ map: makeSmallPlaqueTex("CITRUS CO.", "LEMONS · #09", "#b78b54", "#2f1e0e"), roughness: 0.84 });

    group.add(makeCircularPad(1.58, 1.24, { mat: gravMat, seed: 2204, roundness: 0.85, segs: 52 }));
    addScatteredPebbles(group, 24, 0.88, 1.28, 2205, GROUND_Y);

    const bw = 1.02, bh = 0.84, bd = 0.90;
    const rng = H.mulberry32(2206);
    const leafGeo = raw(() => HP.createSculptedPetalGeo(0.08, 0.044, 0.009, 0.012, 5, 3));
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3c822b, roughness: 0.55, side: THREE.DoubleSide });

    // Bin 1: mound-high crimson apples
    const b1 = buildBulkHarvestBin(bw, bh, bd, pineA, slateMat, boltMat, badgeA);
    b1.position.set(-0.59, GROUND_Y, 0.05);
    b1.rotation.y = 0.20;
    const aBase = makeSoilMound(0.47, 0.22, 0.41, 80.1, new THREE.MeshStandardMaterial({ color: 0x8c1814, roughness: 0.7 }));
    aBase.position.y = bh - 0.12;
    b1.add(aBase);
    const apples = [], aLeaves = [];
    const aCols = [0xd0201a, 0xbc1815, 0xdf3624, 0xc7291e, 0xe44a2a];
    for (let ix = -4; ix <= 4; ix++) {
      for (let iz = -3; iz <= 3; iz++) {
        const fx = ix / 4;
        const fz = iz / 3;
        if (fx * fx + fz * fz > 1.28) continue;
        const dome = Math.max(0, 1 - (fx * fx * 0.65 + fz * fz * 0.65)) * 0.21;
        const x = fx * 0.42 + (rng() - 0.5) * 0.025;
        const z = fz * 0.36 + (rng() - 0.5) * 0.025;
        const s = 0.068 + rng() * 0.01;
        apples.push({ x, y: bh - 0.06 + dome, z, rx: (rng() - 0.5) * 0.6, ry: rng() * Math.PI * 2, rz: (rng() - 0.5) * 0.6, s, color: aCols[Math.floor(rng() * aCols.length)] });
        if (rng() < 0.20) {
          aLeaves.push({ x: x + 0.02, y: bh + dome + 0.015, z, rx: 1.2, ry: rng() * Math.PI * 2, rz: 0.25 });
        }
      }
    }
    const appleGeo = makeAppleGeo();
    const appleMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.24, clearcoat: 0.68 });
    addInstanced(b1, appleGeo, appleMat, apples);
    addInstanced(b1, leafGeo, leafMat, aLeaves);
    group.add(b1);

    // Bin 2: mound-high bright golden lemons
    const b2 = buildBulkHarvestBin(bw, bh, bd, pineB, slateMat, boltMat, badgeB);
    b2.position.set(0.60, GROUND_Y, -0.05);
    b2.rotation.y = -0.24;
    const lBase = makeSoilMound(0.47, 0.21, 0.41, 82.4, new THREE.MeshStandardMaterial({ color: 0xc29c14, roughness: 0.7 }));
    lBase.position.y = bh - 0.12;
    b2.add(lBase);
    const lemons = [], lLeaves = [];
    const lCols = [0xf7d722, 0xefc918, 0xfae142, 0xe8bf12];
    for (let ix = -4; ix <= 4; ix++) {
      for (let iz = -3; iz <= 3; iz++) {
        const fx = ix / 4;
        const fz = iz / 3;
        if (fx * fx + fz * fz > 1.28) continue;
        const dome = Math.max(0, 1 - (fx * fx * 0.65 + fz * fz * 0.65)) * 0.20;
        const x = fx * 0.42 + (rng() - 0.5) * 0.025;
        const z = fz * 0.36 + (rng() - 0.5) * 0.025;
        const s = 0.064 + rng() * 0.009;
        lemons.push({ x, y: bh - 0.06 + dome, z, rx: 0.9 + (rng() - 0.5) * 0.8, ry: rng() * Math.PI * 2, rz: 0.8 + (rng() - 0.5) * 0.8, s, color: lCols[Math.floor(rng() * lCols.length)] });
        if (rng() < 0.20) {
          lLeaves.push({ x: x - 0.02, y: bh + dome + 0.015, z, rx: 1.25, ry: rng() * Math.PI * 2, rz: -0.25 });
        }
      }
    }
    const lemonGeo = makeLemonGeo();
    const lemonMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.34, clearcoat: 0.52 });
    addInstanced(b2, lemonGeo, lemonMat, lemons);
    addInstanced(b2, leafGeo, leafMat, lLeaves);
    group.add(b2);

    // Loose accents on gravel
    addInstanced(group, appleGeo, appleMat, [
      { x: -0.32, y: GROUND_Y + 0.056, z: 0.66, s: 0.064, color: 0xd0221a },
      { x: -0.18, y: GROUND_Y + 0.052, z: 0.72, rz: 0.4, s: 0.058, color: 0xb81a16 }
    ]);
    addInstanced(group, lemonGeo, lemonMat, [
      { x: 0.26, y: GROUND_Y + 0.048, z: 0.62, rx: 1.4, ry: 0.5, s: 0.062, color: 0xf6d520 }
    ]);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts: [] };
  }

  // =========================================================================
  // 19. FISHING NET — Weathered cedar A-frame drying rack & billowing mesh net
  // =========================================================================
  function buildFishingNet() {
    const group = new THREE.Group();
    const idleParts = [];
    const sandMat = new THREE.MeshStandardMaterial({ map: H.makeSoilTexture("#d0bc92", { seed: 2211 }), roughness: 0.94 });
    const cedarMat = makeWoodMaterial("#8d8070", "#554b3f", 2212, 0.90);
    const ropeMat = new THREE.MeshStandardMaterial({ map: makeRopeTex("#c5a878", "#755d38", 2213), roughness: 0.90 });
    const netMat = new THREE.MeshStandardMaterial({ color: 0xbba27a, roughness: 0.88 });
    const corkMat = new THREE.MeshStandardMaterial({ color: 0xd8b17c, roughness: 0.88 });
    const leadMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.52, metalness: 0.78 });

    group.add(makeCircularPad(1.52, 1.12, { mat: sandMat, seed: 2214, roundness: 0.86, segs: 52 }));
    addScatteredPebbles(group, 30, 0.35, 1.18, 2215, GROUND_Y);

    // Twin weathered cedar A-frame leg trestles
    const poleY = GROUND_Y + 1.48;
    for (const sx of [-0.90, 0.90]) {
      for (const sz of [-1, 1]) {
        const leg = makeCyl(0.036, 0.048, 1.66, 16, cedarMat, sx, GROUND_Y + 0.77, sz * 0.28);
        leg.rotation.x = -sz * 0.36;
        group.add(leg);
      }
      // Horizontal cross-brace stretcher & lashed hemp binding at apex
      const bar = makeCyl(0.028, 0.030, 0.78, 12, cedarMat, sx, GROUND_Y + 0.56, 0);
      bar.rotation.x = Math.PI * 0.5;
      group.add(bar);
      for (let t = 0; t < 4; t++) {
        const lash = makeTorus(0.066, 0.011, 8, 18, ropeMat, sx, poleY - 0.07 + t * 0.018, 0);
        lash.rotation.y = Math.PI * 0.25 + (t % 2) * Math.PI * 0.5;
        group.add(lash);
      }
    }

    // Horizontal round weathered cedar drying ridgepole
    const ridgePts = [
      new THREE.Vector3(-1.26, poleY + 0.02, 0),
      new THREE.Vector3(-0.55, poleY - 0.01, 0.02),
      new THREE.Vector3(0.35, poleY + 0.015, -0.015),
      new THREE.Vector3(1.26, poleY - 0.01, 0.01)
    ];
    group.add(makeTube(ridgePts, 28, 0.040, 14, cedarMat));

    // Billowing double-layered crisscrossed diamond-mesh hemp fishing net pivot
    const netPivot = new THREE.Group();
    netPivot.position.set(0, poleY + 0.02, 0);
    group.add(netPivot);

    function netSurfacePt(u, v, sideSign) {
      // u in [0,1] along pole X, v in [0,1] draping downward
      const x = THREE.MathUtils.lerp(-0.92, 0.84, u) + Math.sin(v * Math.PI) * (u - 0.5) * -0.18;
      // Asymmetric draped bottom hem — lifted slightly on left swag, pooled lower toward right
      const drapeLen = 1.18 + Math.sin(u * Math.PI * 2.2 - 0.5) * 0.16 + u * 0.22;
      const y = -Math.pow(v, 0.94) * drapeLen;
      const sagOut = 0.045 + Math.pow(v, 0.85) * 0.34 + Math.sin(v * Math.PI) * 0.14 * (0.75 + 0.35 * Math.cos(u * Math.PI * 3));
      const z = sideSign * sagOut + Math.sin(u * Math.PI * 2.5 + v * 2.0) * 0.04;
      return new THREE.Vector3(x, y, z);
    }

    const segGeo = raw(() => new THREE.CylinderGeometry(1, 1, 1, 5, 1, true));
    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3();
    const mid = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const cordItems = [];

    function pushStrand(a, b, r) {
      dir.subVectors(b, a);
      const l = dir.length();
      if (l < 1e-4) return;
      mid.addVectors(a, b).multiplyScalar(0.5);
      q.setFromUnitVectors(up, dir.divideScalar(l));
      cordItems.push({ x: mid.x, y: mid.y, z: mid.z, q: q.clone(), sx: r, sy: l * 1.03, sz: r });
    }

    const nu = 22;
    const nv = 12;
    for (const side of [1, -1]) {
      const grid = [];
      for (let j = 0; j <= nv; j++) {
        const row = [];
        for (let i = 0; i <= nu; i++) {
          row.push(netSurfacePt(i / nu, j / nv, side));
        }
        grid.push(row);
      }
      // Crisscrossed diagonal diamond-mesh strands
      for (let j = 0; j < nv; j++) {
        for (let i = 0; i < nu; i++) {
          if ((i + j) % 2 === 0) {
            pushStrand(grid[j][i], grid[j + 1][i + 1], 0.0055);
          } else {
            pushStrand(grid[j][i + 1], grid[j + 1][i], 0.0055);
          }
        }
      }
      // Subtle top & bottom border ropes
      for (let i = 0; i < nu; i++) {
        pushStrand(grid[0][i], grid[0][i + 1], 0.0095);
        pushStrand(grid[nv][i], grid[nv][i + 1], 0.0105);
      }
    }
    // Bridge strands hugging top of ridgepole
    for (let i = 0; i <= nu; i += 2) {
      pushStrand(netSurfacePt(i / nu, 0, -1), netSurfacePt(i / nu, 0, 1), 0.007);
    }
    addInstanced(netPivot, segGeo, netMat, cordItems);

    // Top headline rope festooned across front crest strung with warm beige tapered cylindrical cork floats
    const floatCurvePts = [];
    for (let i = 0; i <= 14; i++) {
      const u = i / 14;
      const p = netSurfacePt(u, 0.08 + Math.abs(Math.sin(u * Math.PI * 2)) * 0.14, 1);
      p.z += 0.025;
      floatCurvePts.push(p);
    }
    const floatCurve = new THREE.CatmullRomCurve3(floatCurvePts);
    netPivot.add(makeTube(floatCurve, 38, 0.011, 8, ropeMat));

    const corkGeo = raw(() => {
      const pts = [
        new THREE.Vector2(0.014, -0.044),
        new THREE.Vector2(0.028, -0.036),
        new THREE.Vector2(0.034, 0),
        new THREE.Vector2(0.028, 0.036),
        new THREE.Vector2(0.014, 0.044)
      ];
      return new THREE.LatheGeometry(pts, 14);
    });
    const corkItems = [];
    for (let i = 1; i <= 11; i++) {
      const t = i / 12;
      const pt = floatCurve.getPointAt(t);
      const tan = floatCurve.getTangentAt(t);
      q.setFromUnitVectors(up, tan);
      corkItems.push({ x: pt.x, y: pt.y, z: pt.z, q: q.clone() });
    }
    addInstanced(netPivot, corkGeo, corkMat, corkItems);

    // Bottom leadline weighted with rounded dark lead sinker beads
    const sinkGeo = raw(() => new THREE.SphereGeometry(0.019, 10, 8));
    const sinkItems = [];
    for (const side of [1, -1]) {
      for (let i = 0; i <= 14; i++) {
        const pt = netSurfacePt(i / 14, 1.0, side);
        sinkItems.push({ x: pt.x, y: Math.max(-poleY + GROUND_Y + 0.02, pt.y), z: pt.z, sx: 1.25, sy: 0.9, sz: 0.9 });
      }
    }
    addInstanced(netPivot, sinkGeo, leadMat, sinkItems);
    idleParts.push({ mesh: netPivot, axis: "x", base: 0, freq: 1.15, amp: 0.038, phase: 0.3 });

    // Coiled mooring rope beside right A-frame post
    const coilPts = [];
    const cSteps = 120;
    for (let i = 0; i <= cSteps; i++) {
      const t = i / cSteps;
      const layer = Math.floor(t * 2.999);
      const lt = (t * 3) % 1;
      const a = lt * Math.PI * 2 * 2.2;
      const rad = 0.11 + lt * 0.14;
      coilPts.push(new THREE.Vector3(0.96 + Math.cos(a) * rad, GROUND_Y + 0.026 + layer * 0.042, 0.44 + Math.sin(a) * rad));
    }
    group.add(makeTube(coilPts, 86, 0.024, 9, ropeMat));

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // 20. ROPE & HOOKS — Dock pegboard, barrel stump, coiled hemp hawsers & hooks
  // =========================================================================
  function buildSHook(scale, mat) {
    const pts = [
      new THREE.Vector3(-0.045, 0.085, 0),
      new THREE.Vector3(-0.025, 0.125, 0),
      new THREE.Vector3(0.028, 0.118, 0),
      new THREE.Vector3(0.032, 0.068, 0),
      new THREE.Vector3(0, 0.0, 0),
      new THREE.Vector3(-0.036, -0.072, 0),
      new THREE.Vector3(-0.026, -0.132, 0),
      new THREE.Vector3(0.032, -0.136, 0),
      new THREE.Vector3(0.052, -0.092, 0)
    ];
    const grp = new THREE.Group();
    grp.add(makeTube(pts, 30, 0.0135, 12, mat));
    grp.add(makeSphere(0.018, 12, 10, mat, -0.045, 0.085, 0));
    grp.add(makeSphere(0.019, 12, 10, mat, 0.052, -0.092, 0));
    grp.scale.setScalar(scale);
    return grp;
  }

  function buildRopeAndHooks() {
    const group = new THREE.Group();
    const idleParts = [];
    const deckMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#8f7556", { horizontal: true, boards: 8, seed: 2221 }), roughness: 0.88 });
    const boardMat = new THREE.MeshStandardMaterial({ map: H.makePlankTexture("#9e764d", { horizontal: false, boards: 7, seed: 2222 }), roughness: 0.85 });
    const timberMat = makeWoodMaterial("#6f4f32", "#442f1b", 2223, 0.86);
    const barrelTop = new THREE.MeshStandardMaterial({ map: makeWoodEndGrainTex("#b99162", "#6e4c28", 2224), roughness: 0.84 });
    const ropeMat = new THREE.MeshStandardMaterial({ map: makeRopeTex("#cca971", "#78582c", 2225), roughness: 0.86 });
    const ropeMat2 = new THREE.MeshStandardMaterial({ map: makeRopeTex("#bfa06b", "#6c5028", 2226), roughness: 0.88 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x262a2f, roughness: 0.30, metalness: 0.88 });
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0xc9963a, roughness: 0.28, metalness: 0.88 });

    group.add(makeCircularPad(1.26, 1.26, { mat: deckMat, seed: 2227, segs: 52, bumpAmp: 0.002 }));

    // Rugged workshop-dock timber coil pegboard standing upright behind center
    const rackZ = -0.34;
    for (const sx of [-0.74, 0.74]) {
      group.add(makeBox(0.095, 1.48, 0.095, timberMat, sx, GROUND_Y + 0.74, rackZ));
      group.add(makeBox(0.12, 0.075, 0.62, timberMat, sx, GROUND_Y + 0.038, rackZ + 0.06));
      for (const sz of [-1, 1]) {
        const brace = makeBox(0.065, 0.38, 0.065, timberMat, sx, GROUND_Y + 0.19, rackZ + sz * 0.16);
        brace.rotation.x = sz * 0.68;
        group.add(brace);
      }
    }
    group.add(makeBox(1.46, 1.06, 0.055, boardMat, 0, GROUND_Y + 0.90, rackZ));
    group.add(makeBox(1.66, 0.085, 0.16, timberMat, 0, GROUND_Y + 1.46, rackZ + 0.02));
    group.add(makeBox(1.52, 0.065, 0.10, timberMat, 0, GROUND_Y + 0.38, rackZ + 0.01));

    // Iron corner gusset plates
    for (const sx of [-0.66, 0.66]) {
      for (const sy of [0.44, 1.36]) {
        group.add(makeBox(0.11, 0.06, 0.015, ironMat, sx, GROUND_Y + sy, rackZ + 0.032));
      }
    }
    // Hardwood wall pegs
    for (const [px, py] of [[-0.46, 1.12], [-0.28, 1.12], [0.02, 1.18], [0.46, 1.16]]) {
      const peg = makeCyl(0.022, 0.028, 0.22, 14, timberMat, px, GROUND_Y + py, rackZ + 0.12);
      peg.rotation.x = Math.PI * 0.5 - 0.14;
      group.add(peg);
    }

    // Upper forged iron hook rail bar holding 3 heavy curved matte-black iron S-hooks
    const rail = makeCyl(0.015, 0.015, 0.66, 14, ironMat, 0.12, GROUND_Y + 1.24, rackZ + 0.14);
    rail.rotation.z = Math.PI * 0.5;
    group.add(rail);
    for (const sx of [-0.19, 0.43]) {
      const br = makeBox(0.03, 0.04, 0.15, ironMat, sx, GROUND_Y + 1.24, rackZ + 0.075);
      group.add(br);
    }
    const hookSpecs = [
      [-0.08, 1.16, 1.12, 0.0],
      [ 0.10, 1.14, 0.98, 1.2],
      [ 0.26, 1.12, 0.84, 2.4]
    ];
    for (const [hx, hy, sc, ph] of hookSpecs) {
      const piv = new THREE.Group();
      piv.position.set(hx, GROUND_Y + 1.24, rackZ + 0.14);
      const hk = buildSHook(sc, ironMat);
      hk.position.set(0, -0.11 * sc, 0);
      hk.rotation.y = 0.22;
      piv.add(hk);
      group.add(piv);
      idleParts.push({ mesh: piv, axis: "z", base: 0, freq: 1.4, amp: 0.045, phase: ph });
    }

    // Twin-prong grappling / pulley tackle hook block on right peg
    const pulPiv = new THREE.Group();
    pulPiv.position.set(0.46, GROUND_Y + 1.16, rackZ + 0.17);
    const shackle = makeTorus(0.036, 0.010, 10, 20, ironMat, 0, -0.02, 0);
    pulPiv.add(shackle);
    // Twin cheek housing plates
    for (const sz of [-0.034, 0.034]) {
      const cheek = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.11, 8, 16), ironMat);
      cheek.scale.set(1, 1, 0.24);
      cheek.position.set(0, -0.15, sz);
      pulPiv.add(cheek);
    }
    // Grooved gleaming bronze pulley sheave wheel & axle bolt
    const sheave = makeCyl(0.070, 0.070, 0.044, 26, bronzeMat, 0, -0.15, 0);
    sheave.rotation.x = Math.PI * 0.5;
    pulPiv.add(sheave);
    const axle = makeCyl(0.018, 0.018, 0.105, 12, ironMat, 0, -0.15, 0);
    axle.rotation.x = Math.PI * 0.5;
    pulPiv.add(axle);
    // Heavy twin-prong grappling/sister hook underneath block
    pulPiv.add(makeCyl(0.016, 0.018, 0.10, 12, ironMat, 0, -0.29, 0));
    for (const sx of [-1, 1]) {
      const pPts = [
        new THREE.Vector3(0, -0.33, 0),
        new THREE.Vector3(sx * 0.038, -0.41, 0),
        new THREE.Vector3(sx * 0.108, -0.405, 0),
        new THREE.Vector3(sx * 0.125, -0.33, 0),
        new THREE.Vector3(sx * 0.095, -0.295, 0)
      ];
      pulPiv.add(makeTube(pPts, 24, 0.016, 12, ironMat));
      pulPiv.add(makeSphere(0.018, 10, 8, ironMat, sx * 0.095, -0.295, 0));
    }
    group.add(pulPiv);
    idleParts.push({ mesh: pulPiv, axis: "z", base: 0, freq: 1.05, amp: 0.035, phase: 0.8 });

    // Hanging coiled thick hemp hawser #1 slung vertically across twin left pegs
    const hangPts = [];
    const hTurns = 5;
    const hSteps = 130;
    for (let i = 0; i <= hSteps; i++) {
      const t = i / hSteps;
      const ang = t * Math.PI * 2 * hTurns;
      const rx = 0.19 + Math.sin(t * Math.PI) * 0.025;
      const ry = 0.34;
      const zOff = (t - 0.5) * 0.155;
      hangPts.push(new THREE.Vector3(-0.37 + Math.cos(ang) * rx, GROUND_Y + 0.82 + Math.sin(ang) * ry, rackZ + 0.145 + zOff));
    }
    group.add(makeTube(hangPts, 108, 0.024, 9, ropeMat2));

    // Low weathered iron-hooped barrel stump in front-left foreground
    const stumpH = 0.50;
    const bPts = [
      new THREE.Vector2(0.32, 0),
      new THREE.Vector2(0.365, stumpH * 0.5),
      new THREE.Vector2(0.33, stumpH)
    ];
    const barrelBody = new THREE.Mesh(HP.createSmoothLathe(bPts, 32, 2), boardMat);
    barrelBody.position.set(-0.24, GROUND_Y, 0.42);
    group.add(barrelBody);
    group.add(makeCyl(0.325, 0.325, 0.028, 30, barrelTop, -0.24, GROUND_Y + stumpH - 0.008, 0.42));
    for (const [hy, hr] of [[0.09, 0.342], [0.26, 0.367], [0.42, 0.346]]) {
      const hoop = makeTorus(hr, 0.013, 8, 36, ironMat, -0.24, GROUND_Y + hy, 0.42);
      hoop.rotation.x = Math.PI * 0.5;
      group.add(hoop);
    }

    // Dense multi-turn spiraling helical coiled thick hemp hawser #2 stacked atop barrel stump
    const deckCoilPts = [];
    const dSteps = 150;
    const layers = 4;
    for (let i = 0; i <= dSteps; i++) {
      const t = i / dSteps;
      const layerF = t * layers;
      const layer = Math.min(layers - 1, Math.floor(layerF));
      const lt = layerF - layer;
      const dirSign = layer % 2 === 0 ? 1 : -1;
      const rad = dirSign > 0 ? THREE.MathUtils.lerp(0.11, 0.27, lt) : THREE.MathUtils.lerp(0.27, 0.11, lt);
      const ang = t * Math.PI * 2 * 10.5;
      deckCoilPts.push(new THREE.Vector3(-0.24 + Math.cos(ang) * rad, GROUND_Y + stumpH + 0.025 + layer * 0.044, 0.42 + Math.sin(ang) * rad));
    }
    group.add(makeTube(deckCoilPts, 128, 0.026, 10, ropeMat));

    // Looping braided lariat drape cascading from center peg down across floor & stump
    const lariatPts = [
      new THREE.Vector3(0.02, GROUND_Y + 1.18, rackZ + 0.20),
      new THREE.Vector3(0.18, GROUND_Y + 0.86, rackZ + 0.32),
      new THREE.Vector3(0.36, GROUND_Y + 0.46, 0.18),
      new THREE.Vector3(0.46, GROUND_Y + 0.03, 0.46),
      new THREE.Vector3(0.24, GROUND_Y + 0.024, 0.68),
      new THREE.Vector3(-0.02, GROUND_Y + 0.024, 0.52),
      new THREE.Vector3(0.14, GROUND_Y + 0.032, 0.28),
      new THREE.Vector3(0.32, GROUND_Y + 0.28, 0.14)
    ];
    group.add(makeTube(lariatPts, 54, 0.016, 9, ropeMat));
    // Compact side coil loop on deck right
    const eyeHonda = makeTorus(0.034, 0.011, 8, 18, ropeMat2, 0.32, GROUND_Y + 0.29, 0.14);
    group.add(eyeHonda);

    H.enableShadows(group);
    return { group, windClusters: [], windFruits: [], idleParts };
  }

  // =========================================================================
  // REGISTER 20 NEW SPECIES INTO window.ELEMENT_SPECIES (keeping existing intact)
  // =========================================================================
  Object.assign(window.ELEMENT_SPECIES, {
    shovel: {
      name: "Shovel",
      latin: "Round-Point Digging Spade",
      color: "#b5241e",
      sub: "Hand Tool · D-Grip Ash Shaft & Steel Blade",
      camera: { theta: 0.48, phi: 1.24, radius: 3.15, target: [0, 1.02, 0] },
      build: buildShovel
    },
    hoe: {
      name: "Hoe",
      latin: "Swan-Neck Garden Weeding Hoe",
      color: "#8e6234",
      sub: "Hand Tool · Oak Shaft, Brass Collar & Blade",
      camera: { theta: 0.56, phi: 1.20, radius: 3.25, target: [0, 0.96, -0.05] },
      build: buildHoe
    },
    pitchfork: {
      name: "Pitchfork",
      latin: "Four-Tine Spring-Steel Hay Fork",
      color: "#d4a83b",
      sub: "Hand Tool · Y-Grip Ash Handle & 4 Curved Tines",
      camera: { theta: 0.52, phi: 1.24, radius: 3.20, target: [0, 1.06, 0] },
      build: buildPitchfork
    },
    rake: {
      name: "Rake",
      latin: "14-Tine Steel Bow Garden Rake",
      color: "#5f6870",
      sub: "Hand Tool · Hickory Handle & 14 Hooked Tines",
      camera: { theta: 0.46, phi: 1.20, radius: 3.35, target: [0, 1.08, -0.10] },
      build: buildRake
    },
    watering_can: {
      name: "Watering Can",
      latin: "Sage-Enamel & Galvanized Zinc Can",
      color: "#5c7f67",
      sub: "Irrigation · Brass Collar & Copper Sprinkler Rose",
      camera: { theta: 0.44, phi: 1.20, radius: 2.85, target: [0.08, 0.72, 0] },
      build: buildWateringCan
    },
    pruning_shears: {
      name: "Pruning Shears",
      latin: "Forged Bypass Orchard Secateurs",
      color: "#c91e1a",
      sub: "Hand Tool · Chrome Blade, Volute Spring & Block",
      camera: { theta: 0.36, phi: 1.05, radius: 2.35, target: [0, 0.68, 0] },
      build: buildPruningShears
    },
    hand_saw: {
      name: "Hand Saw",
      latin: "28-Tooth Crosscut Panel Saw",
      color: "#6b3e20",
      sub: "Carpentry · Walnut Pistol-Grip & Split-Nut Screws",
      camera: { theta: 0.38, phi: 1.20, radius: 2.95, target: [0.16, 0.92, 0] },
      build: buildHandSaw
    },
    pickaxe: {
      name: "Pickaxe",
      latin: "Excavation Pick & Chisel Mattock",
      color: "#434950",
      sub: "Hand Tool · Hickory Shaft, Eye Socket & Boulder",
      camera: { theta: 0.42, phi: 1.22, radius: 3.10, target: [0.02, 0.92, 0] },
      build: buildPickaxe
    },
    wooden_crates: {
      name: "Wooden Crates",
      latin: "Slatted Pine Orchard Crate Stack",
      color: "#c99960",
      sub: "Storage · Apples, Golden Oranges & Carrots",
      camera: { theta: 0.46, phi: 1.18, radius: 2.95, target: [0.04, 0.52, 0.08] },
      build: buildWoodenCrates
    },
    produce_baskets: {
      name: "Produce Baskets",
      latin: "Coiled Wicker Harvest Basket Trio",
      color: "#c48f4d",
      sub: "Harvest · Tomatoes, Zucchini, Pears & Peaches",
      camera: { theta: 0.38, phi: 1.12, radius: 2.85, target: [0, 0.50, 0.08] },
      build: buildProduceBaskets
    },
    grain_sacks: {
      name: "Grain Sacks",
      latin: "Stitched Burlap Flour & Wheat Sacks",
      color: "#caa56f",
      sub: "Storage · Stamped Sacks & Open Grain Mound",
      camera: { theta: 0.36, phi: 1.16, radius: 2.85, target: [0, 0.56, 0.06] },
      build: buildGrainSacks
    },
    seed_bags: {
      name: "Seed Bags",
      latin: "Gusseted Heirloom Farm Seed Pouches",
      color: "#3a7d32",
      sub: "Planting · Botanical Labels & Wooden Scoop",
      camera: { theta: 0.28, phi: 1.14, radius: 2.75, target: [0, 0.50, 0.12] },
      build: buildSeedBags
    },
    fertilizer_bags: {
      name: "Fertilizer Bags",
      latin: "Palletized N-P-K Organic Sacks",
      color: "#266434",
      sub: "Soil Care · 6 Cross-Stacked Rope-Tied Sacks",
      camera: { theta: 0.52, phi: 1.12, radius: 3.15, target: [0, 0.48, 0] },
      build: buildFertilizerBags
    },
    feeding_trough: {
      name: "Feeding Trough",
      latin: "V-Bottom Oak Livestock Feed Bunk",
      color: "#8f6239",
      sub: "Livestock · X-Trestles, Hay & Corn Ration",
      camera: { theta: 0.48, phi: 1.16, radius: 3.55, target: [0, 0.56, 0] },
      build: buildFeedingTrough
    },
    animal_water_trough: {
      name: "Animal Water Trough",
      latin: "Corrugated Galvanized Stock Tank",
      color: "#3eaac0",
      sub: "Livestock · Float Valve, Copper Pipe & Water",
      camera: { theta: 0.48, phi: 1.12, radius: 3.50, target: [0.06, 0.46, 0] },
      build: buildAnimalWaterTrough
    },
    milk_churn: {
      name: "Milk Churn",
      latin: "Vintage Brushed Stainless Dairy Cans",
      color: "#cfd7df",
      sub: "Dairy · Twin Churns, Lid & Wooden Dipper",
      camera: { theta: 0.38, phi: 1.20, radius: 2.85, target: [0.02, 0.72, 0.04] },
      build: buildMilkChurn
    },
    egg_basket: {
      name: "Egg Basket",
      latin: "Wire-and-Wicker Country Egg Basket",
      color: "#d4b48a",
      sub: "Poultry · Straw Nest & 22 Mottled Farm Eggs",
      camera: { theta: 0.38, phi: 1.06, radius: 2.45, target: [0, 0.56, 0] },
      build: buildEggBasket
    },
    harvest_bins: {
      name: "Harvest Bins",
      latin: "Bulk Orchard Pallet Bins",
      color: "#e6b818",
      sub: "Harvest · Slatted Apple & Lemon Bulk Bins",
      camera: { theta: 0.42, phi: 1.14, radius: 3.60, target: [0, 0.62, 0] },
      build: buildHarvestBins
    },
    fishing_net: {
      name: "Fishing Net",
      latin: "A-Frame Coastal Drying Rack & Net",
      color: "#bba27a",
      sub: "Coastal · Diamond-Mesh Hemp, Cork & Sinkers",
      camera: { theta: 0.34, phi: 1.22, radius: 3.70, target: [0.02, 0.90, 0.05] },
      build: buildFishingNet
    },
    rope_and_hooks: {
      name: "Rope & Hooks",
      latin: "Dock Pegboard, Hemp Hawsers & Tackle",
      color: "#cca971",
      sub: "Workshop · Coiled Rope, S-Hooks & Pulley Block",
      camera: { theta: 0.34, phi: 1.18, radius: 3.15, target: [0, 0.84, 0.04] },
      build: buildRopeAndHooks
    }
  });
})();

// @ts-nocheck
// Moved verbatim from the original index.html inline viewer (texture loader helper
// and the organic geometry builders used by the apple tree).

export function loadTex(renderer, url, isColor = true, wrapRepeat = false) {
  return new Promise((resolve, reject) => {
    new THREE.TextureLoader().load(
      url,
      (tex) => {
        tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        if (wrapRepeat) {
          tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        }
        tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        resolve(tex);
      },
      undefined,
      (err) => reject(new Error(`Failed to load ${url}: ${err?.message || err}`)),
    );
  });
}

// Organic Tapered Wood Geometry Builder (Parallel Transport Frame - zero twist kinks)
export function createTaperedBranchGeometry(
  points,
  rStart,
  rEnd,
  tubularSegs,
  radialSegs,
  opts = {},
) {
  const curve = new THREE.CatmullRomCurve3(points);
  const sampled = curve.getPoints(tubularSegs);
  const tangents = sampled.map((_, i) => {
    const p0 = sampled[Math.max(0, i - 1)];
    const p1 = sampled[Math.min(tubularSegs, i + 1)];
    return new THREE.Vector3().subVectors(p1, p0).normalize();
  });

  const normals = [];
  const binormals = [];
  // Pick non-collinear start normal
  const upRef =
    Math.abs(tangents[0].y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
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
  const flare = opts.flare || 0;
  const gnarl = opts.gnarl || 0.06;
  const uvU = opts.uvU || 1.0;
  const uvV = opts.uvV || 2.0;

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    let radius = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.92));
    if (flare > 0 && t < 0.22) {
      const ft = 1 - t / 0.22;
      radius *= 1 + flare * ft * ft;
    }
    const center = sampled[i];
    const nr = normals[i];
    const bn = binormals[i];

    for (let j = 0; j <= radialSegs; j++) {
      const uFrac = j / radialSegs;
      const theta = uFrac * Math.PI * 2;
      const rootLobe =
        flare > 0 && t < 0.22 ? 1 + 0.16 * (1 - t / 0.22) * Math.cos(theta * 5 + 0.4) : 1;
      const gnarlMod = 1 + gnarl * Math.sin(theta * 3 + t * 9.5) * Math.sin(t * Math.PI);
      const rr = radius * rootLobe * gnarlMod;

      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      const vx = center.x + rr * (cos * nr.x + sin * bn.x);
      const vy = center.y + rr * (cos * nr.y + sin * bn.y);
      const vz = center.z + rr * (cos * nr.z + sin * bn.z);
      positions.push(vx, vy, vz);
      uvs.push(uFrac * uvU, t * uvV);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const bIdx = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, bIdx, d);
      indices.push(bIdx, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return { geo, curve };
}

// Curved Cambered Foliage Card Geometry (spherical outward normals for volumetric tree shading)
export function createCurvedFoliageCardGeo(width = 1.0, height = 1.0, camber = 0.18) {
  const geo = new THREE.PlaneGeometry(width, height, 3, 3);
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const nx = x / (width * 0.5);
    const ny = y / (height * 0.5);
    const r2 = nx * nx + ny * ny;
    const z = camber * (1.0 - Math.min(r2, 1.4) * 0.65);
    pos.setZ(i, z);
    // Smooth dome normal
    const v = new THREE.Vector3(nx * 0.65, ny * 0.65 + 0.25, 1.0).normalize();
    norm.setXYZ(i, v.x, v.y, v.z);
  }
  return geo;
}

// Real Sculpted 3D Apple Profile (LatheGeometry)
export function createAppleGeo() {
  const pts = [];
  const steps = 18;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = t * Math.PI; // 0 = bottom calyx dimple, PI = top stem dimple
    let r = Math.sin(ang);
    // Apple cheeks wider near upper shoulder, tapered toward base
    const shoulder = 0.88 + 0.18 * Math.sin(ang * 0.9 - 0.2) - 0.12 * Math.cos(ang);
    r *= shoulder;
    let y = -Math.cos(ang) * 0.92;
    // Indent top stem cavity & bottom calyx cavity
    if (t > 0.84) {
      const dt = (t - 0.84) / 0.16;
      y -= 0.24 * dt * dt;
    }
    if (t < 0.15) {
      const dt = (0.15 - t) / 0.15;
      y += 0.14 * dt * dt;
    }
    pts.push(new THREE.Vector2(Math.max(0.001, r), y));
  }
  return new THREE.LatheGeometry(pts, 20);
}

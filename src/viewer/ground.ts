// @ts-nocheck
// Moved verbatim from the original index.html inline viewer (orchard meadow ground
// mound, procedural turf texture and the instanced grass tufts). The turf texture's
// private PRNG is preserved; the grass tufts consume the shared module-level rand
// stream in the same order as the original page.

import { mulberry32, rand, randRange } from './rand';

export function createGround() {
  // Procedural Orchard Meadow Turf Texture
  function createTurfTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#4d6b34';
    ctx.fillRect(0, 0, 512, 512);
    const r = mulberry32(888);
    for (let i = 0; i < 6500; i++) {
      const x = r() * 512;
      const y = r() * 512;
      const shade = Math.floor(r() * 42);
      const isSoil = r() < 0.08;
      ctx.fillStyle = isSoil
        ? `rgba(${92 + shade}, ${76 + shade * 0.7}, ${52 + shade * 0.4}, 0.45)`
        : `rgba(${58 + shade}, ${96 + shade}, ${42 + shade * 0.5}, 0.55)`;
      ctx.beginPath();
      ctx.ellipse(x, y, 2 + r() * 4, 1 + r() * 2.5, r() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(9, 9);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // Ground Mound + Grass Tufts (circular horizon-blended orchard meadow)
  const groundGroup = new THREE.Group();

  const moundGeo = window.HP.raw(() => new window.HP.Orig.PlaneGeometry(110, 110, 140, 140));
  moundGeo.rotateX(-Math.PI / 2);
  const mPos = moundGeo.attributes.position;
  for (let i = 0; i < mPos.count; i++) {
    const x = mPos.getX(i);
    const z = mPos.getZ(i);
    const r2 = x * x + z * z;
    const h =
      0.22 * Math.exp(-r2 / 3.8) +
      0.04 * Math.sin(x * 0.45) * Math.cos(z * 0.45) * Math.exp(-r2 / 60);
    mPos.setY(i, h - 0.06);
  }
  moundGeo.computeVertexNormals();
  const turfTex = createTurfTexture();
  turfTex.repeat.set(24, 24);
  const groundMat = new THREE.MeshStandardMaterial({
    map: turfTex,
    roughness: 0.94,
    metalness: 0.0,
  });
  const groundMesh = new THREE.Mesh(moundGeo, groundMat);
  groundMesh.receiveShadow = true;
  groundGroup.add(groundMesh);

  // Soft instanced grass blades nestled around the root flare
  const bladeGeo = window.HP.raw(() => {
    const g = new window.HP.Orig.PlaneGeometry(0.022, 0.16, 1, 5);
    g.translate(0, 0.08, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = p.getY(i) / 0.16;
      p.setX(i, p.getX(i) * (1 - v * v));
      p.setZ(i, v * v * 0.042);
    }
    g.computeVertexNormals();
    return g;
  });
  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0x6b8f42,
    roughness: 0.88,
    side: THREE.DoubleSide,
  });
  const grassCount = 1050;
  const grassInst = new THREE.InstancedMesh(bladeGeo, bladeMat, grassCount);
  grassInst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const gCol = new THREE.Color();
  for (let i = 0; i < grassCount; i++) {
    const ang = rand() * Math.PI * 2;
    const dist = 0.38 + Math.pow(rand(), 0.78) * 2.5;
    const gx = Math.cos(ang) * dist;
    const gz = Math.sin(ang) * dist;
    const gy = 0.22 * Math.exp(-(gx * gx + gz * gz) / 3.8) - 0.065;
    dummy.position.set(gx, gy, gz);
    dummy.rotation.set(randRange(-0.35, 0.35), rand() * Math.PI * 2, randRange(-0.35, 0.35));
    const sc = randRange(0.7, 1.3);
    dummy.scale.set(sc, sc * randRange(0.75, 1.25), sc);
    dummy.updateMatrix();
    grassInst.setMatrixAt(i, dummy.matrix);
    gCol.setHSL(randRange(0.23, 0.29), randRange(0.32, 0.48), randRange(0.3, 0.42));
    grassInst.setColorAt(i, gCol);
  }
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  groundGroup.add(grassInst);

  return { group: groundGroup, grassInst };
}

// @ts-nocheck
// Moved verbatim from the original index.html inline viewer (the hero apple tree:
// texture loading and the sculpted volumetric tree builder). Changes: the tree is
// built into a detached group that the caller adds to its scene, and the animation
// records are returned with it instead of leaking into page scope.

import { rand, randRange } from './rand';
import {
  loadTex,
  createTaperedBranchGeometry,
  createCurvedFoliageCardGeo,
  createAppleGeo,
} from './geometry-utils';

export function loadAppleTextures(renderer) {
  return Promise.all([
    loadTex(renderer, './assets/bark_albedo.png', true, true),
    loadTex(renderer, './assets/bark_bump.png', false, true),
    loadTex(renderer, './assets/apple_skin_albedo.png', true, false),
    loadTex(renderer, './assets/foliage_card_a.png', true, false),
    loadTex(renderer, './assets/foliage_card_b.png', true, false),
    loadTex(renderer, './assets/foliage_card_c.png', true, false),
  ]).then(([barkAlbedo, barkBump, appleSkin, leafA, leafB, leafC]) => ({
    barkAlbedo,
    barkBump,
    appleSkin,
    leafA,
    leafB,
    leafC,
  }));
}

// Build Mode 1: True 3D Volumetric Apple Tree from Nano Banana Assets
export function buildAppleTree(tex) {
  const group = new THREE.Group();
  const windClusters = [];
  const windFruits = [];
  const driftingLeaves = [];

  const barkMat = new THREE.MeshStandardMaterial({
    map: tex.barkAlbedo,
    bumpMap: tex.barkBump,
    bumpScale: 0.045,
    roughness: 0.9,
    metalness: 0.02,
  });

  // 1. Flared Buttress Roots (6 organic roots entering the mound)
  const rootCount = 8;
  for (let i = 0; i < rootCount; i++) {
    const ang = (i / rootCount) * Math.PI * 2 + randRange(-0.22, 0.22);
    const len = randRange(0.72, 1.05);
    const pts = [
      new THREE.Vector3(Math.cos(ang) * 0.14, 0.56, Math.sin(ang) * 0.14),
      new THREE.Vector3(Math.cos(ang) * (len * 0.55), 0.22, Math.sin(ang) * (len * 0.55)),
      new THREE.Vector3(Math.cos(ang) * len, -0.14, Math.sin(ang) * len),
    ];
    const { geo } = createTaperedBranchGeometry(pts, 0.16, 0.032, 22, 18, { uvU: 1, uvV: 1.5 });
    const rootMesh = new THREE.Mesh(geo, barkMat);
    rootMesh.castShadow = true;
    rootMesh.receiveShadow = true;
    group.add(rootMesh);
  }

  // 2. Main Trunk (matching hero tree proportions: height ~1.72 before major fork)
  const trunkPts = [
    new THREE.Vector3(0, -0.16, 0),
    new THREE.Vector3(0.03, 0.55, -0.02),
    new THREE.Vector3(-0.02, 1.15, 0.03),
    new THREE.Vector3(0.01, 1.72, 0.0),
  ];
  const { geo: trunkGeo } = createTaperedBranchGeometry(trunkPts, 0.34, 0.2, 40, 32, {
    flare: 0.58,
    gnarl: 0.06,
    uvU: 2.0,
    uvV: 2.2,
  });
  const trunkMesh = new THREE.Mesh(trunkGeo, barkMat);
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  group.add(trunkMesh);

  // 3. Primary Scaffold Boughs (5 wide spreading boughs + 1 central leader)
  const canopyNodes = [];
  const appleAnchors = [];

  const primarySpecs = [
    { az: 0.18, elev: 0.72, len: 2.15, y0: 1.48, r0: 0.135, r1: 0.048 },
    { az: 1.42, elev: 0.78, len: 2.25, y0: 1.54, r0: 0.132, r1: 0.046 },
    { az: 2.66, elev: 0.7, len: 2.1, y0: 1.46, r0: 0.128, r1: 0.045 },
    { az: 3.92, elev: 0.76, len: 2.2, y0: 1.52, r0: 0.132, r1: 0.046 },
    { az: 5.18, elev: 0.68, len: 2.05, y0: 1.44, r0: 0.126, r1: 0.044 },
    { az: 0.85, elev: 1.26, len: 2.1, y0: 1.65, r0: 0.118, r1: 0.04 }, // Central upper leader
  ];

  primarySpecs.forEach((spec, pIdx) => {
    const dx = Math.cos(spec.az) * Math.cos(spec.elev);
    const dy = Math.sin(spec.elev);
    const dz = Math.sin(spec.az) * Math.cos(spec.elev);

    const p0 = new THREE.Vector3(dx * 0.08, spec.y0, dz * 0.08);
    const p1 = p0
      .clone()
      .add(
        new THREE.Vector3(
          dx * spec.len * 0.36 + randRange(-0.1, 0.1),
          dy * spec.len * 0.34,
          dz * spec.len * 0.36 + randRange(-0.1, 0.1),
        ),
      );
    const p2 = p0
      .clone()
      .add(
        new THREE.Vector3(
          dx * spec.len * 0.72 + randRange(-0.14, 0.14),
          dy * spec.len * 0.72,
          dz * spec.len * 0.72 + randRange(-0.14, 0.14),
        ),
      );
    const p3 = p0
      .clone()
      .add(new THREE.Vector3(dx * spec.len, dy * spec.len * 1.02, dz * spec.len));

    const { geo: bGeo, curve: bCurve } = createTaperedBranchGeometry(
      [p0, p1, p2, p3],
      spec.r0,
      spec.r1,
      14,
      10,
      {
        gnarl: 0.05,
        uvU: 1.2,
        uvV: 2.4,
      },
    );
    const bMesh = new THREE.Mesh(bGeo, barkMat);
    bMesh.castShadow = true;
    bMesh.receiveShadow = true;
    group.add(bMesh);

    // Secondary limbs off each primary bough
    const secCount = pIdx === 5 ? 4 : 3;
    for (let s = 0; s < secCount; s++) {
      const tAttach = 0.44 + (s / Math.max(1, secCount - 1)) * 0.52;
      const sStart = bCurve.getPoint(tAttach);
      const sTan = bCurve.getTangent(tAttach);
      const sideSign = s % 2 === 0 ? 1 : -1;
      const sAz = spec.az + sideSign * randRange(0.38, 0.82) + randRange(-0.18, 0.18);
      const sElev = randRange(0.28, 0.88);
      const sLen = randRange(0.95, 1.48);

      const sDir = new THREE.Vector3(
        Math.cos(sAz) * Math.cos(sElev),
        Math.sin(sElev),
        Math.sin(sAz) * Math.cos(sElev),
      )
        .lerp(sTan, 0.28)
        .normalize();

      const sMid = sStart
        .clone()
        .addScaledVector(sDir, sLen * 0.52)
        .add(new THREE.Vector3(randRange(-0.08, 0.08), 0.1, randRange(-0.08, 0.08)));
      const sEnd = sStart.clone().addScaledVector(sDir, sLen);

      const rSec0 = THREE.MathUtils.lerp(spec.r0, spec.r1, tAttach) * 0.72;
      const { geo: sGeo, curve: sCurve } = createTaperedBranchGeometry(
        [sStart, sMid, sEnd],
        rSec0,
        0.02,
        10,
        7,
        {
          gnarl: 0.04,
          uvU: 1.0,
          uvV: 1.8,
        },
      );
      const sMesh = new THREE.Mesh(sGeo, barkMat);
      sMesh.castShadow = true;
      sMesh.receiveShadow = true;
      group.add(sMesh);

      canopyNodes.push({ pos: sCurve.getPoint(0.72), scale: randRange(1.05, 1.32), inner: true });

      // Tertiary twigs off each secondary limb
      const twCount = 3;
      for (let tw = 0; tw < twCount; tw++) {
        const tt = 0.42 + (tw / (twCount - 1)) * 0.56;
        const twStart = sCurve.getPoint(tt);
        const twAz = sAz + (tw - 1) * randRange(0.45, 0.75) + randRange(-0.2, 0.2);
        const twElev = randRange(0.18, 0.92);
        const twLen = randRange(0.55, 0.92);
        const twDir = new THREE.Vector3(
          Math.cos(twAz) * Math.cos(twElev),
          Math.sin(twElev),
          Math.sin(twAz) * Math.cos(twElev),
        ).normalize();
        const twMid = twStart
          .clone()
          .addScaledVector(twDir, twLen * 0.52)
          .add(new THREE.Vector3(0, 0.05, 0));
        const twEnd = twStart.clone().addScaledVector(twDir, twLen);

        const { geo: twGeo, curve: twCurve } = createTaperedBranchGeometry(
          [twStart, twMid, twEnd],
          0.022,
          0.007,
          6,
          5,
          {
            gnarl: 0.02,
            uvU: 1.0,
            uvV: 1.2,
          },
        );
        const twMesh = new THREE.Mesh(twGeo, barkMat);
        twMesh.castShadow = true;
        group.add(twMesh);

        canopyNodes.push({ pos: twEnd.clone(), scale: randRange(0.95, 1.34), inner: false });
        canopyNodes.push({
          pos: twCurve.getPoint(0.55),
          scale: randRange(0.88, 1.18),
          inner: false,
        });

        // Register natural hanging apple anchor points beneath twigs
        if (twEnd.y > 2.0 && rand() < 0.88) {
          appleAnchors.push(twCurve.getPoint(randRange(0.52, 0.94)));
        }
      }
    }
  });

  // Add lush upper-crown interior foliage nodes so canopy silhouette is dense & continuous
  const crownCenter = new THREE.Vector3(0, 3.65, 0);
  for (let i = 0; i < 48; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = randRange(0.15, 1.25);
    const rad = randRange(0.55, 2.35);
    const pos = new THREE.Vector3(
      rad * Math.sin(phi) * Math.cos(theta),
      3.45 + rad * Math.cos(phi) * 0.85,
      rad * Math.sin(phi) * Math.sin(theta),
    );
    if (pos.y > 2.25) {
      canopyNodes.push({
        pos,
        scale: randRange(1.05, 1.42),
        inner: pos.distanceTo(crownCenter) < 1.35,
      });
    }
  }

  // 4. Volumetric 3D Foliage Clusters using Nano Banana RGBA Leaf Cards
  const leafMaterials = [
    new THREE.MeshStandardMaterial({
      map: tex.leafA,
      alphaTest: 0.56,
      side: THREE.DoubleSide,
      roughness: 0.74,
      metalness: 0.0,
    }),
    new THREE.MeshStandardMaterial({
      map: tex.leafB,
      alphaTest: 0.56,
      side: THREE.DoubleSide,
      roughness: 0.76,
      metalness: 0.0,
    }),
    new THREE.MeshStandardMaterial({
      map: tex.leafC,
      alphaTest: 0.56,
      side: THREE.DoubleSide,
      roughness: 0.84,
      metalness: 0.0,
    }),
  ];

  const cardGeo = createCurvedFoliageCardGeo(1.05, 1.05, 0.17);
  const canopyGroup = new THREE.Group();
  group.add(canopyGroup);

  canopyNodes.forEach((node) => {
    const cluster = new THREE.Group();
    cluster.position.copy(node.pos);
    cluster.scale.setScalar(node.scale);

    // Orient cluster slightly outward from crown center for organic leaf radiation
    const outDir = new THREE.Vector3()
      .subVectors(node.pos, new THREE.Vector3(0, 2.9, 0))
      .normalize();
    const qAlign = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), outDir);
    cluster.quaternion.copy(qAlign);

    // 3 crossed & tilted cards per cluster -> completely volumetric 360° silhouette
    const cardSpecs = [
      {
        rx: randRange(-0.25, 0.25),
        ry: randRange(-0.3, 0.3),
        rz: randRange(-0.4, 0.4),
        matIdx: node.inner ? 2 : 0,
      },
      {
        rx: randRange(0.65, 1.05),
        ry: randRange(-0.4, 0.4),
        rz: randRange(0.4, 1.1),
        matIdx: node.inner ? 2 : 1,
      },
      {
        rx: randRange(-0.95, -0.55),
        ry: randRange(0.85, 1.45),
        rz: randRange(-0.7, 0.5),
        matIdx: rand() < 0.45 ? 0 : 1,
      },
    ];

    cardSpecs.forEach((cs) => {
      const card = new THREE.Mesh(cardGeo, leafMaterials[cs.matIdx]);
      card.rotation.set(cs.rx, cs.ry, cs.rz);
      card.castShadow = true;
      card.receiveShadow = true;
      cluster.add(card);
    });

    canopyGroup.add(cluster);
    windClusters.push({
      group: cluster,
      baseQuat: cluster.quaternion.clone(),
      phase: rand() * Math.PI * 2,
      amp: randRange(0.018, 0.042),
    });
  });

  // 5. Real 3D Sculpted Apples (LatheGeometry + Nano Banana apple_skin_albedo.png)
  const appleGeo = createAppleGeo();
  const stemGeo = new THREE.CylinderGeometry(0.04, 0.055, 0.42, 6);
  stemGeo.translate(0, 0.85, 0);
  const calyxGeo = new THREE.ConeGeometry(0.08, 0.1, 5);
  calyxGeo.rotateX(Math.PI);
  calyxGeo.translate(0, -0.86, 0);

  const stemMat = new THREE.MeshStandardMaterial({ color: 0x4b3621, roughness: 0.9 });
  const calyxMat = new THREE.MeshStandardMaterial({ color: 0x3b4922, roughness: 0.95 });

  const appleMaterials = [0xffffff, 0xffece2, 0xf2d9cf].map(
    (tint) =>
      new THREE.MeshPhysicalMaterial({
        map: tex.appleSkin,
        color: tint,
        roughness: 0.3,
        metalness: 0.02,
        clearcoat: 0.42,
        clearcoatRoughness: 0.22,
      }),
  );

  // Place outer-crown hanging apples nestled visibly among the outer leaves (below y=4.75)
  for (let i = 0; i < 58; i++) {
    const theta = (i / 58) * Math.PI * 2 + randRange(-0.14, 0.14);
    const phi = randRange(0.46, 1.38);
    const rad = randRange(2.15, 2.92);
    const p = new THREE.Vector3(
      rad * Math.sin(phi) * Math.cos(theta),
      3.25 + rad * Math.cos(phi) * 0.65,
      rad * Math.sin(phi) * Math.sin(theta),
    );
    if (p.y > 2.05 && p.y < 4.72) appleAnchors.push(p);
  }

  const applesGroup = new THREE.Group();
  group.add(applesGroup);

  appleAnchors.forEach((anchor, idx) => {
    if (anchor.y > 4.75) return; // keep apples nestled inside canopy crown, never floating above top leaves
    const outVec = new THREE.Vector3(anchor.x, 0, anchor.z).normalize();
    const fruitPivot = new THREE.Group();
    fruitPivot.position.set(
      anchor.x + outVec.x * 0.14 + randRange(-0.05, 0.05),
      anchor.y - randRange(0.08, 0.16),
      anchor.z + outVec.z * 0.14 + randRange(-0.05, 0.05),
    );

    const body = new THREE.Mesh(appleGeo, appleMaterials[idx % appleMaterials.length]);
    body.castShadow = true;
    body.receiveShadow = true;
    fruitPivot.add(body);

    const stem = new THREE.Mesh(stemGeo, stemMat);
    stem.rotation.z = randRange(-0.18, 0.18);
    fruitPivot.add(stem);

    const calyx = new THREE.Mesh(calyxGeo, calyxMat);
    fruitPivot.add(calyx);

    const appleScale = randRange(0.105, 0.138);
    fruitPivot.scale.setScalar(appleScale);
    fruitPivot.rotation.set(randRange(-0.16, 0.16), rand() * Math.PI * 2, randRange(-0.16, 0.16));
    applesGroup.add(fruitPivot);

    windFruits.push({
      group: fruitPivot,
      baseRotX: fruitPivot.rotation.x,
      baseRotZ: fruitPivot.rotation.z,
      phase: rand() * Math.PI * 2,
    });
  });

  // 5 Fallen Apples resting naturally in the grass near the roots
  for (let i = 0; i < 5; i++) {
    const ang = rand() * Math.PI * 2;
    const d = randRange(0.85, 2.05);
    const fx = Math.cos(ang) * d;
    const fz = Math.sin(ang) * d;
    const fy = 0.22 * Math.exp(-(fx * fx + fz * fz) / 3.8) + 0.015;
    const fallen = new THREE.Group();
    fallen.position.set(fx, fy, fz);
    const body = new THREE.Mesh(appleGeo, appleMaterials[i % appleMaterials.length]);
    body.castShadow = true;
    body.receiveShadow = true;
    fallen.add(body);
    fallen.add(new THREE.Mesh(stemGeo, stemMat));
    fallen.scale.setScalar(randRange(0.095, 0.115));
    fallen.rotation.set(randRange(0.95, 1.45), rand() * Math.PI * 2, randRange(-0.4, 0.4));
    group.add(fallen);
  }

  // 6. Drifting Ambient Leaves (tapered botanical leaf shape)
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.quadraticCurveTo(0.035, 0.03, 0.08, 0);
  leafShape.quadraticCurveTo(0.035, -0.03, 0, 0);
  const leafParticleGeo = new THREE.ShapeGeometry(leafShape);
  const leafParticleMat = new THREE.MeshStandardMaterial({
    color: 0x6ea645,
    roughness: 0.72,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 18; i++) {
    const m = new THREE.Mesh(leafParticleGeo, leafParticleMat);
    const state = {
      mesh: m,
      x0: randRange(-2.6, 2.6),
      z0: randRange(-2.6, 2.6),
      y: randRange(0.5, 5.2),
      speed: randRange(0.18, 0.36),
      phase: rand() * Math.PI * 2,
    };
    m.position.set(state.x0, state.y, state.z0);
    group.add(m);
    driftingLeaves.push(state);
  }

  return { group, windClusters, windFruits, driftingLeaves };
}

// @ts-nocheck
// The viewer app: page wiring moved from the original index.html inline IIFE
// (dock, tabs, presets, inspect modes, quality controls, loading flow, hooks and
// the animation loop). This is the ONLY viewer module allowed to touch the page's
// DOM; everything else lives in the reusable core.
//
// KNOWN BUG, fixed in milestone M1: the original page carried two stray
// `updateEnvMap(lp.skyTop, ...)` lines (in selectSpecies and in the boot .then)
// whose `lp`/`btn` were only bound inside the lighting-preset click handler, so
// reaching them threw, the boot catch showed the error banner and the loading
// overlay never got `done`. M1 removes exactly those two stray lines.

import {
  animalOrder,
  characterOrder,
  decorOrder,
  elementOrder,
  placeOrder,
  speciesOrder,
  treeOrder,
  veggieOrder,
} from './species-registry';
import { createViewerCore } from './viewer-core';

const QUALITY_TIERS = ['high', 'super', 'ultra'];

export function startViewerApp() {
  const urlQuality = new URLSearchParams(window.location.search).get('quality');
  const quality = QUALITY_TIERS.includes(urlQuality) ? urlQuality : undefined;

  const wrap = document.getElementById('canvas-wrap');
  const canvas = document.createElement('canvas');
  wrap.appendChild(canvas);

  const core = createViewerCore(canvas, { quality });
  const renderer = core.renderer;
  const scene = core.scene;
  const camera = core.camera;
  const orbit = core.orbit;
  const orchardRoot = core.orchardRoot;
  const grassInst = core.grassInst;
  const sunLight = core.lighting.sunLight;
  const species = core.species;

  // Scene Groups & Orchard Species Registry (metadata tables now come from species-registry)
  const instances = {};
  let currentSpeciesId = 'apple';
  let currentCategory = 'trees';
  let selectionSeq = 0;
  let activeWindClusters = [];
  let activeWindApples = [];
  let activeIdleParts = [];
  let activeDriftingLeaves = [];

  // UI Controls & Presets
  function renderDock(cat) {
    currentCategory = cat;
    document.getElementById('tab-trees').classList.toggle('active', cat === 'trees');
    document.getElementById('tab-veggies').classList.toggle('active', cat === 'veggies');
    document.getElementById('tab-animals').classList.toggle('active', cat === 'animals');
    document.getElementById('tab-characters').classList.toggle('active', cat === 'characters');
    document.getElementById('tab-places').classList.toggle('active', cat === 'places');
    document.getElementById('tab-elements').classList.toggle('active', cat === 'elements');
    document.getElementById('tab-decor').classList.toggle('active', cat === 'decor');
    const dock = document.getElementById('species-dock');
    dock.innerHTML = '';
    const list =
      cat === 'trees'
        ? treeOrder
        : cat === 'veggies'
          ? veggieOrder
          : cat === 'animals'
            ? animalOrder
            : cat === 'characters'
              ? characterOrder
              : cat === 'places'
                ? placeOrder
                : cat === 'elements'
                  ? elementOrder
                  : decorOrder;
    list.forEach((sp) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sp-btn' + (sp.id === currentSpeciesId ? ' active' : '');
      btn.dataset.species = sp.id;
      btn.innerHTML = `<span class="sp-dot" style="background:${sp.color}"></span>${sp.name}`;
      btn.addEventListener('click', () => selectSpecies(sp.id));
      dock.appendChild(btn);
    });
  }

  document.getElementById('tab-trees').addEventListener('click', () => {
    renderDock('trees');
    if (!treeOrder.find((s) => s.id === currentSpeciesId)) selectSpecies('apple');
  });
  document.getElementById('tab-veggies').addEventListener('click', () => {
    renderDock('veggies');
    if (!veggieOrder.find((s) => s.id === currentSpeciesId)) selectSpecies('tomato');
  });
  document.getElementById('tab-animals').addEventListener('click', () => {
    renderDock('animals');
    if (!animalOrder.find((s) => s.id === currentSpeciesId)) selectSpecies('cow');
  });
  document.getElementById('tab-characters').addEventListener('click', () => {
    renderDock('characters');
    if (!characterOrder.find((s) => s.id === currentSpeciesId)) selectSpecies('farmer');
  });
  document.getElementById('tab-places').addEventListener('click', () => {
    renderDock('places');
    if (!placeOrder.find((s) => s.id === currentSpeciesId)) selectSpecies('barn');
  });
  document.getElementById('tab-elements').addEventListener('click', () => {
    renderDock('elements');
    if (!elementOrder.find((s) => s.id === currentSpeciesId)) selectSpecies('tractor');
  });
  document.getElementById('tab-decor').addEventListener('click', () => {
    renderDock('decor');
    if (!decorOrder.find((s) => s.id === currentSpeciesId)) selectSpecies('sunflower_patch');
  });

  const smallGroundAnimals = new Set([
    'chicken',
    'rooster',
    'duck',
    'goose',
    'turkey',
    'rabbit',
    'cat',
  ]);

  async function selectSpecies(id, snapImmediate = false) {
    let meta = speciesOrder.find((s) => s.id === id);
    if (!meta) {
      id = 'apple';
      meta = speciesOrder[0];
    }
    const seq = ++selectionSeq;
    currentSpeciesId = id;
    if (meta.cat !== currentCategory) renderDock(meta.cat);

    Object.keys(instances).forEach((k) => {
      instances[k].group.visible = false;
    });

    const isVeggie = meta.cat === 'veggies';
    const isAnimal = meta.cat === 'animals';
    const isCharacter = meta.cat === 'characters';
    const isPlace = meta.cat === 'places';
    const isElement = meta.cat === 'elements';
    const isDecor = meta.cat === 'decor';
    const registry = isVeggie
      ? window.VEGGIE_SPECIES
      : isAnimal
        ? window.ANIMAL_SPECIES
        : isCharacter
          ? window.CHARACTER_SPECIES
          : isPlace
            ? window.PLACE_SPECIES
            : isElement
              ? window.ELEMENT_SPECIES
              : isDecor
                ? window.DECOR_SPECIES
                : window.FRUIT_SPECIES;
    if (!instances[id] && id !== 'apple' && registry && registry[id]) {
      // Builds the species once per tier inside the service, then hands us a clone.
      const built = await species.instantiate(id);
      if (seq !== selectionSeq) {
        built.dispose();
        return;
      }
      orchardRoot.add(built.group);
      instances[id] = built;
    }

    const active = instances[id];
    if (active) {
      active.group.visible = true;
      activeWindClusters = active.windClusters || [];
      activeWindApples = active.windFruits || [];
      activeIdleParts = active.idleParts || [];
      activeDriftingLeaves = active.driftingLeaves || [];
      applyInspectModes(active.group);
      updatePolyReadout(active.group);
    }
    if (seq !== selectionSeq) return;

    const isGardenBed = isVeggie || id === 'strawberry';
    grassInst.visible =
      !isGardenBed &&
      !smallGroundAnimals.has(id) &&
      !isCharacter &&
      !isPlace &&
      !isElement &&
      !isDecor;
    const sc = isGardenBed
      ? 2.6
      : isAnimal
        ? smallGroundAnimals.has(id)
          ? 1.8
          : 3.6
        : isCharacter
          ? 2.8
          : isPlace
            ? 7.8
            : isElement || isDecor
              ? 4.0
              : 7.2;
    sunLight.shadow.camera.left = -sc;
    sunLight.shadow.camera.right = sc;
    sunLight.shadow.camera.top = sc;
    sunLight.shadow.camera.bottom = -sc;
    sunLight.shadow.camera.updateProjectionMatrix();

    const titleSuffix =
      isGardenBed ||
      isAnimal ||
      isCharacter ||
      isPlace ||
      isElement ||
      isDecor ||
      meta.name.includes('Palm')
        ? ''
        : ' Tree';
    document.getElementById('badge-title').textContent =
      `3D ${meta.name}${titleSuffix} · ${meta.latin}`;
    document.getElementById('badge-sub').textContent =
      meta.sub || 'Procedural 3D Farm Model · Drag to orbit 360°';
    document.getElementById('badge-dot').style.background = meta.color;

    document
      .querySelectorAll('.sp-btn')
      .forEach((b) => b.classList.toggle('active', b.dataset.species === id));

    const camCfg =
      id === 'apple'
        ? { theta: 0.16, phi: 1.44, radius: 9.7, target: [0.35, 2.75, 0] }
        : registry[id].camera;
    orbit.goalTheta = camCfg.theta;
    orbit.goalPhi = camCfg.phi;
    orbit.goalRadius = camCfg.radius;
    orbit.goalTarget.set(...camCfg.target);
    if (snapImmediate) {
      orbit.theta = orbit.goalTheta;
      orbit.phi = orbit.goalPhi;
      orbit.radius = orbit.goalRadius;
      orbit.target.copy(orbit.goalTarget);
      orbit.applyCameraImmediate();
    }
    renderer.shadowMap.needsUpdate = true;
  }

  renderDock('trees');

  document.getElementById('collapse-btn').addEventListener('click', () => {
    const p = document.getElementById('ui-panel');
    const btn = document.getElementById('collapse-btn');
    p.classList.toggle('collapsed');
    btn.textContent = p.classList.contains('collapsed') ? 'Show' : 'Hide';
  });

  const camPresets = {
    front: { theta: 0.16, phi: 1.44, radius: 9.7, target: [0.35, 2.75, 0] },
    side: { theta: 1.68, phi: 1.42, radius: 9.6, target: [0.2, 2.75, 0] },
    under: { theta: 0.45, phi: 1.54, radius: 4.3, target: [0, 2.25, 0] },
    apple: { theta: -0.45, phi: 1.32, radius: 3.6, target: [1.15, 3.25, 1.15] },
  };
  document.querySelectorAll('[data-cam]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.cam;
      const meta = speciesOrder.find((s) => s.id === currentSpeciesId);
      const reg =
        meta && meta.cat === 'veggies'
          ? window.VEGGIE_SPECIES
          : meta && meta.cat === 'animals'
            ? window.ANIMAL_SPECIES
            : meta && meta.cat === 'characters'
              ? window.CHARACTER_SPECIES
              : meta && meta.cat === 'places'
                ? window.PLACE_SPECIES
                : meta && meta.cat === 'elements'
                  ? window.ELEMENT_SPECIES
                  : meta && meta.cat === 'decor'
                    ? window.DECOR_SPECIES
                    : window.FRUIT_SPECIES;
      const baseCam =
        currentSpeciesId === 'apple'
          ? { theta: 0.16, phi: 1.44, radius: 9.7, target: [0.35, 2.75, 0] }
          : reg[currentSpeciesId].camera;
      let p = baseCam;
      if (key === 'side') {
        p = {
          theta: baseCam.theta + 1.52,
          phi: 1.38,
          radius: baseCam.radius,
          target: baseCam.target,
        };
      } else if (key === 'under') {
        p = {
          theta: 0.45,
          phi: 1.52,
          radius: Math.max(0.95, baseCam.radius * 0.62),
          target: [0, baseCam.target[1] * 0.85, 0],
        };
      } else if (key === 'apple') {
        p = {
          theta: -0.45,
          phi: 1.25,
          radius: Math.max(0.85, baseCam.radius * 0.55),
          target: [baseCam.target[0] * 0.5, baseCam.target[1], 0.1],
        };
      }
      orbit.goalTheta = p.theta;
      orbit.goalPhi = p.phi;
      orbit.goalRadius = p.radius;
      orbit.goalTarget.set(p.target[0], p.target[1], p.target[2]);
    });
  });

  document.querySelectorAll('[data-light]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-light]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      // The lighting rig applies the preset, refreshes the environment map and
      // marks the shadow map for update — exactly what the inline handler did.
      core.lighting.setPreset(btn.dataset.light);
    });
  });

  const clayMaterial = new THREE.MeshStandardMaterial({
    color: 0xd9d2c5,
    roughness: 0.72,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  function applyInspectModes(root) {
    if (!root) return;
    const isClay = document.getElementById('chk-clay').checked;
    const isWire = document.getElementById('chk-wireframe').checked;
    clayMaterial.wireframe = isWire;
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      if (!obj.userData._hpOrigMat) obj.userData._hpOrigMat = obj.material;
      if (isClay) {
        obj.material = clayMaterial;
      } else {
        obj.material = obj.userData._hpOrigMat;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if (m && 'wireframe' in m) m.wireframe = isWire;
        });
      }
    });
  }
  function updatePolyReadout(root) {
    const el = document.getElementById('stat-poly');
    if (!el || !root || !window.HP) return;
    const st = window.HP.measureGroupStats(root);
    el.textContent = `${st.tris.toLocaleString()} tris · ${st.verts.toLocaleString()} verts · ${st.meshes} meshes`;
  }
  document.querySelectorAll('[data-quality]').forEach((btn) => {
    if (btn.dataset.quality === window.HP.CONFIG.tier) {
      document.querySelectorAll('[data-quality]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
    }
    btn.addEventListener('click', () => {
      const tier = btn.dataset.quality;
      if (window.HP.CONFIG.tier === tier) return;
      document.querySelectorAll('[data-quality]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      Object.keys(instances).forEach((k) => {
        if (k === 'apple') return;
        const entry = instances[k];
        if (entry && entry.group) {
          orchardRoot.remove(entry.group);
          core.disposeGroup(entry.group);
        }
        delete instances[k];
      });
      // Sets HP.CONFIG.tier and drops the service's template cache of other tiers.
      core.setQuality(tier);
      selectSpecies(currentSpeciesId, true);
    });
  });
  document.getElementById('chk-clay').addEventListener('change', () => {
    const active = instances[currentSpeciesId];
    if (active) applyInspectModes(active.group);
  });
  document.getElementById('chk-wireframe').addEventListener('change', () => {
    const active = instances[currentSpeciesId];
    if (active) applyInspectModes(active.group);
  });

  document.getElementById('chk-orbit').addEventListener('change', (e) => {
    orbit.autoRotate = e.target.checked;
  });

  // Expose inspection hook for automated verification. `renderer` is additive, so
  // tests can assert frame counts and shadow-map refreshes without new hooks.
  window.__TREE_APP__ = { selectSpecies, orbit, camPresets, speciesOrder, renderer };

  // Load 3D Apple Tree textures & initialize scene
  core.appleTree
    .loadTextures()
    .then(async (tex) => {
      const built = core.appleTree.build(tex);
      const recs = built.userData.viewerRecords;
      window.HP.enhanceAssetGroup(built, { category: 'trees' });
      orchardRoot.add(built);
      instances['apple'] = {
        id: 'apple',
        speciesId: 'apple',
        group: built,
        windClusters: recs.windClusters,
        windFruits: recs.windFruits,
        idleParts: [],
        driftingLeaves: recs.driftingLeaves,
        dispose() {
          built.removeFromParent();
        },
      };
      activeWindClusters = recs.windClusters;
      activeWindApples = recs.windFruits;
      activeIdleParts = [];
      activeDriftingLeaves = recs.driftingLeaves;

      const startTree = new URLSearchParams(window.location.search).get('tree') || 'apple';
      await selectSpecies(startTree, true);
      renderer.shadowMap.needsUpdate = true;
      document.getElementById('loading-overlay').classList.add('done');
      window.__TREE_READY__ = true;
    })
    .catch((err) => {
      console.error(err);
      const banner = document.getElementById('error-banner');
      banner.style.display = 'block';
      banner.textContent = `${err.message} — Serve this folder over HTTP (e.g. python3 -m http.server) so WebGL can load ./assets/.`;
      document.getElementById('loading-msg').textContent = 'Asset load blocked (see notice below).';
    });

  // Resize Handler
  window.addEventListener('resize', () => {
    core.resize();
  });

  // Animation Loop
  const clock = new THREE.Clock();
  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    // Damping, camera placement and the auto-rotate bump.
    orbit.update(dt);

    const windOn = document.getElementById('chk-wind').checked;
    if (windOn && orchardRoot.visible) {
      core.animate(
        {
          windClusters: activeWindClusters,
          windFruits: activeWindApples,
          idleParts: activeIdleParts,
          driftingLeaves: activeDriftingLeaves,
        },
        t,
      );
    }

    renderer.render(scene, camera);
  }
  animate();
}

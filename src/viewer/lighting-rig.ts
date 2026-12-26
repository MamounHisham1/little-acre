// @ts-nocheck
// Moved verbatim from the original index.html inline viewer (lighting rig and the
// procedural live PMREM sky/sun/meadow environment map). New for the game contract:
// setPreset(name), setSunHour(hour) and update(). The presets table is the original
// day/golden/overcast; the contract name 'soft' aliases 'overcast' (the UI button
// labelled "Soft" carries data-light="overcast").

export function createLightingRig({ scene, skyUniforms, renderer }) {
  const hemiLight = new THREE.HemisphereLight(0xdef0ff, 0x4c5d33, 0.82);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.3);
  sunLight.position.set(-7.5, 13.5, 7.2);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 1.5;
  sunLight.shadow.camera.far = 32;
  const dCam = 7.2;
  sunLight.shadow.camera.left = -dCam;
  sunLight.shadow.camera.right = dCam;
  sunLight.shadow.camera.top = dCam;
  sunLight.shadow.camera.bottom = -dCam;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.024;
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(0xa3c8ff, 0.52);
  fillLight.position.set(6.5, 4.5, -7.0);
  scene.add(fillLight);

  const bounceLight = new THREE.DirectionalLight(0x88a156, 0.34);
  bounceLight.position.set(0, -4, 3);
  scene.add(bounceLight);

  const rimLight = new THREE.DirectionalLight(0xd9ecff, 0.62);
  rimLight.position.set(8.2, 6.8, -8.5);
  scene.add(rimLight);

  // Procedural live PMREM sky/sun/meadow environment map for realistic PBR reflections
  let pmremGen = null;
  let currentEnvRT = null;
  function updateEnvMap(skyTopHex, skyMidHex, groundHex) {
    try {
      if (!pmremGen && typeof THREE.PMREMGenerator === 'function') {
        pmremGen = new THREE.PMREMGenerator(renderer);
      }
      if (!pmremGen) return;
      const envScene = new THREE.Scene();
      const envGeo = window.HP.raw(() => new window.HP.Orig.SphereGeometry(20, 24, 16));
      const envMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: {
          uTop: { value: new THREE.Color(skyTopHex) },
          uMid: { value: new THREE.Color(skyMidHex) },
          uBot: { value: new THREE.Color(groundHex) },
          uSun: { value: sunLight.position.clone().normalize() },
        },
        vertexShader:
          'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader:
          'uniform vec3 uTop,uMid,uBot,uSun; varying vec3 vDir; void main(){ float h = vDir.y; vec3 c = h >= 0.0 ? mix(uMid, uTop, pow(h, 0.6)) : mix(uMid, uBot, pow(-h, 0.45)); float s = pow(max(dot(normalize(vDir), uSun), 0.0), 42.0); c += vec3(1.0, 0.96, 0.86) * s * 2.4; gl_FragColor = vec4(c, 1.0); }',
      });
      envScene.add(new THREE.Mesh(envGeo, envMat));
      const nextRT = pmremGen.fromScene(envScene, 0.04);
      if (currentEnvRT) currentEnvRT.dispose();
      currentEnvRT = nextRT;
      scene.environment = currentEnvRT.texture;
      envGeo.dispose();
      envMat.dispose();
    } catch {
      // Environment map failures are non-fatal; the scene keeps its last env map.
    }
  }
  updateEnvMap(0x4a86c6, 0x9fd0ea, 0x4b6232);

  const lightPresets = {
    day: {
      sunColor: 0xfff1d6,
      sunInt: 2.3,
      sunPos: [-6.5, 11.5, 6.2],
      skyTop: 0x4a86c6,
      skyMid: 0x9fd0ea,
      skyBot: 0xe6efe3,
      fog: 0xd6e6db,
      hemi: 0.82,
    },
    golden: {
      sunColor: 0xffb86b,
      sunInt: 2.6,
      sunPos: [-10.0, 5.2, 6.8],
      skyTop: 0x3b588e,
      skyMid: 0xe29f74,
      skyBot: 0xf6d5a9,
      fog: 0xe8cab1,
      hemi: 0.65,
    },
    overcast: {
      sunColor: 0xf2f6fa,
      sunInt: 1.4,
      sunPos: [-4.0, 12.0, 4.0],
      skyTop: 0x7c97ad,
      skyMid: 0xbacbd6,
      skyBot: 0xdce4e8,
      fog: 0xcbd6dc,
      hemi: 1.05,
    },
  };

  function applyPreset(key) {
    const lp = lightPresets[key];
    if (!lp) return;
    sunLight.color.setHex(lp.sunColor);
    sunLight.intensity = lp.sunInt;
    sunLight.position.set(...lp.sunPos);
    hemiLight.intensity = lp.hemi;
    skyUniforms.topColor.value.setHex(lp.skyTop);
    skyUniforms.midColor.value.setHex(lp.skyMid);
    skyUniforms.botColor.value.setHex(lp.skyBot);
    skyUniforms.sunDir.value.set(...lp.sunPos).normalize();
    scene.fog.color.setHex(lp.fog);
    updateEnvMap(lp.skyTop, lp.skyMid, key === 'golden' ? 0x5c4c2c : 0x4b6232);
    renderer.shadowMap.needsUpdate = true;
  }

  // Contract API: 'day' | 'golden' | 'soft'. 'soft' aliases the original overcast preset.
  function setPreset(name) {
    applyPreset(name === 'soft' ? 'overcast' : name);
  }

  // Contract API, new for the game's day/night feature: place the sun for an hour
  // 0..24. Interpolates the original day/golden palettes and adds a night floor so
  // the farm stays readable after dusk. Shadows refresh because shadowMap.autoUpdate
  // is false on this renderer.
  const nightTop = new THREE.Color(0x1c2b4a);
  const nightMid = new THREE.Color(0x3a4a6a);
  const nightBot = new THREE.Color(0x2e3a4a);
  const nightFog = new THREE.Color(0x9fb4c4);
  const daySun = new THREE.Color(0xfff1d6);
  const goldenSun = new THREE.Color(0xffb86b);
  const nightSun = new THREE.Color(0x9fb6d8);
  function setSunHour(hour) {
    const t = Math.min(Math.max((hour - 6) / 12, 0), 1); // 0 at 06:00, 1 at 18:00
    const elev = Math.sin(Math.PI * t); // 0..1..0, peaks at noon
    const daylight = Math.min(Math.max(elev, 0), 1);
    const dusk = Math.min(Math.max(1 - daylight * 1.6, 0), 1); // near sunrise/sunset

    const sweep = Math.PI * t; // east -> west
    sunLight.position.set(-Math.cos(sweep) * (2.5 + 6.5 * (1 - elev)), 3.5 + 9.5 * elev, 6.2);
    sunLight.intensity = 0.35 + 1.95 * daylight;
    sunLight.color
      .copy(nightSun)
      .lerp(daySun, daylight)
      .lerp(goldenSun, dusk * 0.85);

    hemiLight.intensity = 0.35 + 0.47 * daylight;
    skyUniforms.topColor.value
      .copy(nightTop)
      .lerp(new THREE.Color(lightPresets.day.skyTop), daylight);
    skyUniforms.midColor.value
      .copy(nightMid)
      .lerp(new THREE.Color(lightPresets.day.skyMid), daylight)
      .lerp(new THREE.Color(lightPresets.golden.skyMid), dusk * 0.9);
    skyUniforms.botColor.value
      .copy(nightBot)
      .lerp(new THREE.Color(lightPresets.day.skyBot), daylight)
      .lerp(new THREE.Color(lightPresets.golden.skyBot), dusk * 0.9);
    skyUniforms.sunDir.value.copy(sunLight.position).normalize();
    if (daylight <= 0.01) skyUniforms.sunDir.value.set(0.2, -0.35, 0.55).normalize();
    scene.fog.color.copy(nightFog).lerp(new THREE.Color(lightPresets.day.fog), daylight);
    updateEnvMap(
      skyUniforms.topColor.value.getHex(),
      skyUniforms.midColor.value.getHex(),
      daylight > 0.01 ? 0x4b6232 : 0x3a4430,
    );
    renderer.shadowMap.needsUpdate = true;
  }

  // Contract API: mark shadows for refresh (shadowMap.autoUpdate is false).
  function update() {
    renderer.shadowMap.needsUpdate = true;
  }

  return {
    hemiLight,
    sunLight,
    fillLight,
    bounceLight,
    rimLight,
    lightPresets,
    updateEnvMap,
    setPreset,
    setSunHour,
    update,
  };
}

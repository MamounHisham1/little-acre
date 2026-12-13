// @ts-nocheck
// Moved verbatim from the original index.html inline viewer (renderer & scene setup).
// The only change: the canvas is passed in instead of being looked up in the page.

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  return renderer;
}

export function createScene(THREE) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xdce8dc, 0.023);
  return scene;
}

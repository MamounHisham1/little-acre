// @ts-nocheck
// Moved verbatim from the original index.html inline viewer (procedural sky dome).

export function createSky() {
  const skyUniforms = {
    topColor: { value: new THREE.Color(0x4a86c6) },
    midColor: { value: new THREE.Color(0x9fd0ea) },
    botColor: { value: new THREE.Color(0xdce8dc) },
    sunDir: { value: new THREE.Vector3(-0.45, 0.72, 0.52).normalize() },
    sunColor: { value: new THREE.Color(0xfff4d6) },
  };
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(72, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: skyUniforms,
      vertexShader: `
          varying vec3 vWorld;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorld = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
      fragmentShader: `
          uniform vec3 topColor;
          uniform vec3 midColor;
          uniform vec3 botColor;
          uniform vec3 sunDir;
          uniform vec3 sunColor;
          varying vec3 vWorld;
          void main() {
            vec3 d = normalize(vWorld);
            float h = clamp(d.y, -0.1, 1.0);
            vec3 col = mix(botColor, midColor, smoothstep(-0.04, 0.28, h));
            col = mix(col, topColor, smoothstep(0.24, 0.92, h));
            float sunAmt = max(dot(d, sunDir), 0.0);
            col += sunColor * pow(sunAmt, 24.0) * 0.35;
            col += sunColor * pow(sunAmt, 180.0) * 0.55;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
    }),
  );
  return { mesh: skyDome, uniforms: skyUniforms };
}

// @ts-nocheck
// Moved verbatim from the original index.html inline viewer (wind sway, wind fruit
// bobbing, engine idle parts and the drifting ambient leaves). Steps records only:
// no DOM access, no scene access, so the game can drive it too.

const tmpQuat = new THREE.Quaternion();
const windEuler = new THREE.Euler();

export function animateRecords(records, t, dt) {
  const windClusters = records.windClusters || [];
  const windFruits = records.windFruits || [];
  const idleParts = records.idleParts || [];
  const driftingLeaves = records.driftingLeaves || [];

  for (let i = 0; i < windClusters.length; i++) {
    const wc = windClusters[i];
    const s1 = Math.sin(t * 1.45 + wc.phase);
    const s2 = Math.cos(t * 0.92 + wc.phase * 1.3);
    windEuler.set(s1 * wc.amp, s2 * wc.amp * 0.8, s1 * wc.amp * 0.6);
    tmpQuat.setFromEuler(windEuler);
    wc.group.quaternion.multiplyQuaternions(wc.baseQuat, tmpQuat);
  }
  for (let i = 0; i < windFruits.length; i++) {
    const wa = windFruits[i];
    wa.group.rotation.x = wa.baseRotX + Math.sin(t * 1.7 + wa.phase) * 0.04;
    wa.group.rotation.z = wa.baseRotZ + Math.cos(t * 1.35 + wa.phase) * 0.04;
  }
  for (let i = 0; i < idleParts.length; i++) {
    const ip = idleParts[i];
    if (ip.spin) {
      ip.mesh.rotation[ip.axis] = ip.base + t * ip.spin;
    } else {
      ip.mesh.rotation[ip.axis] = ip.base + Math.sin(t * ip.freq + ip.phase) * ip.amp;
    }
  }
  for (let i = 0; i < driftingLeaves.length; i++) {
    const dl = driftingLeaves[i];
    dl.y -= dl.speed * dt;
    if (dl.y < 0.1) dl.y = 5.1;
    dl.mesh.position.set(
      dl.x0 + Math.sin(t * 0.9 + dl.phase) * 0.45,
      dl.y,
      dl.z0 + Math.cos(t * 0.7 + dl.phase) * 0.45,
    );
    dl.mesh.rotation.set(t * 1.1 + dl.phase, t * 0.8, t * 0.6);
  }
}

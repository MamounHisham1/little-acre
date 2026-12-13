// @ts-nocheck
// Moved verbatim from the original index.html inline viewer (damped orbit controls).
// Changes: the rig is created from a camera instead of page scope, the pointer and
// wheel listeners moved into attachControls(dom), and the public contract methods
// setGoal()/snap()/update(dt) were added on top of the same fields and damping.

export function createOrbitRig(camera) {
  const orbit = {
    target: new THREE.Vector3(0.35, 2.75, 0),
    goalTarget: new THREE.Vector3(0.35, 2.75, 0),
    theta: 0.16,
    goalTheta: 0.16,
    phi: 1.44,
    goalPhi: 1.44,
    radius: 9.7,
    goalRadius: 9.7,
    dragging: false,
    panning: false,
    lastX: 0,
    lastY: 0,
    autoRotate: false,
  };

  function applyCameraImmediate() {
    const sinP = Math.sin(orbit.phi);
    camera.position.set(
      orbit.target.x + orbit.radius * sinP * Math.sin(orbit.theta),
      orbit.target.y + orbit.radius * Math.cos(orbit.phi),
      orbit.target.z + orbit.radius * sinP * Math.cos(orbit.theta),
    );
    camera.lookAt(orbit.target);
  }
  applyCameraImmediate();

  // Damped step. Also carries the auto-rotate bump the original animate loop applied.
  function update(dt) {
    if (orbit.autoRotate && !orbit.dragging) {
      orbit.goalTheta += dt * 0.24;
    }
    const damp = 1 - Math.exp(-9 * dt);
    orbit.theta = THREE.MathUtils.lerp(orbit.theta, orbit.goalTheta, damp);
    orbit.phi = THREE.MathUtils.lerp(orbit.phi, orbit.goalPhi, damp);
    orbit.radius = THREE.MathUtils.lerp(orbit.radius, orbit.goalRadius, damp);
    orbit.target.lerp(orbit.goalTarget, damp);
    applyCameraImmediate();
  }

  // goal: { theta?, phi?, radius?, target? } — target accepts a Vector3 or [x, y, z].
  function setGoal(goal = {}) {
    if (goal.theta !== undefined) orbit.goalTheta = goal.theta;
    if (goal.phi !== undefined) orbit.goalPhi = goal.phi;
    if (goal.radius !== undefined) orbit.goalRadius = goal.radius;
    if (goal.target !== undefined) {
      if (Array.isArray(goal.target))
        orbit.goalTarget.set(goal.target[0], goal.target[1], goal.target[2]);
      else orbit.goalTarget.copy(goal.target);
    }
  }

  // Jump straight to the current goal (the original snapImmediate branch of selectSpecies).
  function snap() {
    orbit.theta = orbit.goalTheta;
    orbit.phi = orbit.goalPhi;
    orbit.radius = orbit.goalRadius;
    orbit.target.copy(orbit.goalTarget);
    applyCameraImmediate();
  }

  function attachControls(dom) {
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    dom.addEventListener('pointerdown', (e) => {
      dom.setPointerCapture(e.pointerId);
      orbit.dragging = true;
      orbit.panning = e.button === 2 || e.shiftKey;
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;
    });
    dom.addEventListener('pointermove', (e) => {
      if (!orbit.dragging) return;
      const dx = e.clientX - orbit.lastX;
      const dy = e.clientY - orbit.lastY;
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;
      if (orbit.panning) {
        const forward = new THREE.Vector3()
          .subVectors(orbit.goalTarget, camera.position)
          .normalize();
        const right = new THREE.Vector3()
          .crossVectors(forward, new THREE.Vector3(0, 1, 0))
          .normalize();
        const up = new THREE.Vector3().crossVectors(right, forward).normalize();
        const panScale = orbit.goalRadius * 0.0012;
        orbit.goalTarget.addScaledVector(right, -dx * panScale);
        orbit.goalTarget.addScaledVector(up, dy * panScale);
        orbit.goalTarget.y = THREE.MathUtils.clamp(orbit.goalTarget.y, 0.3, 6.0);
      } else {
        orbit.goalTheta -= dx * 0.0065;
        orbit.goalPhi = THREE.MathUtils.clamp(orbit.goalPhi - dy * 0.0055, 0.16, 1.56);
      }
    });
    const endDrag = () => {
      orbit.dragging = false;
      orbit.panning = false;
    };
    dom.addEventListener('pointerup', endDrag);
    dom.addEventListener('pointercancel', endDrag);
    dom.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        orbit.goalRadius = THREE.MathUtils.clamp(
          orbit.goalRadius * (1 + e.deltaY * 0.0009),
          0.65,
          18.0,
        );
      },
      { passive: false },
    );
  }

  orbit.applyCameraImmediate = applyCameraImmediate;
  orbit.update = update;
  orbit.setGoal = setGoal;
  orbit.snap = snap;
  orbit.attachControls = attachControls;
  return orbit;
}

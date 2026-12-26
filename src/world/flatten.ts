/**
 * Draws a model with far fewer draw calls. The model library builds each model out of
 * hundreds of small meshes; a phone can afford a few dozen. Every static mesh that shares
 * a material and an animated parent is merged into one mesh. Parts that spin or swing on
 * their own are left exactly as they are.
 */
import type { BufferAttribute, BufferGeometry, Material, Matrix4, Object3D } from 'three';

type MeshLike = Object3D & { geometry?: BufferGeometry; material?: Material | Material[] };
type AnimationRecords = { windClusters?: unknown[]; windFruits?: unknown[]; idleParts?: unknown[] };

interface Part {
  geometry: BufferGeometry;
  matrix: Matrix4;
}

interface Bucket {
  material: Material;
  host: Object3D;
  parts: Part[];
  castShadow: boolean;
  receiveShadow: boolean;
  meshes: Object3D[];
}

/**
 * The parts that spin or swing on their own, such as a windmill's wheel. Wind sway is
 * left out on purpose: every leaf cluster is its own pivot, so keeping it would cost a
 * draw call per cluster. Swaying trees can come back later as a vertex effect.
 */
export function spinningObjects(records: AnimationRecords | undefined): Set<Object3D> {
  const objects = new Set<Object3D>();
  for (const record of records?.idleParts ?? []) {
    const mesh = (record as { mesh?: Object3D }).mesh;
    if (mesh) objects.add(mesh);
  }
  return objects;
}

/** Returns the geometries it created, so the caller can dispose them with the model. */
export function flatten(root: Object3D, keep: ReadonlySet<Object3D>): BufferGeometry[] {
  const THREE = window.THREE;
  root.updateMatrixWorld(true);
  const buckets = new Map<string, Bucket>();
  const inverse = new THREE.Matrix4();
  const relative = new THREE.Matrix4();

  root.traverse((object) => {
    const mesh = object as MeshLike;
    if (!(mesh as { isMesh?: boolean }).isMesh) return;
    if ((mesh as { isInstancedMesh?: boolean }).isInstancedMesh) return;
    if ((mesh as { isSkinnedMesh?: boolean }).isSkinnedMesh) return;
    if (keep.has(mesh) || !mesh.geometry || !mesh.material || Array.isArray(mesh.material)) return;

    let host: Object3D = root;
    for (let node: Object3D | null = mesh; node && node !== root; node = node.parent) {
      if (keep.has(node)) {
        host = node;
        break;
      }
    }
    inverse.copy(host.matrixWorld).invert();
    relative.multiplyMatrices(inverse, mesh.matrixWorld);
    const castShadow = (mesh as { castShadow?: boolean }).castShadow === true;
    const receiveShadow = (mesh as { receiveShadow?: boolean }).receiveShadow === true;
    const key = `${host.uuid}|${mesh.material.uuid}|${signature(mesh.geometry)}|${castShadow ? 1 : 0}${receiveShadow ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { material: mesh.material, host, parts: [], castShadow, receiveShadow, meshes: [] };
      buckets.set(key, bucket);
    }
    bucket.parts.push({ geometry: mesh.geometry, matrix: relative.clone() });
    bucket.meshes.push(mesh);
  });

  const created: BufferGeometry[] = [];
  for (const bucket of buckets.values()) {
    // A bucket of one gains nothing.
    if (bucket.parts.length < 2) continue;
    const merged = new THREE.Mesh(merge(bucket.parts), bucket.material);
    merged.castShadow = bucket.castShadow;
    merged.receiveShadow = bucket.receiveShadow;
    for (const mesh of bucket.meshes) mesh.removeFromParent();
    bucket.host.add(merged);
    created.push(merged.geometry);
  }
  return created;
}

function signature(geometry: BufferGeometry): string {
  return Object.keys(geometry.attributes)
    .sort()
    .map((name) => {
      const attribute = geometry.attributes[name] as BufferAttribute;
      return `${name}:${attribute.itemSize}:${attribute.normalized ? 1 : 0}`;
    })
    .join(',');
}

function merge(parts: Part[]): BufferGeometry {
  const THREE = window.THREE;
  const vertices = parts.reduce((sum, part) => sum + part.geometry.attributes.position.count, 0);
  const output = new THREE.BufferGeometry();
  const first = parts[0].geometry;
  const point = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();

  for (const name of Object.keys(first.attributes)) {
    const template = first.attributes[name] as BufferAttribute;
    const itemSize = template.itemSize;
    const ArrayType = template.array.constructor as new (length: number) => ArrayLike<number>;
    const array = new ArrayType(vertices * itemSize) as unknown as Record<number, number>;
    let offset = 0;
    for (const { geometry, matrix } of parts) {
      const attribute = geometry.attributes[name] as BufferAttribute;
      if (name === 'normal') normalMatrix.getNormalMatrix(matrix);
      for (let i = 0; i < attribute.count; i++) {
        if (name === 'position') {
          point.fromBufferAttribute(attribute, i).applyMatrix4(matrix);
          array[offset] = point.x;
          array[offset + 1] = point.y;
          array[offset + 2] = point.z;
        } else if (name === 'normal') {
          point.fromBufferAttribute(attribute, i).applyMatrix3(normalMatrix).normalize();
          array[offset] = point.x;
          array[offset + 1] = point.y;
          array[offset + 2] = point.z;
        } else {
          for (let c = 0; c < itemSize; c++) array[offset + c] = attribute.getComponent(i, c);
        }
        offset += itemSize;
      }
    }
    output.setAttribute(
      name,
      new THREE.BufferAttribute(
        array as unknown as ConstructorParameters<typeof THREE.BufferAttribute>[0],
        itemSize,
        template.normalized,
      ),
    );
  }

  const IndexArray = vertices > 65535 ? Uint32Array : Uint16Array;
  const indices = new IndexArray(
    parts.reduce(
      (sum, part) =>
        sum +
        (part.geometry.index ? part.geometry.index.count : part.geometry.attributes.position.count),
      0,
    ),
  );
  let at = 0;
  let base = 0;
  for (const { geometry, matrix } of parts) {
    const count = geometry.attributes.position.count;
    const flip = matrix.determinant() < 0;
    if (geometry.index) {
      const idx = geometry.index.array;
      for (let i = 0; i < geometry.index.count; i += 3) {
        const a = base + (idx[i] ?? 0);
        const b = base + (idx[i + 1] ?? 0);
        const c = base + (idx[i + 2] ?? 0);
        indices[at++] = a;
        indices[at++] = flip ? c : b;
        indices[at++] = flip ? b : c;
      }
    } else {
      for (let i = 0; i < count; i += 3) {
        indices[at++] = base + i;
        indices[at++] = base + (flip ? i + 2 : i + 1);
        indices[at++] = base + (flip ? i + 1 : i + 2);
      }
    }
    base += count;
  }
  output.setIndex(new THREE.BufferAttribute(indices, 1));
  output.computeBoundingSphere();
  return output;
}

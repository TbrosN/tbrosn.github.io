import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const KEEP_ATTRS = ["position", "normal", "uv"];

function isUnderDynamic(obj: THREE.Object3D, stopAt: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur && cur !== stopAt) {
    if (cur.userData.dynamic) return true;
    cur = cur.parent;
  }
  return false;
}

/**
 * Merge every static mesh under `root` into one mesh per material.
 *
 * Hand-built scenery is hundreds of tiny boxes and cylinders; drawing them one by
 * one is the main cost. Merging by material collapses that to a few dozen draw
 * calls. Merged meshes are expressed in `root`'s local space and added to `root`.
 * Subtrees flagged `userData.dynamic` (rides, NPCs) are left untouched.
 */
export function batchStatic(root: THREE.Object3D): number {
  root.updateMatrixWorld(true);
  const rootInv = root.matrixWorld.clone().invert();

  const groups = new Map<
    THREE.Material,
    { geos: THREE.BufferGeometry[]; cast: boolean; receive: boolean }
  >();
  const toRemove: THREE.Mesh[] = [];

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj instanceof THREE.InstancedMesh || obj instanceof THREE.SkinnedMesh) return;
    if (Array.isArray(obj.material)) return;
    if (isUnderDynamic(obj, root)) return;

    const g = obj.geometry.clone();
    for (const name of Object.keys(g.attributes)) {
      if (!KEEP_ATTRS.includes(name)) g.deleteAttribute(name);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      g.setAttribute(
        "uv",
        new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2),
      );
    }
    const local = rootInv.clone().multiply(obj.matrixWorld);
    g.applyMatrix4(local);
    // Mixed indexed / non-indexed geometries can't merge; normalise to non-indexed.
    const flat = g.index ? g.toNonIndexed() : g;
    if (flat !== g) g.dispose();

    let entry = groups.get(obj.material);
    if (!entry) {
      entry = { geos: [], cast: false, receive: false };
      groups.set(obj.material, entry);
    }
    entry.geos.push(flat);
    entry.cast ||= obj.castShadow;
    entry.receive ||= obj.receiveShadow;
    toRemove.push(obj);
  });

  for (const m of toRemove) {
    m.removeFromParent();
    m.geometry.dispose();
  }

  let count = 0;
  for (const [material, entry] of groups) {
    const merged = mergeGeometries(entry.geos, false);
    entry.geos.forEach((g) => g.dispose());
    if (!merged) continue;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = entry.cast;
    mesh.receiveShadow = entry.receive;
    mesh.matrixAutoUpdate = false;
    mesh.name = "batched";
    root.add(mesh);
    count++;
  }

  // Drop empty groups left behind so traversal stays cheap.
  const empties: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj !== root && obj.type === "Group" && obj.children.length === 0 && !obj.userData.dynamic) {
      empties.push(obj);
    }
  });
  empties.forEach((e) => e.removeFromParent());

  return count;
}

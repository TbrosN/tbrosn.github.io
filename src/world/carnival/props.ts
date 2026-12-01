import * as THREE from "three";
import {
  C,
  mat,
  glow,
  box,
  rbox,
  cyl,
  sphere,
  cone,
  rod,
  stripedMat,
  stripes,
  signTexture,
  catenary,
  rng,
  type SignOpts,
  type ColliderList,
} from "./kit";

// ---------------------------------------------------------------------------
// Instanced decorations (bulbs + bunting) collected from every prop, built once
// ---------------------------------------------------------------------------

export class Decor {
  private bulbs: { obj: THREE.Object3D; p: THREE.Vector3; c: number }[] = [];
  private flags: { obj: THREE.Object3D; p: THREE.Vector3; rotY: number; c: number }[] = [];

  /** Positions are local to `parent`; resolved in build() once layout is final. */
  addBulb(parent: THREE.Object3D, local: THREE.Vector3, c: number = C.bulb): void {
    this.bulbs.push({ obj: parent, p: local.clone(), c });
  }

  addFlag(parent: THREE.Object3D, local: THREE.Vector3, rotY: number, c: number): void {
    this.flags.push({ obj: parent, p: local.clone(), rotY, c });
  }

  build(root: THREE.Object3D): void {
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert();
    const m = new THREE.Matrix4();
    const rel = new THREE.Matrix4();
    const col = new THREE.Color();
    const toRoot = (obj: THREE.Object3D, p: THREE.Vector3) => {
      rel.multiplyMatrices(inv, obj.matrixWorld);
      return p.clone().applyMatrix4(rel);
    };

    if (this.bulbs.length) {
      const bulbs = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.075, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xffffff }),
        this.bulbs.length,
      );
      this.bulbs.forEach((b, i) => {
        const p = toRoot(b.obj, b.p);
        m.makeTranslation(p.x, p.y, p.z);
        bulbs.setMatrixAt(i, m);
        bulbs.setColorAt(i, col.setHex(b.c));
      });
      bulbs.computeBoundingSphere();
      root.add(bulbs);
    }

    if (this.flags.length) {
      const shape = new THREE.Shape();
      shape.moveTo(-0.17, 0);
      shape.lineTo(0.17, 0);
      shape.lineTo(0, -0.42);
      shape.closePath();
      const flags = new THREE.InstancedMesh(
        new THREE.ShapeGeometry(shape),
        new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.9 }),
        this.flags.length,
      );
      const q = new THREE.Quaternion();
      const pq = new THREE.Quaternion();
      const tmpP = new THREE.Vector3();
      const tmpS = new THREE.Vector3();
      const s = new THREE.Vector3(1, 1, 1);
      const r = rng(7);
      this.flags.forEach((f, i) => {
        const p = toRoot(f.obj, f.p);
        rel.multiplyMatrices(inv, f.obj.matrixWorld).decompose(tmpP, pq, tmpS);
        q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.3, f.rotY, 0));
        q.premultiply(pq);
        m.compose(p, q, s);
        flags.setMatrixAt(i, m);
        flags.setColorAt(i, col.setHex(f.c));
      });
      flags.castShadow = true;
      flags.computeBoundingSphere();
      root.add(flags);
    }
  }
}

const BULB_COLORS = [C.bulb, 0xffd27a, 0xff9e7a, 0xfff6e0];
const FLAG_COLORS = [C.red, C.gold, C.teal, C.cream, C.navy, C.pink];

/** Cable with bulbs and/or bunting between two carnival-local points. */
export function stringLights(
  parent: THREE.Object3D,
  decor: Decor,
  a: THREE.Vector3,
  b: THREE.Vector3,
  opts: { sag?: number; bulbs?: boolean; flags?: boolean; spacing?: number } = {},
): void {
  const sag = opts.sag ?? 0.6;
  const len = a.distanceTo(b);
  const spacing = opts.spacing ?? 0.7;
  const n = Math.max(3, Math.round(len / spacing));
  const pts = catenary(a, b, sag, n + 1);
  const curve = new THREE.CatmullRomCurve3(pts);
  const wire = new THREE.Mesh(
    new THREE.TubeGeometry(curve, Math.max(8, n * 2), 0.015, 4, false),
    mat(C.black, { rough: 0.6 }),
  );
  parent.add(wire);

  const dir = b.clone().sub(a);
  const rotY = -Math.atan2(dir.z, dir.x);
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    if (opts.bulbs !== false) {
      decor.addBulb(parent, p.clone().add(new THREE.Vector3(0, -0.08, 0)), BULB_COLORS[i % BULB_COLORS.length]);
    }
    if (opts.flags) {
      decor.addFlag(parent, p, rotY, FLAG_COLORS[i % FLAG_COLORS.length]);
    }
  }
}

// ---------------------------------------------------------------------------
// Booths
// ---------------------------------------------------------------------------

export interface BoothOpts {
  width?: number;
  depth?: number;
  a: number;
  b: number;
  trim: number;
  sign: SignOpts;
}

export interface BoothResult {
  group: THREE.Group;
  /** Where the vendor stands (local). */
  vendor: THREE.Vector3;
  counterY: number;
  counterZ: number;
  width: number;
  depth: number;
}

function scallops(
  parent: THREE.Object3D,
  width: number,
  r: number,
  a: THREE.Material,
  b: THREE.Material,
  x: number,
  y: number,
  z: number,
): void {
  const n = Math.max(2, Math.round(width / (r * 2)));
  const geo = new THREE.CircleGeometry(r, 10, Math.PI, Math.PI);
  const step = width / n;
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(geo, i % 2 === 0 ? a : b);
    m.position.set(x - width / 2 + step * (i + 0.5), y, z);
    m.castShadow = true;
    parent.add(m);
  }
}

/** Signboard with a painted face and a frame of bulbs. Faces +Z. */
export function signBoard(
  parent: THREE.Object3D,
  decor: Decor,
  sign: SignOpts,
  w: number,
  h: number,
  frame: number,
  x: number,
  y: number,
  z: number,
  bulbs = true,
): THREE.Mesh {
  parent.add(box(w, h, 0.12, mat(frame), x, y, z));
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(w - 0.14, h - 0.14),
    mat(0xffffff, { map: signTexture({ ...sign, width: 1024, height: Math.round(1024 * ((h - 0.14) / (w - 0.14))) }), rough: 0.55 }),
  );
  face.position.set(x, y, z + 0.065);
  parent.add(face);
  if (bulbs) {
    const n = Math.round(w / 0.3);
    for (let i = 0; i <= n; i++) {
      const bx = x - w / 2 + (w / n) * i;
      decor.addBulb(parent, new THREE.Vector3(bx, y + h / 2 + 0.02, z + 0.08), i % 2 ? C.bulb : 0xffc86b);
      decor.addBulb(parent, new THREE.Vector3(bx, y - h / 2 - 0.02, z + 0.08), i % 2 ? 0xffc86b : C.bulb);
    }
  }
  return face;
}

export function booth(decor: Decor, colliders: ColliderList, o: BoothOpts): BoothResult {
  const g = new THREE.Group();
  const W = o.width ?? 4.2;
  const D = o.depth ?? 2.6;
  const H = 2.6;
  const wood = mat(C.wood, { rough: 0.85 });
  const woodDark = mat(C.woodDark, { rough: 0.9 });
  const primary = mat(o.a);
  const trim = mat(o.trim, { rough: 0.5 });

  g.add(box(W + 0.3, 0.15, D + 0.3, woodDark, 0, 0.075, 0));
  // Back wall: cream with painted stripes, sides solid
  g.add(box(W, H, 0.1, stripedMat(o.a, C.cream, Math.round(W * 1.5)), 0, H / 2 + 0.15, -D / 2));
  // Side walls run up to meet the sloped awning so there's no gap under the roof
  const roofAt = (z: number) => H + 0.42 - Math.tan(0.22) * (z - 0.3) - 0.02;
  const side = new THREE.Shape();
  side.moveTo(-D / 2, 0.15);
  side.lineTo(D / 2, 0.15);
  side.lineTo(D / 2, roofAt(D / 2));
  side.lineTo(-D / 2, roofAt(-D / 2));
  side.closePath();
  const sideGeo = new THREE.ExtrudeGeometry(side, { depth: 0.1, bevelEnabled: false });
  sideGeo.rotateY(-Math.PI / 2);
  for (const x of [-W / 2 + 0.05, W / 2 + 0.05]) {
    // Extrusion runs toward -X, so offset by half the wall thickness
    const wall = new THREE.Mesh(sideGeo, primary);
    wall.position.x = x;
    wall.castShadow = wall.receiveShadow = true;
    g.add(wall);
  }
  // Back gable panel above the striped wall
  const gableH = roofAt(-D / 2) - (H + 0.15);
  g.add(box(W, gableH, 0.1, primary, 0, H + 0.15 + gableH / 2, -D / 2));

  // Counter
  const counterZ = D / 2 - 0.06;
  g.add(box(W, 1.0, 0.1, stripedMat(o.a, o.b, Math.round(W * 1.4)), 0, 0.65, counterZ));
  g.add(box(W + 0.04, 0.12, 0.14, trim, 0, 0.21, counterZ));
  g.add(box(W + 0.24, 0.07, 0.55, wood, 0, 1.19, counterZ - 0.12));

  // Front posts
  for (const x of [-W / 2, W / 2]) {
    g.add(cyl(0.065, 0.065, H + 0.45, trim, x, (H + 0.45) / 2 + 0.15, D / 2, 10));
    g.add(sphere(0.1, mat(C.gold, { rough: 0.35, metal: 0.4 }), x, H + 0.68, D / 2, 10, 8));
  }

  // Sloped striped awning
  const awnD = D + 0.9;
  const tilt = 0.22;
  const awn = box(W + 0.5, 0.06, awnD, stripedMat(o.a, o.b, Math.round(W * 1.3)), 0, H + 0.42, 0.3);
  awn.rotation.x = tilt;
  g.add(awn);
  const frontY = H + 0.42 - Math.sin(tilt) * (awnD / 2) - 0.03;
  const frontZ = 0.3 + Math.cos(tilt) * (awnD / 2);
  scallops(g, W + 0.5, 0.17, primary, mat(o.b), 0, frontY, frontZ + 0.01);
  // Bulbs along the awning edge
  const nb = Math.round((W + 0.4) / 0.35);
  for (let i = 0; i <= nb; i++) {
    decor.addBulb(g, new THREE.Vector3(-W / 2 - 0.2 + ((W + 0.4) / nb) * i, frontY - 0.2, frontZ + 0.02), BULB_COLORS[i % 4]);
  }

  // Sign on top
  signBoard(g, decor, o.sign, W * 0.82, 0.95, o.trim, 0, H + 1.35, -D / 2 + 0.25);
  // Back shelf
  g.add(box(W - 0.3, 0.05, 0.3, wood, 0, 1.75, -D / 2 + 0.2));

  colliders.add(g, new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(W + 0.4, 3, D + 0.4));

  return {
    group: g,
    vendor: new THREE.Vector3(0, 0.15, -0.35),
    counterY: 1.225,
    counterZ: counterZ - 0.12,
    width: W,
    depth: D,
  };
}

// ---------------------------------------------------------------------------
// Push-cart with umbrella
// ---------------------------------------------------------------------------

export interface CartOpts {
  a: number;
  b: number;
  trim: number;
  sign: SignOpts;
}

export function cart(decor: Decor, colliders: ColliderList, o: CartOpts): BoothResult {
  const g = new THREE.Group();
  const body = mat(o.a, { rough: 0.5 });
  const trim = mat(o.trim, { rough: 0.45 });
  const iron = mat(C.iron, { rough: 0.5, metal: 0.4 });

  g.add(rbox(2.4, 0.95, 1.2, 0.08, body, 0, 0.95, 0));
  g.add(box(2.5, 0.1, 1.3, trim, 0, 0.45, 0));
  g.add(box(2.6, 0.07, 1.4, mat(C.wood, { rough: 0.85 }), 0, 1.46, 0));
  signBoard(g, decor, o.sign, 2.1, 0.6, o.trim, 0, 0.98, 0.6, false);

  // Wheels
  for (const z of [-0.66, 0.66]) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 8, 24), iron);
    wheel.position.set(-0.55, 0.45, z);
    wheel.castShadow = true;
    g.add(wheel);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI;
      const s = rod(
        new THREE.Vector3(-0.55 + Math.cos(a) * 0.4, 0.45 + Math.sin(a) * 0.4, z),
        new THREE.Vector3(-0.55 - Math.cos(a) * 0.4, 0.45 - Math.sin(a) * 0.4, z),
        0.02,
        iron,
        5,
      );
      g.add(s);
    }
    g.add(cyl(0.07, 0.07, 0.06, trim, -0.55, 0.45, z, 8).rotateX(Math.PI / 2));
  }
  // Legs + handle
  g.add(cyl(0.05, 0.05, 0.45, iron, 1.0, 0.22, 0.45, 6));
  g.add(cyl(0.05, 0.05, 0.45, iron, 1.0, 0.22, -0.45, 6));
  g.add(rod(new THREE.Vector3(1.2, 1.2, 0.4), new THREE.Vector3(1.6, 1.25, 0.4), 0.03, iron));
  g.add(rod(new THREE.Vector3(1.2, 1.2, -0.4), new THREE.Vector3(1.6, 1.25, -0.4), 0.03, iron));
  g.add(rod(new THREE.Vector3(1.6, 1.25, -0.42), new THREE.Vector3(1.6, 1.25, 0.42), 0.035, trim));

  // Umbrella
  g.add(cyl(0.035, 0.035, 2.0, iron, 0.2, 2.45, -0.3, 6));
  const canopy = new THREE.Mesh(
    new THREE.ConeGeometry(1.7, 0.6, 16, 1, true),
    mat(0xffffff, { map: stripes(o.a, o.b, 8), rough: 0.8, side: THREE.DoubleSide }),
  );
  canopy.position.set(0.2, 3.5, -0.3);
  canopy.castShadow = true;
  g.add(canopy, sphere(0.07, mat(C.gold, { metal: 0.4, rough: 0.4 }), 0.2, 3.84, -0.3, 8, 6));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    decor.addBulb(g, new THREE.Vector3(0.2 + Math.cos(a) * 1.68, 3.15, -0.3 + Math.sin(a) * 1.68), BULB_COLORS[i % 4]);
  }

  colliders.add(g, new THREE.Vector3(0.2, 1.2, -0.4), new THREE.Vector3(3.4, 2.4, 2.4));

  return {
    group: g,
    vendor: new THREE.Vector3(0, 0, -1.05),
    counterY: 1.5,
    counterZ: 0,
    width: 2.4,
    depth: 1.2,
  };
}

// ---------------------------------------------------------------------------
// Street furniture
// ---------------------------------------------------------------------------

export function lampPost(_decor: Decor, colliders: ColliderList, h = 4.4): THREE.Group {
  const g = new THREE.Group();
  const iron = mat(C.iron, { rough: 0.45, metal: 0.5 });
  g.add(cyl(0.22, 0.28, 0.4, iron, 0, 0.2, 0, 10));
  g.add(cyl(0.07, 0.09, h, iron, 0, h / 2 + 0.2, 0, 8));
  g.add(cyl(0.12, 0.12, 0.12, mat(C.gold, { metal: 0.5, rough: 0.4 }), 0, 1.0, 0, 10));
  g.add(sphere(0.26, glow(0xfff2cf), 0, h + 0.5, 0, 14, 10));
  g.add(cone(0.24, 0.22, iron, 0, h + 0.82, 0, 10));
  g.add(cyl(0.1, 0.12, 0.12, iron, 0, h + 0.22, 0, 10));
  colliders.add(g, new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(0.5, 3, 0.5));
  g.userData.top = new THREE.Vector3(0, h + 0.05, 0);
  return g;
}

export function bench(colliders: ColliderList): THREE.Group {
  const g = new THREE.Group();
  const wood = mat(C.wood, { rough: 0.85 });
  const iron = mat(C.iron, { rough: 0.5, metal: 0.4 });
  for (let i = 0; i < 3; i++) g.add(box(1.8, 0.05, 0.12, wood, 0, 0.45, -0.15 + i * 0.15));
  for (let i = 0; i < 2; i++) {
    const s = box(1.8, 0.12, 0.04, wood, 0, 0.65 + i * 0.17, -0.27);
    s.rotation.x = -0.15;
    g.add(s);
  }
  for (const x of [-0.75, 0.75]) {
    g.add(box(0.06, 0.45, 0.4, iron, x, 0.225, 0));
    g.add(box(0.06, 0.5, 0.05, iron, x, 0.7, -0.28));
  }
  colliders.add(g, new THREE.Vector3(0, 0.5, -0.05), new THREE.Vector3(1.9, 1, 0.6));
  return g;
}

export function trashCan(colliders: ColliderList): THREE.Group {
  const g = new THREE.Group();
  g.add(cyl(0.32, 0.28, 0.95, stripedMat(C.red, C.cream, 3), 0, 0.48, 0, 14));
  g.add(cyl(0.35, 0.35, 0.06, mat(C.iron, { metal: 0.4, rough: 0.5 }), 0, 0.98, 0, 14));
  colliders.add(g, new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(0.7, 1, 0.7));
  return g;
}

export function hayBale(colliders: ColliderList): THREE.Group {
  const g = new THREE.Group();
  g.add(rbox(1.1, 0.5, 0.6, 0.08, mat(0xe3c268, { rough: 1, flat: true }), 0, 0.25, 0));
  for (const x of [-0.25, 0.25]) g.add(box(0.03, 0.52, 0.62, mat(0xb08a3e), x, 0.25, 0));
  colliders.add(g, new THREE.Vector3(0, 0.3, 0), new THREE.Vector3(1.1, 0.6, 0.6));
  return g;
}

export function crate(size = 0.6): THREE.Group {
  const g = new THREE.Group();
  g.add(box(size, size, size, mat(0xb88552, { rough: 0.9 }), 0, size / 2, 0));
  const edge = mat(C.woodDark);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    g.add(box(0.06, size + 0.01, 0.06, edge, (x * size) / 2, size / 2, (z * size) / 2));
  }
  return g;
}

export function balloons(count: number, seed: number, height = 2.6): THREE.Group {
  const g = new THREE.Group();
  const r = rng(seed);
  const colors = [C.red, C.gold, C.teal, C.pink, C.purple, C.orange, 0x5aa9e6];
  const string = mat(0xeeeeee, { rough: 0.9 });
  for (let i = 0; i < count; i++) {
    const top = new THREE.Vector3((r() - 0.5) * 0.8, height + r() * 0.8, (r() - 0.5) * 0.8);
    const b = sphere(0.24, mat(colors[i % colors.length], { rough: 0.25 }), top.x, top.y, top.z, 14, 10);
    b.scale.set(1, 1.18, 1);
    g.add(b, cone(0.04, 0.06, b.material as THREE.Material, top.x, top.y - 0.3, top.z, 6));
    g.add(rod(new THREE.Vector3(0, 0, 0), top.clone().add(new THREE.Vector3(0, -0.32, 0)), 0.006, string, 3));
  }
  return g;
}

// ---------------------------------------------------------------------------
// Nature
// ---------------------------------------------------------------------------

const LEAF = [0x5c9e48, 0x4b8a3e, 0x6db352, 0x3f7a3a];

export function tree(seed: number): THREE.Group {
  const r = rng(seed);
  const g = new THREE.Group();
  const s = 0.8 + r() * 0.7;
  if (r() < 0.35) {
    // Pine
    g.add(cyl(0.18 * s, 0.25 * s, 1.4 * s, mat(0x6b4a33, { flat: true }), 0, 0.7 * s, 0, 6));
    const leaf = mat(0x3d7a4a, { flat: true, rough: 0.9 });
    for (let i = 0; i < 3; i++) {
      g.add(cone((1.8 - i * 0.45) * s, 2.0 * s, leaf, 0, (1.8 + i * 1.1) * s, 0, 7));
    }
  } else {
    g.add(cyl(0.18 * s, 0.26 * s, 2.0 * s, mat(0x6b4a33, { flat: true }), 0, 1.0 * s, 0, 6));
    const blobs = 2 + Math.floor(r() * 3);
    for (let i = 0; i < blobs; i++) {
      const rad = (0.9 + r() * 0.7) * s;
      const m = new THREE.Mesh(
        new THREE.IcosahedronGeometry(rad, 0),
        mat(LEAF[Math.floor(r() * LEAF.length)], { flat: true, rough: 0.9 }),
      );
      m.position.set((r() - 0.5) * 1.4 * s, (2.4 + r() * 1.4) * s, (r() - 0.5) * 1.4 * s);
      m.rotation.set(r() * 3, r() * 3, r() * 3);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    }
  }
  return g;
}

export function cloud(seed: number): THREE.Group {
  const r = rng(seed);
  const g = new THREE.Group();
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xfff1e0, emissiveIntensity: 0.55, fog: false, flatShading: true });
  const n = 4 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(3 + r() * 3, 1), m);
    s.position.set((i - n / 2) * 3.2 + r() * 2, r() * 2, (r() - 0.5) * 4);
    s.scale.y = 0.6;
    g.add(s);
  }
  return g;
}

// ---------------------------------------------------------------------------
// Landmarks
// ---------------------------------------------------------------------------

/** Ring of thin boxes approximating a round obstacle. */
export function roundCollider(
  colliders: ColliderList,
  parent: THREE.Object3D,
  r: number,
  h: number,
  segments = 12,
): void {
  const seg = 2 * r * Math.sin(Math.PI / segments) + 0.2;
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const f = new THREE.Object3D();
    f.position.set(Math.sin(a) * (r - 0.4), 0, Math.cos(a) * (r - 0.4));
    f.rotation.y = a;
    parent.add(f);
    colliders.add(f, new THREE.Vector3(0, h / 2, 0), new THREE.Vector3(seg, h, 0.8));
  }
}

export function bigTop(decor: Decor, colliders: ColliderList): THREE.Group {
  const g = new THREE.Group();
  const R = 8;
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(R, R, 4, 32, 1, true),
    mat(0xffffff, { map: stripes(C.red, C.cream, 12), rough: 0.85, side: THREE.DoubleSide }),
  );
  wall.position.y = 2;
  wall.castShadow = wall.receiveShadow = true;
  g.add(wall);
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(R + 0.8, 6, 32, 1, true),
    mat(0xffffff, { map: stripes(C.red, C.cream, 12), rough: 0.85, side: THREE.DoubleSide }),
  );
  roof.position.y = 4 + 3;
  roof.castShadow = true;
  g.add(roof);
  scallopRing(g, R + 0.8, 4.0, 0.3, mat(C.red), mat(C.gold), 40);
  g.add(cyl(0.12, 0.12, 2.4, mat(C.gold, { metal: 0.4, rough: 0.4 }), 0, 10.6, 0, 8));
  const pennant = cone(0.35, 1.3, mat(C.gold, { side: THREE.DoubleSide }), 0.65, 11.5, 0, 3);
  pennant.rotation.z = -Math.PI / 2;
  pennant.scale.z = 0.1;
  g.add(pennant);

  // Entrance on the +Z side
  g.add(box(2.6, 3.2, 0.3, mat(0x2a1414), 0, 1.6, R - 0.05));
  for (const x of [-1.5, 1.5]) {
    const flap = box(1.1, 3.4, 0.08, mat(C.red), x, 1.7, R + 0.25);
    flap.rotation.y = x > 0 ? -0.5 : 0.5;
    g.add(flap);
  }
  signBoard(g, decor, { title: "Big Top", subtitle: "Closed for rehearsal", bg: C.cream, fg: C.redDark }, 3.4, 0.9, C.gold, 0, 3.9, R + 0.35);

  // Guy ropes
  const rope = mat(0xd8c7a0, { rough: 1 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + 0.1;
    if (Math.abs(Math.sin(a / 2 - Math.PI / 2)) < 0.15) continue;
    const top = new THREE.Vector3(Math.sin(a) * (R + 0.6), 4.1, Math.cos(a) * (R + 0.6));
    const peg = new THREE.Vector3(Math.sin(a) * (R + 3), 0.1, Math.cos(a) * (R + 3));
    g.add(rod(top, peg, 0.025, rope, 4));
    g.add(cyl(0.06, 0.04, 0.3, mat(C.woodDark), peg.x, 0.15, peg.z, 5));
  }
  // Bunting from the peak
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    stringLights(g, decor, new THREE.Vector3(0, 9.8, 0), new THREE.Vector3(Math.sin(a) * (R + 0.7), 4.2, Math.cos(a) * (R + 0.7)), {
      sag: 0.4,
      flags: true,
      bulbs: false,
      spacing: 0.9,
    });
  }
  roundCollider(colliders, g, R + 0.6, 5, 16);
  return g;
}

export function scallopRing(
  parent: THREE.Object3D,
  r: number,
  y: number,
  size: number,
  a: THREE.Material,
  b: THREE.Material,
  n: number,
): void {
  const geo = new THREE.CircleGeometry(size, 10, Math.PI, Math.PI);
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2;
    const m = new THREE.Mesh(geo, i % 2 ? a : b);
    m.position.set(Math.sin(ang) * r, y, Math.cos(ang) * r);
    m.rotation.y = ang;
    m.castShadow = true;
    parent.add(m);
  }
}

export function entranceArch(decor: Decor, colliders: ColliderList): THREE.Group {
  const g = new THREE.Group();
  const span = 3.4;
  for (const x of [-span, span]) {
    g.add(cyl(0.38, 0.45, 0.5, mat(C.woodDark), x, 0.25, 0, 12));
    g.add(cyl(0.3, 0.3, 6, stripedMat(C.red, C.cream, 4), x, 3.25, 0, 16));
    g.add(sphere(0.42, mat(C.gold, { metal: 0.45, rough: 0.35 }), x, 6.5, 0, 14, 10));
    colliders.add(g, new THREE.Vector3(x, 2, 0), new THREE.Vector3(1, 4, 1));
  }
  const arch = new THREE.Mesh(new THREE.TorusGeometry(span, 0.16, 8, 32, Math.PI), mat(C.gold, { metal: 0.4, rough: 0.4 }));
  arch.position.y = 5.2;
  arch.castShadow = true;
  g.add(arch);
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI;
    decor.addBulb(g, new THREE.Vector3(Math.cos(a) * span, 5.2 + Math.sin(a) * span - 0.22, 0.12), BULB_COLORS[i % 4]);
  }
  // Sign readable from inside (-Z) and outside (+Z)
  const sign: SignOpts = { title: "Welcome to the Carnival", bg: C.redDark, fg: C.cream, accent: C.gold };
  const inner = new THREE.Group();
  inner.rotation.y = Math.PI;
  g.add(inner);
  signBoard(inner, decor, sign, 6.2, 1.1, C.gold, 0, 6.1, 0.08);
  signBoard(g, decor, sign, 6.2, 1.1, C.gold, 0, 6.1, 0.08);

  // Velvet rope across the gate (the fair is in here!)
  const brass = mat(C.gold, { metal: 0.6, rough: 0.3 });
  const xs = [-2.4, 0, 2.4];
  for (const x of xs) {
    g.add(cyl(0.18, 0.22, 0.06, brass, x, 0.03, -0.6, 12));
    g.add(cyl(0.04, 0.04, 1.0, brass, x, 0.5, -0.6, 8));
    g.add(sphere(0.07, brass, x, 1.04, -0.6, 8, 6));
  }
  const velvet = mat(0x8e1f2a, { rough: 0.9 });
  for (let i = 0; i < xs.length - 1; i++) {
    const pts = catenary(new THREE.Vector3(xs[i], 0.95, -0.6), new THREE.Vector3(xs[i + 1], 0.95, -0.6), 0.25, 10);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.035, 6), velvet));
  }
  colliders.add(g, new THREE.Vector3(0, 2, -0.6), new THREE.Vector3(span * 2, 4, 1));
  return g;
}

/** Picket fence ring with a gap for the entrance at +Z. */
export function fenceRing(colliders: ColliderList, radius: number, gapHalfWidth: number): THREE.Group {
  const g = new THREE.Group();
  const white = mat(0xf6efe2, { rough: 0.8 });
  const post = mat(0xe6dccb, { rough: 0.8 });
  const segs = 72;
  const gapAngle = Math.asin(gapHalfWidth / radius);
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    // Angle 0 points to +Z
    const inGap = (a: number) => Math.min(a, Math.PI * 2 - a) < gapAngle;
    if (inGap(a0) || inGap(a1)) continue;
    const p0 = new THREE.Vector3(Math.sin(a0) * radius, 0, Math.cos(a0) * radius);
    const p1 = new THREE.Vector3(Math.sin(a1) * radius, 0, Math.cos(a1) * radius);
    const seg = new THREE.Group();
    seg.position.copy(p0).add(p1).multiplyScalar(0.5);
    seg.rotation.y = Math.atan2(p1.x - p0.x, p1.z - p0.z) - Math.PI / 2;
    const len = p0.distanceTo(p1);
    seg.add(box(len, 0.08, 0.05, white, 0, 0.35, 0));
    seg.add(box(len, 0.08, 0.05, white, 0, 0.85, 0));
    const n = Math.floor(len / 0.22);
    for (let k = 0; k < n; k++) {
      const x = -len / 2 + (k + 0.5) * (len / n);
      seg.add(box(0.1, 1.05, 0.03, white, x, 0.53, 0.04));
      const tip = cone(0.07, 0.12, white, x, 1.11, 0.04, 4);
      tip.rotation.y = Math.PI / 4;
      tip.scale.z = 0.3;
      seg.add(tip);
    }
    seg.add(box(0.14, 1.25, 0.14, post, -len / 2, 0.62, 0));
    g.add(seg);
    colliders.add(seg, new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(len + 0.2, 3, 0.6));
  }
  return g;
}

// ---------------------------------------------------------------------------
// Fillers
// ---------------------------------------------------------------------------

function strengthScaleTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  const bands = ["#c9333f", "#e9793d", "#f1b43c", "#9fd36b", "#2a9d8f", "#27406b", "#7a4fa3"];
  const h = 512 / bands.length;
  bands.forEach((b, i) => {
    ctx.fillStyle = b;
    ctx.fillRect(0, i * h, 64, h);
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillRect(8, i * h + h / 2 - 2, 48, 4);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** "Test your strength" high striker. Faces +Z. */
export function highStriker(decor: Decor, colliders: ColliderList): THREE.Group {
  const g = new THREE.Group();
  const wood = mat(C.wood, { rough: 0.85 });
  const red = mat(C.red, { rough: 0.5 });
  const brass = mat(C.gold, { metal: 0.6, rough: 0.3 });
  g.add(box(1.8, 0.3, 1.4, mat(C.woodDark), 0, 0.15, 0));
  g.add(box(0.7, 0.2, 0.5, red, 0, 0.4, 0.35));
  g.add(cyl(0.16, 0.18, 0.1, mat(C.black), 0, 0.55, 0.35, 12));
  const tower = box(0.5, 6.4, 0.18, mat(0xffffff, { map: strengthScaleTexture(), rough: 0.7 }), 0, 3.5, -0.3);
  g.add(tower);
  g.add(box(0.62, 6.4, 0.1, wood, 0, 3.5, -0.42));
  g.add(cyl(0.025, 0.025, 6.3, mat(0xd6d9de, { metal: 0.8, rough: 0.25 }), 0, 3.5, -0.16, 6));
  const puck = cyl(0.1, 0.1, 0.14, red, 0, 1.4, -0.16, 12);
  g.add(puck);
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), brass);
  bell.position.set(0, 6.75, -0.2);
  g.add(bell, sphere(0.06, brass, 0, 7.05, -0.2, 8, 6));
  signBoard(g, decor, { title: "Test Your Strength", bg: C.cream, fg: C.redDark, accent: C.gold }, 2.3, 0.55, C.gold, 0, 7.45, -0.3);
  // Mallet leaning on the base
  const mallet = new THREE.Group();
  mallet.add(cyl(0.03, 0.035, 1.1, wood, 0, 0.55, 0, 6));
  const head = cyl(0.12, 0.12, 0.35, mat(0x7a4a2a, { rough: 0.8 }), 0, 1.1, 0, 10);
  head.rotation.z = Math.PI / 2;
  mallet.add(head);
  mallet.position.set(0.95, 0.3, 0.45);
  mallet.rotation.z = 0.35;
  g.add(mallet);
  for (let i = 0; i < 12; i++) {
    decor.addBulb(g, new THREE.Vector3(-0.34, 0.6 + i * 0.52, -0.25), i % 2 ? C.bulb : 0xff9e7a);
    decor.addBulb(g, new THREE.Vector3(0.34, 0.6 + i * 0.52, -0.25), i % 2 ? 0xff9e7a : C.bulb);
  }
  colliders.add(g, new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(1.9, 3, 1.5));
  return g;
}

export function picnicTable(colliders: ColliderList, a: number, b: number): THREE.Group {
  const g = new THREE.Group();
  const wood = mat(0xb88552, { rough: 0.9 });
  g.add(box(1.8, 0.06, 0.8, wood, 0, 0.75, 0));
  for (const z of [-0.65, 0.65]) g.add(box(1.8, 0.05, 0.28, wood, 0, 0.45, z));
  for (const x of [-0.7, 0.7]) {
    const l1 = box(0.07, 0.95, 0.07, wood, x, 0.4, 0);
    l1.rotation.x = 0.75;
    const l2 = box(0.07, 0.95, 0.07, wood, x, 0.4, 0);
    l2.rotation.x = -0.75;
    g.add(l1, l2, box(0.07, 0.05, 1.5, wood, x, 0.4, 0));
  }
  g.add(cyl(0.03, 0.03, 2.6, mat(0xeeeeee), 0, 1.3, 0, 6));
  const canopy = new THREE.Mesh(
    new THREE.ConeGeometry(1.5, 0.5, 12, 1, true),
    mat(0xffffff, { map: stripes(a, b, 6), side: THREE.DoubleSide, rough: 0.8 }),
  );
  canopy.position.y = 2.55;
  canopy.castShadow = true;
  g.add(canopy);
  colliders.add(g, new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(1.9, 1, 1.7));
  return g;
}

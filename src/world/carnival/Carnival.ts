import * as THREE from "three";
import {
  U,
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
  noiseTexture,
  loadSignFonts,
  rng,
  ColliderList,
  markDynamic,
} from "./kit";
import {
  Decor,
  booth,
  cart,
  lampPost,
  bench,
  trashCan,
  hayBale,
  crate,
  balloons,
  tree,
  cloud,
  bigTop,
  entranceArch,
  fenceRing,
  stringLights,
  roundCollider,
  signBoard,
  highStriker,
  picnicTable,
  type BoothResult,
} from "./props";
import { ferrisWheel, carousel, type Ride } from "./rides";
import { Character, type CharacterStyle } from "./Character";
import { batchStatic } from "./batcher";

/** Direction *towards* the sun (world space). Low, warm, from the south-west. */
export const SUN_DIR = new THREE.Vector3(-0.55, 0.52, 0.66).normalize();
export const SKY = {
  top: 0x4f86cf,
  horizon: 0xf6d7ae,
  ground: 0xd9c2a0,
};
export const FENCE_RADIUS = 36;

export interface CarnivalBuild {
  root: THREE.Group;
  characters: Map<string, Character>;
  colliders: ColliderList;
  update(dt: number, playerWorld: THREE.Vector3 | null): void;
}

const faceCenter = (x: number, z: number) => Math.atan2(-x, -z);

function place<T extends THREE.Object3D>(parent: THREE.Object3D, obj: T, x: number, z: number, rotY = 0, y = 0): T {
  obj.position.set(x, y, z);
  obj.rotation.y = rotY;
  parent.add(obj);
  return obj;
}

// ---------------------------------------------------------------------------
// Vendors
// ---------------------------------------------------------------------------

const SKIN = [0xf1c6a5, 0xc68e65, 0xf3d0b0, 0xe8b48f, 0xb97a50, 0xf6d2bb, 0x8d5a3b];

const STYLES: Record<string, CharacterStyle> = {
  NPCCaricature: {
    skin: SKIN[0], shirt: 0xf4efe6, pants: C.navy, hair: 0x3b2a20, hairStyle: "long",
    hat: "beret", hatColor: C.purple, apron: C.teal,
  },
  NPCDARC: {
    skin: SKIN[1], shirt: C.teal, pants: 0x2b2f3a, hair: 0x1d1715, glasses: true,
  },
  NPCCrossyRoad: {
    skin: SKIN[2], shirt: C.green, pants: 0x3a4a6a, hair: 0x6b4a2e, hat: "cap", hatColor: C.gold, hatBand: C.red,
  },
  NPCCottonCandy: {
    skin: SKIN[3], shirt: C.pink, pants: 0x4a3f5c, hair: 0xc9773d, hairStyle: "bun",
    hat: "paper", hatColor: C.white, hatBand: C.pink, apron: C.white,
  },
  NPCKebabCart: {
    skin: SKIN[4], shirt: 0xf7f3ea, pants: 0x2b2f3a, hair: 0x2a1d16, beard: true,
    hat: "chef", hatColor: C.white, apron: C.red,
  },
  NPCIceCreamStand: {
    skin: SKIN[5], shirt: C.mint, pants: 0x3a4a6a, hair: 0xe2b860,
    hat: "paper", hatColor: C.white, hatBand: C.pink, apron: C.pink, bowtie: C.red,
  },
  NPCCarousel: {
    skin: SKIN[0], shirt: C.red, pants: 0x1c1c22, hair: 0xa8a8a8, beard: true,
    hat: "top", hatColor: C.black, hatBand: C.gold, bowtie: C.gold,
  },
  NPCFerrisWheel: {
    skin: SKIN[6], shirt: C.navy, pants: 0x2b2f3a, hair: 0x1d1715, hat: "cap", hatColor: C.red, hatBand: C.cream,
  },
};

function addVendor(
  chars: Map<string, Character>,
  stand: BoothResult,
  name: string,
): Character {
  const c = new Character(name, STYLES[name]);
  c.root.position.copy(stand.vendor);
  stand.group.add(c.root);
  chars.set(name, c);
  return c;
}

// ---------------------------------------------------------------------------
// Booth dressing
// ---------------------------------------------------------------------------

function doodleTexture(seed: number): THREE.CanvasTexture {
  const r = rng(seed);
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 160;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#f7f2e6";
  ctx.fillRect(0, 0, 128, 160);
  ctx.strokeStyle = "#222";
  ctx.lineWidth = 3;
  const hw = 34 + r() * 14;
  const hh = 44 + r() * 10;
  ctx.beginPath();
  ctx.ellipse(64, 72, hw, hh, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#222";
  const eyeR = 5 + r() * 6;
  ctx.beginPath();
  ctx.arc(50, 64, eyeR, 0, Math.PI * 2);
  ctx.arc(78, 64, eyeR, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(64, 88, 16 + r() * 8, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(30, 40);
  ctx.quadraticCurveTo(64, 5 - r() * 10, 98, 40);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function caricatureDressing(b: BoothResult): void {
  const g = b.group;
  const frameMat = mat(C.gold, { metal: 0.4, rough: 0.4 });
  const loader = new THREE.TextureLoader();
  const sample = loader.load("/textures/caricature-sample.jpg");
  sample.colorSpace = THREE.SRGBColorSpace;
  const sampleMat = new THREE.MeshStandardMaterial({ map: sample, roughness: 0.8 });

  // Frames on the back wall
  const frames: [number, number, number, THREE.Material][] = [
    [-1.3, 2.25, 0.75, new THREE.MeshStandardMaterial({ map: doodleTexture(3), roughness: 0.85 })],
    [0, 2.35, 1.0, sampleMat],
    [1.3, 2.25, 0.75, new THREE.MeshStandardMaterial({ map: doodleTexture(9), roughness: 0.85 })],
  ];
  for (const [x, y, h, m] of frames) {
    const w = h * 0.75;
    g.add(box(w + 0.1, h + 0.1, 0.05, frameMat, x, y, -b.depth / 2 + 0.08));
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    pic.position.set(x, y, -b.depth / 2 + 0.111);
    g.add(pic);
  }

  // Easel out front with the showcase portrait
  const easel = new THREE.Group();
  const wood = mat(C.wood);
  easel.add(rod(new THREE.Vector3(-0.4, 0, 0.25), new THREE.Vector3(0, 2.1, 0), 0.03, wood));
  easel.add(rod(new THREE.Vector3(0.4, 0, 0.25), new THREE.Vector3(0, 2.1, 0), 0.03, wood));
  easel.add(rod(new THREE.Vector3(0, 0, -0.45), new THREE.Vector3(0, 2.0, 0.02), 0.03, wood));
  easel.add(box(0.9, 0.05, 0.12, wood, 0, 0.82, 0.18));
  const canvasBoard = box(0.86, 1.15, 0.04, mat(0xf7f2e6), 0, 1.42, 0.17);
  canvasBoard.rotation.x = -0.1;
  easel.add(canvasBoard);
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.08), sampleMat);
  pic.position.set(0, 1.42, 0.195);
  pic.rotation.x = -0.1;
  easel.add(pic);
  easel.position.set(b.width / 2 + 0.85, 0, b.depth / 2 + 0.6);
  easel.rotation.y = -0.4;
  g.add(easel);

  // Paint pots + brushes on the counter
  const pots = [C.red, C.teal, C.gold, C.purple];
  pots.forEach((c, i) => {
    g.add(cyl(0.07, 0.06, 0.12, mat(c, { rough: 0.4 }), -1.4 + i * 0.2, b.counterY + 0.06, b.counterZ, 10));
  });
  g.add(cyl(0.06, 0.06, 0.16, mat(0x9fb6c8, { rough: 0.2 }), 1.2, b.counterY + 0.08, b.counterZ, 10));
  for (let i = 0; i < 3; i++) {
    const brush = cyl(0.008, 0.008, 0.3, mat(C.woodDark), 1.18 + i * 0.02, b.counterY + 0.25, b.counterZ, 4);
    brush.rotation.z = (i - 1) * 0.2;
    g.add(brush);
  }
}

function pixelScreenTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 48;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#77c25a";
  ctx.fillRect(0, 0, 64, 48);
  ctx.fillStyle = "#4b4f5a";
  ctx.fillRect(0, 14, 64, 14);
  ctx.fillStyle = "#fff";
  for (let x = 2; x < 64; x += 10) ctx.fillRect(x, 20, 5, 2);
  ctx.fillStyle = "#4aa3df";
  ctx.fillRect(0, 34, 64, 8);
  ctx.fillStyle = "#e0453a";
  ctx.fillRect(40, 16, 12, 8);
  ctx.fillStyle = "#fff";
  ctx.fillRect(26, 30, 6, 6);
  ctx.fillStyle = "#e0453a";
  ctx.fillRect(28, 28, 2, 2);
  ctx.fillStyle = "#2f7a3a";
  ctx.fillRect(6, 2, 6, 8);
  ctx.fillRect(48, 2, 6, 8);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function crossyDressing(b: BoothResult, colliders: ColliderList): void {
  const g = b.group;
  const y = b.counterY;
  const z = b.counterZ;
  // Voxel chicken
  const white = mat(0xffffff, { flat: true });
  const chick = new THREE.Group();
  chick.add(box(0.26, 0.26, 0.3, white, 0, 0.2, 0));
  chick.add(box(0.06, 0.08, 0.1, mat(0xe0453a), 0, 0.37, 0.04));
  chick.add(box(0.08, 0.05, 0.06, mat(C.orange), 0, 0.24, 0.18));
  chick.add(box(0.04, 0.04, 0.01, mat(C.black), -0.08, 0.28, 0.151));
  chick.add(box(0.04, 0.04, 0.01, mat(C.black), 0.08, 0.28, 0.151));
  for (const x of [-0.06, 0.06]) chick.add(box(0.03, 0.08, 0.03, mat(C.orange), x, 0.04, 0));
  chick.position.set(-0.9, y, z);
  chick.rotation.y = 0.5;
  g.add(chick);
  // Mini road + car + trees
  g.add(box(1.4, 0.03, 0.4, mat(0x4b4f5a), 0.6, y + 0.015, z));
  for (let i = 0; i < 4; i++) g.add(box(0.14, 0.005, 0.03, mat(0xffffff), 0.1 + i * 0.33, y + 0.033, z));
  const car = new THREE.Group();
  car.add(box(0.34, 0.12, 0.2, mat(0x5aa9e6, { flat: true }), 0, 0.1, 0));
  car.add(box(0.18, 0.09, 0.18, mat(0xdbeefc), -0.02, 0.2, 0));
  for (const [x, zz] of [[-0.1, -0.1], [0.1, -0.1], [-0.1, 0.1], [0.1, 0.1]]) {
    car.add(box(0.07, 0.07, 0.03, mat(C.black), x, 0.04, zz));
  }
  car.position.set(0.9, y + 0.03, z);
  g.add(car);
  for (const x of [-1.6, 1.65]) {
    g.add(box(0.06, 0.12, 0.06, mat(0x7a5236), x, y + 0.06, z - 0.05));
    g.add(box(0.2, 0.22, 0.2, mat(0x3f9a48, { flat: true }), x, y + 0.23, z - 0.05));
  }

  // Arcade cabinet beside the booth
  const cab = new THREE.Group();
  const body = mat(C.green, { rough: 0.5 });
  cab.add(box(0.8, 1.9, 0.75, body, 0, 0.95, 0));
  cab.add(box(0.82, 0.08, 0.5, mat(C.black), 0, 1.0, 0.45));
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.46),
    new THREE.MeshBasicMaterial({ map: pixelScreenTexture() }),
  );
  screen.position.set(0, 1.42, 0.38);
  screen.rotation.x = -0.18;
  cab.add(screen);
  cab.add(box(0.82, 0.24, 0.1, glow(0xffd36b), 0, 1.98, 0.3));
  cab.add(sphere(0.04, mat(C.red), -0.15, 1.06, 0.55, 8, 6), sphere(0.04, mat(C.gold), 0.0, 1.06, 0.6, 8, 6));
  cab.add(cyl(0.015, 0.015, 0.12, mat(C.black), 0.2, 1.1, 0.55, 5), sphere(0.035, mat(C.red), 0.2, 1.17, 0.55, 8, 6));
  cab.position.set(-b.width / 2 - 0.75, 0, b.depth / 2 - 0.2);
  cab.rotation.y = 0.35;
  g.add(cab);
  colliders.add(cab, new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 2, 1));
}

function darcDressing(b: BoothResult, colliders: ColliderList): void {
  const g = b.group;
  const y = b.counterY;
  const z = b.counterZ;
  const chrome = mat(0xd6d9de, { metal: 0.8, rough: 0.25 });
  // Snare + tom
  g.add(cyl(0.22, 0.22, 0.15, mat(0xffffff, { rough: 0.3 }), -0.6, y + 0.08, z, 18));
  g.add(cyl(0.23, 0.23, 0.03, mat(C.red, { rough: 0.3 }), -0.6, y + 0.15, z, 18));
  g.add(cyl(0.16, 0.16, 0.2, mat(C.teal, { rough: 0.3 }), 0.05, y + 0.1, z - 0.05, 16));
  g.add(cyl(0.17, 0.17, 0.02, chrome, 0.05, y + 0.2, z - 0.05, 16));
  // Cymbal
  g.add(cyl(0.012, 0.012, 0.55, chrome, 0.7, y + 0.27, z, 5));
  const cym = cyl(0.25, 0.25, 0.012, mat(C.gold, { metal: 0.85, rough: 0.25 }), 0.7, y + 0.55, z, 20);
  cym.rotation.z = 0.15;
  g.add(cym);
  // Sticks
  for (const dx of [-0.05, 0.05]) {
    const s = cyl(0.01, 0.012, 0.4, mat(0xe3c99a), -0.15 + dx, y + 0.03, z + 0.05, 5);
    s.rotation.z = Math.PI / 2;
    s.rotation.y = dx * 4;
    g.add(s);
  }
  // Speaker stack outside the booth
  const stack = new THREE.Group();
  const cabMat = mat(0x1f2228, { rough: 0.7 });
  const coneMat = mat(0x3a3e46, { rough: 0.5 });
  for (let i = 0; i < 2; i++) {
    stack.add(rbox(0.9, 0.8, 0.7, 0.04, cabMat, 0, 0.4 + i * 0.82, 0));
    const c1 = cyl(0.26, 0.3, 0.05, coneMat, 0, 0.4 + i * 0.82, 0.35, 18);
    c1.rotation.x = Math.PI / 2;
    stack.add(c1, sphere(0.07, chrome, 0, 0.4 + i * 0.82, 0.37, 8, 6));
  }
  stack.position.set(b.width / 2 + 0.7, 0, b.depth / 2 - 0.3);
  stack.rotation.y = -0.3;
  g.add(stack);
  colliders.add(stack, new THREE.Vector3(0, 0.8, 0), new THREE.Vector3(1, 1.7, 0.8));
}

function cottonCandyDressing(b: BoothResult): void {
  const g = b.group;
  const y = b.counterY;
  const z = b.counterZ;
  const steel = mat(0xc9ced6, { metal: 0.7, rough: 0.3 });
  g.add(cyl(0.18, 0.22, 0.25, steel, -0.9, y + 0.12, z, 14));
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, 0.22, 20, 1, true), mat(0xc9ced6, { metal: 0.7, rough: 0.3, side: THREE.DoubleSide }));
  bowl.position.set(-0.9, y + 0.35, z);
  g.add(bowl);
  const fluff = mat(0xf7a8c8, { rough: 1, flat: true });
  const fluffBlue = mat(0xa8d8f7, { rough: 1, flat: true });
  const f = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 1), fluff);
  f.position.set(-0.9, y + 0.38, z);
  f.scale.y = 0.6;
  g.add(f);
  // Display rack of cones
  for (let i = 0; i < 4; i++) {
    const x = 0.7 + i * 0.3;
    g.add(cyl(0.012, 0.012, 0.35, mat(0xf4efe6), x, y + 0.18, z, 4));
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 1), i % 2 ? fluffBlue : fluff);
    puff.position.set(x, y + 0.45, z);
    puff.scale.y = 1.2;
    g.add(puff);
  }
  const bunch = balloons(7, 21, 2.9);
  bunch.position.set(b.width / 2 + 0.3, 0, b.depth / 2 + 0.2);
  g.add(bunch);
}

function kebabDressing(b: BoothResult): void {
  const g = b.group;
  const y = b.counterY;
  const iron = mat(C.iron, { metal: 0.5, rough: 0.5 });
  // Doner spit
  g.add(cyl(0.015, 0.015, 0.9, mat(0xd6d9de, { metal: 0.8, rough: 0.25 }), -0.6, y + 0.45, 0, 5));
  const meat = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.55, 12), mat(0x9a5a32, { rough: 0.8, flat: true }));
  meat.position.set(-0.6, y + 0.4, 0);
  g.add(meat);
  g.add(box(0.12, 0.6, 0.4, mat(0x3a3e46), -0.95, y + 0.3, 0));
  g.add(box(0.1, 0.5, 0.32, glow(0xff8a3d), -0.88, y + 0.3, 0));
  // Grill with skewers
  g.add(box(0.9, 0.12, 0.5, iron, 0.45, y + 0.06, 0));
  const colors = [0x9a5a32, 0xe0453a, 0x7cbf4a, 0xf1d36b];
  for (let i = 0; i < 4; i++) {
    const z = -0.15 + i * 0.1;
    const sk = cyl(0.006, 0.006, 0.8, mat(0xd6d9de), 0.45, y + 0.14, z, 4);
    sk.rotation.z = Math.PI / 2;
    g.add(sk);
    for (let k = 0; k < 5; k++) g.add(box(0.07, 0.06, 0.06, mat(colors[(k + i) % 4], { flat: true }), 0.2 + k * 0.12, y + 0.14, z));
  }
  g.add(box(0.5, 0.25, 0.4, mat(0xf4efe6), 0.9, y + 0.125, -0.3));
}

function iceCreamDressing(b: BoothResult): void {
  const g = b.group;
  const y = b.counterY;
  const waffle = mat(0xd9a45b, { rough: 0.9, flat: true });
  const scoops = [0xf7a8c8, 0xa8f0d0, 0x6b3f2a, 0xfff3d6, 0xf7a8c8];
  // Cones off to the side so they don't hide the vendor's face
  for (let i = 0; i < 4; i++) {
    const x = 0.55 + (i % 2) * 0.28;
    const z = 0.3 - Math.floor(i / 2) * 0.25;
    const c = cone(0.07, 0.24, waffle, x, y + 0.18, z, 8);
    c.rotation.x = Math.PI;
    g.add(c);
    g.add(sphere(0.085, mat(scoops[i], { rough: 0.7 }), x, y + 0.33, z, 12, 10));
    if (i % 2 === 0) g.add(sphere(0.075, mat(scoops[(i + 2) % 5], { rough: 0.7 }), x, y + 0.45, z, 12, 10));
  }
  // Glass display tub
  const glass = new THREE.MeshStandardMaterial({ color: 0xdff4ff, transparent: true, opacity: 0.35, roughness: 0.05 });
  g.add(box(1.8, 0.35, 0.5, glass, 0, y + 0.18, -0.3));
  const tubs = [0xf7a8c8, 0xa8f0d0, 0x6b3f2a, 0xfff3d6];
  tubs.forEach((c, i) => g.add(box(0.36, 0.12, 0.36, mat(c, { rough: 0.8 }), -0.6 + i * 0.4, y + 0.08, -0.3)));
  const big = new THREE.Group();
  const bc = cone(0.2, 0.6, waffle, 0, 0.3, 0, 10);
  bc.rotation.x = Math.PI;
  big.add(bc, sphere(0.24, mat(0xf7a8c8, { rough: 0.7 }), 0, 0.68, 0, 14, 10), sphere(0.06, mat(C.red), 0, 0.95, 0, 8, 6));
  big.position.set(0.2, 3.82, -0.3);
  g.add(big);
}

// ---------------------------------------------------------------------------
// Ground, sky, scenery
// ---------------------------------------------------------------------------

function groundMat(tex: THREE.Texture, offset: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 1,
    polygonOffset: offset !== 0,
    polygonOffsetFactor: -offset,
    polygonOffsetUnits: -offset * 4,
  });
}

function buildGround(root: THREE.Group): void {
  const grassTex = noiseTexture(0x79ad57, [0x5f9645, 0x8cc066, 0x6aa34c, 0x9bcf72], 0.8);
  grassTex.repeat.set(100, 100);
  const grass = new THREE.Mesh(new THREE.CircleGeometry(240, 48), groundMat(grassTex, 0));
  grass.rotation.x = -Math.PI / 2;
  grass.receiveShadow = true;
  root.add(grass);

  const dirtTex = noiseTexture(0xd8b98e, [0xc9a679, 0xe6cda6, 0xbf9a6c, 0xf0dcbc], 0.9);
  dirtTex.repeat.set(9, 9);
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(18.5, 64), groundMat(dirtTex, 1));
  plaza.rotation.x = -Math.PI / 2;
  plaza.receiveShadow = true;
  root.add(plaza);

  const pathTex = dirtTex.clone();
  pathTex.repeat.set(1, 5);
  pathTex.needsUpdate = true;
  const path = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 19), groundMat(pathTex, 1));
  path.rotation.x = -Math.PI / 2;
  path.position.set(0, 0, 27.5);
  path.receiveShadow = true;
  root.add(path);
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 30), groundMat(pathTex, 1));
  outside.rotation.x = -Math.PI / 2;
  outside.position.set(0, 0, 51);
  outside.receiveShadow = true;
  root.add(outside);

  // Grass tufts + flowers (merged by the batcher)
  const r = rng(99);
  const tuft = mat(0x5f9645, { flat: true, rough: 1 });
  const flowers = [mat(0xfff3d6), mat(0xf7a8c8), mat(C.gold)];
  for (let i = 0; i < 260; i++) {
    const a = r() * Math.PI * 2;
    const d = 19.5 + r() * 34;
    const x = Math.sin(a) * d;
    const z = Math.cos(a) * d;
    if (Math.abs(x) < 3 && z > 15) continue;
    for (let k = 0; k < 3; k++) {
      const c = cone(0.05, 0.25 + r() * 0.15, tuft, x + (r() - 0.5) * 0.2, 0.12, z + (r() - 0.5) * 0.2, 4);
      c.rotation.set((r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5);
      c.castShadow = false;
      root.add(c);
    }
    if (r() < 0.25) {
      const f = sphere(0.05, flowers[Math.floor(r() * 3)], x + 0.15, 0.25, z, 6, 4);
      f.castShadow = false;
      root.add(f);
    }
  }
}

function buildSky(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(185, 32, 16);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(SKY.top) },
      horizon: { value: new THREE.Color(SKY.horizon) },
      ground: { value: new THREE.Color(SKY.ground) },
      sunDir: { value: SUN_DIR.clone() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top;
      uniform vec3 horizon;
      uniform vec3 ground;
      uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = h > 0.0
          ? mix(horizon, top, pow(smoothstep(0.0, 0.65, h), 0.8))
          : mix(horizon, ground, smoothstep(0.0, -0.15, h));
        float s = max(dot(d, normalize(sunDir)), 0.0);
        col += vec3(1.0, 0.85, 0.6) * (pow(s, 900.0) * 6.0 + pow(s, 24.0) * 0.35 + pow(s, 4.0) * 0.12);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(geo, material);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  markDynamic(sky);
  return sky;
}

function buildScenery(root: THREE.Group): void {
  // Tree belt outside the fence
  const r = rng(4242);
  for (let i = 0; i < 95; i++) {
    const a = r() * Math.PI * 2;
    const d = FENCE_RADIUS + 4 + r() * 26;
    const x = Math.sin(a) * d;
    const z = Math.cos(a) * d;
    if (Math.abs(x) < 6 && z > 0) continue; // keep the entrance road clear
    const t = tree(i * 17 + 3);
    t.position.set(x, 0, z);
    t.rotation.y = r() * Math.PI * 2;
    root.add(t);
  }
  // Distant hills
  const hillMat = [mat(0x88ad74, { flat: true, rough: 1 }), mat(0x7a9f6c, { flat: true, rough: 1 }), mat(0x96b67f, { flat: true, rough: 1 })];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + r() * 0.3;
    const d = 122 + r() * 18;
    const hill = new THREE.Mesh(new THREE.IcosahedronGeometry(22 + r() * 13, 1), hillMat[i % 3]);
    hill.position.set(Math.sin(a) * d, -8 - r() * 4, Math.cos(a) * d);
    hill.scale.set(1.4, 0.55, 1);
    hill.rotation.y = a;
    hill.castShadow = false;
    root.add(hill);
  }
  // Clouds
  for (let i = 0; i < 12; i++) {
    const a = r() * Math.PI * 2;
    const d = 140 + r() * 25;
    const c = cloud(i * 31 + 5);
    c.position.set(Math.sin(a) * d, 40 + r() * 35, Math.cos(a) * d);
    c.lookAt(0, c.position.y, 0);
    root.add(c);
  }
}

// ---------------------------------------------------------------------------
// The carnival
// ---------------------------------------------------------------------------

export async function buildCarnival(): Promise<CarnivalBuild> {
  await loadSignFonts();

  const root = new THREE.Group();
  root.name = "Carnival";
  root.scale.setScalar(U);
  const decor = new Decor();
  const colliders = new ColliderList();
  const characters = new Map<string, Character>();
  const rides: Ride[] = [];

  buildGround(root);
  buildScenery(root);
  const sky = buildSky();
  root.add(sky);

  // ----- North row: three booths -----
  const crossy = booth(decor, colliders, {
    a: C.green, b: C.cream, trim: C.gold,
    sign: { title: "Crossy Road", subtitle: "Arcade", bg: C.cream, fg: 0x2f6b2a, accent: C.gold },
  });
  place(root, crossy.group, -9, -12.5, 0.28);
  crossyDressing(crossy, colliders);
  addVendor(characters, crossy, "NPCCrossyRoad");

  const artist = booth(decor, colliders, {
    a: C.purple, b: C.cream, trim: C.gold,
    sign: { title: "Caricatures", subtitle: "Portraits drawn by AI", bg: C.cream, fg: C.purple, accent: C.gold },
  });
  place(root, artist.group, 0, -13.5, 0);
  caricatureDressing(artist);
  addVendor(characters, artist, "NPCCaricature");

  const darc = booth(decor, colliders, {
    a: C.navy, b: C.cream, trim: C.teal,
    sign: { title: "DARC", subtitle: "Drum accompaniment lab", bg: C.cream, fg: C.navy, accent: C.teal },
  });
  place(root, darc.group, 9, -12.5, -0.28);
  darcDressing(darc, colliders);
  addVendor(characters, darc, "NPCDARC");

  // ----- West side -----
  const cotton = booth(decor, colliders, {
    width: 3.6, a: C.pink, b: C.white, trim: C.teal,
    sign: { title: "Cotton Candy", subtitle: "Squibble", bg: C.white, fg: 0xc2477a, accent: C.teal },
  });
  place(root, cotton.group, -15.5, -2.5, faceCenter(-15.5, -2.5));
  cottonCandyDressing(cotton);
  addVendor(characters, cotton, "NPCCottonCandy");

  const kebab = cart(decor, colliders, {
    a: C.red, b: C.gold, trim: C.gold,
    sign: { title: "Kebabs", subtitle: "Sousie", bg: C.cream, fg: C.redDark, accent: C.gold },
  });
  place(root, kebab.group, -15.5, 6, faceCenter(-15.5, 6));
  kebabDressing(kebab);
  addVendor(characters, kebab, "NPCKebabCart");

  // ----- East side: ferris wheel + ticket booth -----
  const ticket = booth(decor, colliders, {
    width: 2.8, depth: 2.2, a: C.red, b: C.cream, trim: C.gold,
    sign: { title: "Ferris Wheel", subtitle: "Clarity", bg: C.cream, fg: C.redDark, accent: C.gold },
  });
  place(root, ticket.group, 14, -2.5, faceCenter(14, -2.5));
  addVendor(characters, ticket, "NPCFerrisWheel");

  const wheel = ferrisWheel(colliders);
  place(root, wheel.group, 24, -6, faceCenter(24, -6) + 0.15);
  rides.push(wheel);

  // ----- South: carousel + ice cream -----
  const caro = carousel(colliders);
  place(root, caro.group, -14, 16);
  rides.push(caro);
  // Ringmaster at a podium on the plaza side of the carousel
  const podium = new THREE.Group();
  podium.add(rbox(0.7, 1.05, 0.5, 0.05, stripedMat(C.red, C.gold, 2), 0, 0.525, 0.45));
  podium.add(box(0.8, 0.06, 0.6, mat(C.wood), 0, 1.08, 0.45));
  podium.add(cyl(0.05, 0.05, 0.08, mat(C.red), 0.15, 1.15, 0.5, 8));
  colliders.add(podium, new THREE.Vector3(0, 0.6, 0.3), new THREE.Vector3(1.6, 1.2, 1.6));
  const opPos = new THREE.Vector3(-14, 0, 16).add(new THREE.Vector3(14, 0, -16).normalize().multiplyScalar(7.1));
  place(root, podium, opPos.x, opPos.z, faceCenter(opPos.x, opPos.z));
  const ringmaster = new Character("NPCCarousel", STYLES.NPCCarousel);
  podium.add(ringmaster.root);
  characters.set("NPCCarousel", ringmaster);
  signBoard(podium, decor, { title: "Carousel", subtitle: "This site's source", bg: C.cream, fg: C.redDark, accent: C.gold }, 1.6, 0.5, C.gold, 0, 2.55, -0.25, false);
  podium.add(cyl(0.04, 0.04, 2.3, mat(C.iron), -0.7, 1.15, -0.25, 6), cyl(0.04, 0.04, 2.3, mat(C.iron), 0.7, 1.15, -0.25, 6));

  const ice = cart(decor, colliders, {
    a: C.mint, b: C.pink, trim: C.pink,
    sign: { title: "Ice Cream", subtitle: "Grocery DB", bg: C.white, fg: 0xc2477a, accent: C.mint },
  });
  place(root, ice.group, 13, 11, faceCenter(13, 11));
  iceCreamDressing(ice);
  addVendor(characters, ice, "NPCIceCreamStand");
  const iceBalloons = balloons(5, 77, 2.6);
  iceBalloons.position.set(1.4, 0, 0.7);
  ice.group.add(iceBalloons);

  // ----- Landmarks -----
  place(root, bigTop(decor, colliders), 0, -27);
  place(root, entranceArch(decor, colliders), 0, FENCE_RADIUS);
  root.add(fenceRing(colliders, FENCE_RADIUS, 3.2));

  // ----- Central maypole + light canopy -----
  const pole = new THREE.Group();
  pole.add(cyl(1.3, 1.4, 0.45, mat(C.woodDark), 0, 0.225, 0, 20));
  pole.add(cyl(1.15, 1.15, 0.1, mat(0x6aa34c, { rough: 1 }), 0, 0.48, 0, 20));
  pole.add(cyl(0.14, 0.18, 8, stripedMat(C.red, C.cream, 3), 0, 4.4, 0, 14));
  pole.add(sphere(0.32, mat(C.gold, { metal: 0.5, rough: 0.35 }), 0, 8.5, 0, 14, 10));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    pole.add(sphere(0.22, mat([C.red, C.gold, C.teal][i % 3], { rough: 0.6 }), Math.sin(a) * 0.85, 0.65, Math.cos(a) * 0.85, 8, 6));
  }
  root.add(pole);
  roundCollider(colliders, pole, 1.5, 2, 8);

  const LAMP_R = 10.5;
  const lampTops: THREE.Vector3[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const x = Math.sin(a) * LAMP_R;
    const z = Math.cos(a) * LAMP_R;
    const lamp = lampPost(decor, colliders);
    place(root, lamp, x, z);
    lampTops.push(new THREE.Vector3(x, 4.45, z));
    stringLights(root, decor, new THREE.Vector3(0, 7.6, 0), new THREE.Vector3(x, 4.45, z), { sag: 0.5, flags: i % 2 === 0, spacing: 0.75 });
  }
  for (let i = 0; i < 8; i++) {
    stringLights(root, decor, lampTops[i], lampTops[(i + 1) % 8], { sag: 0.7, bulbs: true, flags: true });
  }
  // Lights from the ring out to the booths' front posts
  const links: [number, BoothResult, number][] = [
    [4, crossy, 1],
    [4, artist, -1],
    [3, artist, 1],
    [3, darc, -1],
  ];
  for (const [li, stand, side] of links) {
    stand.group.updateMatrix();
    const target = new THREE.Vector3((side * stand.width) / 2, 3.25, stand.depth / 2).applyMatrix4(stand.group.matrix);
    stringLights(root, decor, lampTops[li], target, { sag: 0.5, flags: side > 0 });
  }

  // ----- Benches, bins, bales, crates, balloons -----
  for (const deg of [70, 112, 248, 290]) {
    const a = THREE.MathUtils.degToRad(deg);
    const x = Math.sin(a) * 12.5;
    const z = Math.cos(a) * 12.5;
    place(root, bench(colliders), x, z, faceCenter(x, z));
  }
  for (const deg of [45, 135, 225, 315]) {
    const a = THREE.MathUtils.degToRad(deg);
    place(root, trashCan(colliders), Math.sin(a) * 11.4, Math.cos(a) * 11.4);
  }
  place(root, hayBale(colliders), -19.5, 1.5, 0.4);
  place(root, hayBale(colliders), -19.3, 1.6, 0.4, 0.5);
  place(root, hayBale(colliders), 7.5, -25, 0.2);
  place(root, hayBale(colliders), 8.6, -24.3, -0.3);
  place(root, crate(0.7), -12.2, -14.5, 0.3);
  place(root, crate(0.5), -12.0, -14.4, 0.1, 0.7);
  place(root, crate(0.6), 17.3, 4.5, 0.6);
  colliders.add(root, new THREE.Vector3(-12.2, 0.6, -14.5), new THREE.Vector3(1, 1.2, 1));
  const gateBalloons = balloons(9, 5, 3.4);
  place(root, gateBalloons, 4.3, FENCE_RADIUS - 0.6);
  const gateBalloons2 = balloons(9, 6, 3.4);
  place(root, gateBalloons2, -4.3, FENCE_RADIUS - 0.6);

  // ----- South fillers: high striker, picnic tables, lit entrance path -----
  place(root, highStriker(decor, colliders), 19.5, 12.5, faceCenter(19.5, 12.5));
  place(root, picnicTable(colliders, C.teal, C.cream), 6.5, 15.5, 0.3);
  place(root, picnicTable(colliders, C.red, C.cream), -6, 15.5, -0.25);
  const pathLamps: THREE.Vector3[] = [];
  for (const z of [24.5, 31]) {
    for (const x of [-3.1, 3.1]) {
      place(root, lampPost(decor, colliders, 3.6), x, z);
      pathLamps.push(new THREE.Vector3(x, 3.65, z));
    }
  }
  stringLights(root, decor, pathLamps[0], pathLamps[3], { sag: 0.5, flags: true });
  stringLights(root, decor, pathLamps[1], pathLamps[2], { sag: 0.5, flags: true });
  stringLights(root, decor, pathLamps[0], pathLamps[2], { sag: 0.4 });
  stringLights(root, decor, pathLamps[1], pathLamps[3], { sag: 0.4 });
  // A few trees inside the fence
  const innerTrees: [number, number][] = [[-28, -14], [-30, 6], [28, 17], [-24, 26], [22, 27], [30, -20], [-20, -25]];
  innerTrees.forEach(([x, z], i) => {
    const t = tree(900 + i * 13);
    place(root, t, x, z, i);
    colliders.add(t, new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(0.7, 3, 0.7));
  });

  // ----- Finalise -----
  root.updateMatrixWorld(true);
  decor.build(root);
  const drawCalls = batchStatic(root);
  console.log(`🎪 Carnival built: ${drawCalls} merged static meshes, ${colliders.items.length} colliders`);

  const local = new THREE.Vector3();
  return {
    root,
    characters,
    colliders,
    update(dt, playerWorld) {
      for (const ride of rides) ride.update(dt);
      for (const c of characters.values()) c.update(dt, playerWorld);
      if (playerWorld) {
        local.copy(playerWorld).divideScalar(U);
        sky.position.set(local.x, 0, local.z);
      }
    },
  };
}

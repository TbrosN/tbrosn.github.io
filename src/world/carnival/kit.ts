import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/**
 * Shared building blocks for the hand-built carnival.
 *
 * Everything in ./carnival is authored in METERS and the whole carnival root is
 * scaled by `U` so it matches the existing world scale (eye height = 15 units).
 */
export const U = 9;

/** One cohesive palette so every prop reads as part of the same place. */
export const C = {
  red: 0xc9333f,
  redDark: 0x8e1f2a,
  cream: 0xfff1d6,
  gold: 0xf1b43c,
  navy: 0x27406b,
  teal: 0x2a9d8f,
  mint: 0x9fe0c9,
  pink: 0xf38fb3,
  purple: 0x7a4fa3,
  orange: 0xe9793d,
  green: 0x4f9d4a,
  wood: 0x9a6640,
  woodDark: 0x5d3a24,
  iron: 0x2f3a36,
  metal: 0x8c939c,
  white: 0xffffff,
  black: 0x1c1c22,
  bulb: 0xfff0c2,
};

const matCache = new Map<string, THREE.MeshStandardMaterial>();

export interface MatOpts {
  rough?: number;
  metal?: number;
  emissive?: number;
  emissiveIntensity?: number;
  flat?: boolean;
  map?: THREE.Texture;
  side?: THREE.Side;
}

/** Cached standard material. Shared instances let the static batcher merge more. */
export function mat(color: number, opts: MatOpts = {}): THREE.MeshStandardMaterial {
  const key = [
    color,
    opts.rough ?? 0.75,
    opts.metal ?? 0,
    opts.emissive ?? 0,
    opts.emissiveIntensity ?? 1,
    opts.flat ? 1 : 0,
    opts.map?.uuid ?? "",
    opts.side ?? THREE.FrontSide,
  ].join("|");
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: opts.rough ?? 0.75,
      metalness: opts.metal ?? 0,
      emissive: opts.emissive ?? 0x000000,
      emissiveIntensity: opts.emissiveIntensity ?? 1,
      flatShading: opts.flat ?? false,
      map: opts.map ?? null,
      side: opts.side ?? THREE.FrontSide,
    });
    matCache.set(key, m);
  }
  return m;
}

/** Glowing bulb material (ignores lighting so it reads as a light source). */
export function glow(color: number = C.bulb): THREE.MeshBasicMaterial {
  const key = `glow|${color}`;
  let m = matCache.get(key) as unknown as THREE.MeshBasicMaterial | undefined;
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color });
    matCache.set(key, m as unknown as THREE.MeshStandardMaterial);
  }
  return m;
}

// ---------------------------------------------------------------------------
// Mesh helpers (all return meshes with shadows enabled)
// ---------------------------------------------------------------------------

function finish<T extends THREE.Mesh>(m: T, x = 0, y = 0, z = 0): T {
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function box(
  w: number,
  h: number,
  d: number,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  return finish(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material), x, y, z);
}

export function rbox(
  w: number,
  h: number,
  d: number,
  r: number,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  return finish(
    new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, r), material),
    x,
    y,
    z,
  );
}

export function cyl(
  rTop: number,
  rBottom: number,
  h: number,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  segments = 14,
): THREE.Mesh {
  return finish(
    new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, segments), material),
    x,
    y,
    z,
  );
}

export function sphere(
  r: number,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  ws = 16,
  hs = 12,
): THREE.Mesh {
  return finish(new THREE.Mesh(new THREE.SphereGeometry(r, ws, hs), material), x, y, z);
}

export function cone(
  r: number,
  h: number,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  segments = 16,
): THREE.Mesh {
  return finish(new THREE.Mesh(new THREE.ConeGeometry(r, h, segments), material), x, y, z);
}

/** Cylinder spanning two points (posts, spokes, struts). */
export function rod(
  a: THREE.Vector3,
  b: THREE.Vector3,
  r: number,
  material: THREE.Material,
  segments = 8,
): THREE.Mesh {
  const len = a.distanceTo(b);
  const m = finish(new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, segments), material));
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    b.clone().sub(a).normalize(),
  );
  return m;
}

// ---------------------------------------------------------------------------
// Canvas textures
// ---------------------------------------------------------------------------

function canvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  draw(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;

const stripeCache = new Map<string, THREE.CanvasTexture>();
/** Vertical two-tone stripes. `count` stripe pairs across the texture width. */
export function stripes(a: number, b: number, count = 4): THREE.CanvasTexture {
  const key = `${a}|${b}|${count}`;
  const cached = stripeCache.get(key);
  if (cached) return cached;
  const tex = canvasTexture(256, 16, (ctx) => {
    const w = 256 / (count * 2);
    for (let i = 0; i < count * 2; i++) {
      ctx.fillStyle = hex(i % 2 === 0 ? a : b);
      ctx.fillRect(i * w, 0, w + 1, 16);
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  stripeCache.set(key, tex);
  return tex;
}

export function stripedMat(a: number, b: number, count = 4): THREE.MeshStandardMaterial {
  return mat(0xffffff, { map: stripes(a, b, count), rough: 0.8 });
}

/** Speckled noise texture for ground surfaces. */
export function noiseTexture(
  base: number,
  speckles: number[],
  density = 0.5,
  size = 256,
): THREE.CanvasTexture {
  const tex = canvasTexture(size, size, (ctx) => {
    ctx.fillStyle = hex(base);
    ctx.fillRect(0, 0, size, size);
    const n = Math.floor(size * size * density * 0.05);
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = hex(speckles[i % speckles.length]);
      ctx.globalAlpha = 0.25 + Math.random() * 0.45;
      const s = 1 + Math.random() * 3;
      ctx.fillRect(Math.random() * size, Math.random() * size, s, s);
    }
    ctx.globalAlpha = 1;
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export interface SignOpts {
  title: string;
  subtitle?: string;
  bg?: number;
  fg?: number;
  accent?: number;
  width?: number;
  height?: number;
}

export const SIGN_FONT = "Rye";

/** Painted carnival sign. */
export function signTexture(o: SignOpts): THREE.CanvasTexture {
  const W = o.width ?? 1024;
  const H = o.height ?? 256;
  return canvasTexture(W, H, (ctx) => {
    const bg = hex(o.bg ?? C.cream);
    const fg = hex(o.fg ?? C.redDark);
    const accent = hex(o.accent ?? C.gold);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    // Double border
    ctx.strokeStyle = accent;
    ctx.lineWidth = H * 0.06;
    ctx.strokeRect(H * 0.05, H * 0.05, W - H * 0.1, H - H * 0.1);
    ctx.strokeStyle = fg;
    ctx.lineWidth = H * 0.015;
    ctx.strokeRect(H * 0.12, H * 0.12, W - H * 0.24, H - H * 0.24);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const hasSub = !!o.subtitle;
    let size = H * (hasSub ? 0.42 : 0.52);
    ctx.font = `${size}px ${SIGN_FONT}, Georgia, serif`;
    while (ctx.measureText(o.title).width > W * 0.84 && size > 10) {
      size -= 2;
      ctx.font = `${size}px ${SIGN_FONT}, Georgia, serif`;
    }
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    const ty = hasSub ? H * 0.43 : H * 0.53;
    ctx.fillText(o.title, W / 2 + 4, ty + 4);
    ctx.fillStyle = fg;
    ctx.fillText(o.title, W / 2, ty);

    if (o.subtitle) {
      ctx.font = `600 ${H * 0.16}px "Roboto Slab", Georgia, serif`;
      ctx.fillStyle = fg;
      ctx.globalAlpha = 0.8;
      ctx.fillText(o.subtitle.toUpperCase(), W / 2, H * 0.74);
      ctx.globalAlpha = 1;
    }
  });
}

/** Wait for the sign fonts so canvas text doesn't fall back to a system font. */
export async function loadSignFonts(): Promise<void> {
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load(`64px ${SIGN_FONT}`),
        document.fonts.load(`600 32px "Roboto Slab"`),
      ]),
      new Promise((r) => setTimeout(r, 2500)),
    ]);
  } catch {
    // Fall back to Georgia
  }
}

// ---------------------------------------------------------------------------
// Curves
// ---------------------------------------------------------------------------

/** Points along a hanging cable between a and b. */
export function catenary(
  a: THREE.Vector3,
  b: THREE.Vector3,
  sag: number,
  count: number,
): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const p = a.clone().lerp(b, t);
    p.y -= sag * 4 * t * (1 - t);
    pts.push(p);
  }
  return pts;
}

/** Deterministic RNG so the layout is identical on every load. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Colliders (resolved to physics after the layout's matrices are final)
// ---------------------------------------------------------------------------

export interface ColliderRequest {
  /** Object whose local space `center`/`size` are expressed in. */
  obj: THREE.Object3D;
  center: THREE.Vector3;
  size: THREE.Vector3;
}

export class ColliderList {
  readonly items: ColliderRequest[] = [];
  add(obj: THREE.Object3D, center: THREE.Vector3, size: THREE.Vector3): void {
    this.items.push({ obj, center, size });
  }
}

/** Mark a subtree so the static batcher leaves it alone (animated / interactive). */
export function markDynamic(obj: THREE.Object3D): THREE.Object3D {
  obj.userData.dynamic = true;
  return obj;
}

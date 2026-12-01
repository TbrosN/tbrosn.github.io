import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { SUN_DIR } from "../world/carnival/Carnival";

/**
 * First-person right arm, rendered as a "viewmodel": its own tiny scene and
 * camera drawn on top of the world after clearing depth, so it never clips into
 * booths or NPCs and keeps a consistent field of view.
 *
 * Authored in meters in camera space (camera looks down -Z). The palm faces
 * down, fingers point forward; joint.rotation.x < 0 curls a finger.
 */

/** Curl per joint for index, middle, ring, pinky. */
type FingerCurls = [number, number, number][];
interface HandPose {
  fingers: FingerCurls;
  /** [tuck toward palm, curl1, curl2] */
  thumb: [number, number, number];
  /** Spread of fingers (radians between neighbours). */
  spread: number;
}

const POSES: Record<"relaxed" | "point" | "fist", HandPose> = {
  relaxed: {
    fingers: [
      [0.26, 0.34, 0.2],
      [0.34, 0.42, 0.25],
      [0.42, 0.48, 0.3],
      [0.52, 0.54, 0.34],
    ],
    thumb: [0.2, 0.1, 0.15],
    spread: 0.06,
  },
  point: {
    fingers: [
      [0.0, 0.02, 0.0],
      [1.5, 1.7, 1.1],
      [1.55, 1.7, 1.1],
      [1.6, 1.7, 1.1],
    ],
    thumb: [0.85, 0.5, 0.45],
    spread: 0.0,
  },
  fist: {
    fingers: [
      [1.45, 1.7, 1.15],
      [1.5, 1.7, 1.15],
      [1.55, 1.7, 1.15],
      [1.6, 1.7, 1.15],
    ],
    thumb: [0.95, 0.6, 0.55],
    spread: 0.0,
  },
};

const FINGERS = [
  // x, z (base), radius, segment lengths
  { x: -0.029, z: -0.087, r: 0.0095, len: [0.04, 0.025, 0.02] },
  { x: -0.0095, z: -0.09, r: 0.0098, len: [0.044, 0.028, 0.021] },
  { x: 0.0105, z: -0.088, r: 0.0092, len: [0.041, 0.026, 0.02] },
  { x: 0.029, z: -0.082, r: 0.0082, len: [0.032, 0.021, 0.017] },
];

export interface ArmStyle {
  skin: number;
  sleeve: number;
  cuff: number;
  wristband: number;
}

export const DEFAULT_ARM_STYLE: ArmStyle = {
  skin: 0xe9b998,
  sleeve: 0x2f4a6d, // denim jacket
  cuff: 0x243a57,
  wristband: 0xf1b43c, // carnival entry band
};

export interface ArmFrame {
  dt: number;
  /** Main camera (world). */
  camera: THREE.PerspectiveCamera;
  /** Gameplay running (not paused / in an overlay). */
  active: boolean;
  /** Crosshair is over something interactive. */
  hovering: boolean;
  /** Currently holding a grabbed object. */
  holding: boolean;
}

function capsuleAlongZ(r: number, len: number, material: THREE.Material): THREE.Mesh {
  const g = new THREE.CapsuleGeometry(r, len, 4, 10);
  g.rotateX(-Math.PI / 2); // +Y -> -Z
  g.translate(0, 0, -len / 2);
  return new THREE.Mesh(g, material);
}

function taperAlongZ(r0: number, r1: number, len: number, material: THREE.Material, segs = 16): THREE.Mesh {
  // r0 at z=0, r1 at z=-len
  const g = new THREE.CylinderGeometry(r1, r0, len, segs, 1, true);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0, -len / 2);
  return new THREE.Mesh(g, material);
}

export class FirstPersonArm {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;

  private anchor = new THREE.Group();
  private wrist = new THREE.Group();
  private fingerJoints: THREE.Group[][] = [];
  private fingerBases: THREE.Group[] = [];
  private thumbBase = new THREE.Group();
  private thumbJoints: THREE.Group[] = [];

  private pose: HandPose = structuredClone(POSES.relaxed);
  private t = 0;
  private bobPhase = 0;
  private moveAmount = 0;
  private sway = new THREE.Vector2();
  private vertical = 0;
  private pointBlend = 0;
  private raise = 0;
  private pokeT = -1;
  private squeezeT = -1;

  private lastPos = new THREE.Vector3();
  private lastYaw = 0;
  private lastPitch = 0;
  private hasLast = false;

  private readonly euler = new THREE.Euler(0, 0, 0, "YXZ");

  constructor(style: ArmStyle = DEFAULT_ARM_STYLE) {
    this.camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.01, 5);
    this.scene.add(this.camera);
    this.camera.add(this.anchor);

    // Light it like the world so it sits in the scene
    this.scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x8f7a5a, 1.2));
    const sun = new THREE.DirectionalLight(0xffe0b5, 2.4);
    sun.position.copy(SUN_DIR);
    this.scene.add(sun);

    this.build(style);
    this.onResize = this.onResize.bind(this);
    window.addEventListener("resize", this.onResize);
  }

  private build(style: ArmStyle): void {
    const skin = new THREE.MeshStandardMaterial({ color: style.skin, roughness: 0.55 });
    const nail = new THREE.MeshStandardMaterial({ color: 0xf4d6c8, roughness: 0.3 });
    const sleeve = new THREE.MeshStandardMaterial({ color: style.sleeve, roughness: 0.85 });
    const cuff = new THREE.MeshStandardMaterial({ color: style.cuff, roughness: 0.9 });
    const band = new THREE.MeshStandardMaterial({ color: style.wristband, roughness: 0.5 });

    // Sleeve runs back past the camera; cuff sits a third of the way up the forearm
    const sl = taperAlongZ(0.068, 0.058, 0.6, sleeve);
    sl.position.z = 0.36;
    sl.scale.set(1.05, 0.95, 1);
    this.anchor.add(sl);
    const cuffRing = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.011, 8, 24), cuff);
    cuffRing.position.z = -0.238;
    this.anchor.add(cuffRing);
    // A couple of seam lines on the cuff for detail
    const cuffBand = taperAlongZ(0.062, 0.061, 0.035, cuff);
    cuffBand.position.z = -0.205;
    this.anchor.add(cuffBand);

    // Forearm (skin), slightly flattened like a real forearm
    const fore = taperAlongZ(0.047, 0.036, 0.27, skin);
    fore.position.z = -0.03;
    fore.scale.set(1.08, 0.88, 1);
    this.anchor.add(fore);

    this.wrist.position.z = -0.29;
    this.anchor.add(this.wrist);

    // Carnival wristband
    const wb = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.005, 6, 20), band);
    wb.scale.set(1.1, 0.88, 2.6);
    wb.position.z = 0.012;
    this.wrist.add(wb);
    // Wrist joint fill
    const wj = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 10), skin);
    wj.scale.set(1.08, 0.75, 1.0);
    this.wrist.add(wj);

    // Palm + back of hand
    const palm = new THREE.Mesh(new RoundedBoxGeometry(0.082, 0.03, 0.09, 3, 0.013), skin);
    palm.position.set(0, 0, -0.045);
    this.wrist.add(palm);
    // Knuckle ridge
    const knuckles = capsuleAlongZ(0.012, 0.055, skin);
    knuckles.rotation.y = Math.PI / 2;
    knuckles.position.set(0.028, 0.003, -0.084);
    this.wrist.add(knuckles);
    // Thenar pad (thumb muscle)
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 8), skin);
    pad.scale.set(1, 0.8, 1.5);
    pad.position.set(-0.03, -0.006, -0.03);
    this.wrist.add(pad);

    for (const f of FINGERS) {
      const base = new THREE.Group();
      base.position.set(f.x, 0.002, f.z);
      this.wrist.add(base);
      this.fingerBases.push(base);
      const joints: THREE.Group[] = [];
      let parent: THREE.Object3D = base;
      f.len.forEach((len, i) => {
        const j = new THREE.Group();
        if (i > 0) j.position.z = -f.len[i - 1];
        parent.add(j);
        const r = f.r * (1 - i * 0.08);
        const seg = capsuleAlongZ(r, len, skin);
        j.add(seg);
        if (i === 2) {
          const n = new THREE.Mesh(new RoundedBoxGeometry(r * 1.4, r * 0.4, len * 0.7, 2, r * 0.2), nail);
          n.position.set(0, r * 0.85, -len * 0.55);
          j.add(n);
        }
        joints.push(j);
        parent = j;
      });
      this.fingerJoints.push(joints);
    }

    // Thumb
    this.thumbBase.position.set(-0.036, -0.008, -0.03);
    this.wrist.add(this.thumbBase);
    const tl = [0.034, 0.028, 0.024];
    let tp: THREE.Object3D = this.thumbBase;
    tl.forEach((len, i) => {
      const j = new THREE.Group();
      if (i > 0) j.position.z = -tl[i - 1];
      tp.add(j);
      const seg = capsuleAlongZ(0.0115 - i * 0.0008, len, skin);
      j.add(seg);
      if (i === 2) {
        const n = new THREE.Mesh(new RoundedBoxGeometry(0.014, 0.004, 0.016, 2, 0.002), nail);
        n.position.set(-0.004, 0.006, -len * 0.55);
        n.rotation.z = 0.6;
        j.add(n);
      }
      this.thumbJoints.push(j);
      tp = j;
    });
    // First thumb segment is buried in the palm; keep it chunky
    this.thumbJoints[0].scale.set(1.25, 1.1, 1);

    this.anchor.traverse((o) => {
      if (o instanceof THREE.Mesh) o.frustumCulled = false;
    });
  }

  /** Quick jab toward the crosshair (primary interaction). */
  poke(): void {
    this.pokeT = 0;
  }

  /** Quick squeeze (secondary interaction, e.g. opening a link). */
  squeeze(): void {
    this.squeezeT = 0;
  }

  update(f: ArmFrame): void {
    const dt = Math.min(f.dt, 0.1);
    this.t += dt;

    // --- Motion inputs from the main camera ---
    const cam = f.camera;
    this.euler.setFromQuaternion(cam.quaternion, "YXZ");
    if (!this.hasLast) {
      this.lastPos.copy(cam.position);
      this.lastYaw = this.euler.y;
      this.lastPitch = this.euler.x;
      this.hasLast = true;
    }
    const U = 9; // world units per meter
    const dx = cam.position.x - this.lastPos.x;
    const dz = cam.position.z - this.lastPos.z;
    const vy = dt > 0 ? (cam.position.y - this.lastPos.y) / dt / U : 0;
    const speed = dt > 0 ? Math.hypot(dx, dz) / dt / U : 0;
    let dYaw = this.euler.y - this.lastYaw;
    if (dYaw > Math.PI) dYaw -= Math.PI * 2;
    if (dYaw < -Math.PI) dYaw += Math.PI * 2;
    const dPitch = this.euler.x - this.lastPitch;
    this.lastPos.copy(cam.position);
    this.lastYaw = this.euler.y;
    this.lastPitch = this.euler.x;

    const k = (rate: number) => 1 - Math.exp(-dt * rate);

    // Walk bob
    const grounded = Math.abs(vy) < 0.05;
    const moveTarget = grounded ? Math.min(speed / 5, 1) : 0;
    this.moveAmount += (moveTarget - this.moveAmount) * k(8);
    this.bobPhase += dt * (4 + speed * 1.3);

    // Look sway (arm lags behind the view)
    const swayX = THREE.MathUtils.clamp(dt > 0 ? -dYaw / dt : 0, -6, 6) * 0.008;
    const swayY = THREE.MathUtils.clamp(dt > 0 ? dPitch / dt : 0, -6, 6) * 0.006;
    this.sway.x += (swayX - this.sway.x) * k(10);
    this.sway.y += (swayY - this.sway.y) * k(10);

    // Jump / fall
    this.vertical += (THREE.MathUtils.clamp(-vy * 0.012, -0.05, 0.05) - this.vertical) * k(9);

    // Raise into view while playing, drop out when paused
    this.raise += ((f.active ? 1 : 0) - this.raise) * k(f.active ? 7 : 10);

    // Pose blending
    const wantPoint = f.hovering && !f.holding ? 1 : 0;
    this.pointBlend += (wantPoint - this.pointBlend) * k(10);

    let poke = 0;
    if (this.pokeT >= 0) {
      this.pokeT += dt;
      const p = this.pokeT / 0.32;
      poke = p < 0.3 ? Math.sin((p / 0.3) * Math.PI * 0.5) : Math.max(0, 1 - (p - 0.3) / 0.7) ** 2;
      if (p >= 1) this.pokeT = -1;
    }
    let squeeze = 0;
    if (this.squeezeT >= 0) {
      this.squeezeT += dt;
      const p = this.squeezeT / 0.4;
      squeeze = Math.sin(Math.min(p, 1) * Math.PI);
      if (p >= 1) this.squeezeT = -1;
    }

    const aspectScale = THREE.MathUtils.clamp(this.camera.aspect / 1.7, 0.75, 1.1);
    const pb = this.pointBlend;
    const breath = Math.sin(this.t * 1.7);
    const m = this.moveAmount;

    // Base pose: elbow below/right of view, forearm angled in toward the crosshair
    const x = THREE.MathUtils.lerp(0.3, 0.22, pb) * aspectScale + Math.sin(this.bobPhase) * 0.009 * m + this.sway.x;
    const y =
      THREE.MathUtils.lerp(-0.25, -0.205, pb) -
      Math.abs(Math.cos(this.bobPhase)) * 0.012 * m +
      breath * 0.003 +
      this.sway.y +
      this.vertical -
      (1 - this.raise) * 0.35 +
      poke * 0.025;
    const z = -0.2 - poke * 0.1;
    this.anchor.position.set(x, y, z);
    this.anchor.rotation.set(
      THREE.MathUtils.lerp(0.24, 0.32, pb) + breath * 0.006 + poke * 0.06 - this.sway.y * 1.5,
      THREE.MathUtils.lerp(0.5, 0.42, pb) + this.sway.x * 1.2 + poke * 0.04,
      THREE.MathUtils.lerp(0.32, 0.2, pb) + Math.sin(this.bobPhase) * 0.04 * m,
      "YXZ",
    );
    this.wrist.rotation.set(
      // Slight wrist extension tips the back of the hand toward the camera
      THREE.MathUtils.lerp(0.3, 0.12, pb) + Math.sin(this.t * 1.1) * 0.02 - poke * 0.1,
      0.05,
      0,
    );

    // Hand shape
    const fistAmt = Math.max(f.holding ? 1 : 0, squeeze);
    const target = this.blendPose(POSES.relaxed, POSES.point, pb);
    const finalPose = this.blendPose(target, POSES.fist, fistAmt);
    const kp = k(14);
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 3; j++) {
        this.pose.fingers[i][j] += (finalPose.fingers[i][j] - this.pose.fingers[i][j]) * kp;
        this.fingerJoints[i][j].rotation.x = -this.pose.fingers[i][j];
      }
      const spreadIdx = i - 1.5;
      this.pose.spread += (finalPose.spread - this.pose.spread) * kp * 0.25;
      this.fingerBases[i].rotation.y = -spreadIdx * this.pose.spread;
    }
    for (let j = 0; j < 3; j++) {
      this.pose.thumb[j] += (finalPose.thumb[j] - this.pose.thumb[j]) * kp;
    }
    const tuck = this.pose.thumb[0];
    this.thumbBase.rotation.set(-0.35 - tuck * 0.35, 0.75 - tuck * 1.0, 0.5 + tuck * 0.4, "YXZ");
    this.thumbJoints[1].rotation.x = -this.pose.thumb[1];
    this.thumbJoints[2].rotation.x = -this.pose.thumb[2];

    // Follow the main camera's orientation
    this.camera.quaternion.copy(cam.quaternion);
    this.anchor.visible = this.raise > 0.02;
  }

  private blendPose(a: HandPose, b: HandPose, t: number): HandPose {
    return {
      fingers: a.fingers.map((f, i) => f.map((v, j) => THREE.MathUtils.lerp(v, b.fingers[i][j], t))) as FingerCurls,
      thumb: a.thumb.map((v, i) => THREE.MathUtils.lerp(v, b.thumb[i], t)) as [number, number, number],
      spread: THREE.MathUtils.lerp(a.spread, b.spread, t),
    };
  }

  private onResize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    window.removeEventListener("resize", this.onResize);
  }
}

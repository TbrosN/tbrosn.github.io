import * as THREE from "three";
import { C, mat, rbox, cyl, sphere, cone, markDynamic } from "./kit";
import { batchStatic } from "./batcher";

export type HatKind = "none" | "top" | "cap" | "beret" | "chef" | "paper" | "bowler";
export type HairKind = "short" | "long" | "bun" | "bald";

export interface CharacterStyle {
  skin: number;
  shirt: number;
  pants: number;
  hair: number;
  hairStyle?: HairKind;
  hat?: HatKind;
  hatColor?: number;
  hatBand?: number;
  apron?: number;
  bowtie?: number;
  beard?: boolean;
  glasses?: boolean;
}

function capsule(r: number, len: number, material: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 12), material);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function darken(c: number, f: number): number {
  return new THREE.Color(c).multiplyScalar(f).getHex();
}

/**
 * Stylised carnival vendor built from primitives. Faces +Z, origin at the feet,
 * authored in meters (~1.85m tall). Looks at the player, blinks, waves when you
 * walk up, and gestures while talking.
 */
export class Character {
  readonly root: THREE.Group;
  private body: THREE.Group;
  private torso: THREE.Mesh;
  private head: THREE.Group;
  private eyes: THREE.Mesh[] = [];
  private armR: THREE.Group;
  private armL: THREE.Group;

  private t = Math.random() * 10;
  private nextBlink = 2 + Math.random() * 3;
  private blinkT = -1;
  private headYaw = 0;
  private headPitch = 0;
  private waveT = -1;
  private waveArmed = true;
  private gestureT = -1;

  private static readonly tmp = new THREE.Vector3();

  constructor(name: string, s: CharacterStyle) {
    this.root = new THREE.Group();
    this.root.name = name;
    markDynamic(this.root);
    this.root.userData.onInteract = () => this.gesture();

    this.body = new THREE.Group();
    this.root.add(this.body);

    const skin = mat(s.skin, { rough: 0.6 });
    const shirt = mat(s.shirt);
    const pants = mat(s.pants);
    const hair = mat(s.hair, { rough: 0.9 });
    const dark = mat(C.black, { rough: 0.4 });

    // Legs + shoes
    for (const x of [-0.1, 0.1]) {
      this.body.add(rbox(0.12, 0.08, 0.24, 0.03, dark, x, 0.04, 0.03));
      this.body.add(cyl(0.07, 0.075, 0.8, pants, x, 0.47, 0, 10));
    }
    this.body.add(rbox(0.38, 0.2, 0.24, 0.06, pants, 0, 0.9, 0));

    // Torso
    this.torso = capsule(0.19, 0.3, shirt);
    this.torso.scale.set(1.08, 1, 0.78);
    this.torso.position.y = 1.18;
    this.body.add(this.torso);

    if (s.apron !== undefined) {
      const apron = rbox(0.34, 0.56, 0.03, 0.01, mat(s.apron), 0, 1.0, 0.15);
      this.body.add(apron);
      this.body.add(rbox(0.36, 0.035, 0.3, 0.01, mat(s.apron), 0, 1.08, 0));
    }
    if (s.bowtie !== undefined) {
      const bt = mat(s.bowtie);
      const l = cone(0.045, 0.08, bt, -0.04, 1.45, 0.14, 4);
      l.rotation.z = Math.PI / 2;
      const r = cone(0.045, 0.08, bt, 0.04, 1.45, 0.14, 4);
      r.rotation.z = -Math.PI / 2;
      this.body.add(l, r, sphere(0.022, bt, 0, 1.45, 0.15, 8, 6));
    }

    // Arms (pivot at shoulder so they can wave/gesture)
    const makeArm = (side: 1 | -1) => {
      const pivot = new THREE.Group();
      pivot.position.set(0.25 * side, 1.38, 0);
      const upper = capsule(0.065, 0.26, shirt);
      upper.position.y = -0.17;
      const fore = capsule(0.055, 0.2, skin);
      fore.position.y = -0.42;
      const hand = sphere(0.07, skin, 0, -0.6, 0.01, 10, 8);
      hand.scale.set(0.85, 1, 0.7);
      pivot.add(upper, fore, hand);
      pivot.rotation.z = 0.12 * side;
      this.body.add(pivot);
      return pivot;
    };
    this.armR = makeArm(-1);
    this.armL = makeArm(1);

    // Neck + head
    this.body.add(cyl(0.065, 0.07, 0.14, skin, 0, 1.5, 0, 10));
    this.head = new THREE.Group();
    this.head.position.y = 1.67;
    this.body.add(this.head);

    const skull = sphere(0.17, skin, 0, 0, 0, 20, 16);
    skull.scale.set(1, 1.06, 1);
    this.head.add(skull);

    for (const x of [-0.17, 0.17]) {
      const ear = sphere(0.04, skin, x, -0.01, 0, 8, 6);
      ear.scale.x = 0.5;
      this.head.add(ear);
    }
    for (const x of [-0.062, 0.062]) {
      const eye = sphere(0.026, dark, x, 0.02, 0.148, 10, 8);
      eye.scale.set(0.9, 1.15, 0.5);
      eye.userData.baseY = 1.15;
      this.eyes.push(eye);
      this.head.add(eye);
      const shine = sphere(0.008, mat(C.white, { rough: 0.2 }), x + 0.008, 0.032, 0.162, 6, 4);
      this.eyes.push(shine);
      this.head.add(shine);
      const brow = rbox(0.06, 0.014, 0.02, 0.006, hair, x, 0.085, 0.152);
      brow.rotation.z = x > 0 ? -0.12 : 0.12;
      this.head.add(brow);
      const cheek = sphere(0.028, mat(0xf0a0a0, { rough: 0.8 }), x * 1.6, -0.045, 0.125, 8, 6);
      cheek.scale.z = 0.4;
      this.head.add(cheek);
    }
    this.head.add(sphere(0.03, mat(darken(s.skin, 0.92), { rough: 0.6 }), 0, -0.02, 0.172, 10, 8));
    const mouth = new THREE.Mesh(
      new THREE.TorusGeometry(0.042, 0.009, 6, 14, Math.PI),
      mat(0x7a2330, { rough: 0.6 }),
    );
    mouth.position.set(0, -0.07, 0.148);
    mouth.rotation.set(-0.25, 0, Math.PI);
    this.head.add(mouth);

    // Hair
    const style = s.hairStyle ?? "short";
    if (style !== "bald") {
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.182, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
        hair,
      );
      cap.rotation.x = -0.32;
      cap.position.set(0, 0.012, -0.012);
      cap.castShadow = true;
      this.head.add(cap);
      if (style === "long") {
        this.head.add(rbox(0.34, 0.34, 0.12, 0.05, hair, 0, -0.1, -0.1));
      }
      if (style === "bun") {
        this.head.add(sphere(0.08, hair, 0, 0.13, -0.15, 12, 10));
      }
    }
    if (s.beard) {
      const beard = new THREE.Mesh(
        new THREE.SphereGeometry(0.175, 18, 10, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45),
        hair,
      );
      beard.position.set(0, -0.01, 0.015);
      this.head.add(beard);
    }
    if (s.glasses) {
      const frame = mat(C.black, { rough: 0.3 });
      for (const x of [-0.062, 0.062]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.007, 6, 16), frame);
        ring.position.set(x, 0.02, 0.16);
        this.head.add(ring);
      }
      this.head.add(rbox(0.05, 0.008, 0.008, 0.003, frame, 0, 0.025, 0.165));
    }

    // Hats
    const hatMat = mat(s.hatColor ?? C.black, { rough: 0.7 });
    const band = mat(s.hatBand ?? C.red);
    switch (s.hat ?? "none") {
      case "top":
        this.head.add(cyl(0.24, 0.24, 0.02, hatMat, 0, 0.15, 0, 20));
        this.head.add(cyl(0.14, 0.145, 0.28, hatMat, 0, 0.29, 0, 20));
        this.head.add(cyl(0.147, 0.147, 0.05, band, 0, 0.19, 0, 20));
        break;
      case "bowler":
        this.head.add(cyl(0.23, 0.23, 0.02, hatMat, 0, 0.14, 0, 20));
        this.head.add(sphere(0.165, hatMat, 0, 0.15, 0, 18, 10));
        this.head.add(cyl(0.168, 0.168, 0.04, band, 0, 0.165, 0, 20));
        break;
      case "cap": {
        const dome = new THREE.Mesh(
          new THREE.SphereGeometry(0.185, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2),
          hatMat,
        );
        dome.position.y = 0.04;
        this.head.add(dome);
        const brim = rbox(0.22, 0.02, 0.16, 0.01, band, 0, 0.05, 0.2);
        brim.rotation.x = 0.12;
        this.head.add(brim);
        break;
      }
      case "beret": {
        const b = sphere(0.2, hatMat, 0.03, 0.15, -0.01, 18, 10);
        b.scale.set(1, 0.32, 1);
        b.rotation.z = -0.25;
        this.head.add(b, sphere(0.02, hatMat, 0.04, 0.22, 0, 6, 4));
        break;
      }
      case "chef":
        this.head.add(cyl(0.16, 0.16, 0.14, hatMat, 0, 0.18, 0, 18));
        for (const [x, z] of [[-0.07, 0], [0.07, 0], [0, 0.07], [0, -0.07], [0, 0]]) {
          this.head.add(sphere(0.11, hatMat, x, 0.3, z, 12, 10));
        }
        break;
      case "paper": {
        const p = cone(0.22, 0.16, hatMat, 0, 0.2, 0, 4);
        p.scale.set(1, 1, 0.3);
        p.rotation.y = Math.PI / 4;
        this.head.add(p);
        this.head.add(cyl(0.18, 0.18, 0.04, band, 0, 0.13, 0, 18));
        break;
      }
    }

    this.mergeStaticParts();
  }

  /**
   * Merge rigid parts per material so each vendor is ~20 draw calls instead of
   * ~35. Animated pieces (head, arms, torso, eyes) stay separate.
   */
  private mergeStaticParts(): void {
    for (const e of this.eyes) markDynamic(e);
    for (const o of [this.head, this.armR, this.armL, this.torso]) markDynamic(o);
    batchStatic(this.body);
    batchStatic(this.head);
    batchStatic(this.armR);
    batchStatic(this.armL);
  }

  /** Little "let me tell you about it" gesture when the player talks to us. */
  gesture(): void {
    this.gestureT = 0;
  }

  update(dt: number, playerWorld: THREE.Vector3 | null): void {
    this.t += dt;

    // Breathing
    const breath = Math.sin(this.t * 2.1);
    this.torso.scale.y = 1 + breath * 0.018;
    this.body.position.y = breath * 0.004;

    // Blinking
    this.nextBlink -= dt;
    if (this.nextBlink <= 0 && this.blinkT < 0) {
      this.blinkT = 0;
      this.nextBlink = 2.5 + Math.random() * 3.5;
    }
    let eyeScale = 1;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      eyeScale = Math.max(0.1, Math.abs(1 - this.blinkT / 0.07));
      if (this.blinkT > 0.14) this.blinkT = -1;
    }
    for (const e of this.eyes) e.scale.y = (e.userData.baseY ?? 1) * eyeScale;

    // Track the player with the head
    let targetYaw = Math.sin(this.t * 0.35) * 0.25;
    let targetPitch = 0;
    let dist = Infinity;
    if (playerWorld) {
      const local = Character.tmp.copy(playerWorld);
      this.root.worldToLocal(local);
      dist = Math.hypot(local.x, local.z); // local units are meters
      if (dist < 12) {
        targetYaw = THREE.MathUtils.clamp(Math.atan2(local.x, local.z), -1.1, 1.1);
        targetPitch = THREE.MathUtils.clamp(
          -Math.atan2(local.y - 1.67, Math.max(dist, 0.5)),
          -0.35,
          0.35,
        );
      }
    }
    const k = 1 - Math.exp(-dt * 5);
    this.headYaw += (targetYaw - this.headYaw) * k;
    this.headPitch += (targetPitch - this.headPitch) * k;
    this.head.rotation.set(this.headPitch, this.headYaw, 0);
    this.body.rotation.y = this.headYaw * 0.25;

    // Wave once as the player approaches
    if (dist < 7 && this.waveArmed) {
      this.waveArmed = false;
      this.waveT = 0;
    } else if (dist > 14) {
      this.waveArmed = true;
    }

    let rZ = -0.12;
    let rX = 0;
    let lX = 0;
    if (this.waveT >= 0) {
      this.waveT += dt;
      const p = this.waveT / 1.6;
      const env = Math.sin(Math.min(p, 1) * Math.PI);
      rZ = -0.12 - env * 2.5 + Math.sin(this.waveT * 14) * 0.25 * env;
      if (p >= 1) this.waveT = -1;
    } else if (this.gestureT >= 0) {
      this.gestureT += dt;
      const p = this.gestureT / 1.4;
      const env = Math.sin(Math.min(p, 1) * Math.PI);
      rX = -env * (0.9 + Math.sin(this.gestureT * 9) * 0.15);
      rZ = -0.12 - env * 0.3;
      lX = -env * 0.5;
      this.head.rotation.x += Math.sin(this.gestureT * 10) * 0.06 * env;
      if (p >= 1) this.gestureT = -1;
    }
    this.armR.rotation.set(rX, 0, rZ);
    this.armL.rotation.set(lX + Math.sin(this.t * 2.1) * 0.03, 0, 0.12);
  }
}

import * as THREE from "three";
import { C, mat, box, rbox, cyl, sphere, cone, rod, stripes, markDynamic, type ColliderList } from "./kit";
import { Decor, scallopRing, roundCollider } from "./props";
import { batchStatic } from "./batcher";

export interface Ride {
  group: THREE.Group;
  update(dt: number): void;
}

const GONDOLA_COLORS = [C.red, C.teal, C.gold, C.purple, C.orange, C.navy];

export function ferrisWheel(colliders: ColliderList): Ride {
  const g = new THREE.Group();
  const R = 8;
  const HUB = 10.8;
  const steel = mat(0xf4efe6, { rough: 0.5, metal: 0.2 });
  const red = mat(C.red, { rough: 0.5 });
  const iron = mat(C.iron, { rough: 0.5, metal: 0.4 });

  // Base + supports (static)
  g.add(box(11, 0.35, 5.2, mat(0x7d7f86, { rough: 0.9 }), 0, 0.175, 0));
  g.add(box(3, 0.2, 2.4, mat(C.wood), 0, 0.45, 2.6));
  for (const z of [-1.5, 1.5]) {
    const hub = new THREE.Vector3(0, HUB, z * 0.8);
    for (const x of [-4.4, 4.4]) {
      g.add(rod(new THREE.Vector3(x, 0.3, z), hub, 0.2, red, 10));
    }
    g.add(rod(new THREE.Vector3(-2.6, 4, z * 0.92), new THREE.Vector3(2.6, 4, z * 0.92), 0.12, red, 8));
  }
  const axle = cyl(0.32, 0.32, 3.2, iron, 0, HUB, 0, 14);
  axle.rotation.x = Math.PI / 2;
  g.add(axle);

  // Rotating wheel
  const wheel = new THREE.Group();
  wheel.position.y = HUB;
  g.add(wheel);
  const N = 12;
  const decor = new Decor();
  for (const z of [-0.95, 0.95]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.11, 8, 96), steel);
    rim.position.z = z;
    rim.castShadow = true;
    const inner = new THREE.Mesh(new THREE.TorusGeometry(R * 0.6, 0.08, 8, 64), steel);
    inner.position.z = z;
    wheel.add(rim, inner);
    const hubDisc = cyl(0.9, 0.9, 0.2, red, 0, 0, z, 20);
    hubDisc.rotation.x = Math.PI / 2;
    wheel.add(hubDisc);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const a2 = ((i + 0.5) / N) * Math.PI * 2;
      const tip = new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, z);
      wheel.add(rod(new THREE.Vector3(0, 0, z), tip, 0.06, steel, 6));
      // Zig-zag truss between the rims
      wheel.add(
        rod(
          new THREE.Vector3(Math.cos(a) * R * 0.6, Math.sin(a) * R * 0.6, z),
          new THREE.Vector3(Math.cos(a2) * R, Math.sin(a2) * R, z),
          0.04,
          steel,
          5,
        ),
      );
    }
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      decor.addBulb(
        wheel,
        new THREE.Vector3(Math.cos(a) * (R + 0.18), Math.sin(a) * (R + 0.18), z * 1.04),
        i % 3 === 0 ? 0xff9e7a : i % 3 === 1 ? 0xfff0c2 : 0xffd27a,
      );
    }
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      decor.addBulb(wheel, new THREE.Vector3(Math.cos(a) * 1.0, Math.sin(a) * 1.0, z * 1.15), 0xfff0c2);
    }
  }

  // Gondolas hang from cross bars and counter-rotate to stay level
  const gondolas: THREE.Group[] = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const p = new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, 0);
    wheel.add(rod(p.clone().setZ(-1.0), p.clone().setZ(1.0), 0.07, iron, 6));
    const gon = new THREE.Group();
    gon.position.copy(p);
    markDynamic(gon);
    const color = mat(GONDOLA_COLORS[i % GONDOLA_COLORS.length], { rough: 0.45 });
    gon.add(rod(new THREE.Vector3(0, 0, -0.55), new THREE.Vector3(0, -0.9, -0.55), 0.035, iron, 5));
    gon.add(rod(new THREE.Vector3(0, 0, 0.55), new THREE.Vector3(0, -0.9, 0.55), 0.035, iron, 5));
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(0.95, 0.4, 12, 1, true),
      mat(0xffffff, { map: stripes(GONDOLA_COLORS[i % GONDOLA_COLORS.length], C.cream, 6), side: THREE.DoubleSide }),
    );
    roof.position.y = -0.75;
    roof.castShadow = true;
    gon.add(roof);
    const tub = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.65, 0.75, 16, 1, true), color);
    (tub.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    tub.position.y = -1.9;
    tub.castShadow = true;
    gon.add(tub, cyl(0.65, 0.65, 0.08, color, 0, -2.27, 0, 16));
    gon.add(new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.05, 6, 24), mat(C.gold, { metal: 0.4, rough: 0.4 })).rotateX(Math.PI / 2).translateZ(1.52));
    for (const x of [-0.55, 0.55]) gon.add(cyl(0.03, 0.03, 0.85, iron, x, -1.15, 0, 5));
    batchStatic(gon);
    wheel.add(gon);
    gondolas.push(gon);
  }

  wheel.updateMatrixWorld(true);
  decor.build(wheel);
  batchStatic(wheel);
  markDynamic(wheel);

  colliders.add(g, new THREE.Vector3(0, 2, 0), new THREE.Vector3(11.2, 4, 5.4));

  let angle = 0;
  return {
    group: g,
    update(dt: number) {
      angle += dt * 0.09;
      wheel.rotation.z = angle;
      for (const gon of gondolas) {
        gon.rotation.z = -angle + Math.sin(angle * 6 + gon.position.x) * 0.04;
      }
    },
  };
}

// ---------------------------------------------------------------------------

const HORSE_COAT = [0xf7f3ea, 0x3a2a22, 0xc89a6a, 0xf7f3ea, 0x8a5a3b];
const SADDLE = [C.red, C.teal, C.gold, C.purple, C.navy];

function horse(i: number): THREE.Group {
  const g = new THREE.Group();
  const coat = mat(HORSE_COAT[i % HORSE_COAT.length], { rough: 0.35 });
  const mane = mat(i % 2 ? C.gold : 0x2a2a2a, { rough: 0.7 });
  const saddle = mat(SADDLE[i % SADDLE.length], { rough: 0.4 });
  const gold = mat(C.gold, { metal: 0.5, rough: 0.35 });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.55, 4, 12), coat);
  body.rotation.z = Math.PI / 2;
  body.scale.set(1, 1, 0.85);
  g.add(body);
  const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.32, 4, 8), coat);
  neck.position.set(0.42, 0.25, 0);
  neck.rotation.z = -0.7;
  g.add(neck);
  const head = rbox(0.38, 0.17, 0.16, 0.06, coat, 0.62, 0.42, 0);
  head.rotation.z = -0.5;
  g.add(head);
  for (const z of [-0.05, 0.05]) g.add(cone(0.035, 0.1, coat, 0.52, 0.58, z, 5));
  const maneM = rbox(0.4, 0.07, 0.05, 0.02, mane, 0.38, 0.36, 0);
  maneM.rotation.z = -0.75;
  g.add(maneM);
  const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.3, 3, 6), mane);
  tail.position.set(-0.52, -0.05, 0);
  tail.rotation.z = -0.6;
  g.add(tail);
  // Galloping legs
  const legs: [number, number, number][] = [
    [0.3, 0.6, 0.09],
    [0.3, 0.9, -0.09],
    [-0.3, -0.7, 0.09],
    [-0.3, -0.4, -0.09],
  ];
  for (const [x, rot, z] of legs) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.32, 3, 6), coat);
    leg.position.set(x + Math.sin(rot) * 0.15, -0.3, z);
    leg.rotation.z = rot;
    g.add(leg);
  }
  g.add(rbox(0.34, 0.06, 0.34, 0.03, saddle, -0.02, 0.2, 0));
  g.add(rbox(0.36, 0.3, 0.03, 0.02, saddle, -0.02, 0.05, 0.17));
  g.add(rbox(0.36, 0.3, 0.03, 0.02, saddle, -0.02, 0.05, -0.17));
  g.add(sphere(0.04, gold, 0.75, 0.38, 0, 6, 4));
  g.castShadow = true;
  return g;
}

export function carousel(colliders: ColliderList): Ride {
  const g = new THREE.Group();
  const R = 5.4;
  const wood = mat(C.wood, { rough: 0.85 });
  const gold = mat(C.gold, { metal: 0.55, rough: 0.3 });
  const red = mat(C.red, { rough: 0.5 });

  g.add(cyl(R + 0.4, R + 0.5, 0.25, mat(0x7d7f86, { rough: 0.9 }), 0, 0.125, 0, 40));

  const spin = new THREE.Group();
  g.add(spin);
  const decor = new Decor();

  spin.add(cyl(R, R, 0.3, wood, 0, 0.4, 0, 40));
  spin.add(cyl(R + 0.02, R + 0.02, 0.12, red, 0, 0.45, 0, 40));
  // Centre drum
  spin.add(cyl(1.3, 1.3, 3.5, mat(0xffffff, { map: stripes(C.red, C.cream, 8) }), 0, 2.3, 0, 24));
  spin.add(cyl(1.45, 1.45, 0.2, gold, 0, 0.65, 0, 24));
  spin.add(cyl(1.45, 1.45, 0.2, gold, 0, 3.95, 0, 24));
  // Canopy
  const canopy = new THREE.Mesh(
    new THREE.ConeGeometry(R + 0.6, 2.0, 32, 1, true),
    mat(0xffffff, { map: stripes(C.red, C.cream, 12), side: THREE.DoubleSide }),
  );
  canopy.position.y = 5.0;
  canopy.castShadow = true;
  spin.add(canopy);
  spin.add(cyl(R + 0.6, R + 0.6, 0.35, mat(C.navy), 0, 3.85, 0, 40));
  scallopRing(spin, R + 0.62, 3.67, 0.22, gold, red, 56);
  spin.add(cyl(0.06, 0.06, 1.0, gold, 0, 6.3, 0, 6));
  spin.add(sphere(0.22, gold, 0, 6.85, 0, 12, 8));
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    decor.addBulb(spin, new THREE.Vector3(Math.sin(a) * (R + 0.66), 3.85, Math.cos(a) * (R + 0.66)), i % 2 ? 0xfff0c2 : 0xffb36b);
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    decor.addBulb(spin, new THREE.Vector3(Math.sin(a) * 1.47, 3.6, Math.cos(a) * 1.47), 0xfff0c2);
  }

  // Poles + horses (two rings)
  const horses: { h: THREE.Group; phase: number }[] = [];
  const rings: [number, number][] = [
    [4.3, 12],
    [2.7, 8],
  ];
  let idx = 0;
  for (const [r, n] of rings) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (r < 3 ? 0.2 : 0);
      const x = Math.sin(a) * r;
      const z = Math.cos(a) * r;
      spin.add(cyl(0.045, 0.045, 3.2, gold, x, 2.15, z, 8));
      const h = horse(idx);
      h.position.set(x, 1.4, z);
      // Face along the direction of travel (counter-clockwise from above)
      h.rotation.y = a;
      markDynamic(h);
      batchStatic(h);
      spin.add(h);
      horses.push({ h, phase: idx * 1.3 });
      idx++;
    }
  }

  spin.updateMatrixWorld(true);
  decor.build(spin);
  batchStatic(spin);
  markDynamic(spin);

  roundCollider(colliders, g, R + 0.5, 4, 14);

  let t = 0;
  return {
    group: g,
    update(dt: number) {
      t += dt;
      spin.rotation.y = t * 0.32;
      for (const { h, phase } of horses) {
        h.position.y = 1.45 + Math.sin(t * 2.2 + phase) * 0.28;
        h.rotation.z = Math.sin(t * 2.2 + phase + 1) * 0.08;
      }
    },
  };
}

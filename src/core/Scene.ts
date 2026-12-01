import * as THREE from "three";
import { SUN_DIR, SKY } from "../world/carnival/Carnival";
import { DeviceDetector } from "../utils/DeviceDetector";

/**
 * Main scene setup with lighting and environment.
 * Late-afternoon light: warm low sun, soft sky fill, hazy horizon fog.
 */
export class Scene {
  public scene: THREE.Scene;
  public readonly sun: THREE.DirectionalLight;
  public readonly hemi: THREE.HemisphereLight;

  /** Half-size of the shadow frustum in world units, centred on the player. */
  private static readonly SHADOW_EXTENT = 230;
  private static readonly SUN_DISTANCE = 900;

  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(SKY.horizon);
    this.scene.fog = new THREE.Fog(SKY.horizon, 320, 1500);

    this.hemi = new THREE.HemisphereLight(0xcfe0ff, 0x8f7a5a, 1.15);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xffe0b5, 2.6);
    this.sun.castShadow = true;
    this.sun.userData.customShadow = true;
    const e = Scene.SHADOW_EXTENT;
    const cam = this.sun.shadow.camera;
    cam.left = -e;
    cam.right = e;
    cam.top = e;
    cam.bottom = -e;
    cam.near = 10;
    cam.far = Scene.SUN_DISTANCE * 2;
    const size = DeviceDetector.isMobile() ? 1024 : 2048;
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.6;
    this.scene.add(this.sun, this.sun.target);
    this.followPlayer(new THREE.Vector3());
  }

  /**
   * Keep the shadow frustum centred on the player, snapped to whole shadow-map
   * texels so shadows don't shimmer as you walk.
   */
  followPlayer(player: THREE.Vector3): void {
    const texel = (Scene.SHADOW_EXTENT * 2) / this.sun.shadow.mapSize.x;
    // Snap in the light's own XY plane
    const right = new THREE.Vector3().crossVectors(SUN_DIR, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, SUN_DIR).normalize();
    const target = new THREE.Vector3(player.x, 0, player.z);
    const rx = Math.round(target.dot(right) / texel) * texel;
    const uy = Math.round(target.dot(up) / texel) * texel;
    const along = target.dot(SUN_DIR);
    target.copy(right).multiplyScalar(rx).addScaledVector(up, uy).addScaledVector(SUN_DIR, along);
    this.sun.target.position.copy(target);
    this.sun.position.copy(target).addScaledVector(SUN_DIR, Scene.SUN_DISTANCE);
    this.sun.target.updateMatrixWorld();
  }

  add(object: THREE.Object3D): void {
    this.scene.add(object);
  }

  remove(object: THREE.Object3D): void {
    this.scene.remove(object);
  }
}

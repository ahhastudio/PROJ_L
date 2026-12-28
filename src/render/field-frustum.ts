import * as THREE from 'three';
import type { Stage } from './scene';

/** 카메라 회전과 떠다니는 원점을 반영해 화면 밖 개체를 인스턴스 목록에서 뺀다. */
export class FieldFrustum {
  private readonly frustum = new THREE.Frustum();
  private readonly sphere = new THREE.Sphere();
  private readonly view = new THREE.Matrix4();
  private readonly next = new THREE.Matrix4();
  private readonly offset = new THREE.Matrix4();
  private enabled = false;

  update(stage: Stage, fx: number, fy: number): boolean {
    const camera = stage.camera;
    if (!camera) return false;
    camera.updateMatrixWorld();
    this.next.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(this.offset.makeTranslation(-fx, 0, fy));
    if (this.enabled && this.view.equals(this.next)) return false;
    this.enabled = true;
    this.view.copy(this.next);
    this.frustum.setFromProjectionMatrix(this.view);
    return true;
  }

  visible(x: number, y: number, height: number, radius: number, padded = true): boolean {
    if (!this.enabled) return true;
    this.sphere.center.set(x, height * .5, -y);
    this.sphere.radius = padded ? Math.max(height, radius * 2) + .5 : Math.max(height * .5, radius);
    return this.frustum.intersectsSphere(this.sphere);
  }
}

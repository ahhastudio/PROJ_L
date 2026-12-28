import * as T from 'three';
import { TIGER_SPEED, TORTOISE_SPEED } from '../render/guardian-gait';
import { guardianModel } from '../render/guardian-art';
import { guardianPivot, guardianSize } from '../guardian-size';

const profiles = {
  tiger: ['sword', TIGER_SPEED, 1.78, 4.05],
  phoenix: ['mage', 7, 1.05, 8.3],
  dragon: ['archer', 5.5, 0.55, 6.35],
  tortoise: ['priest', TORTOISE_SPEED, 2.21, 5],
};

export function makeGuardian(asset, kind) {
  const [cls, speed, cy, height] = profiles[kind];
  const geo = asset.scene.getObjectByName(kind).geometry;
  geo.computeBoundingBox();
  const span = geo.boundingBox.getSize(new T.Vector3());
  span.y = height;
  const size = span.clone();
  const center = geo.boundingBox.getCenter(new T.Vector3());
  const scene = new T.Scene();
  const { body, setLevel, uniforms } = guardianModel(cls, geo);
  body.rotation.y = Math.PI;
  scene.add(body);
  let lastLevel;
  return {
    scene,
    size,
    duration: (2 * Math.PI) / speed,
    pose(time, level) {
      if (level !== lastLevel) {
        lastLevel = level;
        setLevel(level);
        if (level < 4) {
          body.geometry.computeBoundingBox();
          const box = body.geometry.boundingBox;
          const k = guardianSize(cls, level).size;
          const mid = box.getCenter(new T.Vector3());
          body.position.set(0, -mid.y*k - guardianPivot(cls)*(1-k), mid.z*k);
          box.getSize(size).multiplyScalar(k).addScalar(.45);
        } else {
          size.copy(span);
          body.position.set(0, -cy, center.z);
        }
        body.rotation.x = 0;
      }
      for (const u of uniforms) u.uTime.value = time;
      if (level < 4) return;
      const phase = time * speed;
      if (kind === 'phoenix') {
        body.position.y = -.35 * Math.sin(phase + .6 * Math.sin(phase)) - cy;
        body.rotation.x = .05 * Math.cos(phase);
      } else if (kind === 'dragon') {
        body.position.y = .32 * Math.sin(phase) - cy;
        body.rotation.x = -.03 * Math.sin(phase * 2);
      }
    },
  };
}

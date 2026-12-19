import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import balance from './data/balance.json';
import { HOUSE_SKINS, isHouseSkin, type HouseSkin } from './options';
import { Atmosphere } from './render/atmosphere';
import { groundDetail } from './render/ground-detail';
import { meadow } from './render/meadow';
import { house, merge, part } from './render/models';
import { LAWN, palette } from './render/palettes';
import { bakedProp, preloadHouseGallery } from './render/prop-assets';
import { YardRepairs } from './render/repairs';
import { Stage } from './render/scene';
import { toonMaterial } from './render/toon';
import { disposeRail, GATE_WIDTH, LOW_FENCE_SCALE, ringFence, yardGate } from './render/yard-models';

const names: Record<HouseSkin, string> = {
  original: '기본 오두막', us: '미국', de: '독일', es: '스페인', br: '브라질',
  tr: '튀르키예', jp: '일본', cn: '중국', kr: '한국 한옥',
};
const skins = Object.keys(HOUSE_SKINS) as HouseSkin[];
const status = document.querySelector<HTMLElement>('#status')!;

// 같은 조명과 잔디를 쓰되 회전할 때 카메라를 가릴 나무와 큰 소품은 생략한다.
function garden(stage: Stage) {
  new Atmosphere(stage).apply({ ...palette('default', 'yard'), horizon: 0xe4f5ff, hazeScale: 350 });
  // 두 겹의 낮은 능선은 한 메시로 합쳐 회전 중에도 지평선이 이어지게 한다.
  const hills = Array.from({ length: 96 }, (_, i) => {
    const angle = i * Math.PI / 24, far = i < 48, radius = far ? 720 : 170;
    return part(new THREE.IcosahedronGeometry(radius * .18, 1), far ? 0x7194ad : 0x8ebd59, {
      x: radius * Math.sin(angle), z: radius * Math.cos(angle),
      ry: i * 1.25, sy: (far ? .7 : .34) + .16 * Math.sin(i * 10),
    });
  });
  stage.origin.add(new THREE.Mesh(merge(hills), toonMaterial(0xffffff, { vertexColors: true })));
  const lawn = new THREE.PlaneGeometry(2000, 2000).rotateX(-Math.PI / 2);
  lawn.setAttribute('soil', new THREE.Float32BufferAttribute([0, 0, 0, 0], 1));
  const grass = new THREE.Mesh(lawn, groundDetail(toonMaterial(LAWN), 'field'));
  grass.receiveShadow = true;
  stage.origin.add(grass, meadow(balance.yardRadius));
}

async function gallery() {
  const canvas = document.querySelector('canvas')!;
  const stage = new Stage(canvas);
  let frame = 0;
  let last = 0;
  await preloadHouseGallery();
  if (!['house', 'fence', 'arch', 'houseWreck', 'housePatch', 'homeIntact', 'homePatch', 'homeWreck',
    ...skins.slice(1).flatMap(id => ['wall_' + id, 'roof_' + id])].every(bakedProp)) {
    throw new Error('주택 모델이 누락되었습니다.');
  }

  const repairs = new YardRepairs(house());
  repairs.cottage.rotation.y = Math.PI / 2;
  repairs.cottage.scale.setScalar(.9);
  stage.origin.add(repairs.cottage, repairs.ground);
  THREE.DefaultLoadingManager.onLoad = requestPaint;
  garden(stage);
  const radius = balance.yardRadius;
  const gate = yardGate(GATE_WIDTH);
  gate.position.z = -radius;
  gate.visible = false;
  stage.origin.add(gate);
  const fence = new THREE.Group();
  stage.origin.add(fence);
  const url = new URL(location.href);
  const scales = document.querySelectorAll<HTMLButtonElement>('[data-scale]');
  const initialScale = url.searchParams.get('view');
  let scale = initialScale === 'yard' || initialScale === 'raid' ? initialScale : 'house';

  const camera = stage.camera;
  const orbit = new OrbitControls(camera, canvas);
  orbit.enablePan = false;
  orbit.minPolarAngle = .16;
  orbit.maxPolarAngle = Math.PI / 2;
  orbit.minDistance = 8;
  orbit.maxDistance = 48;
  orbit.autoRotateSpeed = 1.7;
  function paint(now: number) {
    if (orbit.autoRotate) orbit.update(Math.min((now - last) / 1000, .06));
    last = now;
    stage.render();
    frame = 0;
    if (orbit.autoRotate) requestPaint();
  }
  function requestPaint() {
    if (!frame) frame = requestAnimationFrame(paint);
  }
  orbit.addEventListener('change', requestPaint);
  new ResizeObserver(() => {
    stage.resize();
    camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(.46 / Math.min(1, camera.aspect)));
    camera.updateProjectionMatrix();
    requestPaint();
  }).observe(canvas);
  const spin = document.querySelector('#spin')!;
  function rotate(on: boolean) {
    orbit.autoRotate = on;
    spin.setAttribute('aria-pressed', String(on));
    requestPaint();
  }
  spin.addEventListener('click', () => rotate(!orbit.autoRotate));
  orbit.addEventListener('start', () => rotate(false));
  function reset() {
    rotate(false);
    if (scale === 'house') {
      orbit.target.set(0, 2.86, 0);
      camera.position.set(-6.1, 6.6, -12.4);
    } else {
      orbit.target.set(0, .6, 0);
      camera.position.set(-15, 14, -27);
    }
    orbit.update();
  }
  function setScale(next: string, force = false) {
    const changeCamera = force || (scale === 'house') !== (next === 'house');
    scale = next;
    gate.visible = scale === 'raid';
    fence.scale.y = gate.visible ? 1 : LOW_FENCE_SCALE;
    scales.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.scale === scale)));
    if (scale === 'house') url.searchParams.delete('view');
    else url.searchParams.set('view', scale);
    history.replaceState(null, '', url);
    if (changeCamera) reset();
    requestPaint();
  }
  scales.forEach(b => b.onclick = () => setScale(b.dataset.scale!));
  setScale(scale, true);
  document.querySelector('#reset')!.addEventListener('click', reset);
  document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(button => {
    button.onclick = () => {
      rotate(false);
      const angle = THREE.MathUtils.degToRad(Number(button.dataset.view));
      const distance = Math.hypot(camera.position.x, camera.position.z) || orbit.getDistance();
      const y = scale === 'house' ? 4.6 : camera.position.y;
      camera.position.set(-Math.sin(angle) * distance, y, -Math.cos(angle) * distance);
      orbit.update();
    };
  });

  const states = document.querySelectorAll<HTMLButtonElement>('[data-remaining]');
  states.forEach(button => {
    button.onclick = () => {
      states.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      repairs.update(Number(button.dataset.remaining), 10, 2);
      requestPaint();
    };
  });
  const list = document.querySelector('#homes')!;
  const buttons = skins.map((skin, index) => {
    const button = document.createElement('button');
    button.textContent = names[skin];
    button.style.setProperty('--pos', (100 * index / (skins.length - 1)) + '%');
    button.onclick = () => select(skin);
    list.append(button);
    return button;
  });
  function select(skin: HouseSkin) {
    const index = skins.indexOf(skin);
    repairs.setSkin(skin);
    for (const rail of [...fence.children]) disposeRail(rail as THREE.Mesh);
    for (const { mesh } of ringFence(radius, GATE_WIDTH / (2 * radius), 1, skin)) fence.add(mesh);
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
    document.querySelector('h2 b')!.textContent = String(index + 1).padStart(2, '0');
    document.querySelector('h2 span')!.textContent = names[skin];
    url.searchParams.set('skin', skin);
    history.replaceState(null, '', url);
    requestPaint();
  }
  const initial = url.searchParams.get('skin');
  select(isHouseSkin(initial) ? initial : 'original');
  status.hidden = true;
}

gallery().catch(error => {
  console.error(error);
  status.textContent = '집을 불러오지 못했어요. 새로고침해 주세요.';
});

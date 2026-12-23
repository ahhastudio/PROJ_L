// 캐릭터와 몬스터의 삼각형 수를 원본과 줄인 것으로 나란히 보는 페이지. 게임과 같은 배우, 같은 그림체를 쓴다.
import * as THREE from 'three';
import data from './data/monsters.json';
import { createActor, preloadAssets, type Actor } from './render/assets';
import { DragonModel } from './render/dragon-model';
import { bodyMeshes, countTriangles, liteReady, makeLite } from './render/lite-model';
import { Stage } from './render/scene';
import { preloadProps } from './render/prop-assets';
import { loadCat } from './render/yard-cat';

interface Entry { id: string; name: string; /** 게임 속 키(m) */ tall: number; use: string; /** 들판에 떼로 나온다 */ crowd?: true }
interface Body { root: THREE.Object3D; tick(dt: number, walk: boolean): void }

const FIELD = 'Field crowd', HERO = 'Hero', BOSS = 'One at a time';
const ENTRIES: Entry[] = [
  ...['goblin', 'skeleton', 'orc', 'knight', 'demon', 'golem', 'wolf', 'spider'].map(id => ({ id, name: data[id as 'goblin'].name, tall: data[id as 'goblin'].height, use: FIELD, crowd: true as const })),
  { id: 'miniboss', name: data.miniboss.name, tall: data.miniboss.height, use: BOSS },
  { id: 'gatekeeper', name: data.gatekeeper.name, tall: data.gatekeeper.height, use: BOSS },
  { id: 'demonLord', name: data.demonLord.name, tall: data.demonLord.height, use: BOSS },
  { id: 'dragon', name: 'Dragon', tall: 90, use: BOSS },
  { id: 'cat', name: "Giant's Cat", tall: 9, use: BOSS },
  ...([['sword', 'Swordsman'], ['archer', 'Archer'], ['mage', 'Mage'], ['priest', 'Priest']] as const).map(([id, name]) => ({ id, name, tall: 1.7, use: HERO })),
];
/** 줄인 목표. 떼로 나오는 몬스터를 기준으로 하고, 한둘만 나오는 큰 모델은 조금 더 남긴다. */
const GOALS = { medium: (n: number) => Math.max(Math.min(2400, n * .5), n > 2e4 ? n * .2 : 0), far: (n: number) => Math.max(Math.min(700, n * .25), n > 2e4 ? n * .06 : 0) };
type Level = keyof typeof GOALS;
/** 강화를 마친 마당에서 한 번에 보인 들판 몬스터 수(실측) */
const CROWD = 1390;
const SHOW = 2;

const $ = <T extends HTMLElement>(q: string): T => document.querySelector<T>(q)!;
const number = (n: number): string => Math.round(n).toLocaleString('en-US');
const form = $<HTMLFormElement>('#tools'), canvas = $<HTMLCanvasElement>('#stage');
const stage = new Stage(canvas), { scene, camera } = stage;

scene.background = new THREE.Color(0xa9d8ef);
const sun = new THREE.DirectionalLight(0xfff0d2, 2.2);
sun.position.set(-4, 7, 6);
scene.add(new THREE.HemisphereLight(0xfffaf0, 0xb7a9b4, 1.6), sun);
const ground = new THREE.Mesh(new THREE.CircleGeometry(400, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x86c65a }));
ground.position.y = -.02;
scene.add(ground);

const lines = new THREE.MeshBasicMaterial({ color: 0x15101c, wireframe: true });
lines.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <logdepthbuf_fragment>', '#include <logdepthbuf_fragment>\n#ifdef USE_LOGARITHMIC_DEPTH_BUFFER\ngl_FragDepth -= .00004;\n#endif'); };

async function build(id: string): Promise<Body> {
  if (id === 'cat') {
    const cat = await loadCat();
    let t = 0;
    return { root: cat.group, tick: (dt, walk) => { t += dt; cat.pose(walk ? 'walk' : 'sit', t); } };
  }
  if (id === 'dragon') {
    const dragon = new DragonModel();
    dragon.group.traverse(o => { o.frustumCulled = false; });
    return { root: dragon.group, tick: () => {} };
  }
  const actor: Actor = createActor(id);
  let now = '';
  return { root: actor.object, tick: (dt, walk) => { const want = walk ? 'walk' : 'idle'; if (want !== now) actor.play(now = want); actor.update(dt); } };
}

/** 한쪽에 서는 모델. 키를 SHOW m로 맞춰 어떤 종류든 같은 크기로 본다. */
class Stand {
  readonly place = new THREE.Group();
  private constructor(readonly body: Body, readonly count: number) {}
  static async make(id: string, level?: Level): Promise<Stand> {
    const body = await build(id);
    body.tick(0, false);
    if (level) makeLite(body.root, GOALS[level](countTriangles(body.root)), level === 'medium' ? .012 : .1);
    const s = new Stand(body, countTriangles(body.root)), turn = new THREE.Group(), box = new THREE.Box3();
    body.root.updateMatrixWorld(true);
    for (const m of bodyMeshes(body.root)) box.expandByObject(m, true);
    const size = box.getSize(new THREE.Vector3()), k = SHOW / Math.max(size.y, Math.hypot(size.x, size.z) * .72);
    turn.scale.setScalar(k);
    turn.position.set(-(box.min.x + box.max.x) / 2 * k, -box.min.y * k, -(box.min.z + box.max.z) / 2 * k);
    turn.add(body.root);
    s.place.add(turn);
    return s;
  }
  /** 옆에 선 모델과 똑같은 순간의 자세를 취한다. */
  mimic(other: Stand): void {
    const from: THREE.Object3D[] = [], to: THREE.Object3D[] = [];
    other.body.root.traverse(o => { if (!other.wires.includes(o as THREE.Mesh)) from.push(o); });
    this.body.root.traverse(o => { if (!this.wires.includes(o as THREE.Mesh)) to.push(o); });
    if (from.length !== to.length) return;
    from.forEach((a, i) => {
      const b = to[i];
      b.position.copy(a.position); b.quaternion.copy(a.quaternion); b.scale.copy(a.scale); b.visible = a.visible;
      if (!(a instanceof THREE.Mesh) || !(b instanceof THREE.Mesh)) return;
      a.morphTargetInfluences?.forEach((v, k) => { b.morphTargetInfluences![k] = v; });
      const p = (a.material as THREE.MeshToonMaterial).map, q = (b.material as THREE.MeshToonMaterial).map;
      if (p && q && p !== q) q.offset.copy(p.offset);
    });
  }
  private wires: THREE.Mesh[] = [];
  wire(on: boolean): void {
    for (const w of this.wires) w.removeFromParent();
    this.wires = [];
    if (!on) return;
    for (const m of bodyMeshes(this.body.root)) {
      let w: THREE.Mesh;
      if (m instanceof THREE.SkinnedMesh) { const s = new THREE.SkinnedMesh(m.geometry, lines); s.bind(m.skeleton, m.bindMatrix); s.bindMode = m.bindMode; w = s; }
      else { w = new THREE.Mesh(m.geometry, lines); w.morphTargetInfluences = m.morphTargetInfluences; }
      w.frustumCulled = false;
      m.add(w);
      this.wires.push(w);
    }
  }
}

let shown: { entry: Entry; pair: [Stand, Stand] } | null = null;
let yaw = .5, tilt = .12, zoom = 1, asked = 0;
const level = (): Level => new FormData(form).get('level') as Level;
const checked = (name: string): boolean => new FormData(form).has(name);
const cache = new Map<string, Promise<Stand>>();
const stand = (id: string, level?: Level): Promise<Stand> => {
  const key = `${id}:${level ?? ''}`;
  if (!cache.has(key)) cache.set(key, Stand.make(id, level));
  return cache.get(key)!;
};

async function show(entry: Entry): Promise<void> {
  const mine = ++asked, pair = await Promise.all([stand(entry.id), stand(entry.id, level())]);
  if (mine !== asked) return;
  if (shown) for (const s of shown.pair) { s.wire(false); s.place.removeFromParent(); }
  shown = { entry, pair };
  for (const s of pair) { s.wire(checked('wire')); scene.add(s.place); }
  const [a, b] = pair.map(s => s.count);
  $('#before').textContent = number(a);
  $('#after').textContent = number(b);
  $('#saved').textContent = `${Math.round((1 - b / a) * 100)}% fewer`;
  $('#crowd').textContent = entry.crowd
    ? `A crowd of ${number(CROWD)}: ${(a * CROWD / 1e6).toFixed(1)} million triangles now, ${(b * CROWD / 1e6).toFixed(1)} million optimized.`
    : entry.use === HERO ? 'At most four heroes are on screen, so they can stay detailed.' : 'Only one or a few are on screen at a time, so this matters little.';
  document.querySelectorAll('#list button').forEach(el => el.setAttribute('aria-current', String((el as HTMLElement).dataset.id === entry.id)));
  history.replaceState(null, '', `${location.search}#${entry.id}`);
}

function draw(dt: number): void {
  if (!shown) return;
  const away = Number(new FormData(form).get('away')), wide = camera.aspect;
  // 거리 보기: 키를 맞춘 만큼 카메라도 같은 비율로 물러나면 게임에서 그 거리에 선 크기와 같다
  camera.fov = away ? 55 : 22;
  camera.updateProjectionMatrix();
  const back = away ? away * SHOW / shown.entry.tall : Math.max(8.2, 12.6 / wide) * zoom, half = Math.tan(camera.fov * Math.PI / 360) * back;
  const gap = half * wide * .5;
  shown.pair.forEach((s, i) => {
    s.place.position.x = i ? gap : -gap;
    // 화면 옆으로 비켜 선 만큼 돌려, 양쪽을 같은 각도에서 본다
    s.place.rotation.y = yaw - Math.atan2(s.place.position.x, back);
    if (!i) s.body.tick(dt, checked('walk')); else s.mimic(shown!.pair[0]);
  });
  camera.position.set(0, SHOW * .52 + back * Math.sin(tilt), back * Math.cos(tilt));
  camera.lookAt(0, SHOW * .47, 0);
  stage.render();
}

/** 목록의 작은 그림: 원본을 한 번씩 그려 옮긴다. */
async function thumbnails(): Promise<void> {
  for (const entry of ENTRIES) {
    const s = await stand(entry.id), out = $<HTMLCanvasElement>(`#list button[data-id="${entry.id}"] canvas`);
    $(`#list button[data-id="${entry.id}"] i`).textContent = number(s.count);
    const kept: Stand[] = shown?.pair ?? [], on = kept.includes(s);
    for (const k of kept) k.place.visible = false;
    if (!on) scene.add(s.place);
    s.place.visible = true;
    s.place.position.x = 0; s.place.rotation.y = .5;
    camera.fov = 40; camera.updateProjectionMatrix();
    camera.position.set(0, 1.35, 3.5); camera.lookAt(0, .98, 0);
    stage.render();
    const w = canvas.width, h = canvas.height, side = Math.min(w, h);
    out.getContext('2d')!.drawImage(canvas, (w - side) / 2, (h - side) / 2, side, side, 0, 0, out.width, out.height);
    if (!on) s.place.removeFromParent();
    for (const k of kept) k.place.visible = true;
    draw(0);
    await new Promise(r => setTimeout(r, 0));
  }
}

const list = $('#list');
for (const entry of ENTRIES) {
  const li = document.createElement('li'), b = document.createElement('button'), pic = document.createElement('canvas'), text = document.createElement('span'), name = document.createElement('b'), use = document.createElement('small'), count = document.createElement('i');
  b.type = 'button'; b.dataset.id = entry.id; pic.width = pic.height = 124; name.textContent = entry.name; use.textContent = entry.use; count.textContent = '…';
  text.append(name, use); b.append(pic, text, count); li.append(b); list.append(li);
  b.addEventListener('click', () => void show(entry));
}
form.addEventListener('change', e => {
  const input = e.target as HTMLInputElement;
  if (input.name === 'level' && shown) void show(shown.entry);
  if (input.name === 'wire') shown?.pair.forEach(s => s.wire(input.checked));
});
canvas.addEventListener('pointerdown', e => canvas.setPointerCapture(e.pointerId));
canvas.addEventListener('pointermove', e => {
  if (!canvas.hasPointerCapture(e.pointerId)) return;
  yaw += e.movementX * .009;
  tilt = Math.max(-.05, Math.min(1.1, tilt + e.movementY * .006));
});
canvas.addEventListener('wheel', e => { e.preventDefault(); zoom = Math.max(.35, Math.min(1.8, zoom * Math.exp(e.deltaY * .001))); }, { passive: false });

const status = $('#status');
try {
  await Promise.all([preloadAssets().then(r => r.background), preloadProps(), liteReady]);
  await show(ENTRIES.find(e => e.id === location.hash.slice(1)) ?? ENTRIES[0]);
  status.textContent = '';
  draw(0);
  await thumbnails();
  document.body.dataset.ready = 'true';
} catch (e) {
  console.error(e);
  status.textContent = 'Could not load the models. Please refresh the page.';
}
let last = performance.now();
stage.renderer.setAnimationLoop(now => { draw(Math.min(.05, (now - last) / 1000)); last = now; });
Object.assign(window, { __gallery: { show: (id: string) => show(ENTRIES.find(e => e.id === id)!), draw, stand, ENTRIES, turn: (y: number) => { yaw = y; } } });

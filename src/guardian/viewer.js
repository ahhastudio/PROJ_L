import { applyLook, inkPass } from './ink.js';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
const by = (id) => document.getElementById(id);
const info = [
  ['White Tiger', 'big-cats', 'Run', 61765],
  ['Phoenix', 'mythical-creatures', 'Fly', 58999],
  ['Eastern Dragon', 'dragons', 'Fly', 102319],
];
const labels = {
  Idle: '대기',
  Roar: '포효',
  Run: '달리기',
  Call: '울음',
  Fly: '비행',
  Attack: '공격',
  Walk: '걷기',
  Trot: '속보',
  Sit: '앉기',
  Peck: '쪼기',
  Glide: '활공',
};
const canvas = by('screen');
const context = canvas.getContext('webgl2', { antialias: true, alpha: true });
if (!context) {
  by('status').textContent = 'WebGL 2를 지원하는 브라우저에서 열어 주세요.';
  throw new Error('WebGL 2 unavailable');
}
const r = new T.WebGLRenderer({ canvas, context, antialias: true, alpha: true });
r.setPixelRatio(Math.min(devicePixelRatio, 2));
const sc = new T.Scene(),
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.001, 200);
const controls = new OrbitControls(camera, r.domElement);
controls.enablePan = false;
controls.minZoom = 0.45;
controls.maxZoom = 7;
sc.add(new T.HemisphereLight(0xfff6ec, 0xb8bee9, 1.62));
for (const [clr, w, x, y, z] of [
  [0xffedd5, 2.3, 3, 6, 3],
  [0xc5e5ff, 1.79, -3, 3, -4],
]) {
  const lamp = new T.DirectionalLight(clr, w);
  lamp.position.set(x, y, z);
  sc.add(lamp);
}
let index = -1,
  model,
  mixer,
  action,
  playing = true,
  last = 0;
const pool = [],
  loader = new GLTFLoader(),
  center = new T.Vector3(),
  size = new T.Vector3();
let mode = 'both',
  tall = false,
  W = 1,
  H = 1;
const drawInk = inkPass(r);
let dirty = true;
controls.addEventListener('change', () => (dirty = true));
function frame() {
  dirty = true;
  const w = Math.max(2, canvas.clientWidth),
    h = Math.max(2, canvas.clientHeight);
  r.setSize(w, h, false);
  tall = w < h * 1.08;
  by('app').classList.toggle('tall', tall);
  W = mode === 'both' && !tall ? Math.floor(w / 2) : w;
  H = mode === 'both' && tall ? Math.floor(h / 2) : h;
  const v =
    1.1 * Math.max(size.y, (Math.hypot(size.x, size.z) * H) / W, (size.z + size.x) * 0.29, 0.05);
  camera.left = (-v * W) / H / 2;
  camera.right = -camera.left;
  camera.top = v / 2;
  camera.bottom = -v / 2;
  camera.updateProjectionMatrix();
}
function aim(a) {
  camera.zoom = 1;
  controls.target.copy(center);
  camera.position.set(Math.sin(a) * 30, a === 0 ? 1.5 : 5, Math.cos(a) * 30).add(center);
  controls.update();
  frame();
  if (a === 0) {
    const height = Math.max(size.y + 0.05 * size.z, (size.x * H) / W);
    camera.zoom = Math.max(1, (camera.top - camera.bottom) / (height * 1.15));
    camera.updateProjectionMatrix();
  }
}
const bounds = new WeakMap();
function clip(name) {
  mixer.stopAllAction();
  action = mixer.clipAction(T.AnimationClip.findByName(model.animations, name)).reset().play();
  // Fit the full motion, not just frame zero. Cache each sampled envelope.
  let box = bounds.get(action.getClip());
  if (!box) {
    box = new T.Box3();
    for (let n = 0; n < 9; n++) {
      mixer.setTime((action.getClip().duration * n) / 9);
      model.updateMatrixWorld(true);
      box.expandByObject(model, true);
    }
    bounds.set(action.getClip(), box);
  }
  box.getCenter(center);
  box.getSize(size);
  mixer.setTime(0.11);
  aim(index === 1 ? 0.53 : 0.82);
}
for (const key of ['normal', 'both', 'ink']) {
  by(key).onclick = () => {
    mode = key;
    by('app').dataset.mode = mode;
    for (const m of ['normal', 'both', 'ink']) by(m).setAttribute('aria-pressed', m === mode);
    frame();
  };
}
async function load(i) {
  if (i === index) return;
  index = i;
  const [name, link, def, tris] = info[i];
  const file = name.toLowerCase().replace(' ', '-') + '.glb';
  const url = './guardians/' + file;
  by('app').dataset.ready = '';
  by('status').hidden = false;
  by('status').textContent = '모델 불러오는 중…';
  by('select').disabled = by('time').disabled = true;
  by('dl').hidden = true;
  document.querySelectorAll('nav button').forEach((b, k) => b.setAttribute('aria-pressed', k === i));
  let asset;
  try {
    pool[i] ??= loader.loadAsync(url);
    asset = await pool[i];
  } catch (err) {
    pool[i] = null;
    if (i !== index) return;
    index = -1;
    by('status').textContent = '불러오지 못했어요. 위에서 신수를 다시 선택해 주세요.';
    console.error(err);
    return;
  }
  if (i !== index) return;
  mixer?.stopAllAction();
  model?.removeFromParent();
  model = asset.scene;
  model.animations = asset.animations;
  sc.add(model);
  mixer = new T.AnimationMixer(model);
  by('src').textContent = name + ' · vinish.dev';
  by('src').href = 'https://vinish.dev/free-3d-models/' + link;
  by('dl').download = file;
  by('dl').href = url;
  by('dl').hidden = false;
  by('count').textContent = tris.toLocaleString('ko-KR') + ' tris';
  by('select').replaceChildren(
    ...asset.animations.map((a) => new Option(labels[a.name] || a.name, a.name, false, a.name === def)),
  );
  clip(def);
  by('select').disabled = by('time').disabled = false;
  by('status').hidden = true;
  by('app').dataset.ready = i;
}
by('select').onchange = (e) => clip(e.target.value);
by('pause').onclick = () => {
  playing = !playing;
  by('pause').textContent = playing ? '멈춤' : '재생';
};
by('front').onclick = () => aim(0);
by('side').onclick = () => aim(Math.PI / 2);
by('angle').onclick = () => aim(0.95);
const ids = ['tiger', 'phoenix', 'dragon'];
document.querySelectorAll('nav button').forEach((button, i) => {
  button.onclick = () => {
    history.replaceState(null, '', '#' + ids[i]);
    load(i);
  };
});
new ResizeObserver(frame).observe(canvas);
by('time').oninput = (e) => {
  if (playing) by('pause').click();
  mixer.setTime(Math.min(0.99999, +e.target.value) * action.getClip().duration);
  dirty = true;
};
function render(t) {
  if (playing && mixer && by('app').dataset.ready !== '')
    mixer.update(Math.min(0.06, (t - last) / 1000));
  last = t;
  controls.update();
  if ((playing || dirty) && model && by('app').dataset.ready !== '') {
    dirty = false;
    by('time').value = action.time / action.getClip().duration;
    r.setScissorTest(true);
    const panel = (x, y) => {
      r.setViewport(x, y, W, H);
      r.setScissor(x, y, W, H);
    };
    if (mode !== 'ink') {
      panel(0, mode === 'both' && tall ? H : 0);
      applyLook(model, index, false);
      r.render(sc, camera);
    }
    if (mode !== 'normal') {
      panel(mode === 'both' && !tall ? W : 0, 0);
      applyLook(model, index, true);
      drawInk(sc, camera, W, H, r.getPixelRatio());
    }
    r.setScissorTest(false);
  }
  requestAnimationFrame(render);
}
function openLink() {
  load(Math.max(0, ids.indexOf(location.hash.slice(1))));
}
window.addEventListener('hashchange', openLink);
openLink();
requestAnimationFrame(render);

import { makeGuardian } from './custom.js';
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
const pool = {},
  loader = new GLTFLoader(),
  center = new T.Vector3(),
  size = new T.Vector3();
const ids = ['tiger', 'phoenix', 'dragon', 'tortoise'];
const names = { normal: '원본', ink: '게임풍', custom: '직접 제작' };
const modes = {
  both: ['normal', 'ink', 'custom'],
  pair: ['ink', 'custom'],
  normal: ['normal'],
  ink: ['ink'],
  custom: ['custom'],
};
const drawInk = inkPass(r);
const customCamera = camera.clone(),
  origin = new T.Vector3(),
  viewDir = new T.Vector3();
const handmade = [];
let preference = 'both',
  panels = [],
  level = 5,
  guardian,
  seconds = 0,
  dirty = true,
  tall = false,
  W = 1,
  H = 1;
controls.addEventListener('change', () => (dirty = true));

function frame() {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!w || !h || !panels.length) return;
  r.setSize(w, h, false);
  tall = w < h * 1.08;
  by('app').classList.toggle('tall', tall);
  W = tall ? w : Math.floor(w / panels.length);
  H = tall ? Math.floor(h / panels.length) : h;
  canvas.parentElement.style.backgroundSize = tall
    ? '100% ' + 100 / panels.length + '%'
    : 100 / panels.length + '% 100%';
  dirty = true;
}

function updateLayout() {
  const mode = info[index] ? preference : 'custom';
  panels = modes[mode];
  for (const key of Object.keys(modes)) {
    by(key).setAttribute('aria-pressed', key === mode);
    by(key).hidden = !info[index] && key !== 'custom';
  }
  by('app').dataset.mode = mode;
  by('panels').replaceChildren(
    ...panels.map((key) => {
      const panel = document.createElement('div');
      panel.id = key + 'Label';
      const title = document.createElement('b');
      title.textContent = names[key];
      panel.append(title);
      return panel;
    }),
  );
  const external = mode !== 'custom';
  const own = panels.includes('custom');
  by('select').hidden = by('sourceInfo').hidden = by('dl').hidden = !external;
  by('count').hidden = own;
  by('levels').hidden = by('credit').hidden = !own;
  if (own) {
    const move = ['원소 알', '도깨비불', '새끼'][level - 1] ?? ['질주', '비행', '비행', '걸음'][index];
    by('customLabel').firstChild.textContent = '직접 제작 · Lv. ' + level;
    by('credit').textContent =
      '직접 제작 · Lazy Hero · ' + move + (external ? '  /  동작 선택은 원본과 게임풍에 적용' : '');
  }
  frame();
}
function aim(a) {
  camera.zoom = 1;
  camera.position.set(Math.sin(a) * 30, a === 0 ? 1.5 : 5, Math.cos(a) * 30).add(controls.target);
  controls.update();
  dirty = true;
}
// Keep direction and zoom locked, fitting the two different silhouettes independently.
// The first three forms have their own framing.
function fit(cam, span) {
  const x = Math.abs(viewDir.x),
    z = Math.abs(viewDir.z);
  const side = Math.hypot(x, z);
  const width = (span.x * z + span.z * x) / Math.max(0.001, side);
  const height =
    span.y * side + (Math.abs(viewDir.y) * (span.x * x + span.z * z)) / Math.max(0.001, side);
  const v = 1.1 * Math.max(0.1, height, (width * H) / W);
  cam.left = (-v * W) / H / 2;
  cam.right = -cam.left;
  cam.top = v / 2;
  cam.bottom = -v / 2;
  cam.updateProjectionMatrix();
}
for (const key of Object.keys(modes))
  by(key).onclick = () => {
    if (!info[index]) return;
    preference = key;
    updateLayout();
  };
const levelButtons = document.querySelectorAll('#levels button');
function setLevel(n) {
  level = n;
  levelButtons.forEach((button, i) => button.setAttribute('aria-pressed', i + 1 === level));
  if (guardian) updateLayout();
}
levelButtons.forEach((button, i) => (button.onclick = () => setLevel(i + 1)));
setLevel(5);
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
  controls.target.copy(center);
  seconds = 0.11;
  aim(index === 1 ? 0.53 : 0.82);
}
function fetchAsset(file) {
  const url = './guardians/' + file;
  pool[file] ??= loader.loadAsync(url).catch((error) => {
    delete pool[file];
    throw error;
  });
  return pool[file];
}
async function load(i) {
  if (i === index) return;
  index = i;
  by('app').dataset.ready = '';
  by('status').hidden = false;
  by('status').textContent = '모델 불러오는 중…';
  by('time').disabled = by('select').disabled = true;
  document.querySelectorAll('nav button').forEach((b, k) => b.setAttribute('aria-pressed', k === i));
  const [name, link, def, tris] = info[i] ?? [];
  const file = name?.toLowerCase().replace(' ', '-') + '.glb';
  let asset, custom;
  try {
    [custom, asset] = await Promise.all([fetchAsset('lazy-hero.glb'), name ? fetchAsset(file) : null]);
  } catch (err) {
    if (i !== index) return;
    index = -1;
    by('status').textContent = '불러오지 못했어요. 위에서 신수를 다시 선택해 주세요.';
    console.error(err);
    return;
  }
  if (i !== index) return;
  mixer?.stopAllAction();
  model?.removeFromParent();
  guardian = handmade[i] ??= makeGuardian(custom, ids[i]);
  model = asset?.scene;
  action = mixer = null;
  if (asset) {
    model.animations = asset.animations;
    sc.add(model);
    mixer = new T.AnimationMixer(model);
    by('src').textContent = name + ' · vinish.dev';
    by('src').href = 'https://vinish.dev/free-3d-models/' + link;
    by('dl').download = file;
    by('dl').href = './guardians/' + file;
    by('count').textContent = tris.toLocaleString('ko-KR') + ' tris';
    by('select').replaceChildren(
      ...asset.animations.map(
        (a) => new Option(labels[a.name] || a.name, a.name, false, a.name === def),
      ),
    );
    clip(def);
  } else {
    seconds = 0;
    controls.target.copy(origin);
    aim(0.82);
  }
  updateLayout();
  by('time').disabled = by('select').disabled = false;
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
by('angle').onclick = () => aim(0.82);
document.querySelectorAll('nav button').forEach((button, i) => {
  button.onclick = () => {
    history.replaceState(null, '', '#' + ids[i]);
    load(i);
  };
});
new ResizeObserver(frame).observe(canvas);
function duration() {
  return action && by('app').dataset.mode !== 'custom' ? action.getClip().duration : guardian.duration;
}
by('time').oninput = (e) => {
  if (playing) by('pause').click();
  seconds = Math.min(0.99999, +e.target.value) * duration();
  mixer?.setTime(seconds);
  dirty = true;
};
function render(t) {
  const delta = Math.min(0.06, (t - last) / 1000);
  last = t;
  controls.update();
  if ((playing || dirty) && guardian && by('app').dataset.ready !== '') {
    dirty = false;
    if (playing) {
      seconds += delta;
      mixer?.update(delta);
    }
    by('time').value = (seconds % duration()) / duration();
    viewDir.copy(camera.position).sub(controls.target).normalize();
    r.setScissorTest(true);
    panels.forEach((panel, i) => {
      const x = tall ? 0 : W * i,
        y = tall ? H * (panels.length - i - 1) : 0;
      r.setViewport(x, y, W, H);
      r.setScissor(x, y, W, H);
      if (panel === 'custom') {
        guardian.pose(seconds, level);
        customCamera.position.copy(viewDir).multiplyScalar(30);
        customCamera.quaternion.copy(camera.quaternion);
        customCamera.zoom = camera.zoom;
        fit(customCamera, guardian.size);
        r.render(guardian.scene, customCamera);
      } else {
        fit(camera, size);
        applyLook(model, index, panel === 'ink');
        if (panel === 'ink') drawInk(sc, camera, W, H, r.getPixelRatio());
        else r.render(sc, camera);
      }
    });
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

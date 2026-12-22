// 근육질 검사의 초벌 형태를 돌려 보는 페이지. 게임에는 쓰이지 않는다.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const SKIN = 0xf0b48c;
const COLORS: Record<string, number> = {
  skin: SKIN, hand: SKIN, leg: SKIN, face: SKIN, wrap: 0xf2ead8, tank: 0xf4f4f2, pants: 0xc22a2a, cuff: 0x8f1c1c,
  belt: 0x2a2a38, scarf: 0xd8342c, scalp: 0x4a2a1c, hair: 0x5a3220, slip: 0x3f7fd0, strap: 0x2e5fa8,
};
/** 카메라 자리와 바라보는 점(m). 모델은 +z를 본다. */
const VIEWS: Record<string, [THREE.Vector3Tuple, THREE.Vector3Tuple]> = {
  front: [[0, 1.05, 5.1], [0, .9, 0]], three: [[3.1, 1.25, 4], [0, .9, 0]], side: [[5.1, 1.05, 0], [0, .9, 0]],
  back: [[0, 1.05, -5.1], [0, .9, 0]], bust: [[.9, 1.55, 2.2], [0, 1.4, 0]],
};

const WORLD = 'vec3 n = normalize(inverse(transpose(mat3(modelMatrix)))*normal);';
const toon = (color: number): THREE.ShaderMaterial => new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  uniforms: { uColor: { value: new THREE.Color(color) } },
  vertexShader: `attribute vec4 color; varying vec3 vN, vV; varying float vAo;
void main() { ${WORLD} vec4 w = modelMatrix*vec4(position,1.); vN = n; vV = cameraPosition-w.xyz; vAo = color.r; gl_Position = projectionMatrix*viewMatrix*w; }`,
  fragmentShader: `uniform vec3 uColor; varying vec3 vN, vV; varying float vAo;
void main() {
  vec3 n = normalize(vN);
  float l = (dot(n,normalize(vec3(-.45,.75,.6)))*.5+.5)*mix(.55,1.,vAo);
  float lit = smoothstep(.55,.57,l);
  vec3 c = mix(uColor*vec3(.4,.3,.48),mix(uColor*vec3(.62,.5,.66),uColor,lit),smoothstep(.36,.38,l));
  c += smoothstep(.72,.76,1.-dot(n,normalize(vV)))*lit*.18;
  gl_FragColor = vec4(c,1.);
  #include <colorspace_fragment>
}`,
});
const ink = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  vertexShader: `void main() { ${WORLD} vec4 w = modelMatrix*vec4(position,1.); w.xyz += n*.0032; gl_Position = projectionMatrix*viewMatrix*w; }`,
  fragmentShader: 'void main() { gl_FragColor = vec4(.27,.2,.29,1.); }',
});

const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
const status = document.querySelector<HTMLElement>('#status')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fb7d8);
const camera = new THREE.PerspectiveCamera(30, 1, .05, 50);
const controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enableDamping: true, enablePan: false, minDistance: .8, maxDistance: 9, autoRotateSpeed: 1.6 });
controls.addEventListener('start', () => { controls.autoRotate = false; });

function look(name: string): void {
  const [eye, at] = VIEWS[name] ?? VIEWS.three;
  // 세로로 긴 화면에서는 물러나 몸이 잘리지 않게 한다
  const far = Math.max(1, 1.1 / (innerWidth / innerHeight));
  controls.target.fromArray(at);
  camera.position.fromArray(eye).sub(controls.target).multiplyScalar(far).add(controls.target);
  controls.autoRotate = false;
  controls.update();
}
function resize(): void {
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
document.querySelectorAll<HTMLButtonElement>('nav button').forEach((b) => b.addEventListener('click', () => look(b.value)));
resize();
const asked = new URLSearchParams(location.search).get('view');
look(asked ?? 'three');
controls.autoRotate = !asked && !matchMedia('(prefers-reduced-motion: reduce)').matches;

new GLTFLoader().loadAsync('./preview/muscular-sword.glb').then(({ scene: hero }) => {
  const parts: THREE.Mesh[] = [];
  hero.traverse((o) => { if ((o as THREE.Mesh).isMesh) parts.push(o as THREE.Mesh); });
  for (const m of parts) {
    m.material = toon(COLORS[(m.material as THREE.Material).name] ?? SKIN);
    m.add(new THREE.Mesh(m.geometry, ink));
  }
  scene.add(hero);
  status.textContent = 'Drag to turn, scroll to zoom. No face or animation yet.';
  document.body.dataset.ready = 'true';
}, (e: unknown) => { console.error(e); status.textContent = 'Could not load the model. Please refresh.'; });

renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });

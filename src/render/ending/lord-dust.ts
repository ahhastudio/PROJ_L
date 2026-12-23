// 마왕이 먼지가 된다. 실제 몸의 표면에서 뽑은 조각 수만 개가, 경계가 지나가는 바로 그 자리에서 떨어져 나와 바람을 탄다.
// 몸의 재질은 같은 경계를 읽어 지워지고(가장자리는 달아올랐다 그을린다), 조각은 같은 뼈대를 따라 움직인다.
import * as T from 'three';
import { fxTime } from '../toon-fx';
import { rnd } from './fx';

/** 몸 전체에 뿌릴 조각의 수와, 경계가 몸을 한 번 훑는 데 걸리는 시간(초). */
const FLAKES = 42000;

/** 그 자리가 먼지가 되는 차례 0..1. 뼈대를 펴 둔 자세의 자리로 잰다: 오른손 끝 → 두 팔 → 발 → 몸통 → 얼굴 → 뿔 끝. */
export function dustOrder(x: number, y: number): number {
  const wide = Math.abs(x);
  if (y < 1.36 && y > .75 && wide > .42) { const k = Math.min(1, (.96 - wide) / .54); return x < 0 ? .02 + .34 * k : .12 + .28 * k; }
  if (y < .55) return .2 + .24 * Math.max(0, y) / .55;
  if (y < 1.2) return .44 + .2 * (y - .55) / .65;
  return Math.min(.97, .64 + .27 * (y - 1.2) / .95 + .07 * wide);
}
/** 왕관은 남는다. */
const KEEPS = /^(Crown|Gem)$/;
/** 몸이 아닌 것(왕관)을 흩을 때 바꾸는 값: 조각 수, 남길 재질, 차례, 조각 크기의 배율 */
export interface DustOptions { count?: number; keeps?: RegExp; order?: (x: number, y: number) => number; size?: number;
  /** 떨어질 때 표면에서 튀어 나가는 거리(m) */
  burst?: number; }

export class LordDust {
  /** 경계가 지나간 정도(dustFront). 음수면 온전하다 */
  readonly front = { value: -.2 };
  /** 몸이 갈라져 속에서 빛이 새는 정도 0..1(가슴에서 번진다) */
  readonly pain = { value: 0 };
  /** 바람이 밀어 가는 쪽(m/s) */
  readonly wind = { value: new T.Vector3(9, 5, -6) };
  /** 경계가 1만큼 나아가는 데 걸리는 초: 조각의 나이를 센다 */
  private readonly pace;
  private readonly flakes: T.Mesh[] = [];

  constructor(body: T.Object3D, face: T.Texture, seconds: number, { count = FLAKES, keeps: stays = KEEPS, order: turn = dustOrder, size = 1, burst = 1.5 }: DustOptions = {}) {
    this.pace = { value: seconds };
    const meshes: T.Mesh[] = [], shells: T.Mesh[] = [];
    body.traverse(o => {
      if (!(o instanceof T.Mesh)) return;
      let shown = true;
      for (let p: T.Object3D | null = o; p && p !== body; p = p.parent) shown &&= p.visible;
      if (shown) (o.name === 'outline' ? shells : meshes).push(o);
    });
    for (const o of [...meshes, ...shells]) {
      const owner = o.name === 'outline' ? o.parent as T.Mesh : o, keeps = stays.test((owner.material as T.Material).name);
      const g = o.geometry = o.geometry.clone(), p = g.getAttribute('position'), order = new Float32Array(p.count);
      for (let i = 0; i < p.count; i++) order[i] = keeps ? 9 : turn(p.getX(i), p.getY(i));
      g.setAttribute('dustAt', new T.BufferAttribute(order, 1));
      this.erode(o.material as T.Material);
    }
    body.updateWorldMatrix(true, true);
    const kept = meshes.filter(o => !stays.test((o.material as T.Material).name)), areas = kept.map(o => area(o.geometry) * o.getWorldScale(new T.Vector3()).x ** 2), whole = areas.reduce((a, b) => a + b, 0);
    kept.forEach((o, i) => {
      const f = this.scatter(o, Math.ceil(count * areas[i] / whole), face, i, turn, size, burst);
      o.parent!.add(f); this.flakes.push(f);
    });
  }

  /** 경계가 지나간 표면을 지운다. 떨어지기 직전의 가장자리는 희게 달아올랐다가 금빛, 그을음으로 이어진다. */
  private erode(m: T.Material): void {
    const compile = m.onBeforeCompile, key = m.customProgramCacheKey();
    m.customProgramCacheKey = () => 'lord-dust-' + key;
    m.onBeforeCompile = (s, gl) => {
      compile.call(m, s, gl);
      s.uniforms.dustFront = this.front; s.uniforms.dustPain = this.pain;
      s.vertexShader = 'attribute float dustAt; varying float vDust; varying vec3 vRestAt;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDust = dustAt; vRestAt = position;');
      s.fragmentShader = `varying float vDust; varying vec3 vRestAt; uniform float dustFront, dustPain;
float dustHash(vec3 p) { p = fract(p*.1031); p += dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
// 각진 조각들의 경계까지의 거리
float dustCrack(vec3 p) {
  vec3 c = floor(p); float a = 9., b = 9.;
  for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) for (int z = -1; z < 2; z++) {
    vec3 q = c+vec3(x,y,z); float d = length(q+vec3(dustHash(q),dustHash(q+17.),dustHash(q+41.))-p);
    if (d < a) { b = a; a = d; } else b = min(b,d);
  }
  return b-a;
}
` + s.fragmentShader.replace('#include <opaque_fragment>', `
        if (dustPain > 0. && vDust < 2.) {
          float near = length((vRestAt-vec3(0.,.95,.2))*vec3(1.,.72,1.)), wide = mix(.085,.034,smoothstep(1.1,1.35,vRestAt.y))*clamp(dustPain*2.2-near,0.,1.);
          float gap = wide > 0. ? dustCrack(vRestAt*3.4)-wide : 1.;
          if (gap < .02) outgoingLight = gap < -.024 ? vec3(1.,.97,.8) : gap < 0. ? vec3(1.,.6,.12) : outgoingLight*.3;
        }
        if (dustFront > -.15) {
          // 굵은 덩이와 잔 알갱이가 섞여 떨어진다
          float left = vDust+.075*(dustHash(floor(vRestAt*21.)+3.)-.5)+.06*(dustHash(floor(vRestAt*62.))-.5)-dustFront;
          if (left < 0.) discard;
          outgoingLight = mix(outgoingLight,outgoingLight*vec3(.45,.33,.42),1.-smoothstep(.05,.13,left));
          outgoingLight = mix(outgoingLight,vec3(1.,.5,.08),1.-smoothstep(.018,.045,left));
          outgoingLight = mix(outgoingLight,vec3(1.,.96,.72),1.-smoothstep(.004,.018,left));
        }
        #include <opaque_fragment>`);
    };
    m.needsUpdate = true;
  }

  /** 표면에서 넓이만큼 고르게 조각을 뽑는다. */
  private scatter(source: T.Mesh, count: number, face: T.Texture, salt: number, turn: (x: number, y: number) => number, scale: number, burst: number): T.Mesh {
    const from = source.geometry, pos = from.getAttribute('position'), nor = from.getAttribute('normal'), uvs = from.getAttribute('uv'), col = from.getAttribute('color');
    const skin = source instanceof T.SkinnedMesh ? source : undefined, si = from.getAttribute('skinIndex'), sw = from.getAttribute('skinWeight');
    const tri = triangles(from), sum = new Float32Array(tri.length / 3);
    let total = 0;
    for (let i = 0; i < sum.length; i++) sum[i] = total += triArea(pos, tri[i * 3], tri[i * 3 + 1], tri[i * 3 + 2]);
    const at = new Float32Array(count * 3), up = new Float32Array(count * 3), dye = new Float32Array(count * 3), more = new Float32Array(count * 4), map = new Float32Array(count * 2);
    const index = new Uint16Array(count * 4), weight = new Float32Array(count * 4);
    const mat = source.material as T.MeshToonMaterial, isFace = mat.name === 'Face', tint = mat.color ?? new T.Color(1, 1, 1);
    let k = 0;
    for (let n = 0; n < count; n++) {
      const want = (n + rnd(n, salt)) / count * total;
      while (k < sum.length - 1 && sum[k] < want) k++;
      let u = rnd(n, salt + 11), v = rnd(n, salt + 23);
      if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const w = [1 - u - v, u, v], id = [tri[k * 3], tri[k * 3 + 1], tri[k * 3 + 2]], best = id[w.indexOf(Math.max(...w))];
      const blend = (a: T.BufferAttribute | T.InterleavedBufferAttribute, c: number) => w[0] * a.getComponent(id[0], c) + w[1] * a.getComponent(id[1], c) + w[2] * a.getComponent(id[2], c);
      for (let c = 0; c < 3; c++) {
        at[n * 3 + c] = blend(pos, c); up[n * 3 + c] = nor ? blend(nor, c) : 0;
        dye[n * 3 + c] = [tint.r, tint.g, tint.b][c] * (mat.vertexColors && col ? blend(col, c) : 1);
      }
      if (uvs) { map[n * 2] = blend(uvs, 0); map[n * 2 + 1] = blend(uvs, 1); }
      if (skin) for (let c = 0; c < 4; c++) { index[n * 4 + c] = si.getComponent(best, c); weight[n * 4 + c] = sw.getComponent(best, c); }
      more.set([turn(at[n * 3], at[n * 3 + 1]), rnd(n, salt + 31), rnd(n, salt + 47), rnd(n, salt + 59)], n * 4);
    }
    const g = new T.InstancedBufferGeometry();
    // 얇은 비늘 하나: 가운데가 접힌 네모
    g.setAttribute('position', new T.Float32BufferAttribute([-1, -.55, 0, .1, -.8, .35, 1, .1, 0, -.15, .75, -.2], 3));
    g.setIndex([0, 1, 3, 1, 2, 3]);
    const put = (name: string, a: ArrayLike<number> & ArrayBufferView, size: number) => g.setAttribute(name, new T.InstancedBufferAttribute(a as T.TypedArray, size));
    put('flakeAt', at, 3); put('flakeUp', up, 3); put('flakeDye', dye, 3); put('flakeSeed', more, 4); put('flakeUv', map, 2);
    if (skin) { put('skinIndex', index, 4); put('skinWeight', weight, 4); }
    g.instanceCount = count;
    const material = new T.ShaderMaterial({
      // 깊이를 남기지 않는다: 조각마다 먹선이 둘리지 않아 먼지로 보인다
      side: T.DoubleSide, transparent: true, depthWrite: false,
      uniforms: { uFront: this.front, uWind: this.wind, uPace: this.pace, uTime: fxTime, uFace: { value: face }, uIsFace: { value: isFace ? 1 : 0 }, uScale: { value: scale }, uBurst: { value: burst } },
      vertexShader: /* glsl */ `#include <common>
#include <logdepthbuf_pars_vertex>
#include <skinning_pars_vertex>
attribute vec3 flakeAt, flakeUp, flakeDye; attribute vec4 flakeSeed; attribute vec2 flakeUv;
uniform float uFront, uPace, uTime, uIsFace, uScale, uBurst; uniform vec3 uWind; uniform sampler2D uFace;
varying vec3 vCol; varying float vLit;
mat3 spin(vec3 u, float a) { float c = cos(a), s = sin(a), k = 1.-c; return mat3(c+u.x*u.x*k,u.y*u.x*k+u.z*s,u.z*u.x*k-u.y*s,u.x*u.y*k-u.z*s,c+u.y*u.y*k,u.z*u.y*k+u.x*s,u.x*u.z*k+u.y*s,u.y*u.z*k-u.x*s,c+u.z*u.z*k); }
void main() {
  float age = (uFront-flakeSeed.x-.07*(flakeSeed.y-.5))*uPace, life = .9+1.9*flakeSeed.z*flakeSeed.z+.5*flakeSeed.w, k = age/life;
  vec4 p = vec4(flakeAt,1.); vec3 n = flakeUp;
  #ifdef USE_SKINNING
    #include <skinbase_vertex>
    vec4 sp = bindMatrix*p;
    p = bindMatrixInverse*(boneMatX*sp*skinWeight.x+boneMatY*sp*skinWeight.y+boneMatZ*sp*skinWeight.z+boneMatW*sp*skinWeight.w);
  #endif
  vec3 at = (modelMatrix*p).xyz; n = normalize(mat3(modelMatrix)*n+.0001);
  float a = max(0.,age), loose = .55+.9*flakeSeed.y;
  // 표면에서 살짝 뜬 뒤 바람에 실리고, 소용돌이에 말려 굽이친다
  vec3 swirl = vec3(sin(at.y*.42+uTime*2.1+flakeSeed.z*2.),sin(at.x*.36+uTime*1.7+flakeSeed.w*3.),cos(at.y*.3-uTime*1.9+flakeSeed.y*3.));
  at += n*uBurst*(1.-exp(-4.*a))+uWind*loose*(.35*a+.75*a*a)+swirl*(1.1*a+.9*a*a)*.8;
  float big = flakeSeed.w*flakeSeed.w*flakeSeed.w;
  float size = uScale*(.075+.27*big)*step(0.,age)*step(k,1.)*pow(max(0.,1.-k),.55);
  mat3 turn = spin(normalize(flakeSeed.yzw-.5+.001),flakeSeed.y*6.+a*(4.+9.*flakeSeed.z));
  vec3 flat3 = turn*vec3(0.,0.,1.);
  vec4 mv = viewMatrix*vec4(at+turn*(position*vec3(1.+1.2*big*min(1.,a),1.,1.))*size,1.);
  vLit = abs(dot(flat3,normalize(vec3(.4,.8,.5))));
  vec3 col = flakeDye;
  if (uIsFace > .5) { vec4 f = texture2D(uFace,vec2(flakeUv.x*6.,flakeUv.y)); if (f.a < .5) size = 0.; col = f.rgb; if (size == 0.) mv.xyz = vec3(0.,0.,1.); }
  vec3 gold = vec3(1.,.62,.13), ash = vec3(.13,.07,.15);
  float gilt = step(.66,fract(flakeSeed.y*7.3));
  col = mix(vec3(1.,.9,.5),col,smoothstep(.02,.12,k));
  col = mix(col,mix(mix(col,ash,.75),gold,gilt),smoothstep(.12,.55,k));
  vCol = col*(vLit > .62 ? 1.12 : vLit > .3 ? .86 : .6);
  gl_Position = projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`,
      fragmentShader: /* glsl */ `#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vCol; varying float vLit;
void main() {
  gl_FragColor = vec4(vCol,1.);
  #include <logdepthbuf_fragment>
  #include <colorspace_fragment>
}`,
    });
    let mesh: T.Mesh;
    if (skin) { const s = new T.SkinnedMesh(g, material); s.bind(skin.skeleton, skin.bindMatrix); mesh = s; } else mesh = new T.Mesh(g, material);
    mesh.position.copy(source.position); mesh.quaternion.copy(source.quaternion); mesh.scale.copy(source.scale);
    mesh.frustumCulled = false; mesh.name = 'flakes';
    return mesh;
  }

  at(front: number): void {
    this.front.value = front;
    for (const f of this.flakes) f.visible = front > -.15;
  }

  dispose(): void { for (const f of this.flakes) { f.removeFromParent(); f.geometry.dispose(); (f.material as T.Material).dispose(); } }
}

function triangles(g: T.BufferGeometry): ArrayLike<number> {
  return g.index ? g.index.array : Uint32Array.from({ length: g.getAttribute('position').count }, (_, i) => i);
}
const A = new T.Vector3(), B = new T.Vector3(), C = new T.Vector3();
function triArea(p: T.BufferAttribute | T.InterleavedBufferAttribute, a: number, b: number, c: number): number {
  A.fromBufferAttribute(p, a); B.fromBufferAttribute(p, b).sub(A); C.fromBufferAttribute(p, c).sub(A);
  return B.cross(C).length() / 2;
}
function area(g: T.BufferGeometry): number {
  const t = triangles(g), p = g.getAttribute('position');
  let sum = 0;
  for (let i = 0; i < t.length; i += 3) sum += triArea(p, t[i], t[i + 1], t[i + 2]);
  return sum;
}

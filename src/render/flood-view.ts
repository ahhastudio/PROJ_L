import * as THREE from 'three';
import type { Monster } from '../sim/types';
import { CELL, SIDE, HALF, WIDTH, FLOOD_HZ, FURNITURE, type FloodGrid } from '../sim/flood';
import { Rng } from '../sim/rng';
import type { PropKind, PropModel } from './models';
import { toonMaterial } from './toon';
import { FloodBodies } from './flood-bodies';
import { TickTween } from './tick-tween';
import kinds from './raid-mobs.json';

/** 맵 바깥에서 입장 대기 중인 마리의 높이 표시 */
const HIDDEN = 500;
// 스프라이트의 투명한 여백까지 포함한 너비. 대열이 조밀해져도 그림 크기는 줄이지 않는다.
const SPRITE_WIDTH = 1.07;

const TINT: Record<string, number> = {
  goblin: 0x79cf35, wolf: 0x8699ce, orc: 0xa2b332, spider: 0x824299, skeleton: 0xffe6b3,
  golem: 0xac8066, demon: 0xe33337, knight: 0xbad4ff, dragon: 0xd23c34, giantBones: 0xf0e6cc,
};
// 몸 색과 아틀라스 칸 번호를 4바이트로 한 번만 올린다. 용은 우두머리로 크게 보인다.
const LOOKS = new Map(kinds.map((type, tile) => {
  const c = new THREE.Color(TINT[type]);
  return [type, [Math.round(255*c.r), Math.round(255*c.g), Math.round(255*c.b), tile]];
}));

// 두 위치 버퍼 사이의 이동과 달리는 두 자세 모두 GPU에서 처리한다. 한 마리당 점 하나.
export class FloodView {
  private readonly geometry = new THREE.BufferGeometry();
  private readonly uniforms = {
    atlas: { value: null as THREE.Texture | null }, ready: { value: false },
    clock: { value: 0 }, pixels: { value: 0 }, progress: { value: 1 }, girth: { value: SPRITE_WIDTH / 2 },
  };
  private readonly material = new THREE.ShaderMaterial({
    uniforms: this.uniforms,
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform float clock, pixels, progress, girth;
      attribute vec3 previous;
      attribute vec4 look;
      attribute float fade, pace;
      varying float tone, size, seen;
      varying vec2 tile;
      varying vec3 body;
      void main() {
        float seed = float(gl_VertexID);
        float phase = fract(seed*.61803);
        tone = fract(seed*.731);
        body = look.rgb / 255.;
        seen = fade;
        float stride = sin(clock * 15. + phase * 6.28);
        // 기다리는 마리는 걷는 동작을 멈추고 선다
        float frame = pace > .3 ? step(0., stride) : 0.;
        tile = vec2(mod(look.w, 5.), floor(look.w / 5.) + 2. * frame);
        vec3 q = mix(previous, position, progress);
        bool hidden = position.y > 100. || previous.y > 100.;
        float age = position.y < 0. ? clamp((clock+position.y)*3.6,0.,1.) : 0.;
        q.y = .6 + .1*abs(stride)*pace + 10.*age*(1.-age);
        q.xz += vec2(cos(phase*6.28),sin(phase*6.28)) * (age*2.5);
        vec4 mv = modelViewMatrix*vec4(q,1.);
        gl_Position = projectionMatrix * mv;
        if (age >= 1. || hidden) gl_Position = vec4(2.,2.,2.,1.);
        float width = look.w == ${kinds.indexOf('dragon')}. ? 4.3 : .85 + phase*.03;
        gl_PointSize = clamp(pixels * projectionMatrix[1][1] * girth * width / -mv.z, 1.5, 64.) * (1.-age);
        size = gl_PointSize;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D atlas;
      uniform bool ready;
      varying float tone, size, seen;
      varying vec2 tile;
      varying vec3 body;
      void main() {
        // 나타나고 흐려질 때 점점이 비워 낸다
        if (seen < 1. && fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) > seen) discard;
        vec3 col;
        if (size < 6. || !ready) {
          // 전체 시점의 2~5픽셀 무리는 밝은 윗면과 짙은 턱만 남긴다.
          vec2 p = gl_PointCoord*2.-1.;
          if (dot(p,p) > .61) discard;
          col = body * (p.y > .31 ? .36 : p.y < -.21 ? 1.32 : .9);
        } else {
          // 각 칸은 64px. 가장 작은 밉도 8px로 제한해서 이웃 칸 색을 피한다.
          vec2 uv = (tile + clamp(gl_PointCoord, .0625, .9375)) / vec2(5.,4.);
          vec4 sprite = textureLod(atlas, uv, clamp(log2(48./size), 0., 3.));
          if (sprite.a < .48) discard;
          col = mix(sprite.rgb, body, .38 * (1. - smoothstep(6., 12., size)));
        }
        gl_FragColor = vec4(col * (.83 + .34*tone),1.);
        #include <logdepthbuf_fragment>
        #include <colorspace_fragment>
      }`,
  });
  readonly mesh = new THREE.Points(this.geometry,this.material);
  private last = -1;
  private readonly tween = new TickTween(FLOOD_HZ);
  private readonly bodies: FloodBodies;
  private readonly xs: Float32Array;
  private readonly ds: Float32Array;
  private readonly alive: Uint8Array;
  constructor(private monsters: readonly Monster[], private grid: FloodGrid) {
    this.mesh.frustumCulled = false;
    const n = monsters.length;
    this.bodies = new FloodBodies(n, (x, d) => { const i = grid.index(x, d); return i >= 0 && grid.hp[i] > 0; });
    for (const key of ['fade', 'pace']) this.geometry.setAttribute(key, new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
    this.xs = new Float32Array(n); this.ds = new Float32Array(n); this.alive = new Uint8Array(n);
    for (const key of ['position','previous']) {
      this.geometry.setAttribute(key,new THREE.BufferAttribute(new Float32Array(3*monsters.length),3).setUsage(THREE.DynamicDrawUsage));
    }
    const look = new Uint8Array(4*n);
    const fallback = LOOKS.get('goblin')!;
    for (let i = 0; i < n; i++) look.set(LOOKS.get(monsters[i].type) ?? fallback, 4*i);
    this.geometry.setAttribute('look', new THREE.BufferAttribute(look, 4));
    const atlas = new THREE.TextureLoader().load(new URL('./raid-mobs.png', import.meta.url).href,
      () => { this.uniforms.ready.value = true; });
    atlas.flipY = false;
    atlas.colorSpace = THREE.SRGBColorSpace;
    atlas.minFilter = THREE.LinearMipmapNearestFilter;
    this.uniforms.atlas.value = atlas;
  }
  /**
   * phase: 계산 박자 사이에서 지난 몫(0~1, FixedStepper.alpha). 주면 직전 두 박자 사이를 그만큼 이어 그려서
   * 박자가 바뀌는 순간에도 위치가 끊기지 않는다. 안 주면 박자가 올 때마다 0부터 다시 센다.
   */
  update(dt: number, height: number, phase?: number) {
    const u = this.uniforms;
    u.clock.value += dt;
    u.pixels.value = height;
    const fresh = this.grid.tick !== this.last;
    if (fresh) {
      const prev = this.geometry.getAttribute('position'), current = this.geometry.getAttribute('previous');
      const array = current.array, old = prev.array, g = this.grid, n = this.monsters.length;
      const xs = this.xs, ds = this.ds, alive = this.alive;
      for (let j = 0; j < n; j++) {
        const m = this.monsters[j];
        xs[j] = g.cos*m.wx - g.sin*m.wy; ds[j] = g.sin*m.wx + g.cos*m.wy;
        // 맵 밖에서 차례를 기다리는 마리는 그리지 않는다(죽은 것과 다르다)
        alive[j] = m.alive && !m.queued ? 1 : 0;
      }
      // 그림은 제 몬스터가 움직인 만큼 움직이고, 그린 몸끼리 겹치지 않게 밀어낸다
      const b = this.bodies, fade = this.geometry.getAttribute('fade') as THREE.BufferAttribute, pace = this.geometry.getAttribute('pace') as THREE.BufferAttribute;
      b.step(n, xs, ds, alive);
      for (let j = 0; j < n; j++) {
        const stamp = old[j*3+1];
        fade.array[j] = b.vis[j];
        pace.array[j] = b.pace[j];
        if (this.monsters[j].alive && this.monsters[j].queued) { array[j*3+1] = HIDDEN; fade.array[j] = 0; continue; }
        if (!alive[j]) {
          // 죽으면 마지막으로 그린 자리에서 짧게 튀어 오른다(음수 높이 = 죽은 시각)
          array[j*3] = old[j*3]; array[j*3+2] = old[j*3+2];
          array[j*3+1] = stamp < 0 ? stamp : stamp > 100 ? -1e-4 : -u.clock.value;
          fade.array[j] = 1;
          continue;
        }
        const x = b.x[j], d = b.d[j];
        array[j*3] = g.cos*x + g.sin*d;
        array[j*3+1] = b.vis[j] > 0 ? .6 : HIDDEN;
        array[j*3+2] = -(g.cos*d - g.sin*x);
      }
      fade.needsUpdate = true;
      pace.needsUpdate = true;
      current.needsUpdate = true;
      this.geometry.setAttribute('position',current);
      this.geometry.setAttribute('previous',prev);
      // 첫 박자는 이어 그릴 앞 박자가 없으니 같은 자리에서 시작한다
      if (this.last < 0) { (old as Float32Array).set(array as Float32Array); prev.needsUpdate = true; }
      this.last = this.grid.tick;
    }
    u.progress.value = this.tween.frame(dt, fresh, phase);
  }
  dispose() {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.uniforms.atlas.value?.dispose();
    this.material.dispose();
  }
}


/** 판 밖으로 이어지는 들쭉날쭉한 숲의 깊이(칸) */
const FRINGE = 14;
/** 길가 장식: 테마마다 두 가지 */
const decor = { default: ['flowers','mushroom'], autumn: ['bush','mushroom'], snow: ['snowdrift','pebble'], kingdom: ['flowers','bush'] } as const;

const styles = {
  default: ['#c6d775','#183e38','#42815b','pine','pine2'],
  autumn: ['#efbd72','#7b4038','#b16b2e','autumnTree','rock2'],
  snow: ['#def3fa','#39618b','#779fbd','iceShard','snowPine'],
  kingdom: ['#edcc8a','#42354a','#737e4d','wall','tower'],
} as const;

// One pixel mask for ground, collision and decoration. Only changed pixels lose their canopy.
export function floodLandscape(g: FloodGrid, models: Record<PropKind,PropModel>, seed: number, rampart: (tower: boolean) => THREE.BufferGeometry) {
  const root = new THREE.Group();
  root.rotation.y = -Math.atan2(g.sin,g.cos);
  const rng = new Rng(seed ^ 0x7bea);
  const [soil, shadow, ridge, first, second] = styles[g.theme];
  const scale = 8, pad = 60;
  const cols = SIDE+2*pad;
  const canvas = document.createElement('canvas');
  canvas.width = cols*scale;
  canvas.height = (SIDE+20)*scale;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(cols*CELL, WIDTH+40).rotateX(-Math.PI/2),
    new THREE.MeshBasicMaterial({map:texture, transparent:true,depthWrite:false, fog:false}));
  plane.renderOrder = -4;
  plane.position.set(0,.055,20-WIDTH/2);
  root.add(plane);
  const castle = g.theme === 'kingdom';
  const keys: (PropKind | 'wall' | 'tower')[] = [first,second];
  if (castle) keys.push('cottage','roundTree');
  const layers = keys.map(key => {
    const source = key === 'wall' || key === 'tower' ? rampart(key === 'tower') : models[key].geometry.clone();
    source.computeBoundingBox();
    const box = source.boundingBox!, size = box.getSize(new THREE.Vector3());
    const geo = source.translate(-(box.min.x+box.max.x)/2,-box.min.y,-(box.min.z+box.max.z)/2);
    geo.scale(1/size.x,1/size.y,1/size.z);
    const mesh = new THREE.InstancedMesh(geo,toonMaterial(0xffffff,{vertexColors:true}),g.hp.length + 4*SIDE*FRINGE);
    mesh.frustumCulled = false;
    mesh.count = 0;
    root.add(mesh);
    return mesh;
  });
  const owner = new Map<number, {layer: number; slot: number}>();
  const dummy = new THREE.Object3D();
  // Carry the biome beyond the playable edges so the adjacent world sectors never form seams.
  for (let row = SIDE-1; row >= -20; row--) for (let col = -pad; col < SIDE+pad; col++) {
    if (col >= 0 && col < SIDE && row >= 0) continue;
    const x = (col+pad)*scale, y = (SIDE-1-row)*scale;
    const u = Math.abs((col+.5)*CELL-HALF), d = (row+.5)*CELL;
    const fade = Math.min(1, Math.max(0, (u - 30)/28), Math.max(0,(d+40)/24));
    ctx.globalAlpha = fade;
    ctx.fillStyle = shadow;
    ctx.fillRect(x,y,scale,scale);
    ctx.fillStyle = ridge;
    ctx.globalAlpha = fade * rng.range(.15,.62);
    ctx.fillRect(x,y,scale,scale);
  }
  ctx.globalAlpha = 1;
  const draw = (i: number, damage: boolean) => {
    const x = (i%SIDE+pad)*scale, y = (SIDE-1-Math.floor(i/SIDE))*scale;
    const surface = g.surface[i];
    // 가구(소파)는 땅 위에 놓인 물건이라 땅 그대로 그린다
    const wall = g.hp[i] > 0 && surface !== FURNITURE;
    const d = g.d(i), u = g.x(i);
    const edge = Math.min(1,(WIDTH-d)/12,Math.max(d/14,(Math.abs(u)-28)/24),Math.max(0,(Math.hypot(u,d)-15)/14));
    ctx.clearRect(x,y,scale,scale);
    ctx.globalAlpha = edge;
    const ice = surface === 3;
    const coast = !wall && (g.hp[i+SIDE] || g.hp[i-1]);
    ctx.fillStyle = wall ? shadow : damage ? '#c89055' : ice ? '#83cff0' : soil;
    ctx.fillRect(x,y,scale,scale);
    if (surface === 1) {
      ctx.fillStyle = g.surface[i+SIDE] !== 1 || g.surface[i-SIDE] !== 1 ? '#86efe0' : '#218fa7';
      ctx.fillRect(x,y,scale,scale);
      ctx.fillStyle = '#dbfffa';
      ctx.globalAlpha = rng.range(.3,.9);
      ctx.fillRect(x+rng.int(0,2),y+rng.int(1,6),rng.int(2,6),1);
      ctx.globalAlpha = 1;
      return;
    }
    if (surface === 2) {
      ctx.fillStyle = '#582f31';
      ctx.fillRect(x,y,scale,scale);
      ctx.fillStyle = '#cc8047';
      ctx.fillRect(x,y,scale,6);
      ctx.fillStyle = '#ffda88';
      ctx.fillRect(x,y,scale,1);
      if (g.surface[i-1] !== 2 || g.surface[i+1] !== 2) {
        ctx.fillStyle = '#582f31';
        ctx.fillRect(x+2,y,4,scale);
      }
      return;
    }
    const patch = Math.sin(d*.19+u*.08) + Math.cos(u*.26-d*.09) + Math.sin(d*.48-u*.13);
    ctx.fillStyle = wall ? ridge : ice ? '#297db1' : shadow;
    ctx.globalAlpha = edge*(wall ? .85 : coast ? .34 : .045 + .037*Math.round(patch*.7+2));
    ctx.fillRect(x,y,scale,wall ? scale-2 : scale);
    if (!wall && !damage && g.theme === 'kingdom') {
      ctx.globalAlpha = edge*.24;
      ctx.fillRect(x,y,scale,1);
      ctx.fillRect(x+(i%2)*4,y,1,scale);
    }
    ctx.globalAlpha = edge*(ice ? .75 : .45);
    ctx.fillStyle = g.theme === 'snow' ? '#ffffff' : '#ffef9f';
    ctx.fillRect(x+rng.int(0,3),y+rng.int(0,6),ice ? 5 : 2,1);
    if (ice && rng.next() < .1) ctx.fillRect(x+2,y+2,1,4);
    if (damage) {
      ctx.fillStyle = '#3e2235';
      ctx.globalAlpha = .72;
      ctx.fillRect(x+2,y+4,3,2);
      ctx.fillRect(x+5,y+2,2,2);
    }
    ctx.globalAlpha = 1;
  };
  for (let i = 0; i < g.hp.length; i++) {
    draw(i,false);
    const col = i % SIDE, row = Math.floor(i/SIDE);
    if (!g.hp[i] || g.surface[i] === 1 || g.surface[i] === FURNITURE) continue;
    // 길에 닿은 벽 칸에는 작은 나무를 하나씩, 안쪽은 4 m마다 큰 나무. 격자 계단이 보이지 않게 흩는다.
    const rim = !castle && [i+1,i-1,i+SIDE,i-SIDE].some(j => j >= 0 && j < g.hp.length && !g.hp[j] && g.surface[j] !== 1);
    if (!rim && (col%2 || row%2)) continue;
    let layer: number;
    if (castle) {
      const horizontal = !g.hp[i+2*SIDE] || !g.hp[i-2*SIDE];
      const vertical = !g.hp[i+2] || !g.hp[i-2];
      dummy.position.set(g.x(i),0,-g.d(i));
      if (horizontal || vertical) {
        const tower = horizontal && vertical && rng.next() < .55;
        layer = tower ? 1 : 0;
        dummy.rotation.y = vertical && !horizontal ? Math.PI/2 : 0;
        dummy.scale.setScalar(tower ? 5.6 : 4.1);
        dummy.scale.y = tower ? 10 : 3.5;
      } else {
        // Cottages behind the walls, gardens in the gaps between them.
        const house = col%4 === 0 && row%4 === 0 && rng.next() < .8;
        if (!house && rng.next() < .54) continue;
        layer = house ? 2 : 3;
        dummy.rotation.y = house ? 0 : rng.range(0,Math.PI);
        dummy.scale.setScalar(house ? 6.8 : rng.range(3.8,5.3));
      }
    } else {
      layer = rng.next() < .73 ? 0 : 1;
      const w = rim ? rng.range(2.4,3.9) : rng.range(3.25,6.25), h = rim ? rng.range(2.6,5.4) : rng.range(3.2,8.4);
      const j = rim ? 1.1 : .75;
      dummy.position.set(g.x(i)+rng.range(-j,j),0,-g.d(i)+rng.range(-j,j));
      dummy.rotation.y = rng.range(-.7,.7);
      dummy.scale.set(w,layer && second === 'rock2' ? 3 : h,w);
    }
    dummy.updateMatrix();
    const mesh = layers[layer];
    owner.set(i,{layer,slot:mesh.count});
    mesh.setMatrixAt(mesh.count++,dummy.matrix);
  }
  // 판 바깥 양옆: 벽이 숲(또는 성벽 뒤 마을)으로 이어지다가 들쭉날쭉하게 성기어져 세상으로 녹아든다.
  for (let row = 0; row < SIDE; row += 2) for (const side of [-1, 1]) {
    const depth = FRINGE * (.55 + .3*Math.sin(row*.21 + seed) + .25*Math.sin(row*.07 - seed*.3));
    for (let k = 0; k < FRINGE; k += 1) {
      if (k > depth || rng.next() < k/Math.max(1,depth)*.7) continue;
      const x = side*(HALF + (k+.5)*CELL) + rng.range(-1.2,1.2), d = row*CELL + rng.range(-1.4,1.4);
      if (castle && rng.next() < .6) continue;
      const layer = castle ? (rng.next() < .3 ? 2 : 3) : rng.next() < .73 ? 0 : 1;
      const w = castle && layer === 2 ? 6.8 : rng.range(3.2,6.4);
      dummy.position.set(x,0,-d);
      dummy.rotation.y = rng.range(-.7,.7);
      dummy.scale.set(w,castle ? w : layer && second === 'rock2' ? 3 : rng.range(3.4,8.8),w);
      dummy.updateMatrix();
      const mesh = layers[layer];
      if (mesh.count < mesh.instanceMatrix.count) mesh.setMatrixAt(mesh.count++,dummy.matrix);
    }
  }
  // 길가 장식(밟고 지나가는 그림일 뿐, 막지 않는다)
  for (const [n, key] of decor[g.theme].entries()) {
    const src = models[key].geometry.clone();
    src.computeBoundingBox();
    const box = src.boundingBox!, size = box.getSize(new THREE.Vector3());
    src.translate(-(box.min.x+box.max.x)/2,-box.min.y,-(box.min.z+box.max.z)/2).scale(1/size.x,1/size.y,1/size.z);
    const mesh = new THREE.InstancedMesh(src,toonMaterial(0xffffff,{vertexColors:true}),Math.ceil(g.hp.length/12));
    mesh.frustumCulled = false;
    mesh.count = 0;
    for (let i = n; i < g.hp.length && mesh.count < mesh.instanceMatrix.count; i += 3) {
      if (g.hp[i] || g.surface[i] || !(g.hp[i+1] || g.hp[i-1] || g.hp[i+SIDE] || g.hp[i-SIDE]) || rng.next() < .62) continue;
      if (Math.hypot(g.x(i), g.d(i)) < 26) continue;
      const w = rng.range(.9,1.7);
      dummy.position.set(g.x(i)+rng.range(-.8,.8),0,-g.d(i)+rng.range(-.8,.8));
      dummy.rotation.y = rng.range(0,6.28);
      dummy.scale.set(w,w*rng.range(.6,1),w);
      dummy.updateMatrix();
      mesh.setMatrixAt(mesh.count++,dummy.matrix);
    }
    root.add(mesh);
    layers.push(mesh);
  }
  // 칸 모서리를 흐려 땅의 계단 무늬를 지운다
  {
    const copy = document.createElement('canvas');
    copy.width = canvas.width; copy.height = canvas.height;
    copy.getContext('2d')!.drawImage(canvas,0,0);
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.filter = `blur(${scale*.35}px)`;
    ctx.drawImage(copy,0,0);
    ctx.filter = 'none';
  }
  // Low-contrast distant canopy, rendered into the ground instead of adding thousands of meshes.
  for (let row = SIDE-1; row >= -18; row--) {
    for (let col = -pad; col < SIDE+pad; col++) {
      if (row >= 0 && col >= 0 && col < SIDE) continue;
      const u = Math.abs((col+.5)*CELL-HALF);
      if (u < 42-row*.45 || rng.next() < .61) continue;
      const x = (col+pad)*scale, y = (SIDE-1-row)*scale;
      const w = rng.range(8,17);
      ctx.fillStyle = '#172b38';
      ctx.globalAlpha = .62;
      ctx.beginPath(); ctx.arc(x,y+3,w,0,Math.PI*2); ctx.fill();
      ctx.globalAlpha = rng.range(.42,.78);
      ctx.fillStyle = g.theme === 'default' ? '#22765a' : ridge;
      ctx.beginPath(); ctx.arc(x,y,w*.8,0,Math.PI*2); ctx.fill();
      ctx.fillStyle = g.theme === 'default' ? '#49a467' : soil;
      ctx.globalAlpha *= .56;
      ctx.beginPath(); ctx.ellipse(x+1,y-4,w*.58,w*.32,rng.range(-1,1),0,Math.PI*2); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  const old = g.hp.slice(), hidden = new THREE.Matrix4().makeScale(0,0,0);
  let version = g.version;
  return { root, update() {
    if (version === g.version) return;
    version = g.version;
    for (let i = 0; i < old.length; i++) {
      if (old[i] === g.hp[i]) continue;
      // 가구가 놓이거나 치워진 칸(255)은 깎인 자국 없이 땅으로 그린다
      const carved = old[i] !== 255 && g.hp[i] !== 255;
      old[i] = g.hp[i];
      draw(i,carved);
      const ref = owner.get(i);
      if (ref && !g.hp[i]) {
        const mesh = layers[ref.layer];
        mesh.setMatrixAt(ref.slot,hidden);
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    texture.needsUpdate = true;
  }, dispose() {
    root.removeFromParent();
    for (const m of layers) { m.dispose(); m.geometry.dispose(); m.material.dispose(); }
    plane.geometry.dispose(); plane.material.dispose(); texture.dispose();
  }};
}

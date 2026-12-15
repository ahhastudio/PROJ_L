import * as THREE from 'three';
import type { Monster } from '../sim/types';
import { BODY, CELL, SIDE, HALF, WIDTH, FLOOD_HZ, type FloodGrid } from '../sim/flood';
import { Rng } from '../sim/rng';
import type { PropKind, PropModel } from './models';
import { toonMaterial } from './toon';
import { FloodSeats } from './flood-seats';

/** 자리가 없어 그리지 않는 마리의 높이 표시 */
const HIDDEN = 500;

// Two position buffers, one point per actual raider. The GPU supplies the in-between frames.
export class FloodView {
  private readonly geometry = new THREE.BufferGeometry();
  private readonly uniforms = { clock: { value: 0 }, pixels: { value: 0 }, progress: { value: 1 }, girth: { value: BODY / 2 } };
  private readonly material = new THREE.ShaderMaterial({
    uniforms: this.uniforms,
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform float clock, pixels, progress, girth;
      attribute vec3 previous;
      attribute vec3 dye;
      varying float tone, rim, size;
      varying vec3 body;
      void main() {
        float seed = float(gl_VertexID);
        float phase = fract(seed*.61803);
        tone = fract(seed*.731);
        body = dye;
        vec3 q = mix(previous, position, progress);
        bool hidden = position.y > 100. || previous.y > 100.;
        float age = position.y < 0. ? clamp((clock+position.y)*3.6,0.,1.) : 0.;
        q.y = .6 + .1*abs(sin(clock*11. + phase*6.28)) + 10.*age*(1.-age);
        q.xz += vec2(cos(phase*6.28),sin(phase*6.28)) * (age*2.5);
        vec4 mv = modelViewMatrix*vec4(q,1.);
        gl_Position = projectionMatrix * mv;
        if (age >= 1. || hidden) gl_Position = vec4(2.,2.,2.,1.);
        gl_PointSize = clamp(pixels * projectionMatrix[1][1] * girth * (.84 + phase*.04) / -mv.z, 1.5, 48.) * (1.-age);
        // about 1.5 px of the edge stays clear, so packed bodies read one by one (less on tiny sprites)
        rim = min(.3, (gl_PointSize < 7. ? 1.6 : 3.) / max(gl_PointSize, 1.));
        size = gl_PointSize;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      varying float tone, rim, size;
      varying vec3 body;
      void main() {
        vec2 p = gl_PointCoord*2.-1.;
        float x = abs(p.x);
        float edge = 1. - rim;
        bool ear = x > .47 && p.y < -.28 && x < .93*edge && p.y > .68-1.68*x;
        float r = length(p);
        if (!ear && r > .95*edge) discard;
        vec3 dye = body * (.82 + .3*tone);
        vec3 ink = body * .45;
        // a thin dark outline just inside the clear rim, light from the upper left
        float line = size < 10. ? 0. : rim*1.2;
        vec3 col = r > .95*edge - line ? ink : dye;
        if (size < 10.) { gl_FragColor = vec4(p.y < -.2 ? mix(dye, vec3(1.), .2) : dye, 1.);
          #include <logdepthbuf_fragment>
          #include <colorspace_fragment>
          return; }
        if (r < .95*edge - rim*1.2 && dot(p, vec2(-.6,-.8)) > .38) col = mix(dye, vec3(1.), .28);
        if (p.y > .55 && r < .95*edge - rim*1.2) col = dye * .62;
        if (ear) col = dye * .85;
        if (p.y > .02 && p.y < .3 && x > .14 && x < .42) col = tone > .8 ? vec3(1.,.8,.23) : vec3(.97,.95,.88);
        if (p.y > .08 && p.y < .26 && x > .2 && x < .32) col = ink;
        gl_FragColor = vec4(col,1.);
        #include <logdepthbuf_fragment>
        #include <colorspace_fragment>
      }`,
  });
  readonly mesh = new THREE.Points(this.geometry,this.material);
  private last = -1;
  private readonly seats: FloodSeats;
  private readonly xs: Float32Array;
  private readonly ds: Float32Array;
  private readonly alive: Uint8Array;
  constructor(private monsters: readonly Monster[], private grid: FloodGrid) {
    this.mesh.frustumCulled = false;
    const n = monsters.length;
    this.seats = new FloodSeats(n);
    this.xs = new Float32Array(n); this.ds = new Float32Array(n); this.alive = new Uint8Array(n);
    for (const key of ['position','previous']) {
      this.geometry.setAttribute(key,new THREE.BufferAttribute(new Float32Array(3*monsters.length),3).setUsage(THREE.DynamicDrawUsage));
    }
    const dye = new Float32Array(3*monsters.length), c = new THREE.Color();
    monsters.forEach((m, j) => { c.setHex(TINT[m.type] ?? 0x7a52a0); dye.set([c.r, c.g, c.b], 3*j); });
    this.geometry.setAttribute('dye', new THREE.BufferAttribute(dye, 3));
  }
  update(dt: number, height: number) {
    const u = this.uniforms;
    u.clock.value += dt;
    u.pixels.value = height;
    if (this.grid.tick !== this.last) {
      const prev = this.geometry.getAttribute('position'), current = this.geometry.getAttribute('previous');
      const array = current.array, old = prev.array, g = this.grid, n = this.monsters.length;
      const xs = this.xs, ds = this.ds, alive = this.alive;
      for (let j = 0; j < n; j++) {
        const m = this.monsters[j];
        xs[j] = g.cos*m.wx - g.sin*m.wy; ds[j] = g.sin*m.wx + g.cos*m.wy;
        alive[j] = m.alive ? 1 : 0;
      }
      // 몸 지름 간격의 자리에 한 마리씩 앉혀 그린다. 자리가 없으면(무리 한가운데 깔림) 그리지 않는다.
      const seat = this.seats.assign(n, xs, ds, alive);
      for (let j = 0; j < n; j++) {
        const s = seat[j];
        const stamp = old[j*3+1];
        if (!alive[j]) {
          // 죽으면 마지막으로 그린 자리에서 짧게 튀어 오른다(음수 높이 = 죽은 시각)
          array[j*3] = old[j*3]; array[j*3+2] = old[j*3+2];
          array[j*3+1] = stamp < 0 ? stamp : stamp > 100 ? -1e-4 : -u.clock.value;
          continue;
        }
        let x = xs[j], d = ds[j];
        // 자리 안에서 마리마다 조금 비켜 서서 줄이 딱딱해 보이지 않게(그림 지름 88%라 겹치지 않는다)
        if (s >= 0) { const c = FloodSeats.center(s); x = c.x + BODY*.06*Math.sin(j*12.9898); d = c.d + BODY*.06*Math.sin(j*78.233); }
        array[j*3] = g.cos*x + g.sin*d;
        array[j*3+1] = s >= 0 ? .6 : HIDDEN;
        array[j*3+2] = -(g.cos*d - g.sin*x);
      }
      current.needsUpdate = true;
      this.geometry.setAttribute('position',current);
      this.geometry.setAttribute('previous',prev);
      u.progress.value = this.last < 0 ? 1 : 0;
      this.last = this.grid.tick;
    }
    u.progress.value = Math.min(1,u.progress.value + dt*FLOOD_HZ);
  }
  dispose() {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}

/** 무리 점의 몸 색: 몬스터 모델의 주색과 같다(primitive-rigs ACTOR_COLORS) */
const TINT: Record<string, number> = {
  goblin: 0x6cbf3a, wolf: 0x7f8aa4, orc: 0x7a8f3a, spider: 0x7a52a0, skeleton: 0xe8e2cc,
  golem: 0x8d8a83, demon: 0xc8302a, knight: 0xd4dae6, dragon: 0xd23c34, giantBones: 0xf0e6cc,
};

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
    const wall = g.hp[i] > 0;
    const surface = g.surface[i];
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
    if (!g.hp[i] || g.surface[i] === 1) continue;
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
      old[i] = g.hp[i];
      draw(i,true);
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

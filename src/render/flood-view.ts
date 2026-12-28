import * as THREE from 'three';
import type { Monster } from '../sim/types';
import { CELL, SIDE, HALF, WIDTH, FLOOD_HZ, FURNITURE, type FloodGrid } from '../sim/flood';
import { Rng } from '../sim/rng';
import { propMaterial, type PropKind, type PropModel } from './models';
import { groundDetail } from './ground-detail';
import { addOutline, toonMaterial } from './toon';
import { FloodBodies } from './flood-bodies';
import { monsterBuild } from './monster-build';
import { TickTween } from './tick-tween';
import kinds from './raid-mobs.json';

/** 맵 바깥에서 입장 대기 중인 마리의 높이 표시 */
const HIDDEN = 500;
// 스프라이트의 투명한 여백까지 포함한 너비. 대열이 조밀해져도 그림 크기는 줄이지 않는다.
const SPRITE_WIDTH = 1.44;

const TINT: Record<string, number> = {
  goblin: 0x91dd43, wolf: 0x858fd8, orc: 0xe6ae26, spider: 0xb044ba, skeleton: 0xffe6b3,
  golem: 0xac8066, demon: 0xe33337, knight: 0xbad4ff, dragon: 0xd23c34, giantBones: 0xf0e6cc,
};
// 설원에서는 밝은 빙판과 구분되도록 채도를 살리면서 중간 명도를 낮춘다.
const SNOW_TINT: Record<string, number> = {
  goblin: 0x45ac15, wolf: 0x50369f, orc: 0xd66a09, spider: 0x912080, skeleton: 0xce842d,
  golem: 0x934427, demon: 0xc80f25, knight: 0x354da9, dragon: 0xbe1927, giantBones: 0xae693b,
};
// 몸 색과 아틀라스 칸 번호를 4바이트로 한 번만 올린다. 용은 우두머리로 크게 보인다.
const makeLooks = (palette: Record<string, number>) => new Map(kinds.map((type, tile) => {
  const c = new THREE.Color(palette[type]);
  return [type, [Math.round(255*c.r), Math.round(255*c.g), Math.round(255*c.b), tile]];
}));
const LOOKS = makeLooks(TINT), SNOW_LOOKS = makeLooks(SNOW_TINT);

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
      attribute vec2 launch;
      attribute vec2 proportions;
      attribute vec4 look;
      attribute float fade, pace, hitUntil;
      varying float tone, size, seen, hit;
      varying vec2 tile, turn, aspect;
      varying vec3 body;
      void main() {
        vec2 buildScale = proportions / 200.;
        float seed = float(gl_VertexID);
        float phase = fract(seed*.61803);
        tone = fract(seed*.731);
        body = look.rgb / 255.;
        seen = fade;
        hit = clamp((hitUntil-clock) / .17, 0., 1.);
        float stride = sin(clock * (13. + 4.*tone) + phase * 6.28);
        // 기다리는 마리는 걷는 동작을 멈추고 선다
        float frame = pace > .3 ? step(0., stride) : 0.;
        tile = vec2(mod(look.w, 5.), floor(look.w / 5.) + 2. * frame);
        vec3 q = mix(previous, position, progress);
        bool hidden = position.y > 100. || previous.y > 100.;
        bool blasted = dot(launch,launch) > .25;
        float flight = (blasted ? .49 : .34) + .13*tone;
        float age = position.y < 0. ? clamp((clock+position.y)/flight,0.,1.) : 0.;
        float recoil = 4.*hit*(1.-hit);
        vec2 outward = q.xz / max(1., length(q.xz));
        vec2 scatter = vec2(cos(phase*6.28),sin(phase*6.28));
        // 폭심에서 방사형으로 튀어 오른다. 검기에 쓰러진 마리는 양옆으로 갈라진다.
        vec2 impulse = blasted ? launch*(5.+5.*tone) + scatter*1.4
                               : outward*(2.+3.*tone) + vec2(-outward.y,outward.x)*scatter.x*4.;
        q.y = .58*buildScale.y + .14*abs(stride)*pace + 54.*flight*flight*age*(1.-age) + .46*recoil;
        q.xz += outward*(.48*recoil) + impulse*age*(1.35-.35*age);
        // 화면에서 실제로 이동하는 쪽으로 몸을 기울인다. 대기 중에는 정지한다.
        vec2 travel = (mat3(modelViewMatrix)*vec3(position.x-previous.x,0.,position.z-previous.z)).xy;
        float lean = clamp(travel.x / max(.28,length(travel)), -1., 1.);
        float angle = (.13*stride-.38*lean)*pace + age*(phase < .5 ? -1. : 1.)*(3.+5.*tone);
        turn = vec2(cos(angle),sin(angle));
        vec4 mv = modelViewMatrix*vec4(q,1.);
        gl_Position = projectionMatrix * mv;
        if (age >= 1. || hidden) gl_Position = vec4(2.,2.,2.,1.);
        float span = max(buildScale.x, buildScale.y);
        aspect = span / buildScale;
        float width = look.w == ${kinds.indexOf('dragon')}. ? 3.65 : .98 * span;
        // 멀리서도 머리색과 아래쪽 먹선이 각각 최소 한 픽셀은 남게 한다.
        float projected = pixels * projectionMatrix[1][1] * girth * width / -mv.z;
        projected *= mix(1.14,.86,smoothstep(5.,22.,projected));
        gl_PointSize = clamp(projected, 4.3, 64.) * (1.-smoothstep(.43,1.,age)) * (1.+.32*hit);
        size = gl_PointSize;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D atlas;
      uniform bool ready;
      varying float tone, size, seen, hit;
      varying vec2 tile, turn, aspect;
      varying vec3 body;
      void main() {
        // 나타나고 흐려질 때 점점이 비워 낸다
        if (seen < 1. && fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) > seen) discard;
        vec3 col;
        if (size < 7.5 || !ready) {
          // 한 점 안에서 각진 머리와 남색 외곽선, 발밑 그림자를 함께 그린다.
          vec2 p = (gl_PointCoord*2.-1.) * aspect;
          vec2 a = abs(p);
          float edge = max(max(a.x, a.y), .69*(a.x+a.y));
          // 머리는 넓히고 발밑은 좁혀, 멀리서도 작은 몸의 앞뒤가 읽히게 한다.
          edge += .35*max(0.,p.y)*a.x;
          if (edge > .94) discard;
          vec3 ink = vec3(.014,.009,.038);
          float shade = mix(.96,.18,smoothstep(-.25,.46,p.y));
          float rim = smoothstep(.42,.93,edge + .21*p.y);
          col = mix(body*shade, ink, rim);
        } else {
          // 각 칸은 64px. 가장 작은 밉도 8px로 제한해서 이웃 칸 색을 피한다.
          vec2 st = (mat2(turn.x,turn.y,-turn.y,turn.x)*(gl_PointCoord-.5))*aspect+.5;
          if (any(greaterThan(abs(st-.5),vec2(.5)))) discard;
          vec2 uv = (tile + clamp(st, .0625, .9375)) / vec2(5.,4.);
          vec4 sprite = textureLod(atlas, uv, clamp(log2(36./size), 0., 3.));
          if (sprite.a < .34) discard;
          // 깊은 그림자와 검은 선은 종족색에 섞지 않는다.
          float fill = smoothstep(.055,.23,max(max(sprite.r,sprite.g),sprite.b));
          float distant = 1.-smoothstep(7.,16.,size);
          col = mix(sprite.rgb, body*fill, .54*distant);
          col = mix(vec3(.015,.008,.032),col,smoothstep(.44,.87,sprite.a));
        }
        // 하얗게 맞고 붉은빛이 걷힌다. 외곽은 남겨 밀집한 몸을 구별한다.
        vec3 flare = mix(vec3(1.,.025,.015), vec3(1.,1.,.92), smoothstep(.35,.76,hit));
        float mask = .27 + .73*smoothstep(.02,.13,max(col.r,max(col.g,col.b)));
        gl_FragColor = vec4(mix(col*(.83+.34*tone), flare, mask*smoothstep(0.,.68,hit)),1.);
        #include <logdepthbuf_fragment>
        #include <colorspace_fragment>
      }`,
  });
  readonly mesh = new THREE.Points(this.geometry,this.material);
  private last = -1;
  private readonly blasts: { x: number; y: number; radius: number }[] = [];

  exploded(x: number, y: number, radius: number) {
    if (this.blasts.length < 32) this.blasts.push({ x, y, radius });
  }

  private readonly tween = new TickTween(FLOOD_HZ);
  private readonly bodies: FloodBodies;
  private readonly xs: Float32Array;
  private readonly ds: Float32Array;
  private readonly alive: Uint8Array;
  private readonly hp: Float64Array;
  constructor(private monsters: readonly Monster[], private grid: FloodGrid, private readonly onHit?: (m: Monster) => void) {
    this.mesh.frustumCulled = false;
    const n = monsters.length;
    this.bodies = new FloodBodies(n, (x, d) => { const i = grid.index(x, d); return i >= 0 && grid.hp[i] > 0; });
    // 폭발 방향만 두 바이트로 저장한다. 한 마리당 추가 메시·파티클이 없다.
    this.geometry.setAttribute('launch', new THREE.BufferAttribute(new Int8Array(n*2), 2, true).setUsage(THREE.DynamicDrawUsage));
    this.hp = Float64Array.from(monsters, m => m.hp);
    for (const key of ['fade', 'pace', 'hitUntil']) this.geometry.setAttribute(key, new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
    this.xs = new Float32Array(n); this.ds = new Float32Array(n); this.alive = new Uint8Array(n);
    for (const key of ['position','previous']) {
      this.geometry.setAttribute(key,new THREE.BufferAttribute(new Float32Array(3*monsters.length),3).setUsage(THREE.DynamicDrawUsage));
    }
    const look = new Uint8Array(4*n);
    const looks = grid.theme === 'snow' ? SNOW_LOOKS : LOOKS;
    const fallback = looks.get('goblin')!;
    const builds = new Uint8Array(2*n);
    for (let i = 0; i < n; i++) {
      look.set(looks.get(monsters[i].type) ?? fallback, 4*i);
      const build = monsterBuild(monsters[i]);
      builds[2*i] = Math.round(200*build.x);
      builds[2*i+1] = Math.round(200*build.y);
    }
    this.geometry.setAttribute('proportions', new THREE.BufferAttribute(builds, 2));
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
      // 물건의 범위 피해와 지속 피해도 포함한다. 별도의 피격 객체를 만들지 않는다.
      const hits = this.geometry.getAttribute('hitUntil') as THREE.BufferAttribute;
      const launch = this.geometry.getAttribute('launch') as THREE.BufferAttribute;
      let changed = false, launched = false, sampled = 0;
      for (let j = 0; j < n; j++) {
        const m = this.monsters[j];
        if (m.hp < this.hp[j] && (hits.array[j] <= u.clock.value || !m.alive)) {
          // 모든 몸의 피격은 셰이더로 처리하고, 튀는 효과는 한 박자에 최대 12곳만 후보로 쓴다.
          if (!m.queued && (m.alive || m.hp <= 0) && sampled++ < 12) this.onHit?.(m);
          hits.array[j] = u.clock.value + .17;
          changed = true;
        }
        this.hp[j] = m.hp;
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
          const m = this.monsters[j];
          // 집에 들어간 마리나 한 번도 그리지 않은 마리는 처치로 보이지 않게 한다.
          if (m.hp > 0 || stamp === HIDDEN || this.last < 0) { array[j*3+1] = HIDDEN; continue; }
          array[j*3] = old[j*3]; array[j*3+2] = old[j*3+2];
          array[j*3+1] = stamp < 0 ? stamp : -Math.max(1e-4, u.clock.value);
          if (stamp >= 0) for (const blast of this.blasts) {
            const dx = m.wx - blast.x, dy = m.wy - blast.y, length = Math.hypot(dx, dy);
            if (length < .001 || length > blast.radius + m.radius) continue;
            launch.setXY(j, dx/length, -dy/length);
            launched = true;
            break;
          }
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
      if (changed) hits.needsUpdate = true;
      if (launched) launch.needsUpdate = true;
      this.blasts.length = 0;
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
  default: ['#bdd47c','#162e35','#376457','pine','pine2'],
  autumn: ['#e9bc73','#512f3a','#925033','autumnTree','rock2'],
  snow: ['#bcd7e0','#2c465d','#517494','iceShard','snowPine'],
  kingdom: ['#dec399','#42354a','#737e4d','wall','tower'],
} as const;

// 습격 전용 색. 배경의 밝은 면을 낮춰 작은 병사들이 나뭇잎과 얼음 사이에서도 읽히게 한다.
const canopy = { default: 0xf5f9ff, autumn: 0xffeedc, snow: 0xa7c2de, kingdom: 0xfff3e8 } as const;

// One pixel mask for ground, collision and decoration. Only changed pixels lose their canopy.
export function floodLandscape(g: FloodGrid, models: Record<PropKind,PropModel>, seed: number, rampart: (tower: boolean) => THREE.BufferGeometry) {
  const root = new THREE.Group();
  root.rotation.y = -Math.atan2(g.sin,g.cos);
  const rng = new Rng(seed ^ 0x7bea);
  const [soil, shadow, ridge, first, second] = styles[g.theme];
  const scale = 8, pad = 60, beyond = 50;
  const cols = SIDE+2*pad;
  const canvas = document.createElement('canvas');
  canvas.width = cols*scale;
  canvas.height = (g.rows+20+beyond)*scale;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  // 길과 파괴 흔적은 기존 마스크로 유지하고, 본편의 잔디·흙 붓결과 실시간 그림자를 겹친다.
  const ground = new THREE.PlaneGeometry(cols*CELL, g.depth+40+beyond*CELL).rotateX(-Math.PI/2);
  const soilBlend = { default: .15, autumn: .46, snow: .87, kingdom: .72 }[g.theme];
  ground.setAttribute('soil', new THREE.Float32BufferAttribute(new Float32Array(4).fill(soilBlend), 1));
  const paint = groundDetail(toonMaterial(0xffffff, { transparent: true }), 'field');
  paint.map = texture;
  paint.depthWrite = false;
  paint.fog = false;
  const plane = new THREE.Mesh(ground,paint);
  plane.receiveShadow = true;
  plane.renderOrder = -4;
  plane.position.set(0,.055,20-(g.depth+beyond*CELL)/2);
  root.add(plane);
  const castle = g.theme === 'kingdom';
  const keys: (PropKind | 'wall' | 'tower')[] = [first,second];
  if (castle) keys.push('cottage','roundTree');
  else if (g.theme === 'snow') keys.push('rock2');
  else if (g.theme === 'autumn') keys.push('pine2');
  else keys.push('roundTree2', 'rock');

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const owner = new Map<number, {mesh: THREE.InstancedMesh; slot: number}>();
  type Scenery = PropKind | 'wall' | 'tower';
  const makeLayer = (key: Scenery) => {
    const fortress = key === 'wall' || key === 'tower';
    const model = fortress ? null : models[key];
    const geometry = model ? model.display ?? model.geometry : rampart(key === 'tower');
    const material = fortress ? toonMaterial(0xffffff,{vertexColors:true}) : propMaterial(key,models[key]);
    material.color.setHex(canopy[g.theme]);
    // 지형을 80m 단위로 묶어 확대해도 화면 밖의 숲을 통째로 그리지 않는다.
    const sections = new Map<number, { matrix: THREE.Matrix4; color: THREE.Color; cell?: number }[]>();
    const batches: THREE.InstancedMesh[] = [];
    // 원본 위치는 나뭇결과 돌의 금에 쓰인다. 크기와 밑동 정렬은 인스턴스 행렬에서만 처리한다.
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const box = geometry.boundingBox!, size = box.getSize(new THREE.Vector3());
    const fit = new THREE.Matrix4().makeScale(1/size.x,1/size.y,1/size.z)
      .multiply(new THREE.Matrix4().makeTranslation(-(box.min.x+box.max.x)/2,-box.min.y,-(box.min.z+box.max.z)/2));
    const place = (cell?: number) => {
      dummy.updateMatrix();
      const {x,z} = dummy.position;
      const patch = .5 + .25*Math.sin(.18*x+.07*z) + .25*Math.sin(.24*z-.1*x);
      const warm = key === 'autumnTree';
      const frost = key === 'rock2' && g.theme === 'snow';
      if (warm) tint.setRGB(1.06,.52+.65*patch,.67+.37*patch);
      else if (frost) tint.setRGB(1.25,1.64,2.05);
      else tint.setRGB(.78+.35*patch,.85+.22*patch,1.03-.19*patch);
      const band = WIDTH/3;
      const section = THREE.MathUtils.clamp(Math.floor((x+HALF)/band),0,2) + 3*THREE.MathUtils.clamp(Math.floor(-z*3/g.depth),0,2);
      let group = sections.get(section);
      if (!group) sections.set(section,group=[]);
      group.push({ matrix: dummy.matrix.clone().multiply(fit), color: tint.clone(), cell });
    };
    const build = () => {
      for (const group of sections.values()) {
        const mesh = new THREE.InstancedMesh(geometry,material,group.length);
        group.forEach(({matrix,color,cell}, slot) => {
          mesh.setMatrixAt(slot,matrix);
          mesh.setColorAt(slot,color);
          if (cell !== undefined) owner.set(cell,{mesh,slot});
        });
        if (model?.outline) {
          addOutline(mesh,model.outline);
          // 외곽선도 같은 인스턴스 행렬과 컬링 범위를 쓴다.
          mesh.computeBoundingSphere();
          const outline = mesh.children[0] as THREE.InstancedMesh;
          outline.boundingSphere = mesh.boundingSphere;
          outline.frustumCulled = true;
        }
        if (fortress) mesh.castShadow = true;
        batches.push(mesh);
        root.add(mesh);
      }
      sections.clear();
    };
    return { place, build, dispose() {
      // 들판과 공유하는 형상·외곽선 재질은 남기고 이 전장에서 만든 성벽 형상만 해제한다.
      for (const mesh of batches) {
        for (const child of mesh.children) if (child instanceof THREE.InstancedMesh) child.dispose();
        mesh.dispose();
      }
      if (fortress) geometry.dispose();
      material.dispose();
    }};
  };
  const layers = keys.map(makeLayer);
  // Carry the biome beyond the playable edges so the adjacent world sectors never form seams.
  for (let row = g.rows-1; row >= -20; row--) for (let col = -pad; col < SIDE+pad; col++) {
    if (col >= 0 && col < SIDE && row >= 0) continue;
    const x = (col+pad)*scale, y = (g.rows-1+beyond-row)*scale;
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
    const x = (i%SIDE+pad)*scale, y = (g.rows-1+beyond-Math.floor(i/SIDE))*scale;
    const surface = g.surface[i];
    // 가구(소파)는 땅 위에 놓인 물건이라 땅 그대로 그린다
    const wall = g.hp[i] > 0 && surface !== FURNITURE;
    const d = g.d(i), u = g.x(i);
    const edge = Math.min(1,Math.max(d/14,(Math.abs(u)-28)/24),Math.max(0,(Math.hypot(u,d)-15)/14));
    ctx.clearRect(x,y,scale,scale);
    ctx.globalAlpha = edge;
    const ice = surface === 3;
    const coast = !wall && (g.hp[i+SIDE] || g.hp[i-1]);
    ctx.fillStyle = wall ? shadow : ice ? '#73afcf' : soil;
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
    ctx.globalAlpha = edge*(wall ? .85 : coast ? .34 : .036 + .018*Math.round(patch*.7+2));
    ctx.fillRect(x,y,scale,wall ? scale-2 : scale);
    if (!wall && !damage && g.theme === 'kingdom') {
      ctx.globalAlpha = edge*.24;
      ctx.fillRect(x,y,scale,1);
      ctx.fillRect(x+(i%2)*4,y,1,scale);
    }
    ctx.globalAlpha = edge*(ice ? .27 : .16);
    ctx.fillStyle = g.theme === 'snow' ? '#ffffff' : '#ffef9f';
    ctx.fillRect(x+rng.int(0,3),y+rng.int(0,6),ice ? 5 : 2,1);
    if (ice && rng.next() < .1) ctx.fillRect(x+2,y+2,1,4);
    if (damage && !wall) {
      // 뚫린 자리는 주변 흙색을 남기고 작은 파편만 뿌려서 새 통로가 읽히게 한다.
      ctx.fillStyle = shadow;
      ctx.globalAlpha = edge*.18;
      ctx.fillRect(x,y,scale,scale);
      ctx.globalAlpha = edge*.58;
      ctx.fillRect(x+rng.int(0,5),y+rng.int(0,5),2,2);
      ctx.fillRect(x+rng.int(0,6),y+rng.int(0,6),1,1);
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
      const roll = rng.next();
      if (g.theme === 'snow') layer = roll < .48 ? 1 : roll < .84 ? 0 : 2;
      else if (g.theme === 'autumn') layer = roll < .74 ? 0 : roll < .87 ? 1 : 2;
      else layer = roll < .54 ? 0 : roll < .8 ? 1 : roll < .92 ? 2 : 3;
      const w = rim ? rng.range(2.2,3.3) : rng.range(3.9,6.1), h = rim ? rng.range(2.6,4.7) : rng.range(4.6,8.2);
      const j = rim ? .44 : .71;
      dummy.position.set(g.x(i)+rng.range(-j,j),0,-g.d(i)+rng.range(-j,j));
      dummy.rotation.y = rng.range(-.7,.7);
      const stone = keys[layer] === 'rock' || keys[layer] === 'rock2';
      dummy.scale.set(w,stone ? w*.74 : h,w);
    }
    layers[layer].place(i);
  }
  // 판 바깥 양옆: 벽이 숲(또는 성벽 뒤 마을)으로 이어지다가 들쭉날쭉하게 성기어져 세상으로 녹아든다.
  // 마당 아래쪽까지 이어지는 가장자리는 둥근 대역 그림 대신 같은 나무를 점점 성기게 놓는다.
  for (let row = -8; row < 0; row += 2) for (const side of [-1, 1]) {
    for (let x = 38; x < HALF; x += 4) {
      if (rng.next() > (1 + row/10)*Math.min(1,(x-37)/14)) continue;
      const layer = castle ? 3 : rng.next() < .56 ? 0 : 1;
      const w = rng.range(3.3,5.7);
      dummy.position.set(side*(x+rng.range(-1,1)),0,-row*CELL+rng.range(-1,1));
      dummy.rotation.y = rng.range(-.9,.9);
      dummy.scale.set(w,keys[layer] === 'rock2' ? w*.7 : w*1.24,w);
      layers[layer].place();
    }
  }
  for (let row = 0; row < g.rows; row += 2) for (const side of [-1, 1]) {
    const depth = FRINGE * (.55 + .3*Math.sin(row*.21 + seed) + .25*Math.sin(row*.07 - seed*.3));
    for (let k = 0; k < FRINGE; k += 1) {
      if (k > depth || rng.next() < k/Math.max(1,depth)*.7) continue;
      const x = side*(HALF + (k+.5)*CELL) + rng.range(-1.2,1.2), d = row*CELL + rng.range(-1.4,1.4);
      if (castle && (k%2 || rng.next() < .45)) continue;
      const layer = castle ? (k%4 === 0 && row%4 === 0 && rng.next() < .55 ? 2 : 3) : rng.next() < .63 ? 0 : 1;
      const w = castle && layer === 2 ? 6.8 : rng.range(3.2,6.4);
      dummy.position.set(x,0,-d);
      dummy.rotation.y = rng.range(-.7,.7);
      dummy.scale.set(w,castle ? w : layer && second === 'rock2' ? 3 : rng.range(3.4,8.8),w);
      layers[layer].place();
    }
  }
  // 전장 끝 너머도 같은 숲으로 채워, 전체를 내려다볼 때 빈 들판이 드러나지 않게 한다
  const wild = new Rng(seed ^ 0x3c1f);
  for (let row = g.rows; row < g.rows+beyond; row++) for (let col = -pad; col < SIDE+pad; col++) {
    const x = (col+pad)*scale, y = (g.rows-1+beyond-row)*scale, u = (col+.5)*CELL-HALF;
    ctx.globalAlpha = 1;
    ctx.fillStyle = shadow;
    ctx.fillRect(x,y,scale,scale);
    ctx.fillStyle = ridge;
    ctx.globalAlpha = wild.range(.15,.62);
    ctx.fillRect(x,y,scale,scale);
    if (col%2 || row%2 || Math.abs(u) > HALF+2*FRINGE*CELL || castle && wild.next() < .5) continue;
    const layer = castle ? 3 : wild.next() < .63 ? 0 : 1, w = wild.range(3.9,6.4);
    dummy.position.set(u+wild.range(-1.2,1.2),0,-row*CELL+wild.range(-1.2,1.2));
    dummy.rotation.y = wild.range(-.7,.7);
    dummy.scale.set(w,castle ? w : keys[layer] === 'rock2' ? 3 : wild.range(4.4,8.4),w);
    layers[layer].place();
  }
  ctx.globalAlpha = 1;
  // 길가 장식(밟고 지나가는 그림일 뿐, 막지 않는다)
  for (const [n, key] of decor[g.theme].entries()) {
    const layer = makeLayer(key);
    for (let i = n; i < g.hp.length; i += 3) {
      if (g.hp[i] || g.surface[i] || !(g.hp[i+1] || g.hp[i-1] || g.hp[i+SIDE] || g.hp[i-SIDE]) || rng.next() < .57) continue;
      if (Math.hypot(g.x(i), g.d(i)) < 26) continue;
      const w = rng.range(.9,1.7);
      dummy.position.set(g.x(i)+rng.range(-.8,.8),0,-g.d(i)+rng.range(-.8,.8));
      dummy.rotation.y = rng.range(0,6.28);
      dummy.scale.set(w,w*rng.range(.6,1),w);
      layer.place();
    }
    layers.push(layer);
  }
  for (const layer of layers) layer.build();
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
  for (let row = g.rows-1; row >= 0; row--) {
    for (let col = -pad; col < SIDE+pad; col++) {
      if (col >= 0 && col < SIDE) continue;
      if (rng.next() < .61) continue;
      const x = (col+pad)*scale, y = (g.rows-1+beyond-row)*scale;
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
        const { mesh } = ref;
        mesh.setMatrixAt(ref.slot,hidden);
        mesh.instanceMatrix.addUpdateRange(ref.slot*16,16);
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    texture.needsUpdate = true;
  }, dispose() {
    root.removeFromParent();
    for (const layer of layers) layer.dispose();
    plane.geometry.dispose(); plane.material.dispose(); texture.dispose();
  }};
}

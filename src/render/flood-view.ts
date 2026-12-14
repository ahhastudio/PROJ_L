import * as THREE from 'three';
import type { Monster } from '../sim/types';
import { CELL, SIDE, HALF, WIDTH, FLOOD_HZ, type FloodGrid } from '../sim/flood';
import { Rng } from '../sim/rng';
import type { PropKind, PropModel } from './models';
import { toonMaterial } from './toon';

// Two position buffers, one point per actual raider. The GPU supplies the in-between frames.
export class FloodView {
  private readonly geometry = new THREE.BufferGeometry();
  private readonly uniforms = { clock: { value: 0 }, pixels: { value: 0 }, progress: { value: 1 } };
  private readonly material = new THREE.ShaderMaterial({
    uniforms: this.uniforms,
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform float clock, pixels, progress;
      attribute vec3 previous;
      attribute float variety;
      varying float tone, kind;
      void main() {
        float seed = float(gl_VertexID);
        float phase = fract(seed*.61803);
        tone = fract(seed*.731);
        kind = variety;
        vec3 q = mix(previous, position, progress);
        float age = position.y < 0. ? clamp((clock+position.y)*3.6,0.,1.) : 0.;
        q.y = .6 + .1*abs(sin(clock*11. + phase*6.28)) + 10.*age*(1.-age);
        q.xz += vec2(cos(phase*6.28),sin(phase*6.28)) * (age*2.5);
        vec4 mv = modelViewMatrix*vec4(q,1.);
        gl_Position = projectionMatrix * mv;
        if (age >= 1.) gl_Position = vec4(2.,2.,2.,1.);
        gl_PointSize = clamp(pixels * projectionMatrix[1][1] * (.58 + phase*.2) / -mv.z, 3.2, 24.) * (1.-age);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      varying float tone, kind;
      void main() {
        vec2 p = gl_PointCoord*2.-1.;
        float x = abs(p.x);
        bool ear = x > .47 && p.y < -.28 && x < .93 && p.y > .68-1.68*x;
        if (!ear && dot(p,p) > .91) discard;
        vec3 ink = vec3(.012,.004,.03);
        vec3 dye = mix(vec3(.085,.018,.23),vec3(.39,.061,.63),tone);
        if (kind > .5) dye = mix(vec3(.038,.016,.13),vec3(.14,.064,.46),tone);
        vec3 col = (p.y > .4 || dot(p,p) > .72) ? ink : dye;
        if (ear || (p.y < -.5 && x < .38)) col = mix(dye,vec3(.54,.29,.95),.36);
        if (tone > .86 && p.y > .04 && p.y < .32 && x < .49) col = x > .16 ? vec3(1.,.8,.23) : ink;
        gl_FragColor = vec4(col,1.);
        #include <logdepthbuf_fragment>
        #include <colorspace_fragment>
      }`,
  });
  readonly mesh = new THREE.Points(this.geometry,this.material);
  private last = -1;
  constructor(private monsters: readonly Monster[], private grid: FloodGrid) {
    this.mesh.frustumCulled = false;
    for (const key of ['position','previous']) {
      this.geometry.setAttribute(key,new THREE.BufferAttribute(new Float32Array(3*monsters.length),3).setUsage(THREE.DynamicDrawUsage));
    }
    this.geometry.setAttribute('variety', new THREE.BufferAttribute(Float32Array.from(monsters,
      m => ['wolf','spider','golem','knight'].includes(m.type) ? 1 : 0),1));
  }
  update(dt: number, height: number) {
    const u = this.uniforms;
    u.clock.value += dt;
    u.pixels.value = height;
    if (this.grid.tick !== this.last) {
      const prev = this.geometry.getAttribute('position'), current = this.geometry.getAttribute('previous');
      const array = current.array;
      for (let j = 0; j < this.monsters.length; j++) {
        const m = this.monsters[j];
        array[j*3] = m.wx;
        // Negative height stores the time of death, so the GPU can finish the short arc.
        const stamp = prev.array[j*3+1];
        array[j*3+1] = m.alive ? .6 : stamp < 0 ? stamp : -u.clock.value;
        array[j*3+2] = -m.wy;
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
    const mesh = new THREE.InstancedMesh(geo,toonMaterial(0xffffff,{vertexColors:true}),Math.ceil(g.hp.length/4));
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
    if (!g.hp[i] || g.surface[i] === 1 || col%2 || row%2) continue;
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
      const w = rng.range(3.25,6.25), h = rng.range(3.2,8.4);
      dummy.position.set(g.x(i)+rng.range(-.75,.75),0,-g.d(i)+rng.range(-.75,.75));
      dummy.rotation.y = rng.range(-.7,.7);
      dummy.scale.set(w,layer && second === 'rock2' ? 3 : h,w);
    }
    dummy.updateMatrix();
    const mesh = layers[layer];
    owner.set(i,{layer,slot:mesh.count});
    mesh.setMatrixAt(mesh.count++,dummy.matrix);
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

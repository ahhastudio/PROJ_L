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
        vec3 ink = vec3(.036,.009,.056);
        vec3 dye = mix(vec3(.34,.012,.038),vec3(.95,.085,.013),tone);
        if (kind > .5) dye = mix(vec3(.105,.008,.054),vec3(.44,.014,.064),tone);
        vec3 col = (p.y > .4 || dot(p,p) > .72) ? ink : dye;
        if (ear || (p.y < -.5 && x < .38)) col = mix(dye,vec3(1.,.63,.19),.49);
        if (tone > .68 && p.y > .04 && p.y < .32 && x < .49) col = x > .16 ? vec3(1.,.8,.23) : ink;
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
  default: ['#b1ca64','#31573c','#627d37','pine','pine2'],
  autumn: ['#efbd72','#7b4038','#b16b2e','autumnTree','rock2'],
  snow: ['#def3fa','#39618b','#779fbd','iceShard','snowPine'],
  kingdom: ['#edcc8a','#685156','#a77556','cottage','rock'],
} as const;

// One pixel mask for ground, collision and decoration. Only changed pixels lose their canopy.
export function floodLandscape(g: FloodGrid, models: Record<PropKind,PropModel>, seed: number) {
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
  const layers = [first,second].map(key => {
    const source = models[key].geometry;
    source.computeBoundingBox();
    const box = source.boundingBox!, size = box.getSize(new THREE.Vector3());
    const geo = source.clone().translate(-(box.min.x+box.max.x)/2,-box.min.y,-(box.min.z+box.max.z)/2);
    geo.scale(1/size.x,1/size.y,1/size.z);
    const mesh = new THREE.InstancedMesh(geo,toonMaterial(0xffffff,{vertexColors:true}),g.hp.length);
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
    ctx.fillRect(x,y,scale,scale-2);
  }
  ctx.globalAlpha = 1;
  const draw = (i: number, damage: boolean) => {
    const x = (i%SIDE+pad)*scale, y = (SIDE-1-Math.floor(i/SIDE))*scale;
    const wall = g.hp[i] > 0;
    const d = g.d(i), u = g.x(i);
    const edge = Math.min(1,(WIDTH-d)/12,Math.max(d/14,(Math.abs(u)-28)/24),Math.max(0,(Math.hypot(u,d)-15)/14));
    ctx.clearRect(x,y,scale,scale);
    ctx.globalAlpha = edge;
    ctx.fillStyle = wall ? shadow : damage ? '#c89055' : soil;
    ctx.fillRect(x,y,scale,scale);
    ctx.fillStyle = wall ? ridge : '#674735';
    ctx.globalAlpha = edge*(wall ? .88 : .07*(1+Math.sin(d*.16+u*.07)));
    ctx.fillRect(x,y,scale,wall ? scale-2 : scale);
    ctx.globalAlpha = edge*.35;
    ctx.fillStyle = '#ffef9f';
    ctx.fillRect(x+rng.int(0,5),y+rng.int(0,6),2,1);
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
    if (!g.hp[i] || (i%SIDE)%2 || Math.floor(i/SIDE)%2) continue;
    const layer = rng.next() < .73 ? 0 : 1, mesh = layers[layer];
    const w = rng.range(3.25,6.65), h = rng.range(3.2,7.8);
    dummy.position.set(g.x(i)+rng.range(-1,1),0,-g.d(i)+rng.range(-1,1));
    dummy.rotation.y = rng.range(-.7,.7);
    dummy.scale.set(w,layer && second === 'rock' ? 3 : h,w);
    dummy.updateMatrix();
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
      const w = rng.range(7,14);
      ctx.fillStyle = '#172b38';
      ctx.globalAlpha = .62;
      ctx.beginPath(); ctx.arc(x,y+3,w,0,Math.PI*2); ctx.fill();
      ctx.globalAlpha = rng.range(.55,1);
      ctx.fillStyle = g.theme === 'default' ? '#22765a' : ridge;
      ctx.beginPath(); ctx.arc(x,y,w*.8,0,Math.PI*2); ctx.fill();
      ctx.fillStyle = g.theme === 'default' ? '#49a467' : soil;
      ctx.beginPath(); ctx.arc(x+1,y-3,w*.45,0,Math.PI*2); ctx.fill();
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

// 마왕의 왕좌와 결계. 트레일러의 정면 표정과 재가 되는 효과를 실제 피격 시각에 맞춘다.
import * as T from 'three';
import type { ClassId } from '../sim/types';
import { beastPhase } from '../beast-phase';
import { cracks, drawSeals } from '../ui/seals';
import { createActor } from './assets';
import { animateRush, UNION_SPIRAL_RADIUS, type ProjVisual } from './skill-visuals';
import { toonMaterial } from './toon';

const ease = T.MathUtils.smoothstep;
const gold = 0xffbf44;

function expression() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 768;
  const p = canvas.getContext('2d')!, tex = new T.CanvasTexture(canvas);
  tex.repeat.x = 6; tex.flipY = false; tex.colorSpace = T.SRGBColorSpace;
  const ink = '#211026';
  return {
    tex,
    draw(hit: number) {
      p.setTransform(2, 0, 0, 2, 0, 0); p.clearRect(0, 0, 512, 384);
      p.lineCap = 'round'; p.lineJoin = 'round'; p.strokeStyle = ink;
      const pain = hit >= 0, a = pain ? Math.sin(hit * 43) * 3 : 0;
      for (const side of [-1, 1]) {
        p.save(); p.translate(256, 0); p.scale(side, 1);
        p.lineWidth = 28;
        p.stroke(new Path2D(pain ? 'M45 90 Q110 92 171 114' : 'M42 137 Q120 121 173 65'));
        p.translate(0, a); p.lineWidth = 20;
        if (pain) {
          p.stroke(new Path2D('M154 142 L65 180 L146 212 M160 179L135 179'));
          p.lineWidth = 6; p.stroke(new Path2D('M86 201 L119 221 M137 232 L162 219'));
        } else {
          p.fillStyle = '#ffcc45';
          const eye = new Path2D('M60 165L160 133Q137 245 60 165Z');
          p.fill(eye); p.stroke(eye);
          p.fillStyle = ink; p.fillRect(105, 148, 13, 44);
        }
        p.restore();
      }
      p.save(); p.translate(256, 295);
      if (pain) p.scale(1, .48 + .6 * ease(hit, 0, .25) + .065 * Math.sin(hit * 25));
      const mouth = new Path2D(pain ? 'M-81 -10 C-81 -72 66 -72 81 -12 C106 74 46 51 0 50 C-46 51 -106 76 -81 -10Z' : 'M-104 -36 Q-20 18 108 -50 Q-8 109 -104 -36Z');
      p.fillStyle = '#461325'; p.fill(mouth); p.lineWidth = 16; p.stroke(mouth); p.clip(mouth);
      p.fillStyle = '#ff7a82'; p.beginPath(); p.ellipse(0, 57, 67, 34, 0, 0, 2 * Math.PI); p.fill();
      p.strokeStyle = '#fff1da'; p.lineWidth = 21;
      p.stroke(new Path2D(pain ? 'M-80 -30Q0 -57 80 -29' : 'M-104 -22 Q-20 29 108 -36'));
      p.restore(); tex.needsUpdate = true;
    },
  };
}

function barrier(awake: readonly ClassId[]) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const g = canvas.getContext('2d')!;
  g.translate(512, 512);
  const gradient = g.createRadialGradient(0, 0, 0, 0, 0, 496);
  gradient.addColorStop(0, '#49053011'); gradient.addColorStop(.76, '#af0a333c'); gradient.addColorStop(1, '#ff285eaa');
  g.fillStyle = gradient; g.strokeStyle = '#ff5276'; g.lineWidth = 9;
  g.beginPath(); g.arc(0, 0, 492, 0, 2 * Math.PI); g.fill(); g.stroke();
  g.strokeStyle = '#ffbb87'; g.lineWidth = 3;
  g.beginPath(); g.arc(0, 0, 443, 0, 2 * Math.PI); g.stroke();
  for (let i = 0; i < 32; i++) {
    g.rotate(Math.PI / 16);
    g.stroke(new Path2D('M0 450L10 467L0 484L-10 467Z'));
  }
  cracks(g, 0, 0, 494, awake);
  drawSeals(g, 0, 205, 91, awake);
  const map = new T.CanvasTexture(canvas); map.colorSpace = T.SRGBColorSpace;
  return new T.Mesh(new T.PlaneGeometry(29, 29), new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: T.DoubleSide }));
}

export class LordScene {
  readonly scene = new T.Scene();
  private readonly actor = createActor('demonLord');
  private readonly face = expression();
  private readonly burn = { value: -10 };
  private readonly ward;
  private readonly key = new T.DirectionalLight(0xffecce, 1.7);
  private readonly sparks = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshBasicMaterial({ transparent: true, depthWrite: false }), 2800);
  private readonly temp = new T.Object3D();
  private readonly materials = new Set<T.Material>();
  private readonly set = new T.Group();
  private readonly shotParent;
  private hit = false;

  constructor(awake: readonly ClassId[], private readonly shot: ProjVisual | undefined) {
    const scene = this.scene, body = this.actor.object;
    this.ward = barrier(awake);
    this.ward.position.set(0, 12, 8);
    scene.background = new T.Color(0x2a0c27);
    this.key.position.set(3, 6, 14);
    scene.add(this.set, body, this.key, new T.HemisphereLight(0xffdcdf, 0xdd4676, 1.25));
    this.set.add(this.ward, this.sparks);
    this.sparks.frustumCulled = false;
    this.sparks.renderOrder = 90;
    for (let i = 0; i < this.sparks.count; i++) {
      this.sparks.setColorAt(i, new T.Color([0xffec83, 0xff692d, 0xffcf51, 0x521130, 0xfffae4][i % 5]));
    }
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: number) => {
      const m = new T.Mesh(new T.BoxGeometry(w, h, d), toonMaterial(color));
      m.position.set(x, y, z); this.set.add(m); return m;
    };
    box(0, -1, 0, 230, 2, 190, 0x391832);
    box(0, .05, 26, 14, .1, 78, 0xa0153a);
    box(0, 12, -10, 20, 28, 4, 0x270f33);
    box(0, 12, -7.8, 17, 25, 1, 0x8d1532);
    for (const s of [-1, 1]) {
      box(10 * s, 12, -8, 1, 29, 3, gold);
      box(9 * s, 3, -3, 4, 6, 12, 0x531031);
      box(9 * s, 6, -3, 4, .8, 12, gold);
      for (let j = 0; j < 6; j++) {
        const x = s * (16 + j * 9);
        box(x, 13, -16, 6, 48, 8, 0x561839);
        box(x, 17, -11, 2.8, 29, .5, 0xf23a2e);
        box(x, 17, -10.6, .6, 28, .3, gold);
      }
    }
    const crest = box(0, 25, -7, 6, 6, 1, gold);
    crest.rotation.z = .785;
    body.scale.setScalar(3.1);
    box(0, 1.65, -2.3, 15, 3.3, 10, 0x741736);
    this.actor.play('rest');
    this.actor.update(.45);
    body.position.y = 3.3;
    // 보호막과 소멸 효과는 이 장면의 재질 복제본에만 반영한다.
    body.traverse(o => {
      if (!(o instanceof T.Mesh)) return;
      const old = o.material as T.MeshToonMaterial;
      const m = old.clone();
      if (m.name === 'Face') m.map = this.face.tex;
      const key = old.customProgramCacheKey();
      m.customProgramCacheKey = () => 'lord-dust-' + key;
      m.onBeforeCompile = (shader, renderer) => {
        old.onBeforeCompile.call(m, shader, renderer);
        shader.uniforms.burn = this.burn;
        shader.vertexShader = 'varying vec3 localPt;\n' + shader.vertexShader.replace('#include <project_vertex>',
          '#include <project_vertex>\n localPt=(modelMatrix*vec4(transformed,1.)).xyz;');
        shader.fragmentShader = 'varying vec3 localPt; uniform float burn;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', `
          vec3 q=localPt;
          float grain=fract(sin(dot(floor(q*6.),vec3(32.52,99.31,72.5)))*3728.37);
          float edge=q.y-burn+q.x*.17-q.z*.08+.55*sin(q.x*1.5+q.z)+.4*cos(q.y*3.+q.x*3.)+grain*1.4;
          if(edge<0.) discard;
          outgoingLight=mix(outgoingLight,vec3(1.,.38,.025),1.-smoothstep(.1,1.45,edge));
          outgoingLight=mix(outgoingLight,vec3(1.,1.,.84),1.-smoothstep(.08,.67,edge));
          #include <opaque_fragment>`);
      };
      this.materials.add(m);
      o.material = m;
    });
    this.shotParent = shot?.group.parent;
    if (shot) {
      scene.add(shot.group);
      shot.group.rotation.set(0, 0, 0);
    }
  }

  update(t: number, dt: number, win: boolean, cam: T.PerspectiveCamera): void {
    const h = t - 1.25, body = this.actor.object;
    if (win && h >= 0 && !this.hit) { this.hit = true; this.actor.play('hit', false); }
    if (win && t >= .64 && !this.hit) this.actor.play('idle');
    this.actor.update(this.hit ? dt * .045 : dt);
    this.face.draw(win ? h : -1);
    body.position.y = 3.3 * (1 - (win ? ease(t, .61, 1.23) : 0));
    body.rotation.x = win ? -.14 * ease(h, 0, .23) : .045 * Math.sin(16 * Math.max(0, h));
    const shot = this.shot;
    if (shot) {
      const u = ease(t, .64, 1.65);
      shot.group.visible = t >= .64 && h < (win ? .4 : .01);
      shot.group.position.set(0, 12, win ? 53 - 62 * u : 55 - 46 * ease(t, .62, 1.25));
      shot.group.scale.setScalar(win ? 4.6 + 1.55 * u : 2);
      if (win) {
        const spin = t * 6, gather = 1 - ease(t, .63, 1.15);
        shot.anim[0].rotation.z = spin;
        animateRush(shot, t, 1);
        if (shot.beasts) {
          shot.beasts.update(beastPhase(Infinity, 4), t, spin, UNION_SPIRAL_RADIUS + 1, true);
          shot.beasts.group.scale.setScalar(gather);
          shot.beasts.group.visible = gather > 0;
        }
      } else if (shot.cls === 'sword' || shot.cls === 'priest') shot.group.scale.set(10, 4, 4);
    }
    const broken = win ? ease(h, -.07, .26) : 0;
    this.ward.scale.setScalar(1 + .036 * Math.sin(15 * t) + broken * .6);
    this.ward.material.opacity = (.86 + .13 * Math.sin(t * 8)) * (1 - broken);
    this.ward.visible = t > .55 && broken < 1;
    this.key.intensity = 1.8 + 5 * Math.exp(-Math.abs(h) * 9) + broken * 1.7;
    const age = Math.max(0, h - .37);
    this.burn.value = win && age > 0 ? 9.8 * age + 4.2 * Math.max(0, age - 1.7) : -10;
    this.particles(h, win);
    cam.fov = Math.min(90, 51 * Math.max(1, 1.25 / cam.aspect));
    cam.updateProjectionMatrix();
    if (t < .64) {
      cam.position.set(2, 13, 20 - t * 5); cam.lookAt(0, 14, 0);
    } else if (h < (win ? .4 : .08)) {
      cam.position.set(39, 14, 36 - 20 * t); cam.lookAt(0, 12, 11 - 6 * h);
    } else if (win) {
      const k = ease(age, 0, 2.5);
      cam.position.set(1.3 - .85 * k, 13 + 1.1 * k, 11 + 8.1 * k); cam.lookAt(0, 14.1 + .86 * k, -2.2);
    } else {
      cam.position.set(0, 14, 48 - 4 * ease(h, 0, 3)); cam.lookAt(0, 10, 0);
    }
  }

  private particles(h: number, win: boolean): void {
    const obj = this.temp;
    let n = 0;
    for (let i = 0; i < 2800 && h >= 0; i++) {
      const a = i * 2.39996, k = (i * .75487766) % 1, shard = i < 270;
      const y = (i * .44371 % 1) * 23;
      const t = shard ? h - k * .15 : (this.burn.value - y) / 11;
      if (t < 0 || t > 1.15 || (!shard && !win)) continue;
      const radius = shard ? 3 + t * (9 + k * 20) : 5.5 * k + 16 * t * t;
      obj.position.set(radius * Math.cos(a), (shard ? 12 + radius * Math.sin(a) : y + 7 * t), shard ? 9 + 6 * t : 4 * Math.sin(a) + 3 - 8 * t);
      const size = (shard ? .1 + k * .34 : .035 + .11 * k) * (1.15 - t);
      obj.scale.set(size, size * (shard ? 4 : 1.5), size);
      obj.rotation.set(t * 4, a + t, a + t * 7);
      obj.updateMatrix(); this.sparks.setMatrixAt(n++, obj.matrix);
    }
    this.sparks.count = n; this.sparks.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    if (this.shot && this.shotParent) {
      this.shot.group.visible = false;
      this.shotParent.add(this.shot.group);
    }
    this.sparks.dispose();
    this.face.tex.dispose(); this.ward.material.map?.dispose();
    this.materials.forEach(m => m.dispose());
    this.set.traverse(o => { if (o instanceof T.Mesh) { o.geometry.dispose(); o.material.dispose(); } });
  }
}

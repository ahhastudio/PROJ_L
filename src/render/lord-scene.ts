// 마왕의 왕좌와 결계. 트레일러의 정면 표정과 재가 되는 효과를 실제 피격 시각에 맞춘다.
import * as T from 'three';
import type { ClassId } from '../sim/types';
import { driveBeam } from './castle-breach';
import { cracks, drawSeals } from '../ui/seals';
import { createActor } from './assets';
import type { ProjVisual } from './skill-visuals';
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
        if (hit > .22) {
          const eye = new Path2D('M52 175 Q82 100 154 136 Q189 201 136 212 Q68 229 52 175Z');
          p.fillStyle = '#fff8bf'; p.lineWidth = 13; p.fill(eye); p.stroke(eye);
          p.fillStyle = ink;
          p.beginPath(); p.ellipse(91 + a, 171, 10, 20, 0, 0, Math.PI * 2); p.fill();
          p.lineWidth = 5;
          p.stroke(new Path2D('M52 202 L77 221 M128 226 L162 211 M175 138 L189 126 M173 153 L195 148'));
        } else if (pain) {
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
  private readonly arms = ['upperarm_l', 'upperarm_r'].map(name => this.actor.object.getObjectByName(name));
  private readonly armAxis = new T.Vector3(0, 1, 0);
  private readonly recoil = new T.Vector3();
  private readonly turn = new T.Quaternion();
  private readonly burn = { value: -1 };
  private readonly room = new T.Group();
  private readonly flashColor = new T.Color(0xfff1bc);
  private readonly glare = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    uniforms: { age: { value: 0 } },
    depthWrite: false,
    vertexShader: `varying vec2 screen;
      void main(){ screen=position.xy; gl_Position=vec4(screen,1.,1.); }`,
    fragmentShader: `varying vec2 screen; uniform float age;
      void main(){
        float v=screen.y-.14*screen.x;
        float seed=fract(sin(floor(v*102.)*71.13)*834.5);
        float line=smoothstep(.72,1.,fract(.5*screen.x+seed-age*(1.5+seed)));
        float rim=smoothstep(.35,1.25,abs(v)+line*.15+seed*.12);
        vec3 gold=mix(vec3(1.,.87,.47),vec3(1.,.27,.035),rim);
        float fade=smoothstep(1.65,3.,age);
        float speed=1.-smoothstep(.45,1.6,age);
        line+=speed*(.67*step(.82,seed)+.46*smoothstep(.4,.9,abs(v)));
        gl_FragColor=vec4(mix(vec3(1.,.99,.89),gold,(1.-fade)*(.13+.6*rim+.27*line)),1.);
        #include <colorspace_fragment>
      }`,
  }));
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
    this.set.add(this.ward, this.sparks, this.room, this.glare);
    this.glare.frustumCulled = false;
    this.glare.renderOrder = -10;
    this.sparks.frustumCulled = false;
    this.sparks.renderOrder = 90;
    for (let i = 0; i < this.sparks.count; i++) {
      this.sparks.setColorAt(i, new T.Color([0xffec83, 0xff692d, 0xffcf51, 0x521130, 0xfffae4][i % 5]));
    }
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: number) => {
      const m = new T.Mesh(new T.BoxGeometry(w, h, d), toonMaterial(color));
      m.position.set(x, y, z); this.room.add(m); return m;
    };
    box(0, -1, 0, 230, 2, 300, 0x391832);
    // 광선 옆으로 지나가는 기둥들이 왕좌까지 남은 거리를 보여 준다.
    for (const side of [-1, 1]) for (let i = 0; i < 5; i++) {
      const x = side * 68, z = 28 + i * 21;
      box(x, 20, z, 6, 52, 7, 0x561839);
      box(x - 3 * side, 17, z, .45, 31, 3, gold);
      box(x, 4, z, 7, 6, 8, 0x912441);
    }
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
          if(burn>=0.){
            float row=floor((q.y-.14*q.x)*9.);
            float streak=fract(sin(row*43.73)*1527.31);
            float edge=14.-burn*25.+q.x*.86-abs(q.y-14.)*.53+streak*2.8+grain*.78;
            if(edge<0.) discard;
            outgoingLight=mix(outgoingLight,vec3(.078,.019,.038),smoothstep(.26,.78,burn)*.82);
            outgoingLight=mix(outgoingLight,vec3(1.,.43,.038),1.-smoothstep(.3,2.2,edge));
            outgoingLight=mix(outgoingLight,vec3(1.,1.,.84),1.-smoothstep(.08,.9,edge));
          }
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
    const push = win ? ease(h, .01, .44) : 0;
    if (push > 0) {
      body.position.z = -2.2 * push;
      body.position.y += push * (1.1 + .09 * Math.sin(h * 31));
      // 충격에 양팔이 밀리며 벌어진다. 매 프레임 애니메이션의 관절 방향을 기준으로 덧씌운다.
      this.arms.forEach((arm, i) => {
        if (!arm?.parent) return;
        arm.parent.getWorldQuaternion(this.turn).invert();
        this.recoil.set(i ? -1 : 1, .15 + .13 * Math.sin(h * 14), -.88).normalize().applyQuaternion(this.turn);
        arm.quaternion.slerp(this.turn.setFromUnitVectors(this.armAxis, this.recoil), push);
      });
    }
    const shot = this.shot;
    if (shot && win) {
      // 충돌 직후 나선이 왕좌 너머로 빠져나가며 밝은 잔광 속에서 얼굴이 드러난다.
      const pierce = ease(h, .03, .62);
      driveBeam(shot, dt, 12, 30 - 64 * h - 159 * pierce, 3.5 + 3.25 * ease(h, -.21, .06));
      shot.group.scale.z = 7.35 + 1.8 * ease(h, -.21, .06);
      shot.group.scale.multiplyScalar(1 - ease(h, .25, .45));
      shot.group.visible = h < .45;
    } else if (shot) {
      shot.group.visible = t >= .64 && h < .01;
      shot.group.position.set(0, 12, 55 - 46 * ease(t, .62, 1.25));
      shot.group.scale.setScalar(2);
      if (shot.cls === 'sword' || shot.cls === 'priest') shot.group.scale.set(10, 4, 4);
    }
    const broken = win ? ease(h, -.07, .26) : 0;
    this.ward.scale.setScalar(1 + .036 * Math.sin(15 * t) + broken * .6);
    this.ward.material.opacity = (.86 + .13 * Math.sin(t * 8)) * (1 - broken);
    if (win) this.ward.material.opacity *= ease(t, .24, .58);
    this.ward.visible = t > (win ? .24 : .55) && broken < 1;
    this.key.intensity = 1.8 + 5 * Math.exp(-Math.abs(h) * 9) + broken * 1.7;
    this.burn.value = win && h > .58 ? ease(h, .58, 2.93) : -1;
    this.glare.visible = win && h >= .32;
    this.glare.material.uniforms.age.value = h;
    this.room.visible = !this.glare.visible;
    if (win && this.room.visible) {
      const light = ease(h, -.05, .32);
      for (const child of this.room.children) {
        const m = (child as T.Mesh<T.BoxGeometry, T.MeshToonMaterial>).material;
        m.emissive.setRGB(light, light * .85, light * .55);
      }
      (this.scene.background as T.Color).setHex(0x2a0c27).lerp(this.flashColor, light);
    }
    this.particles(h, win);
    cam.fov = Math.min(90, 51 * Math.max(1, 1.25 / cam.aspect));
    cam.updateProjectionMatrix();
    if (win) {
      // 광선 뒤에서 성문을 통과한 각도를 고정하고 그 축을 따라 마왕에게 접근한다.
      const advance = ease(t, 0, 1.48), close = ease(h, .25, 1.38), release = ease(h, 1.56, 2.99);
      const tall = Math.max(0, 1 - cam.aspect);
      const distance = (161 - 92 * advance - 55 * close + 11 * release) * (1 + .32 * tall);
      const x = -(14 - 8 * tall) * (1 - advance) - 5 * advance * (1 - close);
      const y = 12 + 3.6 * close;
      const z = 3 - 6 * close;
      cam.position.set(x + .46 * distance, y + 14 * (1 - advance) - 3.8 * close, z + distance);
      cam.lookAt(x, y, z);
    } else if (t < .64) {
      cam.position.set(2, 13, 20 - t * 5); cam.lookAt(0, 14, 0);
    } else if (h < .08) {
      cam.position.set(39, 14, 36 - 20 * t); cam.lookAt(0, 12, 11 - 6 * h);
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
      if (shard) {
        const t = h - k * .15;
        if (t < 0 || t > 1.15) continue;
        const radius = 3 + t * (9 + k * 20), size = (.1 + k * .34) * (1.15 - t);
        obj.position.set(radius * Math.cos(a), 12 + radius * Math.sin(a), 9 + 6 * t - (win ? 45 * t * t * k : 0));
        obj.scale.set(size, size * 4, size);
        obj.rotation.set(t * 4, a + t, a + t * 7);
      } else {
        if (!win) break;
        const x = 6.6 * Math.cos(a);
        const age = this.burn.value - (15.7 + .86 * x - Math.abs(y - 14) * .53) / 25;
        if (age < 0 || age > .36) continue;
        const drift = age * (18 + k * 86);
        const size = (.023 + .115 * k) * (1 - age / .36);
        obj.position.set(x + drift, y + drift * .14, Math.sin(a) * 3 - 2.2 - drift * .38);
        obj.scale.set(size * (i % 4 ? 1.5 : 25), size, size);
        obj.rotation.set(0, .35, .14);
      }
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

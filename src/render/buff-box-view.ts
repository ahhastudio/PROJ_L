// 버프 상자: 베개 낙하산에 매달려 내려오는 선물 상자. 공중에서 맞히면 만화풍 별이 팡 터지고 꽃가루가 쏟아진다.
// 내려앉으면 베개를 깔고 앉아 통통 튀며 빛기둥으로 자리를 알린다.
import * as THREE from 'three';
import type { BoxHit, BuffBox } from '../sim/buff-box';
import { ComicPop, flat } from './comic-pop';
import { Confetti, PARTY_COLORS } from './confetti';
import { box, cyl, merge, part } from './models';
import { simToWorld, type Stage } from './scene';
import { addOutline, toonMaterial } from './toon';

/** 멀리서도 알아보게 키우는 기준 거리(m)와 정도. */
const NEAR = 38, GROW = .72;
const TRACER_SECONDS = .16;
const BEAM_HEIGHT = 26;

const ball = (r: number, n: number) => new THREE.SphereGeometry(r, n, n);

function pillow(): THREE.BufferGeometry {
  const geo = part(new THREE.BoxGeometry(2, 2, 2, 14, 2, 10), 0xffffff);
  const pos = geo.getAttribute('position'), col = geo.getAttribute('color');
  const stripe = new THREE.Color(0x7cc4ff), white = new THREE.Color(0xfffaf0);
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i), v = pos.getZ(i);
    const puff = Math.sqrt(Math.max(0, (1 - Math.abs(u) ** 3) * (1 - Math.abs(v) ** 3)));
    // 네 귀퉁이가 뾰족하게 당겨진 베개
    const pinch = 1 - .1 * (1 - Math.abs(u * v));
    pos.setXYZ(i, u * 3.1 * pinch, Math.sign(pos.getY(i)) * .95 * puff, v * 2.3 * pinch);
  }
  // 삼각형마다 한 색을 써야 줄무늬 경계가 또렷하다
  for (let i = 0; i < pos.count; i += 3) {
    const u = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 9.3;
    const c = Math.floor((u + 1) * 3.5) % 2 ? stripe : white;
    for (let j = 0; j < 3; j++) col.setXYZ(i + j, c.r, c.g, c.b);
  }
  geo.computeVertexNormals();
  return geo;
}

function gift(): THREE.BufferGeometry {
  const red = 0xff4f7b, gold = 0xffd23f;
  return merge([
    part(box(2.5, 1.9, 2.5), red, { y: .95 }),
    part(box(2.8, .6, 2.8), 0xff7d9d, { y: 2.1 }),
    part(box(.6, 2.46, 2.86), gold, { y: 1.22 }),
    part(box(2.86, 2.46, .6), gold, { y: 1.22 }),
    // 커다란 리본
    ...[-1, 1].map(s => part(ball(.62, 8), gold, { x: s * .68, y: 2.82, sx: 1.15, sy: .72, sz: .55, rz: s * .45 })),
    part(ball(.32, 8), 0xffa928, { y: 2.68 }),
  ]);
}

export class BuffBoxView {
  readonly confetti: Confetti;
  private readonly root = new THREE.Group();
  private readonly chute = new THREE.Group();
  private readonly strings: THREE.Mesh;
  private readonly body = new THREE.Group();
  private readonly beam: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly pop = new ComicPop([0x22173d, 0xff4f7b, 0xffd23f, 0xffffff], PARTY_COLORS);
  private readonly trace: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[];
  private traceLeft = 0;
  private time = 0;
  private landed = 0;
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();

  constructor(private readonly stage: Stage) {
    const solid = (geo: THREE.BufferGeometry, line: number) => {
      const mesh = new THREE.Mesh(geo, toonMaterial(0xffffff, { vertexColors: true }));
      mesh.material.fog = false;
      mesh.castShadow = true;
      addOutline(mesh, line);
      return mesh;
    };
    this.body.add(solid(gift(), .07));
    this.chute.add(solid(pillow(), .07));
    this.strings = new THREE.Mesh(merge([-1, 1].flatMap(x => [-1, 1].map(z => {
      // 상자 귀퉁이에서 베개 귀퉁이까지 잇는 끈
      const from = new THREE.Vector3(x * 1.2, 2.2, z * 1.2), to = new THREE.Vector3(x * 2.7, 5.5, z * 1.9);
      const len = from.distanceTo(to), mid = from.clone().add(to).multiplyScalar(.5);
      const turn = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize()));
      return part(cyl(.05, .05, len, 5), 0x3a2742, { x: mid.x, y: mid.y, z: mid.z, rx: turn.x, ry: turn.y, rz: turn.z });
    }))), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
    this.root.add(this.chute, this.strings, this.body);

    const beamGeo = new THREE.CylinderGeometry(1.1, 1.7, BEAM_HEIGHT, 12, 6, true);
    const pos = beamGeo.getAttribute('position'), cols = new Float32Array(pos.count * 4), gold = new THREE.Color(0xffe27a);
    for (let i = 0; i < pos.count; i++) {
      const k = .5 - pos.getY(i) / BEAM_HEIGHT;      // 바닥 1 → 꼭대기 0
      cols.set([gold.r, gold.g, gold.b, .6 * k * k], i * 4);
    }
    beamGeo.setAttribute('color', new THREE.BufferAttribute(cols, 4));
    this.beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    this.beam.position.y = BEAM_HEIGHT / 2;
    this.beam.renderOrder = 6;
    this.root.add(this.beam);
    this.root.visible = false;

    const line = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
    this.trace = [[0xffc53d, 21], [0xffffff, 22]].map(([color, order]) => {
      const mesh = new THREE.Mesh(line, flat(color));
      mesh.renderOrder = order;
      mesh.visible = false;
      return mesh;
    });
    stage.origin.add(this.root, this.pop.root, ...this.trace);
    this.confetti = new Confetti(stage.origin);
  }

  /** 멀수록 크게 그려 멀리서도 선물 상자로 보이게 하는 배율. */
  scaleAt(wx: number, wy: number, h: number): number {
    simToWorld(wx, wy, this.a, h).add(this.stage.origin.position);
    return Math.max(1, (this.a.distanceTo(this.stage.camera.position) / NEAR) ** GROW);
  }

  /** shown이 거짓이면(습격 등) 상자를 감춘다. 이미 터진 꽃가루는 끝까지 떨어진다. */
  update(dt: number, state: BuffBox, shown: boolean): void {
    this.time += dt;
    this.confetti.update(dt);
    this.pop.update(dt, this.stage.camera);
    const visible = this.root.visible = shown && state.state !== 'waiting';
    if (visible) {
      const down = state.state === 'landed';
      this.landed = down ? this.landed + dt : 0;
      const scale = down ? 1.15 : this.scaleAt(state.wx, state.wy, state.h);
      this.stage.place(this.root, state.wx, state.wy, state.h);
      this.root.scale.setScalar(scale);
      this.strings.visible = !down;
      this.beam.visible = down;
      if (down) {
        // 털썩: 베개가 납작해졌다 부풀고 상자가 통통 튄다
        const t = this.landed, squash = Math.exp(-t * 5) * Math.cos(t * 16) * .45;
        const hop = Math.max(0, Math.sin(t * 2.6)) ** 6 * .9;
        this.chute.position.y = .75; this.chute.scale.set(.85, Math.max(.3, .85 - squash), .95);
        this.chute.rotation.set(0, .5, 0);
        this.body.position.y = 1.35 + hop - Math.max(0, squash);
        this.body.scale.set(1 + squash * .3, 1 - squash * .4, 1 + squash * .3);
        this.body.rotation.set(0, .5 + Math.sin(t * 2.6) * .12, Math.sin(t * 5.2) * .05);
        this.root.rotation.set(0, 0, 0);
        this.beam.material.opacity = Math.min(1, t * 2) * (.85 + .15 * Math.sin(t * 4));
      } else {
        this.chute.position.y = 6; this.chute.rotation.set(0, 0, 0); this.chute.scale.set(1, 1 + Math.sin(this.time * 3) * .06, 1);
        this.body.position.y = 0; this.body.scale.setScalar(1); this.body.rotation.set(0, 0, 0);
        this.root.rotation.set(Math.cos(this.time * 1.1) * .08, this.time * .35, Math.cos(this.time * 1.5) * .2);
      }
    }
    if (this.traceLeft > 0) {
      this.traceLeft -= dt;
      const k = Math.max(0, this.traceLeft / TRACER_SECONDS);
      for (const mesh of this.trace) { mesh.visible = k > 0; mesh.material.opacity = k; }
    }
  }

  /** 상자가 터졌다. 공중에서 맞혔으면 훨씬 크다. */
  burst(kind: BoxHit, wx: number, wy: number, h: number): void {
    const sky = kind === 'sky', scale = this.scaleAt(wx, wy, h);
    simToWorld(wx, wy, this.b, h + 1.8 * scale);
    const size = (sky ? 7.5 : 4.2) * scale;
    this.pop.burst(this.b, size, this.stage.camera);
    this.confetti.burst(this.b.x, this.b.y, this.b.z, sky ? 200 : 80, (sky ? 26 : 13) * scale, sky ? .25 : .6, scale * (sky ? 1.7 : 1.1), .3, 0, size * .75);
  }

  /** 영웅들 머리 위로 쏟아지는 축하 꽃가루. */
  shower(wx: number, wy: number): void {
    simToWorld(wx, wy, this.b, 7);
    this.confetti.burst(this.b.x, this.b.y, this.b.z, 130, 3, .1, .5, .25, 13);
  }

  /** 즉시 맞은 공격을 눈으로 잇는 빛줄기. */
  tracer(wx: number, wy: number, h: number, tx: number, ty: number, th: number): void {
    const scale = this.scaleAt(tx, ty, th);
    simToWorld(wx, wy, this.a, h);
    simToWorld(tx, ty, this.b, th + 1.8 * scale);
    const len = this.a.distanceTo(this.b);
    this.trace.forEach((mesh, i) => {
      mesh.position.copy(this.a).add(this.b).multiplyScalar(.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.b.clone().sub(this.a).normalize());
      const w = i ? .09 : .24;
      mesh.scale.set(w, len, w);
      mesh.material.opacity = 1;
      mesh.visible = true;
    });
    this.traceLeft = TRACER_SECONDS;
  }

  clear(): void {
    this.confetti.clear();
    this.root.visible = false;
    this.pop.clear();
    this.traceLeft = 0;
    for (const mesh of this.trace) mesh.visible = false;
  }
}

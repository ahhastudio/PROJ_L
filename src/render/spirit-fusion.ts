// 혼자 가득 모아 쏜 기술에 신수가 깃든다: 뒤에서 뛰어나와 기술을 한 바퀴 감고 돌아 파고들면, 기술이 신수의 색과 모양으로 바뀌고
// 신수는 기운으로 된 몸으로 끝까지 함께 난다(백호는 발톱 자국 사이를 달리고, 청룡은 화살을 감고, 주작은 불덩이를 품는다).
import * as THREE from 'three';
import type { ClassId, SpiritLevels } from '../sim/types';
import { BEASTS, BeastPack } from './beasts';
import type { ProjVisual } from './skill-visuals';
import { applyGrowth } from './shot-bodies';
import { shapeTexture, type FxColors } from './toon-fx';

/** 신수가 깃든 기술의 색. 처음의 색과 한눈에 갈린다. */
export const SPIRIT_COLORS: Record<ClassId, FxColors> = {
  sword:  { hot: 0xf4f6ff, warm: 0xa4b0ff, deep: 0x5a38f5, ink: 0x1a1044 },
  archer: { hot: 0xf0fff4, warm: 0x3dffc4, deep: 0x0a86dc, ink: 0x04204e },
  mage:   { hot: 0xfffbd0, warm: 0xffc21e, deep: 0xff2a52, ink: 0x4c0630 },
  priest: { hot: 0xadfff4, warm: BEASTS.priest.accent, deep: BEASTS.priest.body, ink: 0x100d38 },
};
const smooth = THREE.MathUtils.smoothstep;
/** 발사 화면이 끝난 뒤 신수가 파고들 때까지(초). */
export const JOIN = .6;
// 뒤에서 본 어깨 폭과 날개·꼬리 길이가 다르다. 백호와 현무는 세로 길이, 주작은 날개 폭을 기준으로 맞춘다.
const FIT: Record<ClassId, number> = { sword: .1, archer: .078, mage: .084, priest: .061 };
/** 합류한 뒤 기술을 감싸는 크기(추격할 때의 몇 배)와, 몸을 움직이는 빠르기. */
const WORN: Record<ClassId, number> = { sword: 1.02, archer: 1.12, mage: 1.3, priest: 1 };
const ALIVE: Record<ClassId, number> = { sword: 1.15, archer: 1.25, mage: 1.1, priest: 1 };

/** 단독 풀차지 한 발에 붙는 연출. 거리와 크기는 추적 화면에 맞추고 판정은 바꾸지 않는다. */
export class SpiritFusion {
  readonly group = new THREE.Group();
  private readonly pack = new BeastPack();
  private readonly shock = new THREE.Sprite(new THREE.SpriteMaterial({
    map: shapeTexture('shock'), transparent: true, depthWrite: false, fog: false,
  }));
  private readonly flare = new THREE.Sprite(new THREE.SpriteMaterial({
    map: shapeTexture('flare'), blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  }));
  private readonly paints: { color: THREE.Color; base: THREE.Color; target: THREE.Color }[] = [];
  private readonly offset = new THREE.Vector3();
  private readonly back = new THREE.Vector3();
  private start?: number;
  private level = 1;
  private growth = 1;
  private tint = 0;
  private merged = false;
  get trailColor() { return this.tint > .5 ? SPIRIT_COLORS[this.cls].warm : undefined; }

  constructor(private readonly cls: ClassId, shot: ProjVisual) {
    const palette = SPIRIT_COLORS[cls];
    this.shock.material.color.setHex(palette.hot);
    this.shock.renderOrder = 8;
    this.flare.renderOrder = 9;
    // 매 발마다 재질을 복제하지 않고 이 발사체의 색만 보관한다.
    const keep = (color: THREE.Color, to: number) => this.paints.push({color, base: color.clone(), target: new THREE.Color(to)});
    shot.group.traverse(o => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.ShaderMaterial) {
        const u = o.material.uniforms;
        if (!u.uHot) return;
        keep(u.uHot.value, palette.hot);
        keep(u.uWarm.value, palette.warm);
        keep(u.uDeep.value, palette.deep);
        keep(u.uInk.value, palette.ink);
      } else if (o instanceof THREE.Sprite || (o instanceof THREE.Mesh && o === shot.streak && o.material instanceof THREE.MeshBasicMaterial)) {
        keep(o.material.color, palette.warm);
      }
    });
    keep((shot.light!.material as THREE.MeshBasicMaterial).color, palette.warm);
    this.group.add(this.pack.group, this.shock, this.flare);
    shot.group.add(this.group);
    this.group.visible = false;
  }

  launch(levels?: SpiritLevels) {
    this.level = levels?.[this.cls] ?? 5;
    this.growth = .39 + .61*(this.level-1)/4;
    this.pack.setMembers([this.cls], [this.cls], levels);
    this.group.visible = true;
  }

  reset() {
    this.group.visible = false;
    this.start = undefined;
    this.merged = false;
    this.tint = 0;
    for (const p of this.paints) p.color.copy(p.base);
  }

  /** 신수가 기술에 파고든 프레임에만 true. 발사 화면을 붙잡아 둔 동안은 세지 않는다. */
  update(shot: ProjVisual, camera: THREE.PerspectiveCamera, clock: number, contactAt: number, held: boolean): boolean {
    if (!this.group.visible) return false;
    this.group.scale.set(1,1,1).divide(shot.group.scale);
    if (held) {
      for (const child of this.group.children) child.visible = false;
      return false;
    }
    const age = clock - (this.start ??= clock);
    const cls = this.cls, scale = shot.group.scale;
    const blade = cls === 'sword', holy = cls === 'priest', wave = blade || holy;
    const width = scale.x * (cls === 'archer' ? shot.anim[1].scale.x : 1);
    // 기술의 한가운데(원점에서 잰 높이)
    const center = holy ? 1.4 * scale.y : blade ? .42 * scale.y : 0;
    const energy = shot.energy!.value;
    const arrival = age - JOIN;
    const strength = this.level / 5;

    shot.group.getWorldPosition(this.offset);
    this.offset.subVectors(camera.position, this.offset);
    this.back.set(0,0,1).applyQuaternion(shot.group.quaternion);
    const depth = Math.max(6, this.offset.dot(this.back));
    const power = smooth(width, 1, wave ? 16 : cls === 'mage' ? 2.2 : 5);
    const size = Math.min(depth, 40) * FIT[cls] * (.77 + .23*power) / this.growth ** .85;
    const pack = this.pack.group;
    pack.visible = true;
    if (arrival < 0) {
      // 뛰쳐나와 기술 둘레를 한 바퀴 감고 돌며 거리를 좁히다가 한가운데로 파고든다. +Z는 공격의 뒤쪽.
      const p = THREE.MathUtils.clamp(age / JOIN, 0, 1), dive = smooth(p, .62, 1), chase = 1 - smooth(p, .1, .94);
      const a = -Math.PI * .5 + (blade ? 1 : -1) * Math.PI * 2.25 * p * p * (3 - 2 * p), swing = Math.sin(Math.PI * Math.min(1, p * 1.02)) ** .7;
      const orbit = Math.min(depth * .27, 1.6 + width * .5 + 1.1 * size) * swing * (1 - dive), gap = Math.min(shot.lastD, depth * .5) * chase;
      // 카메라 쪽으로 다가온 만큼 줄여, 등 뒤 카메라에서 몸이 기술과 겨눈 곳을 가리지 않게 한다
      const near = 1 - .85 * gap / depth, form = smooth(age, 0, .07), floor = .12 + .3 * size - shot.group.position.y;
      pack.scale.setScalar(size * (1.18 - .3 * dive) * near);
      pack.position.set(Math.cos(a) * orbit, Math.max(floor, center * (1 - chase) + Math.sin(a) * orbit * .72 + .5 * orbit), gap);
      // 도는 쪽으로 몸을 눕히고 파고들 때 바로 선다
      pack.rotation.set(-.16 * swing * (1 - dive), 0, (blade ? 1 : -1) * 1.05 * swing * (1 - dive));
      this.pack.flank(clock, form, smooth(p, 0, 1), energy, smooth(age, .3, JOIN), ALIVE[cls] * 1.3);
    } else {
      // 기술에 깃든 몸: 파고든 순간 크게 부풀었다가 제자리에 앉아 함께 난다. 힘이 다하면 빛으로 풀린다.
      const echo = contactAt > this.start! + JOIN ? 1 - smooth(clock - contactAt, 0, .22) : 0;
      const pop = 1 + .5 * Math.exp(-arrival * 7.5) * Math.cos(arrival * 15) + .16 * echo, s = size * WORN[cls] * pop * (.86 + .14 * energy);
      const t = clock * (cls === 'archer' ? 3.6 : 1);
      pack.scale.setScalar(s);
      if (cls === 'archer') {
        // 청룡은 화살을 축으로 꼬며 난다
        pack.position.set(Math.cos(t) * .62 * s, Math.max(.5 * s - shot.group.position.y, Math.sin(t) * .5 * s), .9 * s);
        pack.rotation.set(.04 * Math.sin(t), -.1 * Math.sin(t), .55 * Math.cos(t));
      } else if (cls === 'mage') {
        // 주작은 불덩이를 가슴에 품고 날개를 편다
        pack.position.set(0, .35 * s + .06 * Math.sin(clock * 7) * s, -1.15 * s);
        pack.rotation.set(.16, 0, .05 * Math.sin(clock * 3.1));
      } else {
        // 백호는 할퀸 자국 사이를 달린다
        pack.position.set(0, Math.max(0, .02 * scale.y), -.5 * s);
        pack.rotation.set(0, 0, .03 * Math.sin(clock * 9));
      }
      this.pack.flank(clock, 1, smooth(arrival, 0, .3), .55 + .45 * energy, .5 * Math.exp(-arrival * 4), ALIVE[cls], .62 * (1 - smooth(energy, 0, .3)));
    }
    const joined = arrival >= 0 && !this.merged;
    if (joined) this.merged = true;
    const tint = smooth(arrival, -.025, .095);
    if (tint !== this.tint) {
      for (const p of this.paints) p.color.lerpColors(p.base, p.target, tint);
      this.tint = tint;
    }
    if (shot.growth && shot.grew) applyGrowth(shot.growth, shot.grew, strength * smooth(arrival, -.02, .2));
    this.shock.visible = this.flare.visible = arrival >= -.04 && arrival < .27;
    if (this.shock.visible) {
      const r = smooth(arrival, -.04, .27);
      const radius = Math.max(3.6, Math.min(13, .56*width + 2.4*scale.y)) * (.8 + .3 * strength);
      this.shock.position.set(0,center,.6);
      this.flare.position.copy(this.shock.position);
      this.shock.scale.setScalar(radius * (.5 + 1.9*r));
      this.shock.material.opacity = (1-r) * .95;
      this.flare.scale.setScalar(radius * (1.32 - r));
      this.flare.material.opacity = 1 - smooth(arrival, .01, .18);
    }
    return joined;
  }
}

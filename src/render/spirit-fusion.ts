// 혼자 가득 모아 쏜 기술에 신수가 합쳐진다: 공격이 먼저 나가고, 신수가 곧장 뒤를 쫓아 달려가 공격에 몸을 던진다.
// 합쳐지는 순간 신수의 몸은 빛으로 녹아 사라지고, 공격이 신수의 색으로 바뀌어 부풀며 바람·번개·불길(spirit-aura.ts)을 두른 채 끝까지 난다.
import * as THREE from 'three';
import type { ClassId, SpiritLevels } from '../sim/types';
import { BEASTS, BeastPack } from './beasts';
import type { ProjVisual } from './skill-visuals';
import { applyGrowth } from './shot-bodies';
import { SpiritAura } from './spirit-aura';
import { shapeTexture, type FxColors } from './toon-fx';

/** 신수가 깃든 기술의 색. 처음의 색과 한눈에 갈린다. */
export const SPIRIT_COLORS: Record<ClassId, FxColors> = {
  sword:  { hot: 0xffffff, warm: 0xcfdcf6, deep: 0x33416e, ink: 0x0b1024 },
  archer: { hot: 0xfffbe0, warm: 0x3f9dff, deep: 0x0a35d0, ink: 0x060c3c },
  mage:   { hot: 0xfffbd0, warm: 0xffc21e, deep: 0xff2a52, ink: 0x4c0630 },
  priest: { hot: 0xadfff4, warm: BEASTS.priest.accent, deep: BEASTS.priest.body, ink: 0x100d38 },
};
/** 번지는 빛의 색: 백호의 흰빛을 그대로 더하면 날의 줄무늬가 묻히므로 바람의 색을 어둡게 쓴다. */
const GLOW: Partial<Record<ClassId, number>> = { sword: 0x3f8fa0 };
const smooth = THREE.MathUtils.smoothstep;
/** 공격이 나간 뒤 신수가 뛰어들 때까지, 그중 땅을 박차고 뛰어오르는 때(초). */
export const JOIN = .62, LEAP = .4;
// 뒤에서 본 어깨 폭과 날개·꼬리 길이가 다르다. 백호와 현무는 세로 길이, 주작은 날개 폭을 기준으로 맞춘다.
const FIT: Record<ClassId, number> = { sword: .125, archer: .1, mage: .105, priest: .075 };
/** 크기 1인 몸의 한가운데 높이, 발이 땅에 닿는 자리, 달리고 날갯짓하는 빠르기. */
const MIDDLE: Record<ClassId, number> = { sword: .95, archer: .97, mage: .97, priest: 1.3 };
const FOOT: Record<ClassId, number> = { sword: .26, archer: 0, mage: 0, priest: 0 };
/** 뛰어오르는 높이(공격 위로 올라타지 않고 낮게 뛰어든다), 합쳐진 공격이 커진 채 남는 몫과 확 부푸는 몫. */
const HOP: Record<ClassId, number> = { sword: .4, archer: .55, mage: .5, priest: .4 };
const GAIN: Record<ClassId, readonly [number, number]> = { sword: [.3, .45], archer: [.5, .6], mage: [.12, .2], priest: [.2, .4] };
/** 합쳐지기 전에 기술을 눌러 두는 몫. 화살은 번개가 화려해 달려드는 청룡을 가리므로, 청룡이 닿을 때까지 가는 한 줄기로 난다. */
const HUSH: Partial<Record<ClassId, number>> = { archer: 1 };
const SHRINK = .2;
const ALIVE: Record<ClassId, number> = { sword: 1.7, archer: 1.6, mage: 1.5, priest: 1.4 };

/** 신수가 쫓아가는 길(0 출발..1 합쳐짐). behind: 공격까지 남은 거리의 몫, hop: 뛰어오른 높이의 몫, nose: 고개를 든 정도. 좌우로 헤매지 않고 늘 앞으로만 간다. */
export function chaseAt(age: number): { behind: number; hop: number; nose: number; dive: number } {
  const p = THREE.MathUtils.clamp(age / JOIN, 0, 1), k = THREE.MathUtils.clamp((age - LEAP) / (JOIN - LEAP), 0, 1);
  return { behind: 1 - p * p * (2.2 - 1.2 * p), hop: 4 * k * (1 - k), nose: k > 0 ? Math.cos(Math.PI * k) * Math.min(1, k * 6) : 0, dive: k };
}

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
  private readonly aura: SpiritAura;
  private readonly paints: { color: THREE.Color; /** 이 기술의 본래 색 */ own: THREE.Color; /** 신수를 기다리는 동안의 색 */ base: THREE.Color; target: THREE.Color }[] = [];
  private readonly offset = new THREE.Vector3();
  private readonly back = new THREE.Vector3();
  private start?: number;
  private level = 1;
  private growth = 1;
  private tint = 0;
  private merged = false;
  /** 합쳐진 뒤 공격이 부푼 배율. 그리는 쪽이 다음 프레임의 크기에 곱한다. */
  swell = 1;
  /** 아직 눌러 둔 정도: 1 신수를 기다리는 가는 기술 .. 0 다 풀려난 기술. */
  calm = 0;
  /** 화면 가장자리 속도선의 색: 신수를 기다리는 동안은 희고, 합쳐지면 신수의 색. 눌러 두지 않는 기술은 그대로 둔다. */
  get lineColor() { return HUSH[this.cls] && this.group.visible ? this.tint > .5 ? SPIRIT_COLORS[this.cls].warm : 0xc4d2e2 : undefined; }
  get trailColor() { return this.tint > .5 ? SPIRIT_COLORS[this.cls].warm : undefined; }

  constructor(private readonly cls: ClassId, shot: ProjVisual) {
    const palette = SPIRIT_COLORS[cls];
    this.shock.material.color.setHex(palette.hot);
    if (HUSH[cls]) { this.shock.material.color.setHex(0x9fd2ff); this.flare.material.color.setHex(0x6fb4ff); }
    this.shock.renderOrder = 8;
    this.flare.renderOrder = 9;
    // 매 발마다 재질을 복제하지 않고 이 발사체의 색만 보관한다.
    const keep = (color: THREE.Color, to: number, quiet?: THREE.Color) => this.paints.push({color, own: color.clone(), base: quiet ? color.clone().lerp(quiet, .35) : color.clone(), target: new THREE.Color(to)});
    shot.group.traverse(o => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.ShaderMaterial) {
        const u = o.material.uniforms;
        if (!u.uHot) return;
        keep(u.uHot.value, palette.hot, HUSH[cls] ? u.uWarm.value : undefined);   // 눌러 둔 기술은 흰 심도 제 색으로 가라앉는다
        keep(u.uWarm.value, palette.warm);
        keep(u.uDeep.value, palette.deep);
        keep(u.uInk.value, palette.ink);
      } else if (o instanceof THREE.Sprite || (o instanceof THREE.Mesh && o === shot.streak && o.material instanceof THREE.MeshBasicMaterial)) {
        keep(o.material.color, GLOW[cls] ?? palette.warm);
      }
    });
    keep((shot.light!.material as THREE.MeshBasicMaterial).color, GLOW[cls] ?? palette.warm);
    this.aura = new SpiritAura(cls);
    this.group.add(this.pack.group, this.aura.mesh, this.shock, this.flare);
    shot.group.add(this.group);
    this.group.visible = false;
  }

  launch(levels?: SpiritLevels) {
    this.level = levels?.[this.cls] ?? 5;
    this.growth = .39 + .61*(this.level-1)/4;
    this.pack.setMembers([this.cls], [this.cls], levels);
    this.group.visible = true;
    this.calm = HUSH[this.cls] ?? 0;
    if (this.calm) { this.swell = 1 - SHRINK * this.calm; for (const p of this.paints) p.color.copy(p.base); }
  }

  /** 부딪히는 장면에서 빌려 갈 때: 신수가 깃든 색만 다시 입힌다(reset이 되돌린다). */
  recolor() { for (const p of this.paints) p.color.copy(p.target); }

  reset() {
    this.group.visible = false;
    this.start = undefined;
    this.merged = false;
    this.swell = 1;
    this.calm = 0;
    this.aura.mesh.visible = false;
    this.tint = 0;
    for (const p of this.paints) p.color.copy(p.own);
  }

  /** 신수가 기술에 뛰어든 프레임에만 true. 발사 화면을 붙잡아 둔 동안은 세지 않는다. */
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
    // 기술의 한가운데(원점에서 잰 높이). 검기는 바닥에 낮게 깔려 있다
    const center = holy ? 1.4 * scale.y : blade ? .45 : 0;
    const energy = shot.energy!.value;
    const arrival = age - JOIN;
    const strength = this.level / 5;

    shot.group.getWorldPosition(this.offset);
    this.offset.subVectors(camera.position, this.offset);
    this.back.set(0,0,1).applyQuaternion(shot.group.quaternion);
    const depth = Math.max(6, this.offset.dot(this.back));
    const pack = this.pack.group;
    // 녹아드는 짧은 순간이 지나면 몸은 남지 않는다: 공격 위에 올라탄 것처럼 보이지 않는다
    pack.visible = arrival < .07;
    if (pack.visible) {
      // 영웅 곁에서 곧장 앞으로 달린다. +Z는 공격의 뒤쪽. 카메라 뒤에서 나타나지 않게 늘 카메라보다 앞에 둔다
      const c = chaseAt(age), near = Math.min(9, depth * .6), gap = Math.max(0, Math.min(shot.lastD - 1, depth - near)) * c.behind;
      const away = depth - gap, melt = smooth(c.dive, .72, 1), form = smooth(age, 0, .06);
      const size = Math.min(40, away + .12 * gap) * FIT[cls] / this.growth ** .85, s = size * (1 - .35 * melt), ground = -shot.group.position.y;
      const run = clock * 15, air = !wave;
      // 땅을 달리는 몸은 발을 구르며 튀고, 나는 몸은 낮게 물결친다
      const low = air ? Math.max(ground + (.9 - MIDDLE[cls]) * s, center - MIDDLE[cls] * s - .5 * s) + .1 * s * Math.sin(run * .5) : ground + FOOT[cls] * s + .16 * s * Math.abs(Math.sin(run * .5));
      const target = center - MIDDLE[cls] * s, rise = smooth(c.dive, 0, 1);
      pack.scale.setScalar(s);
      // 화살은 몸이 가늘어 바로 뒤에 붙으면 머리에 가린다: 옆줄에서 곧게 따라붙다가 뛰어들며 겹친다
      pack.position.set(-(HUSH[cls] ? .95 * s * (1 - smooth(c.dive, .1, .9)) + .3 : .7) * smooth(gap, 0, 6), low + (target - low) * rise + HOP[cls] * size * c.hop, gap);
      pack.rotation.set(.5 * c.nose + (c.dive > 0 ? 0 : .07 * Math.sin(run)), 0, 0);
      this.pack.flank(clock, form, smooth(age, 0, .3), energy, .4 + .6 * melt, ALIVE[cls], Math.max(1 - form, melt));
    }
    const joined = arrival >= 0 && !this.merged;
    if (joined) this.merged = true;
    // 눌러 둔 기술은 신수의 머리가 닿을 때 이미 신수의 색이다: 터지는 빛 속에서 바뀌면 언제 바뀌었는지 보이지 않는다
    const hush = HUSH[cls] ?? 0, tint = hush ? smooth(arrival, -.09, .01) : smooth(arrival, -.025, .095);
    this.calm = hush * (1 - smooth(arrival, -.02, .1));
    if (tint !== this.tint) {
      for (const p of this.paints) p.color.lerpColors(p.base, p.target, tint);
      this.tint = tint;
    }
    // 합쳐진 공격은 확 부풀었다가 한결 커진 채로 가라앉고, 적을 벨 때마다 다시 한번 울렁인다
    const echo = contactAt > this.start! + JOIN ? 1 - smooth(clock - contactAt, 0, .22) : 0;
    this.swell = arrival < 0 ? 1 - SHRINK * this.calm : 1 - SHRINK * this.calm + GAIN[cls][0] * (.4 + .6 * strength) * smooth(arrival, 0, .12) + GAIN[cls][1] * Math.exp(-arrival * 6) * Math.cos(arrival * 13) + .07 * echo;
    if (shot.growth && shot.grew) {
      const g = shot.grew, held = 1 - .65 * this.calm;
      applyGrowth(shot.growth, this.calm ? { ...g, reach: g.reach * held, force: g.force * held, stage: this.calm > .5 ? 0 : g.stage } : g, strength * smooth(arrival, -.02, .2));
    }
    this.aura.update({ wide: cls === 'archer' ? Math.max(scale.z, depth * .075) : width, lead: scale.z, ground: -shot.group.position.y,
      grown: arrival < 0 ? 0 : 1 - (1 - smooth(arrival, 0, .2)) ** 2, strength, energy });
    this.shock.visible = this.flare.visible = arrival >= -.04 && arrival < .27;
    if (this.shock.visible) {
      const r = smooth(arrival, -.04, .27);
      // 가늘게 눌러 둔 기술은 터지는 빛을 제 크기가 아니라 화면에 맞춘다
      const radius = Math.max(hush ? depth * .15 : 3.6, Math.min(13, .56*width + 2.4*scale.y)) * (.8 + .3 * strength);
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

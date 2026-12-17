import * as THREE from 'three';
import type { ClassId, SpiritLevels } from '../sim/types';
import { BEASTS, BeastPack } from './beasts';
import type { ProjVisual } from './skill-visuals';
import { makeSpiritArcs, shapeTexture, type FxColors } from './toon-fx';

const colors: Record<ClassId, FxColors> = {
  sword:  { hot: 0xffffff, warm: BEASTS.sword.light, deep: 0x829cff, ink: BEASTS.sword.accent },
  archer: { hot: 0xdfffff, warm: 0x43eaff, deep: BEASTS.archer.body, ink: 0x081b52 },
  mage:   { hot: 0xfff6c0, warm: BEASTS.mage.body, deep: 0xc60e45, ink: 0x3e1028 },
  priest: { hot: 0xadfff4, warm: BEASTS.priest.accent, deep: BEASTS.priest.body, ink: 0x100d38 },
};
const smooth = THREE.MathUtils.smoothstep;
const JOIN = .76;
// 뒤에서 본 어깨 폭과 날개·꼬리 길이가 다르다. 백호와 현무는 세로 길이, 주작은 날개 폭을 기준으로 맞춘다.
const fit = { sword: .086, archer: .057, mage: .052, priest: .061 };

/** 단독 풀차지 한 발에 붙는 연출. 거리와 크기는 추적 화면에 맞추고 판정은 바꾸지 않는다. */
export class SpiritFusion {
  readonly group = new THREE.Group();
  private readonly pack = new BeastPack();
  private readonly arcs;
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
  private growth = 1;
  private tint = 0;
  private merged = false;
  get trailColor() { return this.tint > .5 ? colors[this.cls].warm : undefined; }

  constructor(private readonly cls: ClassId, shot: ProjVisual) {
    const palette = colors[cls];
    this.arcs = makeSpiritArcs(cls, palette);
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
    this.group.add(this.pack.group, this.shock, this.flare, this.arcs);
    shot.group.add(this.group);
    this.group.visible = false;
  }

  launch(levels?: SpiritLevels) {
    this.growth = .39 + .61*((levels?.[this.cls] ?? 5)-1)/4;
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

  /** 신수가 기술에 닿은 프레임에만 true. 마당과 1인 컷인 시간은 제외한다. */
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
    const center = holy ? 1.4 * scale.y : 0;
    const energy = shot.energy!.value;
    const arrival = age - JOIN;
    const approach = smooth(age, .21, JOIN);
    const form = smooth(age, .20, .32) * (1 - smooth(arrival, -.11, .055));
    const pack = this.pack.group;
    pack.visible = form > .005;
    if (pack.visible) {
      // +Z는 공격의 뒤쪽. 카메라와 기술 사이의 거리를 기준으로 뒤에서부터 따라잡는다.
      shot.group.getWorldPosition(this.offset);
      this.offset.subVectors(camera.position, this.offset);
      this.back.set(0,0,1).applyQuaternion(shot.group.quaternion);
      const depth = Math.max(6, this.offset.dot(this.back));
      const chase = 1 - approach * approach;
      const gap = Math.min(shot.lastD, depth * .58) * chase;
      // 검기·성광의 폭과 화살촉·화염탄의 시각 배율까지 반영한다. 정령 단계에서도 실루엣을 남긴다.
      const power = smooth(width, 1, wave ? 16 : cls === 'mage' ? 2.2 : 5);
      const size = Math.min(depth, 36) * fit[cls] * (.77 + .23*power) / Math.sqrt(this.growth);
      const low = Math.min(Math.max(0, shot.group.position.y - .6), size * (blade ? .24 : 1.25));
      pack.scale.setScalar(size);
      pack.position.set(0, center * (1-chase) - low * chase, gap);
      this.pack.flank(clock, form, approach, energy, smooth(age,.42,.72));
    }
    const joined = arrival >= 0 && !this.merged;
    if (joined) this.merged = true;
    const tint = smooth(arrival, -.025, .095);
    if (tint !== this.tint) {
      for (const p of this.paints) p.color.lerpColors(p.base, p.target, tint);
      this.tint = tint;
    }
    this.arcs.visible = tint > 0;
    this.shock.visible = this.flare.visible = arrival >= -.04 && arrival < .27;
    if (this.shock.visible) {
      const r = smooth(arrival, -.04, .27);
      const radius = Math.max(3.6, Math.min(13, .56*width + 2.4*scale.y));
      this.shock.position.set(0,center,.6);
      this.flare.position.copy(this.shock.position);
      this.shock.scale.setScalar(radius * (.5 + 1.9*r));
      this.shock.material.opacity = (1-r) * .95;
      this.flare.scale.setScalar(radius * (1.32 - r));
      this.flare.material.opacity = 1 - smooth(arrival, .01, .18);
    }
    if (this.arcs.visible) {
      const pulse = 1 - smooth(arrival, .02, .32);
      const echo = contactAt > this.start + JOIN ? 1 - smooth(clock-contactAt,0,.19) : 0;
      const boost = 1 + .48*pulse + .22*echo;
      this.arcs.position.y = center;
      this.arcs.scale.set(wave ? width : width*1.36, scale.y*boost*(blade ? 1.65 : 1.24), scale.z);
      this.arcs.material.uniforms.uEnergy.value = tint * (.3+.7*energy);
      if (shot.current) shot.current.scale.y = 1 + tint * (boost - .72);
    }
    return joined;
  }
}

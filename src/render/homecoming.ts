import * as T from 'three';
import type { Party, PartyMember } from './actors';
import { Bed } from './bed';
import { bedroom } from './bedroom';
import type { Stage } from './scene';

const ease = T.MathUtils.smoothstep;

const BEDS = {
  sword:  { x: -1.85, y: .5, z: 0, yaw: 0, at: -2, color: 0xe65343 },
  archer: { x: .42, y: .19, z: -.03, yaw: -.08, at: 1.09, color: 0x368677 },
  mage:   { x: -1.68, y: .19, z: 2.72, yaw: .08, at: 1.59, color: 0x624986 },
  priest: { x: .56, y: .19, z: 2.65, yaw: -.11, at: 2.09, color: 0xd78236 },
};

function sleepMark() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.font = 'italic 900 97px sans-serif';
  ctx.lineJoin = 'round'; ctx.textAlign = 'center';
  ctx.lineWidth = 14; ctx.strokeStyle = '#2b183a'; ctx.fillStyle = '#fff3aa';
  ctx.strokeText('Z', 60, 98); ctx.fillText('Z', 60, 98);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return new T.SpriteMaterial({ map, depthWrite: false });
}

/** 폭죽이 터지는 동안 이불을 하나씩 덮고, 마지막에는 네 자리를 한 화면에 담는다. */
export class Homecoming {
  private readonly room = bedroom(true);
  private lastTime = 0;
  readonly scene = this.room.scene;
  private readonly mark = sleepMark();
  private readonly sleepers: { hero: PartyMember; bed: Bed; zzz: T.Sprite[] }[] = [];
  private readonly sky = document.createElement('canvas');
  private readonly fireworks = new T.CanvasTexture(this.sky);
  private readonly glass = new T.MeshBasicMaterial({ map: this.fireworks });

  constructor(private readonly stage: Stage, private readonly party: Party) {
    this.sky.width = 640; this.sky.height = 400;
    this.fireworks.colorSpace = T.SRGBColorSpace;
    this.room.sky.material = this.glass;
    this.room.sunDisc.visible = this.room.shadow.visible = false;
    this.room.sun.color.setHex(0xffbc87);
    for (const hero of party.members) {
      const { actor, cls } = hero, place = BEDS[cls];
      const bed = cls === 'sword' ? party.bed : new Bed(party.bed);
      if (cls !== 'sword') this.room.futon(place.x, place.z, place.yaw, place.color);
      bed.group.visible = true;
      bed.group.position.set(place.x, place.y, place.z);
      bed.group.rotation.set(0, place.yaw, 0);
      const zzz = [new T.Sprite(this.mark), new T.Sprite(this.mark)];
      this.scene.add(bed.group, actor.object, ...zzz);
      this.sleepers.push({ hero, bed, zzz });
      actor.object.visible = true;
      actor.play('idle');
      actor.setBed?.(cls === 'sword');
      actor.setCheering?.(cls !== 'sword');
      actor.update(.5);
    }
  }

  update(t: number, dt: number, cam: T.PerspectiveCamera): void {
    const pull = ease(t, 0, 2.75);
    const jumped = t - this.lastTime > .4;
    this.lastTime = t;
    this.room.drift(t);
    this.bursts(t);
    for (const { hero: { actor, cls }, bed, zzz } of this.sleepers) {
      const { x, y, z, yaw, at } = BEDS[cls], age = t - at;
      const settle = ease(age, -.52, 0);
      const hop = .22 * Math.sin(Math.PI * settle);
      actor.object.position.set(x + .24 * (1 - settle), y + hop, z + .48 * (1 - settle));
      actor.object.rotation.y = yaw - .52 * (1 - settle);
      actor.setCheering?.(age < 0);
      actor.setBed?.(age >= 0);
      // 건너뛴 첫 프레임에도 눕는 동작을 끝낸다.
      actor.update(jumped ? .45 : dt);
      bed.update(Math.max(0, age));
      zzz.forEach((sprite, i) => {
        const phase = (age - .7 - i * .87) / 1.74;
        sprite.visible = phase > 0;
        if (!sprite.visible) return;
        const k = phase % 1;
        sprite.position.set(x + Math.sign(x) * (.47 + .39 * k), y + .85 + k * .41, z - .37 - k * .47);
        sprite.scale.setScalar(.32 * Math.sin(Math.PI * k) ** .5);
      });
    }
    const tall = Math.max(0, Math.min(1, (1.25 - cam.aspect) / .75));
    cam.fov = 46 + tall * 20;
    cam.updateProjectionMatrix();
    cam.position.set(-.85 + .39 * pull, 2.53 + (4.84 + 1.38 * tall) * pull, 2.65 + 2.93 * pull);
    cam.lookAt(-1.63 + 1.04 * pull, 1.09 - .48 * pull, 1.15 * pull);
  }

  private bursts(t: number): void {
    const g = this.sky.getContext('2d')!;
    g.fillStyle = '#312149'; g.fillRect(0, 0, 640, 400);
    for (let j = 0; j < 5; j++) {
      const u = (t - j * .55) / 1.28;
      if (u < 0 || u >= 1) continue;
      const x = [184, 440, 248, 505, 163][j], y = 83 + (89 * j) % 160;
      g.strokeStyle = ['#ffcc60', '#81ffff', '#ff6585'][j % 3];
      g.globalAlpha = 1 - u; g.lineWidth = 6;
      for (let i = 0; i < 30; i++) {
        const a = i * 2.4, r = (150 + 52 * Math.sin(i)) * Math.sqrt(u);
        const dx = Math.cos(a) * r, dy = Math.sin(a) * r;
        g.beginPath(); g.moveTo(x + dx * .76, y + dy * .76 + u * u * 94);
        g.lineTo(x + dx, y + dy + u * u * 94); g.stroke();
      }
      g.globalAlpha = 1;
    }
    this.fireworks.needsUpdate = true;
  }

  dispose(): void {
    const bed = this.party.bed.group;
    bed.visible = false;
    this.stage.origin.add(bed);
    for (const { actor, visible } of this.party.members) {
      this.stage.origin.add(actor.object);
      actor.object.visible = visible;
      actor.setBed?.(false); actor.setCheering?.(false); actor.update(.5);
    }
    this.mark.map?.dispose(); this.mark.dispose();
    this.fireworks.dispose(); this.glass.dispose(); this.room.dispose();
  }
}

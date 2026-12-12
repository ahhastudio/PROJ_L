import * as T from 'three';
import type { Party } from './actors';
import { bedroom } from './bedroom';
import type { Stage } from './scene';

const ease = T.MathUtils.smoothstep;

/** 도입과 같은 침실. 창문 너머로만 폭죽이 보인다. */
export class Homecoming {
  private readonly room = bedroom();
  readonly scene = this.room.scene;
  private readonly sky = document.createElement('canvas');
  private readonly fireworks = new T.CanvasTexture(this.sky);
  private readonly glass = new T.MeshBasicMaterial({ map: this.fireworks });

  constructor(private readonly stage: Stage, private readonly party: Party) {
    this.sky.width = 640; this.sky.height = 400;
    this.fireworks.colorSpace = T.SRGBColorSpace;
    this.room.sky.material = this.glass;
    this.room.sunDisc.visible = this.room.shadow.visible = false;
    this.room.sun.color.setHex(0xffbc87);
    const bed = party.bed.group;
    bed.visible = true; bed.position.set(-1.85, .5, 0); bed.rotation.set(0, 0, 0);
    this.scene.add(bed);
    for (const { actor, cls } of party.members) {
      this.scene.add(actor.object);
      actor.object.visible = true;
      actor.play('idle');
      actor.setBed?.(cls === 'sword');
      actor.setCheering?.(cls !== 'sword');
      actor.update(.5);
    }
  }

  update(t: number, dt: number, cam: T.PerspectiveCamera): void {
    const pull = ease(t, 1.2, 2.7);
    this.room.drift(t);
    this.bursts(t);
    this.party.bed.update(2 + t);
    if (t > 2.42) this.party.bed.coverHead(ease(t, 2.42, 2.95));
    let i = 0;
    for (const { actor, cls } of this.party.members) {
      if (cls === 'sword') {
        actor.object.position.set(-1.85, .5, 0);
        actor.object.rotation.y = 0;
      } else {
        const hop = Math.max(0, Math.sin(9 * t - i * 1.9));
        actor.object.position.set(-.22 + i * 1.18, .37 * hop, -.45 + .21 * i);
        actor.object.rotation.y = -.28 - .19 * i;
        i++;
      }
      actor.update(dt);
    }
    cam.fov = Math.min(87, (44 - 9 * pull) * Math.max(1, 1.32 / cam.aspect));
    cam.updateProjectionMatrix();
    cam.position.set(1.64 - 2.3 * pull, 2.21 + 1.24 * pull, 5.13 - 2.44 * pull);
    cam.lookAt(-.12 - 1.67 * pull, 1.19 - .22 * pull, -.27);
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
    this.fireworks.dispose(); this.glass.dispose(); this.room.dispose();
  }
}

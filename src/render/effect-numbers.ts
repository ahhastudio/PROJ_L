// 숫자 팝업: 피해·골드를 캔버스 글자 스프라이트(HTML 아님)로 띄운다. 화면에서 늘 같은 크기, 카메라 바로 앞이면 지운다.
// 자리는 sim 세계 좌표(simToWorld). 넘치면 가장 오래된 것을 다시 쓴다.
import * as THREE from 'three';
import { simToWorld, type Stage } from './scene';

const MAX_NUMBERS = 40;

interface NumberPop { sprite: THREE.Sprite; tex: THREE.CanvasTexture; ctx: CanvasRenderingContext2D; life: number; w: number; close: boolean; }

export class NumberPops {
  private readonly stage: Stage;
  private readonly numbers: NumberPop[] = [];
  private nextNumber = 0;
  private readonly sv = new THREE.Vector3();

  constructor(stage: Stage) {
    this.stage = stage;
  }

  /** 세계 자리 (wx, wy)의 높이 y에 글자 하나. coin이면 앞에 금화 그림, close면 카메라 가까이에서도 보인다(마당의 동료). */
  pop(text: string, wx: number, wy: number, y: number, fill: string, stroke: string, coin = false, close = false): void {
    let n: NumberPop;
    if (this.numbers.length < MAX_NUMBERS) {
      const canvas = document.createElement('canvas');
      canvas.width = 256; canvas.height = 64;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false, sizeAttenuation: false,
      }));
      sprite.renderOrder = 900;
      this.stage.origin.add(sprite);
      n = { sprite, tex, ctx: canvas.getContext('2d')!, life: 0, w: 1, close: false };
      this.numbers.push(n);
    } else {
      n = this.numbers[this.nextNumber];
      this.nextNumber = (this.nextNumber + 1) % MAX_NUMBERS;
    }
    const ctx = n.ctx;
    ctx.clearRect(0, 0, 256, 64);
    ctx.font = 'bold 46px sans-serif';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(text).width;
    const left = coin ? 44 : 6;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 9;
    ctx.strokeStyle = stroke;
    ctx.fillStyle = fill;
    if (coin) {
      ctx.beginPath(); ctx.arc(24, 32, 17, 0, Math.PI * 2);
      ctx.fillStyle = '#ffc020'; ctx.fill(); ctx.lineWidth = 5; ctx.stroke();
      ctx.fillStyle = '#fff2a0'; ctx.fillRect(21, 22, 6, 20);
      ctx.lineWidth = 9; ctx.fillStyle = fill;
    }
    ctx.strokeText(text, left, 34);
    ctx.fillText(text, left, 34);
    n.tex.needsUpdate = true;
    n.w = Math.min(256, left + tw + 8) / 256;
    n.sprite.material.map!.repeat.set(n.w, 1);
    simToWorld(wx + (Math.random() - 0.5) * 0.8, wy + (Math.random() - 0.5) * 0.8, n.sprite.position, y + Math.random() * 0.4);   // 겹치지 않게 조금 흩뜨린다
    n.sprite.visible = true;
    n.life = 1;
    n.close = close;
  }

  update(dt: number): void {
    for (const n of this.numbers) {
      if (n.life <= 0) continue;
      n.life -= dt;
      if (n.life <= 0) { n.sprite.visible = false; continue; }
      const k = 1 - n.life;
      n.sprite.position.y += dt * 1.6;
      const pop = k < 0.12 ? 0.6 + (k / 0.12) * 0.6 : 1.2 - Math.min(0.2, (k - 0.12));
      // 화면에서 늘 같은 크기(거리와 상관없이 읽힌다). 카메라 바로 앞이면 지운다.
      const h = 0.045 * pop;
      n.sprite.scale.set(h * 4 * n.w, h, 1);
      n.sprite.getWorldPosition(this.sv);
      const near = smoothstep(n.close ? 1 : 4, n.close ? 2.5 : 9, this.sv.distanceTo(this.stage.camera.position));
      n.sprite.material.opacity = (k > 0.7 ? (1 - k) / 0.3 : 1) * near;
    }
  }
}

function smoothstep(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

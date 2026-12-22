// 합동기 연출의 화면 전체 분위기: 배우와 폭발만 남기고 배경을 어둠에 담그는 조명(깊이로 가른다)과,
// 휘두르고 명중하는 순간의 임팩트 프레임. 잉크 후처리(ink.ts) 안에서 그린다.
import * as THREE from 'three';

/**
 * 임팩트 프레임. 판을 멈춰 두면 붙여 넣은 그림처럼 보이므로 모두 이어서 움직이고, 앞뒤의 색 화면과는 충격파로 이어진다.
 * SWING: 무기에서 퍼진 흑백을 반전 띠가 훑고 색이 돌아온다. BLAST: 폭심에서 뻗는 흑백이 반전 충격파를 지나 색으로 돌아온다. FUSE: 색이 빠지며 빛이 모였다가 충격파와 함께 돌아온다.
 */
export const SWING = 1, BLAST = 2, FUSE = 3;
/** FUSE가 터지는 때(진행). */
export const FUSE_POP = .46;

export class StageMood {
  /** 배경을 어둡게 하는 양, 어두워지기 시작하는 거리와 다 어두워지는 거리(m), 그보다 가까운 곳에 주는 몫 */
  readonly gloom = new THREE.Vector4(0, 1, 2, 0);
  /** 어둠에 섞이는 기술 색과 배경을 거슬러 오르는 기운의 양 */
  readonly dye = new THREE.Vector4(1, 1, 1, 0);
  /** 임팩트 프레임: 종류(SWING·BLAST·FUSE, 0은 없음), 화면 속 중심 uv, 붓결 씨앗 */
  readonly print = new THREE.Vector4(0, .5, .5, 0);
  /** 그 진행 0..1, 흐른 초, 카메라에서 빛의 중심까지의 깊이(m) */
  readonly run = new THREE.Vector3();
  readonly clock = { value: 0 };
  private readonly at = new THREE.Vector3();
  private readonly v = new THREE.Vector3();

  /** 빛의 중심(세계 자리). 화면 자리는 그릴 때 카메라로 구한다. */
  aim(at: THREE.Vector3): void { this.at.copy(at); }

  tint(hex: number): void {
    this.dye.x = (hex >> 16 & 255) / 255; this.dye.y = (hex >> 8 & 255) / 255; this.dye.z = (hex & 255) / 255;
  }

  /** 화면이 거의 흑백으로 덮여 있는가. */
  get inked(): boolean { return this.print.x === BLAST || (this.print.x === SWING && this.run.x > .16 && this.run.x < .8); }

  /** k: 진행 0..1(벗어나면 없음), t: 흐른 초. */
  play(kind: typeof SWING | typeof BLAST | typeof FUSE, k: number, t: number): void {
    this.print.x = k >= 0 && k < 1 ? kind : 0;
    this.run.x = k; this.run.y = t;
  }

  clear(): void { this.gloom.x = this.dye.w = this.print.x = 0; }

  prepare(camera: THREE.PerspectiveCamera): void {
    if (!this.gloom.x && !this.print.x) return;
    const v = this.v.copy(this.at).applyMatrix4(camera.matrixWorldInverse);
    if (v.z > -.1) return;
    this.run.z = -v.z;
    v.applyMatrix4(camera.projectionMatrix);
    this.print.y = .5 + v.x * .5;
    this.print.z = .5 + v.y * .5;
  }
}

/** hash·noise(vec2)가 앞에 있어야 한다. 색은 sRGB. */
export const MOOD_POST = /* glsl */ `
uniform vec4 uGloom, uMoodDye, uPrint;
uniform vec3 uPrintRun;
uniform float uMoodTime;
void stageMood(inout vec3 c, inout float edge, vec2 uv, float z) {
  vec2 q = (uv-uPrint.yz)*vec2(uRes.x/uRes.y,1.);
  float r = length(q);
  if (uGloom.x > .001) {
    float back = smoothstep(uGloom.y,uGloom.z,z);
    float y = dot(c,vec3(.27,.64,.09));
    vec3 night = mix(vec3(y),c,.42)*vec3(.17,.15,.34)+vec3(.022,.01,.062);
    night += uMoodDye.rgb*back*(.36*exp(-r*2.6)+.06);
    if (uMoodDye.w > .001) {
      // 배경을 거슬러 오르는 기운: 굵기가 다른 붓줄기가 끊기며 솟는다
      for (int i = 0; i < 2; i++) {
        float f = i == 0 ? 34. : 83., x = uv.x*f + float(i)*.37, id = floor(x), n = hash(vec2(id,float(i)+3.));
        float ph = fract(uv.y*(.5+.3*n) - uMoodTime*(1.3+2.1*n) + n*7.);
        float tip = smoothstep(0.,.03,ph)*(1.-smoothstep(.12,.55,ph));
        float bar = step(abs(fract(x)-.5),(.1+.3*n)*tip)*step(.45,n);
        night += mix(uMoodDye.rgb,vec3(1.),.35*float(i))*bar*back*uMoodDye.w*(.3+.35*exp(-r*1.6));
      }
    }
    // 가까운 곳의 흰 심과 불빛은 죽이지 않는다
    float flare = smoothstep(.8,.97,max(c.r,max(c.g,c.b)))*(1.-back);
    c = mix(c,night,uGloom.x*mix(uGloom.w,1.,back)*(1.-flare));
    edge *= 1.-.6*uGloom.x*back;
  }
  if (uPrint.x > .5) {
    float k = uPrintRun.x, T = uPrintRun.y, y = dot(c,vec3(.27,.64,.09));
    vec2 dir = q/max(r,.0001);
    // 방향마다 다른 붓결이 흐르며 모양을 바꾼다(판을 멈춰 두지 않는다)
    float n = noise(dir*3.6+uPrint.w+T*vec2(2.6,-1.9))*.5+noise(dir*13.+uPrint.w*1.7+T*vec2(-7.,5.))*.5;
    if (uPrint.x < 1.5) {
      // 흑백이 무기에서 퍼져 나가고, 반전 띠가 훑고, 색이 가운데부터 돌아온다
      float rag = .86+.28*n, ink = 2.4*pow(clamp(k/.34,0.,1.),1.4), sweep = clamp((k-.26)/.5,0.,1.), flip = .34+2.3*pow(sweep,1.4), back = 2.5*pow(clamp((k-.56)/.44,0.,1.),1.6);
      // 무기의 터짐(빛의 중심)보다 앞에 선 사람만 또렷이 남긴다(어두운 머리는 흰 테). 뒤는 먹 바탕에 흰 빛줄기가 바깥으로 달린다
      float dash = noise(vec2(n*38.,r*5.-T*24.)), body = 1.-step(uPrintRun.z-.05,z);
      float streak = smoothstep(0.,.014,n-.47+.5*min(0.,r-.3))*smoothstep(.36,.38,dash+.2*smoothstep(.6,.2,r));
      float paper = mix(streak,abs(smoothstep(.34,.38,y)-smoothstep(.3,.6,edge)),body);
      float wide = .34*smoothstep(0.,.35,sweep);
      if (abs(r-flip*rag) < wide && body < .5) paper = 1.-paper;
      float on = step(r,ink*rag)*step(back*rag,r)*step(.0001,ink);
      float front = min(abs(r-ink*rag),back > .001 ? abs(r-back*rag) : 9.), lip = (.012+.05*n*n)*(.4+r);
      on = max(on,1.-smoothstep(lip-.005,lip+.005,front));
      paper = max(paper,1.-smoothstep(lip-.005,lip+.005,front));
      c = mix(c,mix(vec3(.028,.012,.07),vec3(1.,.985,.93),clamp(paper,0.,1.)),on);
      edge *= 1.-on;
    } else if (uPrint.x < 2.5) {
      // 번쩍임이 폭심으로 빨려 들었다가 다시 부푼다
      float core = mix(2.1,.07,1.-pow(1.-clamp(k/.13,0.,1.),3.))+.34*smoothstep(.12,.5,k);
      core *= .86+.3*n+.05*sin(T*70.);
      float reach = 2.4*pow(clamp((k-.08)/.34,0.,1.),1.6), dash = noise(vec2(n*34.,r*5.-T*21.));
      float ray = smoothstep(.5,.54,n+.05*dash-.05)*step(r,reach*(.35+n))*smoothstep(.27,.29,dash+.25*smoothstep(.2,.7,k));
      float paper = max(max(1.-smoothstep(core*.94,core,r),ray),smoothstep(.0,.04,y+.4*exp(-r*r*10.)-mix(1.1,.36,smoothstep(.12,.24,k))));
      paper *= 1.-edge;
      // 반전이 충격파로 퍼지고, 그 뒤를 진짜 폭발의 색이 따라간다
      float flip = 2.3*pow(clamp((k-.34)/.34,0.,1.),1.5), back = 2.4*pow(clamp((k-.56)/.44,0.,1.),1.7), rag = .82+.36*n;
      if (r < flip*rag) paper = 1.-paper;
      float lip = .02+.045*flip*n;
      paper = max(paper,1.-smoothstep(lip-.006,lip+.006,abs(r-flip*rag)));
      vec3 plate = mix(vec3(.028,.012,.07),vec3(1.,.985,.93),clamp(paper,0.,1.));
      float inside = 1.-smoothstep(back*rag-.012,back*rag,r), rim = inside*smoothstep(-.006,.006,r-back*rag+.03+.1*back*n*n);
      c = mix(plate,mix(c,mix(uMoodDye.rgb,vec3(1.),.75),rim),inside*step(.001,back));
      edge *= inside;
    } else {
      float q1 = clamp((k-${FUSE_POP})/${(1 - FUSE_POP).toFixed(2)},0.,1.), wave = 2.3*(1.-pow(1.-q1,2.2)), rag = .93+.14*n;
      float drain = smoothstep(0.,.3,k)*smoothstep(wave*rag-.006,wave*rag+.006,r);
      // 빛나는 것만 남기고 둘레의 색이 빠진다
      float live = smoothstep(.62,.92,max(c.r,max(c.g,c.b)));
      vec3 dry = mix(vec3(y),c,.2)*vec3(.3,.28,.5)*(1.-.35*smoothstep(.2,.9,r));
      c = mix(c,dry,drain*(1.-.8*live));
      edge *= 1.-.5*drain;
      // 모여드는 빛줄기와 점점 밝아지는 심
      float dash = noise(vec2(n*41.,r*4.+T*26.)), pull = smoothstep(.57,.62,n)*smoothstep(.5,.62,dash)*smoothstep(.12,.3,r)*step(k,${FUSE_POP});
      c = mix(c,vec3(1.,.95,.82),pull*drain*.85);
      float heart = exp(-r*r*mix(420.,26.,smoothstep(.05,${FUSE_POP},k)))*(1.-q1)*smoothstep(0.,.2,k);
      c = mix(c,vec3(1.,.97,.86),clamp(heart*1.5,0.,1.));
      // 터지며 퍼지는 충격파의 테
      float lip = (.035+.06*n)*(1.-q1);
      float band = step(.001,q1)*(1.-smoothstep(lip-.006,lip+.006,abs(r-wave*rag)));
      c = mix(c,vec3(1.,.97,.88),band);
    }
  }
}
`;

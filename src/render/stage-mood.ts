// 합동기 연출의 화면 전체 분위기: 배우와 폭발만 남기고 배경을 어둠에 담그는 조명(깊이로 가른다)과,
// 명중 순간 화면을 판화 한 장처럼 찍는 임팩트 프레임. 잉크 후처리(ink.ts) 안에서 그린다.
import * as THREE from 'three';

/** 이어서 움직이는 컷: 폭심에서 뻗는 흑백이 반전 충격파를 지나 색으로 돌아온다 / 색이 빠지며 빛이 모였다가 충격파와 함께 돌아온다. */
export const BLAST = 6, FUSE = 7;
/** FUSE가 터지는 때(진행). */
export const FUSE_POP = .46;

export class StageMood {
  /** 배경을 어둡게 하는 양, 어두워지기 시작하는 거리와 다 어두워지는 거리(m), 그보다 가까운 곳에 주는 몫 */
  readonly gloom = new THREE.Vector4(0, 1, 2, 0);
  /** 어둠에 섞이는 기술 색과 배경을 거슬러 오르는 기운의 양 */
  readonly dye = new THREE.Vector4(1, 1, 1, 0);
  /** 임팩트 프레임: 종류(union-cinema printFrame), 화면 속 중심 uv, 붓결 씨앗 */
  readonly print = new THREE.Vector4(0, .5, .5, 0);
  /** 움직이는 컷(6·7)의 진행 0..1과 흐른 초 */
  readonly run = new THREE.Vector2();
  readonly clock = { value: 0 };
  private readonly at = new THREE.Vector3();
  private readonly v = new THREE.Vector3();

  /** 빛의 중심(세계 자리). 화면 자리는 그릴 때 카메라로 구한다. */
  aim(at: THREE.Vector3): void { this.at.copy(at); }

  tint(hex: number): void {
    this.dye.x = (hex >> 16 & 255) / 255; this.dye.y = (hex >> 8 & 255) / 255; this.dye.z = (hex & 255) / 255;
  }

  /** 순수한 흑백 장이 찍히는 중인가(색 바탕을 쓰는 3은 뺀다). */
  get inked(): boolean { return this.print.x > 0 && this.print.x !== 3 && this.print.x !== FUSE; }

  /** 멈춘 판이 아니라 이어서 움직이는 컷. k: 진행 0..1(벗어나면 없음), t: 흐른 초. */
  play(kind: typeof BLAST | typeof FUSE, k: number, t: number): void {
    this.print.x = k >= 0 && k < 1 ? kind : 0;
    this.run.set(k, t);
  }

  clear(): void { this.gloom.x = this.dye.w = this.print.x = 0; }

  prepare(camera: THREE.PerspectiveCamera): void {
    if (!this.gloom.x && !this.print.x) return;
    const v = this.v.copy(this.at).applyMatrix4(camera.matrixWorldInverse);
    if (v.z > -.1) return;
    v.applyMatrix4(camera.projectionMatrix);
    this.print.y = .5 + v.x * .5;
    this.print.z = .5 + v.y * .5;
  }
}

/** hash·noise(vec2)가 앞에 있어야 한다. 색은 sRGB. */
export const MOOD_POST = /* glsl */ `
uniform vec4 uGloom, uMoodDye, uPrint;
uniform vec2 uPrintRun;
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
  if (uPrint.x > 5.5) {
    float k = uPrintRun.x, T = uPrintRun.y, y = dot(c,vec3(.27,.64,.09));
    vec2 dir = q/max(r,.0001);
    // 방향마다 다른 붓결이 흐르며 모양을 바꾼다(판을 멈춰 두지 않는다)
    float n = noise(dir*3.6+uPrint.w+T*vec2(2.6,-1.9))*.5+noise(dir*13.+uPrint.w*1.7+T*vec2(-7.,5.))*.5;
    if (uPrint.x < 6.5) {
      // 번쩍임이 폭심으로 빨려 들었다가 다시 부푼다
      float core = mix(2.1,.07,1.-pow(1.-clamp(k/.13,0.,1.),3.))+.34*smoothstep(.12,.5,k);
      core *= .86+.3*n+.05*sin(T*70.);
      float reach = 2.4*pow(clamp((k-.08)/.34,0.,1.),1.6), dash = noise(vec2(n*34.,r*5.-T*21.));
      float ray = smoothstep(.5,.54,n+.05*dash-.05)*step(r,reach*(.35+n))*smoothstep(.2,.36,dash+.25*smoothstep(.2,.7,k));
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
  } else if (uPrint.x > .5) {
    float a = atan(q.y,q.x+.00001);
    float n = noise(vec2(a*7.+20.,uPrint.w))*.55+noise(vec2(a*29.+90.,uPrint.w+5.))*.45;
    float y = dot(c,vec3(.27,.64,.09));
    // 폭심(1~3)은 가운데를 하얗게 태우고, 발사(4·5)는 휘두르는 사람이 보이게 가운데를 비우고 붓결을 가장자리로 민다
    float swing = step(3.5,uPrint.x), hole = swing*.3;
    // 밝은 곳은 종이, 어두운 곳과 가운데에서 뻗는 붓결은 먹
    float paper = smoothstep(.4-.06*swing,.44-.06*swing,y+(n-.5)*.24*(1.-swing)+.75*exp(-r*r*14.)*(1.-swing));
    float brush = smoothstep(.53,.57,n+.12*smoothstep(.2,.9,r))*smoothstep(.13+hole+.1*n,.2+hole+.1*n,r);
    paper = max(paper*(1.-brush),(1.-swing)*(1.-smoothstep(.0,.012,r-(.07+.13*n*n))));
    paper *= 1.-edge*step(.1*(1.-swing),r);
    if ((uPrint.x > 1.5 && uPrint.x < 2.5) || uPrint.x > 4.5) paper = 1.-paper;
    vec3 sheet = uPrint.x > 2.5 && uPrint.x < 3.5 ? mix(uMoodDye.rgb,vec3(1.,.97,.88),.22+.7*(1.-smoothstep(.1,.5,r))) : vec3(1.,.985,.93);
    c = mix(vec3(.028,.012,.07),sheet,paper);
    edge = 0.;
  }
}
`;

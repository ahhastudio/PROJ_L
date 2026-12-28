// 사방신의 어린 모습. 성체와 같은 -Z 정면, COLOR_0 팔레트(tools/bake-beasts.py)를 쓴다.
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ClassId } from '../sim/types';
import { guardianPivot } from '../guardian-size';

const BODY = 0, TRIM = 1, INK = 2, GOLD = 3, EYE = 4, IVORY = 5, RUBY = 7, SHADE = 8, LIGHT = 9;
const cache = new Map<string, T.BufferGeometry>();
type Point = [number, number, number];

/** 한 단계에 몸 하나와 윤곽 하나. 전투·개방·전시가 형상만 공유하고 자세는 따로 가진다. */
export function guardianForm(cls: ClassId, level: number, adult: T.BufferGeometry): T.BufferGeometry {
  if (level >= 4) return adult;
  const key = cls + level, cached = cache.get(key);
  if (cached) return cached;
  const parts: T.BufferGeometry[] = [];
  function add(g: T.BufferGeometry, pigment: number) {
    g.deleteAttribute('uv');
    const color = new T.BufferAttribute(new Float32Array(3 * g.getAttribute('position').count), 3);
    for (let i = 0; i < color.count; i++) color.setX(i, pigment / 50);
    g.setAttribute('color', color);
    parts.push(g);
  }
  function oval(p: number, x: number, y: number, z: number, w: number, h: number, d: number, roll = 0, yaw = 0) {
    add(new T.SphereGeometry(1, 20, 14).scale(w,h,d).rotateZ(roll).rotateY(yaw).translate(x,y,z), p);
  }
  function plume(p: number, points: Point[], width: number, tip = .015) {
    const path = new T.CatmullRomCurve3(points.map(v => new T.Vector3(...v)));
    const tube = new T.TubeGeometry(path, 14, 1, 10);
    const pos = tube.getAttribute('position'), v = new T.Vector3(), center = new T.Vector3();
    for (let i = 0; i < pos.count; i++) {
      const t = Math.floor(i / 11) / 14;
      path.getPointAt(t, center);
      v.fromBufferAttribute(pos, i).sub(center).multiplyScalar(T.MathUtils.lerp(width, tip, t*t)).add(center);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    tube.computeVertexNormals();
    add(tube, p);
  }
  const tiger = cls === 'sword', dragon = cls === 'archer', bird = cls === 'mage', turtle = cls === 'priest';
  const trim = tiger ? INK : TRIM;
  const sides = [-1, 1];
  if (level === 1) {
    // 갈라진 위아래 알껍질. 틈은 뒤까지 이어지고 안쪽에서 눈을 뜬다.
    oval(INK, 0, 0, 0, 1.46, 1.93, 1.46);
    for (const side of sides) {
      const shell = new T.SphereGeometry(1, 48, 14, 0, Math.PI*2, side > 0 ? 0 : Math.PI/2, Math.PI/2);
      const pos = shell.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const q = pos.getY(i), radius = 1.54 - .17*q - .13*(1-Math.abs(q))**12;
        const notch = Math.abs((i % 49) % 6 - 3) * .16 - .24;
        const y = 1.93*q + (side*.39+notch) * (1-Math.abs(q));
        pos.setXYZ(i, pos.getX(i)*radius, y, pos.getZ(i)*radius);
      }
      shell.computeVertexNormals();
      add(shell, side > 0 ? BODY : IVORY);
    }
    if (bird) plume(RUBY, [[0,1.71,.04],[.15,2.13,0],[-.07,2.51,.17],[.06,2.91,.31]], .38);
    for (const s of sides) {
      oval(EYE, s*.49, .02, -1.362, .13, .215, .095, 0, -s*.39);
      if (bird) {
        plume(GOLD, [[s*.27,1.57,0],[s*.57,1.93,.04],[s*.55,2.32,.12]], .275);
        plume(RUBY, [[s*.68,1.41,.08],[s*.82,1.7,.13],[s*.97,2.05,.27]], .19);
      }
      if (tiger) {
        oval(INK, s*1.01, 1.55, -.11, .35, .43, .33, -s*.43);
        plume(LIGHT, [[s*1.05,.75,.05],[s*1.57,1.04,.3],[s*1.8,1.49,.73]], .22);
      }
      if (dragon) plume(GOLD, [[s*.82,1.25,0],[s*1.12,1.76,.14],[s*1.01,2.32,.38]], .27);
      if (turtle) {
        add(new T.SphereGeometry(.39, 6, 4).scale(1,.78,1).translate(s*.85,1.51,-.42), TRIM);
      }
    }
  } else if (level === 2) {
    // 불씨 하나가 바람에 휘고 양옆에서 작은 불꽃이 갈라진다.
    const flame = new T.SphereGeometry(1, 28, 28);
    const pos = flame.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i), t = Math.max(0,y);
      const r = 1.36 * (1 - t*t*.9);
      pos.setXYZ(i, r*pos.getX(i) + .32*t*Math.sin(8*t), 1.25*y+1.59*t**3, r*.9*pos.getZ(i)+.4*t*t);
    }
    flame.computeVertexNormals();
    add(flame, BODY);
    for (const s of sides) {
      plume(tiger ? EYE : trim, [[s*.78,.05,0],[s*1.26,.56,-.05],[s*1.44,1.22,.2]], .38);
      oval(LIGHT, s*1.49, 1.75+s*.28, -.15, .11, .22, .11, -.32*s);
      oval(INK, s*.45, -.07, -1.13, .15, .32, .1, 0, -s*.36);
      oval(IVORY, s*.45-.03, .063, -1.22, .063, .087, .043);
    }
    oval(GOLD, 0, .57, -1.086, .11, .18, .07);
  } else {
    // 새끼는 큰 머리와 작은 몸통. 종마다 다른 등·꼬리·날개를 측면에서도 볼 수 있게 한다.
    if (dragon) {
      plume(BODY, [[0,.1,-.58],[0,-.62,.25],[.24,-.51,1.15],[.18,.19,2.15],[-.33,.17,2.93]], .72, .12);
      plume(TRIM, [[-.23,.2,2.59],[-.36,.27,2.94],[-.38,.95,3.55]], .28);
    } else if (turtle) {
      oval(TRIM, 0,-.13,.45,1.47,1.17,1.46);
      oval(SHADE, 0,.09,.45,1.43,1.17,1.42);
      add(new T.TorusGeometry(1.395,.12,8,32).rotateX(Math.PI/2).translate(0,-.27,.45), GOLD);
      for (let j=0; j<6; j++) {
        const a = j*Math.PI/3;
        oval(TRIM, Math.sin(a)*.99,.73,.45+Math.cos(a)*.99,.41,.27,.25,0,a);
      }
    } else {
      oval(BODY, 0,-.27,.47,.93,.95,1.28);
      oval(IVORY, 0,-.52,-.27,.72,.66,.64);
      if (tiger) {
        plume(TRIM, [[0,-.29,1.4],[0,.04,2.32],[.4,.94,2.36],[.56,1.14,2]], .174,.15);
        oval(BODY, .56,1.16,2,.21,.22,.24);
      }
    }
    const y = turtle ? .03 : .4, z = turtle ? -1.36 : -.92;
    oval(BODY, 0,y,z,1.23,1.04,1.025);
    for (const s of sides) {
      // 홍채 안쪽에 검은 동공과 흰 점을 남긴다.
      const x = .55*s;
      oval(INK, x,y,z-.91,.228,.315,.127,0,-s*.44);
      oval(EYE, x+s*.04,y-.053,z-.978,.167,.225,.088,0,-s*.44);
      oval(INK, x+s*.043,y+.013,z-1.019,.13,.187,.073,0,-s*.44);
      oval(IVORY, x+.043*s-.05,y+.106,z-1.092,.064,.073,.04);
      if (tiger) {
        oval(INK, s*.85,1.21,-.66,.42,.42,.29);
        oval(RUBY, s*.88,1.24,-.87,.235,.22,.105);
        oval(IVORY, s*.2,.11,-1.89,.29,.22,.17);
        oval(INK, s*.33,1.13,-1.563,.1,.26,.074,-s*.34);
        for (const h of [.08,.37]) oval(TRIM, s*1.03,h,-1.44,.28,.074,.09,-.29*s,-.91*s);
      }
      if (dragon) {
        plume(GOLD, [[s*.72,.93,-.82],[s*.87,1.62,-.58],[s*.79,1.91,-.19]], .2);
        plume(TRIM, [[s*.92,.51,-.83],[s*1.38,.69,-.41],[s*1.61,.98,-.17]], .26);
        plume(IVORY, [[s*.36,.06,-2],[s*1,.09,-2],[s*1.49,.42,-1.77]], .048);
      }
      if (turtle) oval(TRIM,s*.54,.45,-2.083,.38,.112,.128,-s*.19,-s*.27);
      if (bird) {
        plume(GOLD, [[s*.2,1.12,-.85],[s*.38,1.66,-.55],[s*.31,1.85,-.04]], .195);
        for (let j=0; j<3; j++) {
          const tip = 2.59-j*.24;
          plume(j===1 ? BODY : GOLD, [[s*.65,-.29,.15],[s*1.53,.05-j*.21,.2+j*.35],[s*tip,1.12-j*.48,.29+j*.64]], .32);
          plume(j===1 ? GOLD : BODY, [[0,-.32,.96],[s*.32,-.12,1.81],[s*(.12+j*.26),.4,3.2-j*.31]], .25);
        }
      } else {
        const foot = turtle ? 1.12 : .62;
        oval(BODY, s*foot,-.81,-.37,.41,.46,.52);
        oval(turtle ? TRIM : IVORY, s*foot,-.99,-.54,.36,.27,.43);
        oval(BODY, s*foot,-.84,1.25,.38,.4,.45);
      }
    }
    if (tiger) {
      oval(INK,0,.29,-2.05,.147,.091,.074);
      oval(TRIM,0,1.13,-1.6,.112,.29,.074);
    } else if (bird) plume(GOLD, [[0,.23,-1.8],[0,.14,-2.13],[0,-.04,-2.18]], .235);
    else {
      oval(TRIM,0,y-.27,z-.955,.43,.255,.284);
      for (const s of sides) oval(INK,s*.14,y-.21,z-1.223,.042,.05,.03);
    }
  }
  const form = mergeGeometries(parts)!.translate(0,guardianPivot(cls),0);
  cache.set(key, form);
  return form;
}

import * as THREE from 'three';
import type { HouseSkin } from '../options';
import { box, cone, cyl, merge, part, prism } from './models';

// 한 칸을 가로 2m, 높이 약 1.45m로 빚고, 마당 원의 현 길이에 맞춰 반복한다.
// 골목 쪽과 집 쪽에서 모두 보이는 무늬는 양면에 붙인다.
export function regionalRail(skin: Exclude<HouseSkin, 'original'>): THREE.BufferGeometry {
  const pieces: THREE.BufferGeometry[] = [];
  const block = (x: number, y: number, w: number, h: number, d: number, color: number, z = 0, rz = 0) =>
    pieces.push(part(box(w, h, d), color, { x, y, z, rz }));
  const diamond = (x: number, y: number, size: number, depth: number, color: number) =>
    block(x, y, size, size, depth, color, 0, Math.PI / 4);
  const cream = 0xffedc2, clay = 0xc45436, oak = 0x914c2a, bark = 0x552d2a;
  const navy = 0x283551, gold = 0xffbf45;

  switch (skin) {
    case 'us': {
      // 흰색 뾰족 말뚝, 푸른 받침과 황동 못
      for (const h of [.34, .92]) block(0, h, 2.02, .14, .105, 0x68899e);
      for (let i = -2; i <= 2; i++) {
        const x = i * .4, y = 1.07 + .04 * i * i;
        block(x, y / 2, .28, y, .16, 0xfff6df);
        pieces.push(part(prism(.28, .18, .16), cream, { x, y }));
        diamond(x, .92, .068, .185, 0xc97d3c);
      }
      break;
    }
    case 'de': {
      // 짙은 교차 목재와 붉은 기둥 덮개
      for (const sign of [-1, 1]) {
        block(0, .68, 1.98, .15, .11, sign < 0 ? oak : 0xb96e3d, .062 * sign, .43 * sign);
      }
      for (const y of [.22, 1.14]) block(0, y, 2.02, .14, .24, bark);
      block(-.94, .68, .21, 1.36, .33, 0x703926);
      block(-.94, 1.34, .29, .12, .4, clay);
      diamond(0, .68, .16, .3, gold);
      break;
    }
    case 'jp': {
      // 대나무 마디와 두 줄의 검은 새끼줄
      for (const y of [.28, .91]) block(0, y, 2.02, .11, .105, 0x865731);
      for (let i = 0; i < 8; i++) {
        const x = i * .25 - .875, height = 1.22 + .08 * Math.sin(i * 2.5);
        const bamboo = (y: number, h: number, r: number, color: number) =>
          pieces.push(part(cyl(r, r, h, 7), color, { x, y }));
        bamboo(height / 2, height, .108, [0xd1ae56, 0xb58842, 0xe9c070][i % 3]);
        bamboo(.52 + (i % 3) * .11, .055, .118, 0xffdb7e);
        bamboo(height, .04, .11, 0x79532a);
        if (i % 4 === 0) for (const y of [.28, .91]) bamboo(y, .125, .126, 0x382833);
      }
      break;
    }
    case 'br': {
      // 해변의 목책과 양쪽으로 처지는 열대 잎
      for (const h of [.35, .91]) block(0, h, 2.02, .16, .145, oak);
      for (const x of [-.8, 0, .8]) {
        block(x, .57, .19, 1.14, .19, 0xc17837);
        block(x, .91, .22, .19, .22, 0x237e7a);
      }
      for (const side of [-1, 1]) {
        for (let i = -2; i <= 2; i++) {
          const color = [0x319856, 0x6bbb39, 0x1c7050][Math.abs(i)];
          pieces.push(part(new THREE.OctahedronGeometry(1), color, {
            x: .29 * i, y: .96 - .11 * Math.abs(i), z: side * .16,
            sx: .19, sy: .55, sz: .14, rz: -.57 * i, rx: side * .24,
          }));
        }
        pieces.push(part(cone(.12, .4, 5), 0xff6c26, { x: .2, y: 1.27, z: .24 * side, rz: -.37 }));
      }
      break;
    }
    case 'kr':
    case 'cn': {
      // 한옥은 엇갈린 돌쌓기와 푸른 기와, 중국식은 회벽에 붉은 기둥과 검은 기와
      const stone = skin === 'kr';
      const tile = stone ? 0x34416a : 0x233644;
      block(0, .52, 2.02, 1.04, .29, stone ? 0x584644 : 0xffefd0);
      if (stone) {
        const colors = [0xc6ab88, 0x977972, 0xe1caa2, 0xb49683];
        for (let row = 0; row < 3; row++) {
          const spans = row === 1 ? [.42, .66, .53, .39] : [.67, .53, .8];
          let x = -1;
          for (const [i, w] of spans.entries()) {
            block(x + w / 2, .17 + row * .34, w - .025, .313, .34, colors[(row + i) % 4]);
            x += w;
          }
        }
      } else {
        block(0, .11, 2.02, .22, .34, 0x646376);
        block(-.91, .61, .21, 1.22, .36, 0xb83429);
        diamond(0, .64, .43, .32, 0xb83429);
        diamond(0, .64, .275, .34, cream);
        diamond(0, .64, .16, .36, tile);
      }
      block(0, 1.06, 2.03, .12, .46, stone ? cream : 0x8b2d27);
      pieces.push(part(prism(.61, .2, 2.05), tile, { y: 1.12, ry: Math.PI / 2 }));
      block(0, 1.34, 2.03, .095, .17, tile);
      for (let i = -3; i <= 3; i++) {
        for (const sign of [-1, 1]) {
          pieces.push(part(cyl(.059, .059, .39, 6), stone ? 0x5c688a : 0x406372,
            { x: i * .292, y: 1.23, z: .151 * sign, rx: -sign * .99 }));
        }
      }
      break;
    }
    case 'tr':
    case 'es': {
      // 이즈니크풍 청록 타일 띠와 흰 회벽 위 코발트 타일
      const turquoise = skin === 'tr';
      block(0, .56, 2.02, 1.12, .31, turquoise ? 0xcfa778 : 0xfff1d4);
      block(0, .12, 2.02, .24, .36, turquoise ? 0x8c695a : 0xe6a55f);
      block(0, .83, 2.02, .42, .33, turquoise ? 0x098f92 : 0x27529d);
      for (const x of [-.75, -.25, .25, .75]) {
        diamond(x, .83, .25, .35, cream);
        diamond(x, .83, .13, .37, turquoise ? navy : 0xf69930);
      }
      block(0, 1.16, 2.04, .14, .43, turquoise ? navy : clay);
      block(-.9, .65, .21, 1.3, .4, turquoise ? cream : 0xfdd49a);
      block(-.9, 1.32, .32, .12, .48, turquoise ? 0x31b9b1 : 0xde753d);
      break;
    }
  }
  return merge(pieces);
}

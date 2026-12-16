// 4인 클로즈업 전용. 기존 얼굴의 눈 간격·눈썹 색·볼·반창고를 유지한다.
import * as THREE from 'three';
import type { ClassId } from '../sim/types';
import { FACES } from './face';

const brows = { sword: '#633218', mage: '#efe7e1', archer: '#9e4222', priest: '#29212c' };
const ink = '#2b1823', ivory = '#fffdf3';
export type SquadFace = 'brace' | 'focus' | 'cry';

export function squadFace(sheet: THREE.Texture, cls: ClassId, pose: SquadFace): THREE.CanvasTexture {
  const image = sheet.image as HTMLImageElement;
  const canvas = document.createElement('canvas');
  const w = canvas.width = image.width / FACES.length, h = canvas.height = image.height;
  const c = canvas.getContext('2d')!;
  c.drawImage(image, FACES.indexOf('fierce') * w, 0, w, h, 0, 0, w, h);
  c.scale(w / 512, h / 384);
  c.clearRect(0,0,512,244);
  c.clearRect(169,244,174,140);
  c.translate(256,176);
  c.lineJoin = c.lineCap = 'round';
  const paint = (fill: string, width = 0) => {
    c.fillStyle = fill;
    c.fill();
    if (width) { c.lineWidth = width; c.strokeStyle = ink; c.stroke(); }
  };
  const eye = { sword: 100, mage: 94, archer: 97, priest: 108 }[cls];
  for (const side of [-1,1]) {
    c.save();
    c.scale(side,1);
    c.translate(eye,0);
    if (cls === 'mage') c.scale(.87,.9);
    c.beginPath();
    if (pose === 'brace') {
      c.moveTo(-52,14); c.quadraticCurveTo(-2,7,61,-20);
      c.quadraticCurveTo(35,12,-52,21); paint(ink,5);
    } else {
      c.moveTo(-55,-3); c.quadraticCurveTo(-5,-16,54,-40);
      c.bezierCurveTo(68,53,-34,70,-55,-3);
      paint(ivory,9);
      c.beginPath(); c.ellipse(-8,5,22,28,0,0,Math.PI*2); paint(ink);
      c.beginPath(); c.arc(-1,-7,7,0,Math.PI*2); paint(ivory);
      if (cls === 'archer') {
        c.beginPath(); c.moveTo(30,-31); c.lineTo(79,-58); c.lineTo(53,-21); paint(ink);
      }
    }
    c.translate(0,pose === 'brace' ? 10 : 0);
    c.beginPath(); c.moveTo(-75,-13);
    c.bezierCurveTo(-36,-23,29,-65,77,-76);
    c.quadraticCurveTo(19,-26,-62,-2);
    c.closePath(); paint(brows[cls],6);
    c.restore();
  }
  // 수염에 가리지 않게 마법사의 입을 조금 위에 그린다.
  c.translate(0, cls === 'mage' ? 114 : cls === 'priest' ? 119 : 116);
  if (pose === 'cry') {
    c.beginPath(); c.moveTo(-74,0);
    c.bezierCurveTo(-66,-40,66,-40,74,0);
    c.bezierCurveTo(83,52,47,65,0,65);
    c.bezierCurveTo(-47,65,-83,52,-74,0);
    c.closePath(); paint('#571328',10);
    c.save();
    c.clip();
    c.beginPath(); c.ellipse(0,-31,84,23,0,0,Math.PI*2); paint(ivory);
    c.beginPath(); c.ellipse(0,69,61,37,0,0,Math.PI*2); paint('#fc7375',5);
    c.restore();
  } else {
    c.beginPath(); c.moveTo(-65,5); c.quadraticCurveTo(0,-42,65,5);
    c.lineTo(59,20); c.quadraticCurveTo(0,6,-59,20); c.closePath(); paint(ivory,8);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = sheet.flipY;
  texture.colorSpace = sheet.colorSpace;
  texture.repeat.set(FACES.length,1);
  return texture;
}

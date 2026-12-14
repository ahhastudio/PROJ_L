import * as THREE from 'three';
import type { PropKind } from './models';

// 판정/파편의 기준 형상은 공유한다. 윤곽용 꼭짓점만 복제하고 인스턴스 수도 그대로 둔다.
export function windBent(kind: PropKind, source: THREE.BufferGeometry): THREE.BufferGeometry | undefined {
  const stone = kind === 'rock' || kind === 'rock2';
  const bush = kind === 'bush';
  const pine = kind === 'pine' || kind === 'pine2' || kind === 'snowPine';
  const grass = kind === 'grass';
  if (!stone && !pine && !bush && !grass && !kind.includes('Tree')) return;
  const g = source.clone();
  g.computeBoundingBox();
  const h = g.boundingBox!.max.y || 1;
  const p = g.getAttribute('position');
  const side = kind.endsWith('2') || kind === 'autumnTree' ? -1 : 1;
  for (let i=0; i<p.count; i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i), t=Math.max(0,y/h);
    const wave = Math.sin(3.8*x+1.9*z+2.1*y) * Math.cos(2.6*z-1.7*x);
    if (stone) {
      // 경사면과 잘려나간 모서리
      const cut = Math.max(0, .72*x+.53*z+.9*y-.81*h);
      p.setXYZ(i,x+.11*y-.23*cut, y*(1+.11*wave)-.46*cut, z+.06*x-.13*cut);
    } else if (grass) {
      p.setXYZ(i,x+.26*t*t+.32*x*t, y*(.84+.16*wave), z*(1+.28*t));
    } else {
      const crown = bush ? t : THREE.MathUtils.smoothstep(t,.36,.69);
      const root = bush ? 0 : Math.max(0,1-t*6);
      const bend = bush ? .09 : pine ? .29 : .47;
      const flare = 1 + root*.47 + crown*(.08*wave+.06*Math.sin(4*y+x));
      const lean = side*bend*(t*t*1.9-.6*Math.sin(t*5.1));
      p.setXYZ(i,x*flare+lean, y+crown*(.108*wave-.13*side*x), z*flare+.14*t*Math.sin(6*t));
    }
  }
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

import * as THREE from 'three';

// 얇은 양면 깃천. 바람을 받는 주름과 갈라진 꼬리를 실제 옆 윤곽에 반영한다.
export function pennant(width: number, height: number): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(width,height,width*.033,10,4,1);
  const p = geo.getAttribute('position');
  for (let i=0; i<p.count; i++) {
    const u = p.getX(i)/width+.5, v = p.getY(i)/height;
    const curl = Math.sin(7.1*u+.75*v);
    const notch = Math.max(0,1.-Math.abs(v*2)) * u**4;
    p.setXYZ(i,p.getX(i)-width*.29*notch,
      p.getY(i)+height*u*(.1-.17*curl),p.getZ(i)+width*.16*u*curl);
  }
  return geo;
}

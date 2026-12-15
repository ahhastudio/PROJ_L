import * as T from 'three';
import { toonMaterial, addOutline } from '../src/render/toon';

const V = (x,y,z) => new T.Vector3(x,y,z);
const pos = o => o.getWorldPosition(V());
const W = 1152, H = 768;
const renderer = new T.WebGLRenderer({antialias:true, stencil:true, preserveDrawingBuffer:true});
renderer.setSize(W,H);
const atlas = document.createElement('canvas');
atlas.width = 2*W;
atlas.height = 2*H;
const ctx = atlas.getContext('2d');

// Rotate existing joints in world space, retaining the skinned hand and its grip.
function align(joint, rotation) {
  const q = joint.getWorldQuaternion(new T.Quaternion());
  joint.quaternion.copy(joint.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(rotation).multiply(q));
  joint.updateWorldMatrix(false,true);
}
function aim(b, from, to, dir) {
  const current = pos(b(to)).sub(pos(b(from))).normalize();
  align(b(from), new T.Quaternion().setFromUnitVectors(current,dir.normalize()));
}

function block(scene,x,y,z,w,h,d,color,outline=.015) {
  const mesh = new T.Mesh(new T.BoxGeometry(w,h,d), toonMaterial(color));
  mesh.position.set(x,y,z);
  if(outline) addOutline(mesh,outline);
  scene.add(mesh);
  return mesh;
}

function shadow(scene,x,z,w,d) {
  const disk = new T.Mesh(new T.CircleGeometry(1,40),
    new T.MeshBasicMaterial({color:0x261233,opacity:.39,transparent:true}));
  disk.scale.set(w,d,1);
  disk.rotation.x=-Math.PI/2;
  disk.position.set(x,.012,z);
  scene.add(disk);
}

function path(d,color,w=0,ink='#221429') {
  const shape=new Path2D(d);
  ctx.lineJoin='round';
  if(w) {ctx.lineWidth=w; ctx.strokeStyle=ink; ctx.stroke(shape);}
  ctx.fillStyle=color;
  ctx.fill(shape);
}

function glow(x,y,size,color) {
  const g=ctx.createRadialGradient(x,y,0,x,y,size);
  g.addColorStop(0,color); g.addColorStop(1,color.slice(0,7)+'00');
  ctx.fillStyle=g;
  ctx.fillRect(x-size,y-size,size*2,size*2);
}

export { V, pos, W, H, renderer, atlas, ctx, align, aim, block, shadow, path, glow };

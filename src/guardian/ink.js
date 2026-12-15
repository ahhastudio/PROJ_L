import * as T from 'three';
// Source meshes, bind matrices, skeletons and clips stay untouched.
const inkVertex = `
#include <common>
#include <skinning_pars_vertex>
varying vec3 rest;
varying vec3 paint;
varying vec2 coords;
varying vec3 N;
void main() {
  vec3 objectNormal=normal;
  vec3 transformed=position;
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  N=normalMatrix*objectNormal;
  rest=position;
  coords=uv;
  paint=vec3(1.);
  #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
    paint=color.rgb;
  #endif
  gl_Position=projectionMatrix*modelViewMatrix*vec4(transformed,1.);
}`;
const inkFragment = `
varying vec3 rest;
varying vec3 paint;
varying vec2 coords;
varying vec3 N;
uniform sampler2D tex;
uniform vec3 rim;
uniform vec3 base;
const vec3 ink=vec3(.013,.008,.033);
const vec3 gold=vec3(1.,.517,.031);
// Tapered ink strokes anchored in bind-pose space, so they follow the head.
float stripe(vec2 p,vec2 a,vec2 b,float width){
  vec2 v=b-a;
  float t=clamp(dot(p-a,v)/dot(v,v),0.,1.);
  float d=length(p-a-t*v)-width*(1.-t);
  float aa=max(.0002,fwidth(d)*.55);
  return 1.-smoothstep(-aa,aa,d);
}
float band(float x,float cutoff){
  float w=max(.013,fwidth(x)*.58);
  return smoothstep(cutoff-w,cutoff+w,x);
}
void main(){
  vec3 n=normalize(N)*(gl_FrontFacing?1.:-1.);
  vec3 c=base;
  float gloss=0.;
  float detail=1.;
  float fire=0.;
  float grain=1.;
  #ifdef MAP
    vec3 texel=texture2D(tex,coords).rgb;
  #endif
  #ifdef PART_Fur
    float coat=band(paint.r,.395);
    c=mix(vec3(.014,.022,.057),mix(vec3(.53,.656,.84),vec3(.92,.965,1.),band(paint.r,.675)),coat);
    vec2 face=vec2(abs(rest.x),rest.y);
    float crest=max(stripe(face,vec2(0.,1.065),vec2(.076,1.089),.012),
                    stripe(face,vec2(0.,1.028),vec2(.065,1.051),.009));
    crest=max(crest,stripe(face,vec2(0.,1.095),vec2(0.,.993),.011));
    float brow=max(stripe(face,vec2(.063,.966),vec2(.166,1.028),.016),
                   stripe(face,vec2(.073,.968),vec2(.032,.945),.013));
    float cheek=max(stripe(face,vec2(.175,.932),vec2(.075,.899),.018),
                    stripe(face,vec2(.178,.876),vec2(.108,.861),.014));
    float marks=max(crest,max(brow,cheek))*smoothstep(.822,.902,rest.z);
    c=mix(c,vec3(.009,.016,.052),marks);
    detail=coat*(1.-marks);
    grain=.91+.09*texel.r;
  #elif defined(PART_Whisker)
    c=vec3(.93,.976,1.);
  #elif defined(PART_Nose_Rose) || defined(PART_Pad)
    c=vec3(.034,.022,.069);
    detail=.1;
  #elif defined(PART_Feather) || defined(PART_Feather_Fire) || defined(PART_Plumage)
    c=mix(vec3(.36,.012,.037),vec3(.97,.044,.011),band(paint.r,.51));
    c=mix(c,vec3(1.,.168,.002),band(paint.g,.162));
    c=mix(c,gold,band(paint.g,.332));
    c=mix(c,vec3(1.,.902,.236),band(paint.g,.524));
    grain=.89+.11*texel.r;
    #ifdef PART_Feather_Fire
      fire=.22;
    #endif
  #elif defined(PART_Beak)
    c=mix(ink,gold,band(paint.r,.14)); gloss=.25;
  #elif defined(PART_Leg) || defined(PART_Claw_Bird)
    c=vec3(.224,.05,.026);
  #elif defined(PART_Eyelid)
    c=ink; detail=0.;
  #elif defined(PART_Scales)
    c=mix(vec3(.008,.026,.176),vec3(.009,.16,.67),band(paint.g,.084));
    c=mix(c,vec3(.031,.386,1.),band(paint.g,.174));
    c=mix(c,gold,band(paint.r,.23));
    grain=.74+.26*band(texel.r,.49);
  #elif defined(PART_Plates)
    c=vec3(.483,.922,1.); grain=.77+.23*band(texel.r,.47);
  #elif defined(PART_Mane)
    c=mix(vec3(.029,.521,.986),vec3(.49,.934,1.),band(paint.r,.355));
    c=mix(c,vec3(.94,1.,1.),band(paint.g,.164));
    grain=.86+.14*texel.r;
  #elif defined(PART_Horn_Gold) || defined(PART_Horn_Bone)
    c=gold; gloss=.45;
  #elif defined(PART_Tooth)
    c=vec3(1.,.918,.718);
  #elif defined(PART_Tongue)
    c=vec3(.596,.015,.076);
  #elif defined(PART_Eye_Gold) || defined(PART_Eye_Orange) || defined(PART_Eye_Ice)
    float iris=band(max(texel.r,texel.b),.063);
    #ifdef PART_Eye_Ice
      vec2 eye=vec2(abs(rest.x)-.0893,rest.y-.9617);
      c=mix(ink,vec3(.014,.757,1.),iris);
      c=mix(c,ink,1.-band(length(eye*vec2(1.4,1.)),.012));
      c=mix(c,vec3(.96,1.,1.),1.-band(length(eye-vec2(.008,.003)),.004));
      c=mix(c,ink,band(eye.y-.53*eye.x,.009));
    #else
      c=mix(ink,vec3(1.,.572,.026),iris);
    #endif
    c=mix(c,vec3(1.),band(min(texel.r,texel.b),.68));
    gl_FragColor=vec4(c,1.);return;
  #endif
  float lit=dot(n,normalize(vec3(.28,.82,.48)));
  vec3 light=mix(vec3(.405,.43,.556),vec3(.755,.797,.87),band(lit,-.12));
  light=mix(light,vec3(1.),band(lit,.34));
  c=c*grain*light;
  float edge=1.-abs(n.z);
  c+=gloss*band(lit,.75)*vec3(1.,.93,.48);
  c=mix(c,rim,(.17*pow(edge,2.4)+.42*band(edge,.79))*detail);
  c+=rim*fire;
  gl_FragColor=vec4(c,1.);
}`;
const rims = [0xb6edff, 0xffde73, 0x82f8ff];
const skins = new WeakMap();
export function applyLook(scene, type, styled) {
  scene.traverse((obj) => {
    if (!obj.isMesh) return;
    let pair = skins.get(obj);
    if (!pair) {
      const m = obj.material;
      const mat = new T.ShaderMaterial({
        side: m.side,
        vertexColors: !!obj.geometry.attributes.color,
        defines: { ['PART_' + m.name]: 1, ...(m.map ? { MAP: 1 } : {}) },
        uniforms: {
          tex: { value: m.map },
          base: { value: m.color },
          rim: { value: new T.Color(rims[type]) },
        },
        vertexShader: inkVertex,
        fragmentShader: inkFragment,
      });
      pair = [m, mat];
      skins.set(obj, pair);
    }
    obj.material = pair[Number(styled)];
  });
}

// Measure occlusion after skinning. Suppress internal edges at shallow angles,
// so individual fur triangles do not show up as lines.
export function inkPass(renderer) {
  const rt = new T.WebGLRenderTarget(1, 1, { samples: 4, depthTexture: new T.DepthTexture(1, 1) });
  const scene = new T.Scene(),
    cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const uniforms = {
    img: { value: rt.texture },
    z: { value: rt.depthTexture },
    stepUV: { value: new T.Vector2() },
    zScale: { value: 1 },
  };
  const pass = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms,
    vertexShader: `varying vec2 p;void main(){p=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `uniform sampler2D img,z; uniform float zScale; uniform vec2 stepUV; varying vec2 p;
 void main(){
   vec4 center=texture2D(img,p);
   float level=texture2D(z,p).r;
   float coverage=0., seam=0.;
   for(int k=0;k<8;k++){
     float a=float(k)*.785398;
     vec2 v=vec2(cos(a),sin(a))*stepUV;
     float back=texture2D(z,p+v).r;
     float face=texture2D(z,p-v).r;
     coverage=max(coverage,texture2D(img,p+v).a);
     if(max(face,back)<.999) seam=max(seam,(back+face-2.*level)*zScale);
   }
   float line=smoothstep(.045,.11,seam);
   float alpha=max(center.a,coverage);
   if(alpha<.01) discard;
   vec3 c=mix(vec3(.014,.008,.024),center.rgb/max(center.a,.001),center.a*(1.-.82*line));
   gl_FragColor=vec4(c,alpha);
   #include <colorspace_fragment>
   gl_FragColor.rgb*=alpha;
 }`,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), pass);
  scene.add(quad);
  return (world, camera, w, h, dpr) => {
    const W = Math.round(w * dpr),
      H = Math.round(h * dpr),
      thick = Math.max(1.33, Math.min(w, h) * 0.004) * dpr;
    rt.setSize(W, H);
    uniforms.stepUV.value.set(thick / W, thick / H);
    uniforms.zScale.value = ((camera.far - camera.near) * camera.zoom) / (camera.top - camera.bottom);
    renderer.setRenderTarget(rt);
    renderer.render(world, camera);
    renderer.setRenderTarget(null);
    renderer.render(scene, cam);
  };
}

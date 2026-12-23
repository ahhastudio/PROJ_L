// 발동 장면(stage-mood의 밤, union-fx의 불꽃 기운)을 컷인 배경에 그대로 옮긴다. 색·모양·흐르는 빠르기가 같아야
// 세계 안 카메라와 얼굴 컷인이 한 장면으로 이어진다. 바탕색은 2·3인은 조합마다 다른 빛(unionPalette), 4인은 주인공의 색(ownPalette)에서 온다.
export const CUT_NIGHT = /* glsl */ `
// 밝은 심, 바탕, 짙은 가장자리, 먹
uniform vec3 uBlaze[4];
float emberHash(vec3 p) { p = fract(p*.1031); p += dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float ember(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f*f*(3.-2.*f);
  return mix(mix(mix(emberHash(i),emberHash(i+vec3(1,0,0)),f.x),mix(emberHash(i+vec3(0,1,0)),emberHash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(emberHash(i+vec3(0,0,1)),emberHash(i+vec3(1,0,1)),f.x),mix(emberHash(i+vec3(0,1,1)),emberHash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
/** 컷인이 시작된 뒤 흐른 실제 초 */
float cutSeconds() { return uCutClock/.45; }

// 보랏빛 어둠을 거슬러 오르는 붓줄기
vec3 cutNight(vec2 uv, vec3 dye) {
  vec3 c = mix(vec3(.165,.095,.235),vec3(.075,.04,.155),smoothstep(0.,.8,uv.y));
  float r = length((uv-.5)*uRes/min(uRes.x,uRes.y));
  c += dye*(.2*exp(-r*2.6)+.03);
  for (int i=0;i<2;i++) {
    float f = i==0 ? 34. : 83., x = uv.x*f+float(i)*.37, id = floor(x), n = cutHash(vec2(id,float(i)+3.));
    float ph = fract(uv.y*(.5+.3*n)-cutSeconds()*(1.3+2.1*n)+n*7.);
    float tip = smoothstep(0.,.03,ph)*(1.-smoothstep(.12,.55,ph));
    c += mix(dye,vec3(1.),.35*float(i))*step(abs(fract(x)-.5),(.1+.3*n)*tip)*step(.45,n)*(.22+.3*exp(-r*1.6));
  }
  return c;
}

// 몸을 뒤에서 감싸 솟는 불꽃 기둥(union-fx makeAura의 안쪽 면을 화면에 편 것).
// foot 발치, R 반폭, H 높이(짧은 변 = 1), rise 0..1.4
vec3 blaze(vec3 base, vec2 p, vec2 foot, float R, float H, float rise, float seed, vec3 hot, vec3 warm, vec3 deep, vec3 dark) {
  float y = (p.y-foot.y)/H;
  if (rise <= 0. || y > 1.2 || y < -.2) return base;
  float t = cutSeconds();
  float s = (p.x-foot.x)/R;
  float lick = ember(vec3(s*2.1,y*1.7-t*4.6,seed));
  float girth = .74+.42*sin(clamp(y*1.25,0.,1.)*3.1416)-.3*y*y;
  s /= max(.05,girth+.34*(lick-.5)*y);
  if (abs(s) >= 1.) return base;
  float a = asin(s), z = cos(a);
  // 크게 비출수록 혀를 잘게 쪼갠다(발동 장면에서 이어지는 동안에는 그대로)
  float fine = 1.+.8*smoothstep(.3,.7,R)*(1.-uHug);
  vec3 q = vec3(s*2.4*fine,z*2.4,y*1.35*fine-t*3.4)+seed;
  float n = ember(q)*.6+ember(q*2.1+7.)*.4;
  float tongue = .5+.5*sin(a*7.*fine+n*5.+seed);
  float body = (.35+.55*n+.22*tongue)*rise-y*(.72+.12*(1.-tongue));
  if (body < 0.) return base;
  float core = body+.55*(ember(vec3(s*9.*fine,z*9.,y*1.6*fine-t*5.2)+seed)-.5);
  vec3 c = mix(dark,deep,smoothstep(.08,.1,core));
  c = mix(c,warm,smoothstep(.29,.31,core));
  c = mix(c,hot,smoothstep(.61,.63,core));
  return mix(dark,c,smoothstep(.025,.045,body)*(1.-smoothstep(.985,.993,abs(s))));
}
`;

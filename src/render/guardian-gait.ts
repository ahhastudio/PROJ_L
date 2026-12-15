// Lazy Hero custom meshes face -Z. G and B are the bend and paw weights baked in COLOR_0.
export const TIGER_SPEED = 10.8;
export const TORTOISE_SPEED = 6;
export const RUN_SCALE = 1.25;
// 컷인부터 전투까지 발걸음은 실제 시간, 카메라와 합체는 연출 시간으로 계산한다.
export const SQUAD_TEMPO = 1.48;
const SQUAD_CADENCE = 3.15;
export const squadStride = (sinceLaunch: number) => 3.31 + sinceLaunch * SQUAD_CADENCE;
const STRIDE = 6;
// 발이 지면에 닿는 동안 모델이 뒤로 미는 거리와 대열의 전진 속도를 맞춘다.
export const SQUAD_RUN_SPEED = STRIDE * RUN_SCALE * TIGER_SPEED * SQUAD_CADENCE / (2 * Math.PI);

// A gallop alternates a gathered flight with a stretched flight. During each
// contact window all four paws travel at the same speed relative to the ground.
export const TIGER_GAIT = `
  float stride = uTime * ${TIGER_SPEED.toFixed(1)};
  float cycle = stride / 6.2831853;
  float side = sign(q.x);
  float fore = q.z < 0. ? 1. : -1.;
  float beat = stride - 1.04;
  float hip = smoothstep(-.75,1.68,q.z);
  float gather = .5-.5*cos(stride+.65);
  float recoil = mix(.09*gather, .14-.41*gather, hip);
  float bounce = .046-.135*cos(2.*beat);
  float pitch = -.105*cos(beat);
  float rise = bounce + mix(pitch,-pitch,hip);
  // Compress the shoulder and haunch over the planted foot. Keep the gaze steady.
  float head = 1.-smoothstep(-2.51,-1.19,q.z);
  rise = mix(rise,.04+.43*rise,head);
  rise += .185*gather*(1.-smoothstep(.0,1.52,abs(q.z-.43)));
  float tail = smoothstep(2.43,3.45,q.z)*smoothstep(1.1,1.82,q.y);
  q.x += .23*sin(1.13*q.z-stride)*tail;
  q.y += .145*cos(1.13*q.z-stride)*tail;

  if (color.g+color.b > 0.) {
    // Stagger the two landings of each pair. The rear pair drives the next leap.
    float p = fract(cycle-.052*side-(fore<0. ? .485 : 0.));
    float flight = clamp((p-.23)/.77,0.,1.);
    float reach = sin(3.14159265*flight);
    float z = ${STRIDE.toFixed(1)}*p-.69;
    if(p>.23){
      // Smooth arcs through toe-off, fold, reach, and the next touchdown.
      if(flight<.20){
        float t = flight/.20;
        z = .69+.462*t*(2.-t);
      }else if(flight<.82){
        z = mix(1.152,-1.106,smoothstep(.20,.82,flight));
      }else{
        float t = (flight-.82)/.18;
        z = -1.106+.416*t*t;
      }
    }
    // Reach past the muzzle with the forefeet and trail the hind feet
    // behind the haunches. Fold higher only as the paws pass the belly.
    float extend = smoothstep(.20,1.08,-fore*z);
    z *= 1.+.35*extend;
    float lift = reach*(.59+.17*cos(6.2831853*(flight-.31))-.23*extend);
    lift += .205*smoothstep(.69,1.44,abs(z));
    float toe = (.48*sin(6.2831853*flight)+.18*reach)*reach;
    toe += .47*extend*reach*(fore<0.?1.:-.22);
    // Rotate the pad and all three toes around the same ankle.
    vec2 local = q.zy-vec2(fore>0.?-1.063:1.975,.301);
    vec2 pad = mat2(cos(toe),sin(toe),-sin(toe),cos(toe))*local-local;
    vec2 root = vec2(recoil,rise);
    vec2 foot = vec2(z,lift);
    vec2 axis = foot-root+vec2(0.,-1.363);
    float span = max(.01,length(axis));
    vec2 bend = fore*vec2(-axis.y,axis.x)/span;
    vec2 elbow = axis*.5+bend*sqrt(max(0.,.562-.25*span*span));
    vec2 delta = elbow-vec2(fore*.31,-.698);
    q.zy += root + delta*color.g + (foot-root+pad*color.b)*color.b;
  }else{
    // Roll the lower shoulder and haunch with the stride, preserving the chest.
    float pivot = fore>0.?-1.063:1.975;
    float mass = (1.-smoothstep(.25,.84,abs(q.z-pivot)))*(1.-smoothstep(.9,2.13,q.y));
    float swing = sin(stride-.327*side-1.05-(fore<0.?3.047:0.));
    q.zy += vec2(recoil+.32*swing*mass,rise);
  }
`;

// Loaded feet press back (+Z) for most of the step. Lift only on the forward
// return. Stagger the diagonal pairs slightly to keep the shell supported.
export const tortoiseGait = (dash: string) => `
  float stride = uTime * ${TORTOISE_SPEED.toFixed(1)};
  float side = sign(q.x);
  float p = fract(stride/6.2831853 + (q.x*q.z>0. ? .5 : 0.) + (q.z>0. ? .07 : 0.));
  float leg = color.b;
  float swing = clamp((p-.61)/.39,0.,1.);
  float arch = sin(3.14159265*swing);
  float stepZ = 1.8*(p-.305)-1.8*smoothstep(0.,1.,swing);
  // 네 신수가 달릴 때는 대각선 발을 짧게 딛고, 공중에서 다음 보폭을 준비한다.
  float dash = ${dash};
  float gallop = uTime*${TIGER_SPEED.toFixed(1)};
  if (dash > 0.) {
    float phase = fract(gallop/6.2831853 + (q.x*q.z > 0. ? .5 : 0.));
    float flight = clamp((phase-.22)/.78,0.,1.);
    float z = ${STRIDE.toFixed(1)}*(phase-.11);
    if (phase>.22) {
      z = .66*cos(3.14159265*flight)+.745*sin(6.2831853*flight);
    }
    stepZ = mix(stepZ,z,dash);
    arch = mix(arch,sin(3.14159265*flight),dash);
  }
  float roll = .036*mix(sin(stride-.34),sin(gallop-.34),dash);
  float weight = .044-.044*mix(cos(2.*stride-.55),cos(2.*gallop-.55),dash);
  q.z += leg*stepZ;
  q.y += leg*.34*arch*arch + (1.-leg)*(weight+q.x*roll);
  q.x += side*leg*.14*arch + (1.-leg)*.092*cos(stride+.57);
  float sn = smoothstep(2.63,3.41,q.y);
  q.x += sin(uTime*3.2-3.4)*.33*sn;
  q.z += cos(uTime*2.1-2.7)*.19*sn;
`;
export const TORTOISE_GAIT = tortoiseGait('0.');

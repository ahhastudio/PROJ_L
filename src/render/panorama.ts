import * as THREE from 'three';
import { brushRandom, DETAILED, SKY_SUN } from './art-direction';

// 한 바퀴에 두 번 반복하는 구름띠. 고정된 붓자국을 한 번만 구워 하늘 구체에 입힌다.
function cloudBank(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  const w = canvas.width = 3072, h = canvas.height = 640;
  const ctx = canvas.getContext('2d')!;
  const rand = brushRandom(842);
  function mark(x: number, y: number, span: number, height: number, color: string) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + span * .58, y - height, x + span, y - height * .43);
    ctx.lineTo(x + span * .4, y + height * .12);
    ctx.fill();
  }
  function cloud(x: number, y: number, s: number, flip: number) {
    ctx.save();
    ctx.translate(x, h - y);
    ctx.scale(flip * s, s);
    const crest = new Path2D('M-234 0 Q-210 -7 -173 -6 Q-168 -28 -137 -25 Q-129 -52 -93 -47 Q-85 -83 -55 -84 Q-44 -112 -15 -111 C-5 -162 78 -158 82 -100 Q112 -98 116 -62 Q164 -70 176 -33 Q203 -35 217 -12 L307 -6 L223 -1 L241 2 Q88 18 -81 10 L-56 6 Z');
    ctx.fillStyle = '#fff9db';
    ctx.fill(crest);
    ctx.clip(crest);
    ctx.translate(-4, 6);
    ctx.fillStyle = '#fffef2';
    ctx.fill(crest);
    ctx.fillStyle = '#c2def3';
    ctx.fill(new Path2D('M-240 2 L-137 -13 Q-103 -42 -78 -29 Q-55 -73 -13 -62 Q31 -100 57 -73 Q27 -80 25 -45 Q70 -65 93 -84 Q105 -42 73 -36 Q143 -66 160 -25 L275 -8 L320 36 H-240Z'));
    ctx.fillStyle = '#a4c6e5';
    ctx.fill(new Path2D('M-180 10 Q-90 -7 -36 -8 L-60 -4 Q-40 -37 5 -24 Q35 -40 64 -20 Q113 -45 163 -11 L292 2 L245 50 H-180 Z'));
    for (let i = 0; i < 11; i++) {
      mark(rand()*335-188, -rand()*39, 12+rand()*64, 2+rand()*6, '#f7fffe99');
    }
    ctx.restore();
    for (let i = 0; i < 6; i++) {
      mark(x + s*(rand()*470-250), h-y+s*(rand()*39+7), s*(rand()*128+12), s*(2+rand()*5), '#fff8dfc9');
    }
  }
  for (let i = 0; i < 55; i++) {
    mark(rand()*w, h-40-rand()*370, 25+rand()*255, rand()*7+1, '#e7fbff55');
  }
  cloud(330,195,1.1,1);
  cloud(690,102,.65,-1);
  cloud(990,161,1.23,-1);
  cloud(1270,128,.41,-1);
  cloud(1665,88,.21,1);
  cloud(1930,132,.88,1);
  cloud(2310,236,1.35,-1);
  cloud(2710,87,.65,1);
  // 수평선 위의 얇은 권운과 작은 새 떼
  for (let i = 0; i < 75; i++) {
    mark(rand()*w, h-24-rand()*62, 38+rand()*147, rand()*8+2, '#fff5dcad');
  }
  for (const [x,y,s] of [[1330,234,1],[1357,243,.72],[1314,216,.55],[1379,240,.43],[2045,322,.86],[2029,313,.65]]) {
    ctx.save();
    ctx.translate(x,h-y);
    ctx.scale(s,s);
    ctx.fillStyle = '#374478ce';
    ctx.fill(new Path2D('M-12 -4 Q-5 -4 0 0 Q3 -6 12 -7 Q4 -4 1 3 L-1 3 Q-4 -2 -12 -4'));
    ctx.restore();
  }
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function paintSky(mat: THREE.MeshBasicMaterial, horizon: THREE.Color): void {
  const clouds = cloudBank();
  mat.onBeforeCompile = shader => {
    shader.uniforms.clouds = { value: clouds };
    shader.uniforms.horizon = { value: horizon };
    shader.vertexShader = 'varying vec4 skyDir;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nskyDir = vec4(normalize(position), 2. - 2. * uv.x);');
    shader.fragmentShader = 'varying vec4 skyDir; uniform sampler2D clouds; uniform vec3 horizon;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', /* glsl */ `
        #include <color_fragment>
        vec3 dir = normalize(skyDir.xyz);
        vec2 coord = vec2(skyDir.w, dir.y * 1.535);
        vec4 bank = texture2D(clouds, coord);
        float day = smoothstep(.12,.85,horizon.b);
        float height = smoothstep(.01,.43,dir.y);
        diffuseColor.rgb *= mix(vec3(1.),vec3(.36,.79,1.03),height * day);
        vec3 tint = mix(horizon*1.35,vec3(1.),day);
        float halo = max(0.,dot(dir,${DETAILED ? SKY_SUN : 'normalize(vec3(.255,.342,-1.))'}));
        diffuseColor.rgb += vec3(1.,.72,.32) * (.36*pow(halo,52.) + .83*pow(halo,540.) + 1.4*smoothstep(.999,.9992,halo)) * day;
        ${DETAILED ? `
        // 구름 아래 푸른 산과 햇빛을 받는 먼 능선. 북쪽 마왕성 주위는 골을 비워 둔다.
        float bearing = atan(dir.x, -dir.z);
        float valley = smoothstep(.025,.26,abs(dir.x));
        float range = .052+.022*sin(12.*bearing)+.014*sin(29.*bearing+.76)
                    + .008*sin(54.*bearing)+.003*sin(131.*bearing+.7);
        float ridge = .039+.019*sin(9.*bearing-1.)+.008*sin(31.*bearing)+.003*sin(83.*bearing);
        float light = smoothstep(.6,.97,halo);
        float peak = valley*range-dir.y;
        float snow = peak-.007+.004*sin(108.*bearing+.8)+.002*sin(197.*bearing);
        float hill = valley*ridge-dir.y;
        vec3 mist = mix(vec3(.57,.77,.96),vec3(1.,.83,.53),.54*light);
        vec3 stone = mix(vec3(.32,.50,.73),mist,.56*smoothstep(.0,.064,peak));
        float slope = sin(12.*bearing+1.57)+1.2*cos(29.*bearing+.76)+.42*cos(54.*bearing);
        stone *= 1. - .11*smoothstep(.03,.3,slope+peak*43.-.63);
        stone = mix(stone,mist,.84*(1.-smoothstep(-.001,.001,snow))*smoothstep(.058,.081,range));
        diffuseColor.rgb = mix(diffuseColor.rgb,stone,day*smoothstep(-.001,.001,peak)*.86);
        diffuseColor.rgb = mix(diffuseColor.rgb,mix(vec3(.19,.43,.55),mist,.31),
          day*smoothstep(-.001,.001,hill)*.82);
        ` : ''}
        diffuseColor.rgb = mix(diffuseColor.rgb, bank.rgb * tint, bank.a * smoothstep(.015,.18,dir.y) * .96);
      `);
  };
}

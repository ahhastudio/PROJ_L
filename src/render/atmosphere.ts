// 하늘·대기 원근·빛.
// 대기 원근: three의 선형 안개 식을 바꿔, 먼 것이 지평선 색 쪽으로 hazeMax까지만 흐려지게 한다(불투명이 되지 않는다).
// 그래서 10km 밖 마왕성도 확대하면 형체가 남는다. THREE.Fog의 near/far 자리에 hazeMax/hazeScale을 넣는다.
import { DAYLIGHT, fieldSun, DETAILED, ILLUSTRATED } from './art-direction';
import { paintSky } from './panorama';
import * as THREE from 'three';
import { CAMERA_FAR, type Stage } from './scene';
import { smoothstep, type Palette } from './palettes';

// 모든 재질이 컴파일되기 전에(이 모듈을 불러올 때) 안개 식을 바꾼다.
THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    // 대기 원근: fogNear = 최대 흐림(0..1), fogFar = 흐림이 e배가 되는 거리
    float fogFactor = fogNear * ( 1.0 - exp( - vFogDepth / fogFar ) );
    ${ILLUSTRATED ? 'fogFactor += (fogNear - fogFactor) * .34 * smoothstep(24., 300., vFogDepth) * (1. - smoothstep(.25, .9, abs(viewMatrix[1].z)));' : ''}
    ${DETAILED ? `
    // 수평으로 볼 때만 겹친 나무와 적 사이에 공기층을 둔다.
    float lowView = 1. - smoothstep(.18,.81,abs(viewMatrix[1].z));
    fogFactor += (fogNear-fogFactor)*.22*lowView*smoothstep(20.,136.,vFogDepth)*smoothstep(.18,.68,fogColor.b);
    ` : ''}
  #endif
  #ifdef INK_KEEP
    // 근거리에서는 성벽의 틈과 창을 선명하게, 원경에서는 기존 대기색으로 수렴.
    fogFactor *= mix(.52,1.,smoothstep(350.,1500.,vFogDepth));
  #endif
  #ifdef GIANT_NEAR
    // 용과 그 둥지: 몸처럼 가까이에서는 안개를 거의 받지 않는다.
    fogFactor *= mix(GIANT_NEAR,1.,smoothstep(500.,2600.,vFogDepth));
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif
`;

/** 그림자를 지는 둘레(m). */
const BOUNCE = new THREE.Color(0x8976aa);
const DUSK_SUN = new THREE.Vector3(90,120,38);
const SHADOW_RANGE = 36;
const SHADOW_RANGE_HIGH = 140;

export class Atmosphere {
  private readonly stage: Stage;
  private readonly fog: THREE.Fog;
  private readonly sky: THREE.Mesh;
  private readonly hemi: THREE.HemisphereLight;
  private readonly sun: THREE.DirectionalLight;
  private readonly top = new THREE.Color();
  private readonly hor = new THREE.Color();

  constructor(stage: Stage) {
    this.stage = stage;
    const scene = stage.scene;
    this.fog = new THREE.Fog(0xffffff, 0.8, 3000);
    scene.fog = this.fog;
    scene.background = new THREE.Color(0xffffff);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x777777, 1.5);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    if (DETAILED) this.sun.position.copy(DAYLIGHT);
    else this.sun.position.set(90, 120, 38);
    // 초점(화면 원점) 둘레에만 그림자를 진다
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -SHADOW_RANGE;
    cam.right = cam.top = SHADOW_RANGE;
    cam.near = 1;
    cam.far = 400;
    scene.add(this.hemi, this.sun, this.sun.target);
    if (DETAILED) fieldSun.set(scene, this.sun);

    const geo = new THREE.SphereGeometry(CAMERA_FAR * 0.9, 32, 24);
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 3), 3));
    geo.computeBoundingSphere();
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
    if (ILLUSTRATED) paintSky(mat, this.hor);
    this.sky = new THREE.Mesh(geo, mat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    scene.add(this.sky);
  }

  apply(p: Palette): void {
    this.fog.color.setHex(p.horizon);
    this.fog.near = p.hazeMax;
    this.fog.far = p.hazeScale;
    (this.stage.scene.background as THREE.Color).setHex(p.horizon);
    this.hemi.color.setHex(p.hemiSky);
    this.hemi.groundColor.setHex(p.hemiGround);
    this.hemi.intensity = p.hemi;
    this.sun.color.setHex(p.sun);
    this.sun.intensity = p.sunI;
    if (ILLUSTRATED) {
      this.hemi.color.multiplyScalar(.94);
      this.hemi.groundColor.lerp(BOUNCE, .55);
      this.sun.intensity *= 1.11;
      if (DETAILED) {
        // 강한 햇빛이 흰 옷의 주름을 날리지 않도록 밝은 지역에서만 직사광을 누른다.
        this.sun.intensity *= 1 - .075 * smoothstep(1.45, 2.1, p.sunI);
        // 그늘은 하늘색, 빛을 받는 면은 살구색. 밤과 마왕령의 고유색은 남긴다.
        const day = smoothstep(.32, .84, this.hemi.color.b);
        this.sun.position.copy(DUSK_SUN).lerp(DAYLIGHT, day);
        this.hemi.color.r *= 1 - .17 * day;
        this.hemi.color.g *= 1 - .08 * day;
        this.hemi.color.b *= 1.06 + .26 * day;
        this.sun.color.g *= 1 - .055 * day;
        this.sun.color.b *= 1 - .15 * day;
      }
    }
    this.sky.position.copy(this.stage.camera.position);
    // 습격처럼 높이서 내려다볼 때는 그림자도 넓게
    const range = this.stage.camera.position.y > 40 ? SHADOW_RANGE_HIGH : SHADOW_RANGE;
    const cam = this.sun.shadow.camera;
    if (cam.right !== range) {
      cam.left = cam.bottom = -range;
      cam.right = cam.top = range;
      cam.updateProjectionMatrix();
    }
    // 하늘 반구: 지평선 바로 위는 안개 색, 위로 갈수록 하늘 꼭대기 색
    const geo = this.sky.geometry;
    const posA = geo.getAttribute('position');
    const colA = geo.getAttribute('color') as THREE.BufferAttribute;
    const top = this.top.setHex(p.skyTop);
    const hor = this.hor.setHex(p.horizon);
    const r = geo.boundingSphere?.radius ?? 1;
    for (let i = 0; i < posA.count; i++) {
      const k = smoothstep(0.0, 0.4, posA.getY(i) / r);
      colA.setXYZ(i, hor.r + (top.r - hor.r) * k, hor.g + (top.g - hor.g) * k, hor.b + (top.b - hor.b) * k);
    }
    colA.needsUpdate = true;
  }
}

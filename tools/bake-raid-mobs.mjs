// node tools/bake-raid-mobs.mjs [optional preview.png]
// Model in +Z, with two opposing running poses. Only the baked point atlas ships.
import { chromium } from 'playwright';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';

const kinds = JSON.parse(await readFile('src/render/raid-mobs.json', 'utf8'));
const lib = dirname(createRequire(import.meta.url).resolve('three'));
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
try {
  const page = await browser.newPage();
  await page.route('http://bake.local/**', route => {
    const file = new URL(route.request().url()).pathname.slice(1);
    return file ? route.fulfill({ path: join(lib, file) }) : route.fulfill({ contentType: 'text/html', body: '<body>' });
  });
  await page.goto('http://bake.local/');
  const results = await page.evaluate(async kinds => {
    const T = await import('/three.module.js');
    const scene = new T.Scene(), root = new T.Group();
    const cam = new T.OrthographicCamera(-1, 1, 1, -1, .1, 40);
    cam.position.set(0, 3.1, 10); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
    const tile = 256, gl = new T.WebGLRenderer({ alpha: true, antialias: true });
    gl.setSize(tile, tile);
    const sun = new T.DirectionalLight(0xfff4da, 2.44);
    sun.position.set(-4, 7, 4);
    scene.add(root, sun, new T.HemisphereLight(0xfffaff, 0xa189d1, 2.1));
    const ink = 0x241831, cream = 0xffefc1, gold = 0xffb02a, red = 0xf23d27;
    const shapes = {
      ball: new T.IcosahedronGeometry(1, 0), gem: new T.OctahedronGeometry(1),
      box: new T.BoxGeometry(2, 2, 2), cone: new T.ConeGeometry(1, 2, 5),
      helm: new T.CylinderGeometry(.86, 1, 2, 8),
    };
    const materials = new Map();
    function part(shape, color, x, y, z, w, h, d, rz = 0, rx = 0) {
      if (!materials.has(color)) materials.set(color, color < 0
        ? new T.MeshBasicMaterial({ color: -color })
        : new T.MeshLambertMaterial({ color, flatShading: true }));
      const o = new T.Mesh(shapes[shape], materials.get(color));
      o.position.set(x, y, z); o.scale.set(w, h, d); o.rotation.set(rx, 0, rz);
      root.add(o);
      return o;
    }
    const ball = (...a) => part('ball', ...a), cone = (...a) => part('cone', ...a);
    const box = (...a) => part('box', ...a), gem = (...a) => part('gem', ...a);
    const sides = [-1, 1];
    function eyes(color, spacing = .24, y = .16, z = .53, width = .16) {
      for (const s of sides) {
        box(ink, s*spacing, y, z, width, .125, .052, .27*s);
        box(-color, s*spacing, y, z+.054, width*.67, .067, .015, .27*s);
      }
    }
    function horns(color) {
      for (const s of sides) {
        gem(color, s*.57, .47, .04, .23, .31, .21, s*.84);
        cone(cream, s*.71, .74, .02, .15, .29, .15, -s*.08);
      }
    }
    function model(type, step) {
      const skull = type === 'skeleton' || type === 'giantBones';
      const demon = type === 'demon', dragon = type === 'dragon';
      if (type === 'spider') {
        ball(0x6f409b, 0, .24, -.3, .75, .74, .62);
        gem(-0xff4944, 0, .63, .07, .19, .25, .13);
        for (const s of sides) for (let i=0; i<4; i++) {
          const k = (i-1.5)*.4, stride = step*s*(i%2 ? .08 : -.08);
          const x = .96 - .28*Math.abs(k);
          gem(0x472356, s*.65, k*.76, 0, .48, .156, .16, s*k*.47);
          gem(0x31183f, s*x, k - .09 + stride, .1, .13, .27, .14, s*.39);
        }
        ball(0x442053, 0, -.12, .27, .66, .53, .46);
        for (const s of sides) {
          ball(-0xff3939, .21*s, .02, .68, .15, .17, .09);
          ball(-0xffad20, .43*s, .13, .58, .07, .08, .06);
          cone(cream, s*.2, -.35, .62, .11, .17, .1, Math.PI);
        }
        return;
      }
      if (type === 'wolf') {
        for (const s of sides) {
          cone(0x526693, .45*s, .67, -.22, .3, .42, .21, -s*.33);
          cone(0x28223f, .45*s, .7, -.08, .15, .24, .1, -s*.33);
          ball(0x354570, s*.39, -.5, step*s*.35, .29, .24, .32);
          gem(0xe7edff, .51*s, .01, .05, .37, .4, .3, s*.4);
        }
        ball(0x7e94c7, 0, .25, 0, .79, .74, .65);
        eyes(0xffdd46, .29, .31, .56);
        ball(0xf2eedf, 0, .04, .63, .42, .34, .43);
        ball(ink, 0, .19, .96, .23, .15, .15);
        return;
      }
      if (type === 'golem') {
        ball(0x4e3a47, 0, 0, 0, .78, .85, .46);
        for (const s of sides) {
          ball(0xbc8f68, .68*s, .04 + .14*s*step, 0, .46, .59, .54);
          box(0x62535c, .33*s, -.63, .2*s*step, .24, .18, .28);
          box(0x8e7265, .7*s, -.35, .24*s*step, .29, .28, .31, s*.16);
        }
        part('helm', 0xb39883, 0, .38, 0, .58, .47, .51);
        box(ink, 0, .32, .49, .43, .135, .08);
        eyes(0x50ffff, .2, .34, .54);
        gem(-0x31e5db, 0, -.19, .53, .21, .26, .13);
        return;
      }
      const skin = skull ? 0xffe5ae : demon || dragon ? 0xe32d37 : type === 'orc' ? 0x99bc39 : 0x67dc45;
      const coat = type === 'knight' ? 0x355ad3 : skull ? 0x4a355d : demon ? 0x552355 : 0x874124;
      ball(coat, 0, -.28, 0, .58, .5, .42);
      for (const s of sides) {
        ball(ink, s*.29, -.67, .27*s*step, .26, .19, .32);
        ball(type === 'knight' ? 0xa1bbe8 : skin, s*.54, -.28+.12*step*s, -.29*step*s, .24, .26, .26);
      }
      if (type === 'knight') {
        part('helm', 0xb9d2f7, 0, .27, 0, .63, .49, .56);
        ball(0xe5f4ff, 0, .71, 0, .58, .3, .54);
        gem(red, 0, .98, -.03, .19, .4, .46, -.53);
        box(ink, 0, .38, .55, .55, .14, .07);
        box(gold, 0, .35, .63, .075, .44, .065);
        for (const s of sides) box(-0x9cfaff, .25*s, .37, .63, .12, .049, .02, s*.13);
        return;
      }
      if (skull) {
        if (type === 'giantBones') horns(0xb07434);
        ball(skin, 0, .32, 0, .78, .74, .63);
        box(skin, 0, -.1, .37, .36, .24, .25);
        for (const s of sides) {
          ball(ink, s*.26, .34, .54, .25, .24, .14);
          box(ink, s*.13, -.06, .63, .029, .11, .025);
        }
        gem(ink, 0, .16, .63, .086, .103, .04);
        return;
      }
      if (demon || dragon) {
        for (const s of sides) {
          const span = dragon ? 1.08 : .72;
          const y = .12 + .12*step;
          gem(0x581739, s*span, y, -.23, span*.72, .55, .2, s*(.56+.17*step));
          gem(red, s*span, y+.16, -.08, span*.7, .2, .1, s*(.56+.17*step));
        }
        horns(gold);
      } else if (type === 'goblin') {
        for (const s of sides) {
          cone(skin, s*.67, .39, 0, .3, .43, .25, -s*1.08);
          cone(0xf09a56, s*.7, .43, .16, .13, .27, .09, -s*1.08);
        }
        ball(0xe33028, 0, -.23, .28, .58, .21, .26);
      } else {
        for (const z of [-.4, 0, .35]) gem(red, 0, .76, z, .16, .39, .31);
      }
      ball(skin, 0, .27, 0, .77, .71, .64);
      eyes(demon || dragon ? 0xffde2c : 0xfff6bc, .27, .34, .55, .19);
      if (type === 'orc' || dragon) {
        ball(dragon ? 0xff9942 : 0x95ae3a, 0, .03, .5, .57, .32, .33);
        for (const s of sides) cone(cream, .39*s, .09, .71, .105, .24, .1, -s*.24);
      } else {
        box(ink, 0, .04, .54, .23, .049, .055);
        for (const s of sides) cone(cream, .15*s, -.013, .61, .076, .103, .055, Math.PI);
      }
    }

    const canvas = (w,h) => Object.assign(document.createElement('canvas'), {width:w, height:h});
    const large = canvas(tile*5, tile*4), sheet = large.getContext('2d');
    const mask = canvas(tile,tile).getContext('2d');
    for (let pose=0; pose<2; pose++) for (const [i,kind] of kinds.entries()) {
      root.clear(); root.position.set(0,0,0); root.scale.setScalar(1);
      root.rotation.z = pose ? .055 : -.055;
      model(kind, pose ? 1 : -1);
      root.updateMatrixWorld();
      const bounds = new T.Box3(), point = new T.Vector3();
      for (const mesh of root.children) {
        const pos = mesh.geometry.attributes.position;
        for (let j=0; j<pos.count; j++)
          bounds.expandByPoint(point.fromBufferAttribute(pos,j).applyMatrix4(mesh.matrixWorld).project(cam));
      }
      const span = bounds.getSize(new T.Vector3()), mid = bounds.getCenter(new T.Vector3());
      const scale = 1.83/Math.max(span.x,span.y);
      root.scale.setScalar(scale);
      root.position.set(-mid.x*scale,-mid.y*scale,0).applyQuaternion(cam.quaternion);
      gl.render(scene,cam);
      const x = i%5*tile, y = (Math.floor(i/5)+2*pose)*tile;
      mask.globalCompositeOperation = 'copy';
      mask.drawImage(gl.domElement,0,0);
      mask.globalCompositeOperation = 'source-in';
      mask.fillStyle = '#271630'; mask.fillRect(0,0,tile,tile);
      for (let k=0;k<12;k++) sheet.drawImage(mask.canvas,x+7*Math.cos(k*Math.PI/6),y+7*Math.sin(k*Math.PI/6));
      sheet.drawImage(gl.domElement,x,y);
    }
    const small = canvas(320,256), ctx = small.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(large,0,0,320,256);
    return [small.toDataURL(), large.toDataURL()];
  }, kinds);
  for (const [i,path] of ['src/render/raid-mobs.png', process.argv[2]].entries()) {
    if (path) await writeFile(path, Buffer.from(results[i].split(',')[1], 'base64'));
  }
} finally {
  await browser.close();
}

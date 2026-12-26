// node tools/bake-field-mobs.mjs — 들판의 3D 무리를 45도 간격으로 찍는다. 각 줄은 한 종류, 첫 칸은 정면.
// --props는 부서지는 나무 7종과 집 2종을 별도 파일에 굽는다.
// --title-walk는 집 쪽을 향해 걷는 한 주기를 정면에서 12장으로 굽는다.
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const props = process.argv.includes('--props') || process.argv.includes('--trees');
const walking = process.argv.includes('--title-walk');
const server = await createServer({
  configFile: false, server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const page = await browser.newPage();
  await page.route('**/bake.html', route => route.fulfill({ contentType: 'text/html', body: '<body>' }));
  await page.goto(server.resolvedUrls.local[0] + 'bake.html');
  const result = await page.evaluate(async ({ props, walking }) => {
    const T = await import('/node_modules/three/build/three.module.js');
    await import('/src/render/ink.ts');
    const kinds = props
      ? ['roundTree', 'roundTree2', 'pine', 'pine2', 'autumnTree', 'snowPine', 'deadTree', 'cottage', 'cottage2']
      : ['goblin', 'wolf', 'orc', 'spider', 'skeleton', 'golem', 'demon', 'knight'];
    let build, steps;
    if (props) {
      const { preloadProps, bakedProp } = await import('/src/render/prop-assets.ts');
      const { propModels, propMaterial } = await import('/src/render/models.ts');
      const { addOutline } = await import('/src/render/toon.ts');
      await preloadProps();
      const models = propModels();
      build = kind => {
        if (!bakedProp(kind)) throw Error('Missing prop ' + kind);
        const m = models[kind], mesh = new T.Mesh(m.display ?? m.geometry, propMaterial(kind, m));
        addOutline(mesh, m.outline);
        return mesh;
      };
    } else {
      const { preloadAssets, createActor } = await import('/src/render/assets.ts');
      const { monsterModel, posedMonster } = await import('/src/render/monster-model.ts');
      const { default: manifest } = await import('/src/render/asset-manifest.json');
      const { walkClip } = await import('/src/render/gait.ts');
      const { background } = await preloadAssets({ manifest: Object.fromEntries(Object.entries(manifest).filter(([k]) => kinds.includes(k))) });
      await background;
      steps = kind => {
        const actor = createActor(kind), speed = manifest[kind]?.walkSpeed;
        actor.play('walk');
        // Walking_A는 1초, 도형 짐승의 다리는 초당 9라디안. 실제 보폭과 시트의 한 주기를 맞춘다.
        const gait = speed && walkClip(speed * 2.25, speed);
        if (gait) actor.setWalkSpeed(speed * 2.25);
        const period = gait ? 1 / gait.rate : 2 * Math.PI / 9;
        const stride = gait ? speed * gait.stride : kind === 'wolf' ? .84 : .62;
        const dt = period / views;
        for (let i = 0; i < views * 2; i++) actor.update(dt);
        const poses = Array.from({ length: views }, () => {
          actor.update(dt);
          const { geometry, materials } = posedMonster(actor);
          return new T.Mesh(geometry, materials);
        });
        return { poses, stride };
      };
      build = kind => {
        const { geometry, materials } = monsterModel(kind);
        return new T.Mesh(geometry, materials);
      };
    }
    const tile = 128, views = walking ? 12 : 8, frames = {};
    const sheet = document.createElement('canvas'), ctx = sheet.getContext('2d');
    sheet.width = tile * views; sheet.height = tile * kinds.length;
    ctx.imageSmoothingQuality = 'high';
    const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setSize(tile * 3, tile * 3);
    const scene = new T.Scene(), sun = new T.DirectionalLight(0xffffff, 2.1);
    sun.position.set(90, 120, 38);
    scene.add(sun, new T.HemisphereLight(0xf2fbff, 0x5f9a45, 1.7));
    for (const [row, type] of kinds.entries()) {
      const { poses, stride } = walking ? steps(type) : { poses: [build(type)] };
      // 모든 걸음을 같은 상자에 넣어 다리를 들 때마다 몸 크기나 발밑 기준이 달라지지 않게 한다.
      const bounds = new T.Box3();
      for (const { geometry } of poses) {
        geometry.computeBoundingBox();
        bounds.union(geometry.boundingBox);
      }
      const { min, max } = bounds, mid = (min.y + max.y) / 2;
      let radius = (max.y - min.y) / 2;
      for (const { geometry } of poses) {
        const p = geometry.attributes.position;
        for (let i = 0; i < p.count; i++) radius = Math.max(radius, walking ? Math.abs(p.getX(i)) : Math.hypot(p.getX(i), p.getZ(i)));
      }
      const half = radius * 1.15;
      frames[type] = { row, size: +(2 * half).toFixed(4), center: +mid.toFixed(4), stride };
      const camera = new T.OrthographicCamera(-half, half, half, -half, .1, 40);
      for (let i = 0; i < views; i++) {
        const mesh = poses[walking ? i : 0];
        scene.add(mesh);
        const angle = walking ? 0 : i * Math.PI * 2 / views;
        camera.position.set(10 * Math.sin(angle), mid + (props ? 0 : walking ? 1.45 : .65), 10 * Math.cos(angle));
        camera.lookAt(0, mid, 0);
        renderer.render(scene, camera);
        ctx.drawImage(renderer.domElement, i * tile, row * tile, tile, tile);
        scene.remove(mesh);
      }
    }
    return { image: sheet.toDataURL(), frames: walking ? { views, frames } : frames };
  }, { props, walking });
  const path = walking ? 'src/render/title-walk' : props ? 'src/render/field-props' : 'src/render/field-mobs';
  await writeFile(path + '.png', Buffer.from(result.image.split(',')[1], 'base64'));
  await writeFile(path + '.json', JSON.stringify(result.frames, null, 2) + '\n');
} finally {
  await browser?.close();
  await server.close();
}

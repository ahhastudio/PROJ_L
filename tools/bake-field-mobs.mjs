// node tools/bake-field-mobs.mjs — 들판의 3D 무리를 45도 간격으로 찍는다. 각 줄은 한 종류, 첫 칸은 정면.
// --props는 부서지는 나무 7종과 집 2종을 별도 파일에 굽는다.
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const props = process.argv.includes('--props') || process.argv.includes('--trees');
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
  const result = await page.evaluate(async props => {
    const T = await import('/node_modules/three/build/three.module.js');
    await import('/src/render/ink.ts');
    const kinds = props
      ? ['roundTree', 'roundTree2', 'pine', 'pine2', 'autumnTree', 'snowPine', 'deadTree', 'cottage', 'cottage2']
      : ['goblin', 'wolf', 'orc', 'spider', 'skeleton', 'golem', 'demon', 'knight'];
    let build;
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
      const { preloadAssets } = await import('/src/render/assets.ts');
      const { monsterModel } = await import('/src/render/monster-model.ts');
      const { default: manifest } = await import('/src/render/asset-manifest.json');
      const { background } = await preloadAssets({ manifest: Object.fromEntries(Object.entries(manifest).filter(([k]) => kinds.includes(k))) });
      await background;
      build = kind => {
        const { geometry, materials } = monsterModel(kind);
        return new T.Mesh(geometry, materials);
      };
    }
    const tile = props ? 128 : 64, views = 8, frames = {};
    const sheet = document.createElement('canvas'), ctx = sheet.getContext('2d');
    sheet.width = tile * views; sheet.height = tile * kinds.length;
    ctx.imageSmoothingQuality = 'high';
    const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setSize(tile * 3, tile * 3);
    const scene = new T.Scene(), sun = new T.DirectionalLight(0xffffff, 2.1);
    sun.position.set(90, 120, 38);
    scene.add(sun, new T.HemisphereLight(0xf2fbff, 0x5f9a45, 1.7));
    for (const [row, type] of kinds.entries()) {
      const mesh = build(type), geometry = mesh.geometry;
      scene.add(mesh);
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox, mid = (min.y + max.y) / 2;
      let radius = (max.y - min.y) / 2;
      const p = geometry.attributes.position;
      for (let i = 0; i < p.count; i++) radius = Math.max(radius, Math.hypot(p.getX(i), p.getZ(i)));
      const half = radius * 1.15;
      frames[type] = { row, size: +(2 * half).toFixed(4), center: +mid.toFixed(4) };
      const camera = new T.OrthographicCamera(-half, half, half, -half, .1, 40);
      for (let i = 0; i < views; i++) {
        const angle = i * Math.PI * 2 / views;
        camera.position.set(10 * Math.sin(angle), mid + (props ? 0 : .65), 10 * Math.cos(angle));
        camera.lookAt(0, mid, 0);
        renderer.render(scene, camera);
        ctx.drawImage(renderer.domElement, i * tile, row * tile, tile, tile);
      }
      scene.remove(mesh);
    }
    return { image: sheet.toDataURL(), frames };
  }, props);
  const path = props ? 'src/render/field-props' : 'src/render/field-mobs';
  await writeFile(path + '.png', Buffer.from(result.image.split(',')[1], 'base64'));
  await writeFile(path + '.json', JSON.stringify(result.frames, null, 2) + '\n');
} finally {
  await browser?.close();
  await server.close();
}

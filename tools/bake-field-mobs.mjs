// node tools/bake-field-mobs.mjs — 들판의 3D 무리를 45도 간격으로 찍는다. 각 줄은 한 종류, 첫 칸은 정면.
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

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
  const result = await page.evaluate(async () => {
    const T = await import('/node_modules/three/build/three.module.js');
    await import('/src/render/ink.ts');
    const { preloadAssets } = await import('/src/render/assets.ts');
    const { monsterModel } = await import('/src/render/monster-model.ts');
    const kinds = ['goblin', 'wolf', 'orc', 'spider', 'skeleton', 'golem', 'demon', 'knight'];
    const { default: manifest } = await import('/src/render/asset-manifest.json');
    const { background } = await preloadAssets({ manifest: Object.fromEntries(Object.entries(manifest).filter(([k]) => kinds.includes(k))) });
    await background;
    const tile = 64, views = 8, frames = {};
    const sheet = document.createElement('canvas'), ctx = sheet.getContext('2d');
    sheet.width = tile * views; sheet.height = tile * kinds.length;
    ctx.imageSmoothingQuality = 'high';
    const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setSize(tile * 3, tile * 3);
    const scene = new T.Scene(), sun = new T.DirectionalLight(0xffffff, 2.1);
    sun.position.set(90, 120, 38);
    scene.add(sun, new T.HemisphereLight(0xf2fbff, 0x5f9a45, 1.7));
    for (const [row, type] of kinds.entries()) {
      const { geometry, materials } = monsterModel(type);
      const mesh = new T.Mesh(geometry, materials);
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
        camera.position.set(10 * Math.sin(angle), mid + .65, 10 * Math.cos(angle));
        camera.lookAt(0, mid, 0);
        renderer.render(scene, camera);
        ctx.drawImage(renderer.domElement, i * tile, row * tile, tile, tile);
      }
      scene.remove(mesh);
    }
    return { image: sheet.toDataURL(), frames };
  });
  await writeFile('src/render/field-mobs.png', Buffer.from(result.image.split(',')[1], 'base64'));
  await writeFile('src/render/field-mobs.json', JSON.stringify(result.frames, null, 2) + '\n');
} finally {
  await browser?.close();
  await server.close();
}

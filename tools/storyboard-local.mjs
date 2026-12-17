// npm run storyboard:local — double-click dist/storyboard-local.html without a server.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'vite';

const models = {};
for (const key of ['sword','archer','mage','priest','hero-anims','demonLord','beasts']) {
  const file = key + '.glb';
  const bytes = await readFile('public/assets/' + file);
  models[file] = 'data:model/gltf-binary;base64,' + bytes.toString('base64');
}

const { output } = await build({
  configFile: false, base: './', publicDir: false,
  build: {
    write: false, assetsInlineLimit: () => true,
    rolldownOptions: { input: 'storyboard.html', output: { codeSplitting: false } },
  },
});
const files = new Map(output.map(item => [item.fileName, item.type === 'chunk' ? item.code : item.source]));
const html = files.get('storyboard.html')
  .replace(/<script type="module" crossorigin src="\.\/([^"]+)"><\/script>/, (_, src) =>
    '<script type="application/json" id="local-models">' + JSON.stringify(models) + '</script>' +
    '<script type="module">' + files.get(src).replaceAll('</script', '<\\/script') + '</script>')
  .replace(/<link rel="stylesheet" crossorigin href="\.\/([^"]+)">/g, (_, href) =>
    '<style>' + files.get(href) + '</style>');
if (!html.includes('id="local-models"') || /(?:src|href)="\.\/assets\//.test(html)) {
  throw new Error('Editor still references external files. Check the Vite output.');
}
await mkdir('dist', { recursive: true });
await writeFile('dist/storyboard-local.html', html);
console.log('dist/storyboard-local.html');

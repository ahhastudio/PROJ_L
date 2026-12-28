// npm run cutscenes:local — cutscenes.html을 더블클릭할 때 쓸 로컬 전용 번들.
// file://에서는 모듈과 모델을 따로 요청할 수 없어 스타일, 사운드, 3D 모델까지 한 파일에 담는다.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'vite';

const assets = {};
for (const name of await readdir('public/assets')) {
  const type = name.endsWith('.glb') ? 'model/gltf-binary' : name === 'ground.jpg' ? 'image/jpeg' : null;
  if (!type) continue;
  const bytes = await readFile('public/assets/' + name);
  assets[name] = 'data:' + type + ';base64,' + bytes.toString('base64');
}

const { output } = await build({
  configFile: false, base: './', publicDir: false,
  plugins: [{
    name: 'offline-cutscenes',
    transform(code, id) {
      if (!id.endsWith('/src/cutscenes.ts')) return;
      return `
        import { DefaultLoadingManager } from 'three';
        const local = cutsceneAssets;
        DefaultLoadingManager.setURLModifier(url => {
          if (!url.startsWith('data:') && !url.startsWith('blob:')) {
            return local[url.split('/').pop()] ?? url;
          }
          return url;
        });
      ` + code;
    },
  }],
  build: {
    write: false, assetsInlineLimit: () => true, cssCodeSplit: false,
    rolldownOptions: { input: 'src/cutscenes.ts', output: { codeSplitting: false } },
  },
});
const chunks = output.filter(file => file.type === 'chunk');
const styles = output.filter(file => file.fileName.endsWith('.css'));
if (chunks.length !== 1 || styles.length !== 1 || output.length !== 2) {
  throw new Error('Unexpected offline files: ' + output.map(file => file.fileName).join(', '));
}
await writeFile('cutscenes-local.js', [
  'document.head.appendChild(document.createElement("style")).textContent = ' + JSON.stringify(styles[0].source),
  'const playback = document.createElement("script")',
  'playback.type = "module"',
  'playback.textContent = ' + JSON.stringify('const cutsceneAssets = ' + JSON.stringify(assets) + ';\n' + chunks[0].code),
  'document.body.append(playback)',
].join(';\n'));
console.log('cutscenes-local.js');

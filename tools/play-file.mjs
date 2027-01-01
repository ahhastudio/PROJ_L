// play.html을 더블클릭으로 열리는 한 파일로 묶는다: node tools/play-file.mjs <저장할 파일.html>
// 서버 없이 열면 모델을 fetch할 수 없으므로, 모두 글자로 넣고 fetch가 그것을 읽게 한다.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { build } from 'vite';

const out = resolve(process.argv[2] ?? 'SlayFromHome.html'), root = resolve(import.meta.dirname, '..');
const made = await build({
  root, configFile: false, base: './', logLevel: 'error', publicDir: false,
  build: { write: false, assetsInlineLimit: () => true, cssCodeSplit: false, modulePreload: false, chunkSizeWarningLimit: 1e6,
    rolldownOptions: { input: join(root, 'play.html'), output: { codeSplitting: false } } },
});
const files = (Array.isArray(made) ? made[0] : made).output;
const page = files.find((f) => f.fileName === 'play.html'), js = files.filter((f) => f.type === 'chunk'), css = files.filter((f) => f.fileName.endsWith('.css'));
const rest = files.filter((f) => f !== page && f.type !== 'chunk' && !f.fileName.endsWith('.css')).map((f) => f.fileName);
if (js.length !== 1 || rest.length) throw new Error(`한 파일로 묶이지 않았다: ${js.map((f) => f.fileName)} ${rest}`);
const models = readdirSync(join(root, 'public/assets'), { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => /\.(glb|jpg|png|webp|svg)$/.test(f));
const packed = models.map((f) => `<script type="text/plain" data-file="${f}">${readFileSync(join(root, 'public/assets', f)).toString('base64')}</script>`).join('\n');
const reader = `<script>(() => {
  const real = window.fetch.bind(window), type = { glb: 'model/gltf-binary', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml' };
  window.fetch = async (what, init) => {
    const url = typeof what === 'string' ? what : what.url ?? String(what);
    const name = !/^(data|blob):/.test(url) && /assets\\/([^?#]+)/.exec(url)?.[1], at = name && document.querySelector('script[data-file="' + name + '"]');
    if (!at) return real(what, init);
    const bytes = Uint8Array.from(atob(at.textContent), (c) => c.charCodeAt(0));
    return new Response(bytes, { headers: { 'Content-Type': type[name.split('.').pop()] } });
  };
  // 그림은 fetch가 아니라 <img>로 읽는다
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', { ...src, set(v) {
    const name = !/^(data|blob):/.test(v) && /assets\\/([^?#]+)/.exec(v)?.[1], at = name && document.querySelector('script[data-file="' + name + '"]');
    src.set.call(this, at ? 'data:' + type[name.split('.').pop()] + ';base64,' + at.textContent : v);
  } });
})();</script>`;
let html = String(page.source).replace(/<script type="module"[^>]*><\/script>/, '').replace(/<link rel="stylesheet"[^>]*>/g, '');
const styles = css.map((f) => `<style>${f.source}</style>`).join('\n');
const code = js[0].code.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
html = html.replace('</head>', () => styles + '\n</head>').replace('</body>', () => `${packed}\n${reader}\n<script type="module">${code}</script>\n</body>`);
writeFileSync(out, html);
console.log(`${out} ${(html.length / 1e6).toFixed(1)}MB, 모델 ${models.length}개`);

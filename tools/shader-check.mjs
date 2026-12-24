// 놀이 도중 새로 만들어지는 셰이더를 찾는다(하나도 없어야 한다: 만드는 순간 화면이 멈칫한다).
//   npx vite build --outDir <폴더> --minify false && node tools/shader-check.mjs <폴더> [장면 …]
// 장면을 주지 않으면 컷씬과 놀이를 모두 돌린다. 새 셰이더가 나오면 재질과 자리를 적고 종료 코드 1.
// 찾은 것은 src/render/rehearsal.ts(로딩 때의 리허설)나 그 효과를 가진 묶음의 prepare에 더한다.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright';

// 소프트웨어 렌더러가 밀려 로딩 제한에 걸리는 기기에서는 SHADER_LANES=1로 검사한다.
const [dir = 'dist', ...only] = process.argv.slice(2), root = resolve(dir), LANES = Number(process.env.SHADER_LANES ?? 2);
if (!Number.isSafeInteger(LANES) || LANES < 1) throw Error('SHADER_LANES must be a positive integer');
const ALL4 = 'sword,archer,mage,priest';
const CASTS = ['sword,archer', 'sword,mage', 'sword,priest', 'archer,mage', 'archer,priest', 'mage,priest', 'sword,archer,mage', 'archer,sword,priest', 'mage,sword,priest', 'priest,archer,mage', ALL4];
// 이름:출연:자란 단계
const CUTS = ['ending', 'siege', 'siege_guarded', 'siege_weak', 'rebuff_sword:sword', 'rebuff_archer:archer', 'rebuff_mage:mage', 'hire', 'guardian', 'guardian::1', 'dragon_hunt:sword', 'dragon_sky:archer', 'dragon_fire:sword', 'sky_four', 'sky_solo:mage', ...CASTS.map(c => 'attack:' + c), 'attack:sword,archer:1', `attack:${ALL4}:3`];
const PLAY = [...['sword', 'archer', 'mage', 'priest'].flatMap(c => [0, .5, 1].map(share => `solo-${c}-${share}`)), 'raid-kingdom_gate3', 'raid-snow_canyon', 'raid-maple_stream', 'raid-pine_ring', 'box', 'cat', 'relics', 'menus'].map(n => 'play:' + n);

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer(async (q, r) => {
  const file = join(root, decodeURIComponent(q.url.split('?')[0]));
  try { const data = await readFile(file); r.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }); r.end(data); } catch { r.writeHead(404); r.end(); }
}).listen(0, '127.0.0.1');
await new Promise(f => server.once('listening', f));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });

async function check(name) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } }), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => {
    if (msg.type() === 'warning' && /미리 그려 보지 못해|정리하지 못했습니다/.test(msg.text())) errors.push(msg.text());
  });
  // 픽셀은 볼 일이 없으니 그리지 않고 빨리 돈다. 셰이더와 재질은 그대로 만들어진다
  await page.addInitScript(() => {
    for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements',
      'clear', 'blitFramebuffer', 'invalidateFramebuffer', 'generateMipmap', 'copyTexSubImage2D', 'copyTexImage2D',
      'clearBufferfv', 'clearBufferiv', 'clearBufferfi', 'clearBufferuiv', 'texSubImage2D', 'bufferSubData']) {
      WebGL2RenderingContext.prototype[k] = () => {};
    }
  });
  const map = name.startsWith('play:raid-') ? name.slice(10) : '';
  try {
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html?${map ? `debug=flood&map=${map}&place=0&count=600&debug=1` : 'debug=full&debug=1'}`);
    await page.waitForFunction(() => window.__sceneReady === true && !!window.__game, undefined, { timeout: 120_000 });
    if (await page.evaluate(() => window.__game.skipWarmup)) errors.push('Warmup incomplete. Retry with SHADER_LANES=1.');
    const late = errors.length ? [] : await page.evaluate(run, name);
    return { name, late, errors };
  } finally { await page.close(); }
}

/** 브라우저 안에서: 한 장면을 끝까지 돌리며 새 프로그램을 적는다. */
async function run(name) {
  window.requestAnimationFrame = () => 0;
  const g = window.__game, gl = g.stage.renderer, late = [], dt = 1 / 30;
  let now = 0, last = performance.now();
  const known = new Set(), path = o => { const a = []; for (let q = o; q && a.length < 6; q = q.parent) a.push(q.name || q.constructor.name); return a.join('<'); };
  const draw = gl.renderBufferDirect.bind(gl);
  gl.renderBufferDirect = (cam, scene, geo, mat, obj, group) => {
    draw(cam, scene, geo, mat, obj, group);
    const p = gl.properties.get(mat).currentProgram;
    if (!p || known.has(p)) return;
    known.add(p);
    const kind = mat.uniforms ? Object.keys(mat.uniforms).slice(0, 5).join() : String(mat.customProgramCacheKey()).slice(0, 40).replace(/\s+/g, ' ');
    late.push(`${now.toFixed(2)}s ${mat.name || mat.type}{${kind}} ${obj.isSkinnedMesh ? 'skin ' : ''}${obj.isInstancedMesh ? 'inst ' : ''}${path(obj)}`);
  };
  for (const p of gl.info.programs) known.add(p);     // 로딩이 끝났을 때 이미 있는 것
  const step = async (seconds, until) => {
    for (let i = 0; i < seconds * 30; i++) {
      const count = gl.info.programs.length;
      g.tick(dt);
      if (gl.info.programs.length > count) late.push(`${now.toFixed(2)}s ${gl.info.programs.length - count} made outside drawing`);
      if (g.flow.mode !== 'tree' && !g.title && !g.worldMap.isOpen && !g.intro) {
        if (!g.finale && !g.unlocks?.playing) { g.cinema.tear(dt); g.spectacle.beforeRender(dt); }
        if (Number.isFinite(g.soloT)) g.party.hushTrails();
        g.stage.render(g.unlocks?.playing ? g.unlocks.scene : g.finale?.scene);
      }
      now += dt;
      if (performance.now() - last > 200) { await new Promise(f => setTimeout(f, 0)); last = performance.now(); }
      if (until?.()) return true;
    }
    return false;
  };
  const home = () => { if (g.flow.mode === 'result' && g.pendingBestClose !== undefined) g.pendingBestClose = true; return g.flow.mode === 'yard'; };
  g.debugAutoFire(false);
  if (!name.startsWith('play:')) {
    const [kind, cast, guardians] = name.split(':');
    await step(.7); g.newHouses.length = 0;
    g.playPreview(kind, (cast || 'sword,archer,mage,priest').split(','), () => {}, +(guardians || 5));
    g.previewEnd = undefined;
    let seen = false;
    await step(50, () => { const busy = g.unlocks?.playing || (g.finale ? !g.finale.done : g.progress.dragon || (g.flow.mode !== 'yard' && g.flow.mode !== 'result')); seen ||= busy; return !busy && (seen || now > 5); });
    return late;
  }
  const what = name.slice(5);
  if (what.startsWith('raid-')) { await step(45, () => g.flow.mode !== 'raid'); await step(6); return late; }
  await step(.7); g.newHouses.length = 0;
  if (what.startsWith('solo-')) {
    // share: 노드를 찍은 정도(없음, 절반, 모두)
    const [, cls, share] = what.split('-'), levels = g.progress.levels;
    g.debugMain(cls);
    for (const id of Object.keys(levels)) if (!id.endsWith('_unlock')) levels[id] = Math.floor(levels[id] * share);
    g.refreshParty();
    for (const [bearing, ratio, pitch] of [[.3, .3, 0], [.3, 1, 0], [2.4, 1, 0], [4.4, 1, .34]]) {
      g.debugFire(bearing, ratio, pitch);
      await step(1); await step(16, home); await step(.5);
    }
  } else if (what === 'box') {
    for (const kind of ['arrive', 'sky', 'ground', 'land']) { g.debugBuffBox(kind); await step(5); }
    g.debugFire(1, 1); await step(1); await step(14, home);
  } else if (what === 'cat') {
    g.progress.giantCat = { chases: 0 }; await step(1);
    for (let i = 0; i < 5; i++) { g.giantCat.tease?.(); await step(.6); g.debugFire(.6 + i, 1); await step(1); await step(14, home); await step(1); }
    g.progress.cat = { skin: 'snow' }; g.progress.wondersDone.push('bones'); await step(6);
  } else if (what === 'relics') {
    for (const r of g.data.relics) for (const key of ['relics', 'relicsFound']) if (Array.isArray(g.progress[key]) && !g.progress[key].includes(r.id)) g.progress[key].push(r.id);
    for (const c of g.data.landmarks) if (!g.progress.landmarksDone.includes(c.id) && /chest|relic|shrine/i.test(c.type + c.id)) g.progress.landmarksDone.push(c.id);
    g.refreshParty();
    for (let i = 0; i < 6; i++) { g.debugMain(['sword', 'archer', 'mage'][i % 3]); g.debugFire(i, 1); await step(1); await step(14, home); await step(.4); }
  } else if (what === 'menus') {
    for (const key of ['KeyM', 'KeyM', 'KeyC', 'KeyC', 'KeyG', 'KeyG']) { window.dispatchEvent(new KeyboardEvent('keydown', { code: key })); await step(.6); }
    g.openTree(); await step(1); g.flow.closeTree?.(); await step(2);
    for (const cls of ['archer', 'mage', 'priest', 'sword']) { g.debugMain(cls); await step(1.5); }
  }
  return late;
}

const wanted = [...CUTS, ...PLAY].filter(n => !only.length || only.some(o => n.startsWith(o))), queue = [...wanted];
if (!wanted.length) throw Error('No matching shader checks');
let bad = 0;
await Promise.all(Array.from({ length: LANES }, async () => {
  for (let name; (name = queue.shift());) {
    try {
      const { late, errors } = await check(name);
      if (late.length || errors.length) bad++;
      console.log(`${late.length ? 'LATE' : errors.length ? 'ERROR' : 'ok  '} ${name}${late.map(l => '\n     ' + l).join('')}${errors.slice(0, 3).map(e => '\n     ! ' + e).join('')}`);
    } catch (e) { bad++; console.log(`FAIL ${name}: ${String(e).slice(0, 300)}`); }
  }
}));
await browser.close(); server.close();
console.log(bad ? `${bad} of ${wanted.length} shader checks failed` : `all ${wanted.length} scenes: nothing built late`);
process.exit(bad ? 1 : 0);

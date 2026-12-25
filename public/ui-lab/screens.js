// 화면마다 하나씩: 그리는 함수는 #hud나 #screen에 자기 조각을 만들고, 매 프레임 할 일이 있으면 돌려준다.
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const hud = $('#hud'), screen_ = $('#screen'), world = $('#world');
const add = (parent, html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); const e = t.content.firstElementChild; parent.append(e); return e; };
const text = (e, s) => { if (e && e.textContent !== s) e.textContent = s; };

// ---------- 마당에 늘 있는 것 ----------
/** 미니맵 확대 단계(m): 세계 전체에서 집 둘레까지 */
/** 습격까지 걸리는 시간(초). 게임의 첫 간격과 같다 */
const RAID = 600;
const RANGES = [WORLD, 4000, 1500, 500];
function clockPiece() {
  const R = 74, el = add(hud, `<button class="clock" type="button" aria-label="World map">
    <svg viewBox="0 0 204 226"><g stroke="${INK}" stroke-width="5" stroke-linejoin="round">
      <path d="M42 194l-13 22M162 194l13 22" stroke-width="13" stroke-linecap="round"/>
      <g class="bells"><g class="bell minus"><path d="M22 66Q14 22 62 18 82 20 84 34z" fill="#ffc93a"/><path class="sign" d="M39 40h21" transform="rotate(-27 49.5 40)"/></g><g class="bell plus"><path d="M182 66q8-44-40-48-20 2-22 16z" fill="#ffc93a"/><path class="sign" d="M144 40h21M154.500 29.500v21" transform="rotate(27 154.5 40)"/></g><path class="hammer" d="M98 34V14h-9V6h26v8h-9v20z" fill="#fffdf8"/></g>
      <circle class="body" cx="102" cy="126" r="91" fill="#e23b30"/><circle cx="102" cy="126" r="${R + 5}" fill="#83bfee"/></g>
      <circle class="track" cx="102" cy="126" r="83" fill="none" stroke="#a3231b" stroke-width="8"/>
      <circle class="left" cx="102" cy="126" r="83" fill="none" stroke="#fffdf8" stroke-width="8" pathLength="1" stroke-dasharray="1 1" transform="rotate(-90 102 126)"/>
      <svg x="${102 - R}" y="${126 - R}" width="${2 * R}" height="${2 * R}" viewBox="${-R} ${-R} ${2 * R} ${2 * R}"><clipPath id="dial"><circle r="${R}"/></clipPath><g clip-path="url(#dial)"><g class="mini"></g><path class="cone" d="M0 0L-13-74H13z" fill="#fff" opacity=".72" stroke="${INK}" stroke-width="1.500"/><g class="dots"></g></g></svg>
    </svg><span class="key">M</span><span class="nap">Zz</span></button>`);
  // 습격 알람: 글자판을 누르면 끄고 켜고, R로 검기를 쏘면 1분씩 당겨 바로 부른다
  const when = add(hud, `<button class="cloth raidin" type="button"><span class="lane"><em></em><span class="home">${I.house}</span><span class="gob">${GOBLIN}</span></span><span class="key">Z</span></button>`);
  when.onclick = () => { flipAlarm(); when.blur(); };
  const slash = now === 'yard' ? slashPiece(when) : null;
  const dots = $('.dots', el), mini = $('.mini', el);
  const draw = () => {
    const range = RANGES[S.mapZoom], r = R * .93 * (WORLD / range) ** SPREAD, edge = R - 9;
    mini.innerHTML = land(r, false);
    dots.innerHTML = waiting().filter(t => t.r < REACH() || t.icon === 'castle' || t.icon === 'demon').map(t => { let [x, y] = place(t.deg, t.r, r); const far = Math.hypot(x, y), s = t.kind === 'place' ? 17 : 13; if (far > edge) { if (t.icon !== 'castle' && t.icon !== 'demon') return ''; x *= edge / far; y *= edge / far; } return `<g transform="translate(${x - s / 2} ${y - s / 2})"><svg width="${s}" height="${s}" viewBox="0 0 40 40">${I[t.icon ?? t.kind].replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg></g>`; }).join('') + `<svg x="-9" y="-9" width="18" height="18" viewBox="0 0 40 40">${I.house.replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>`;
  };
  // 종이 곧 확대·축소 단추다: 왼쪽 종은 멀리, 오른쪽 종은 가까이
  const bell = (cls, name, d) => {
    const art = $('.bell.' + cls, el), b = add(hud, `<button class="chime ${cls}" type="button" aria-label="${name}"></button>`);
    b.onclick = () => { zoom(d); b.blur(); };
    b.onpointerenter = () => art.classList.add('hot'); b.onpointerleave = () => art.classList.remove('hot', 'hit');
    b.onpointerdown = () => art.classList.add('hit'); b.onpointerup = () => art.classList.remove('hit');
    return on => { b.disabled = !on; art.classList.toggle('end', !on); };
  };
  const canOut = bell('minus', 'Zoom out', -1), canIn = bell('plus', 'Zoom in', 1);
  const zoom = d => { S.mapZoom = Math.max(0, Math.min(RANGES.length - 1, S.mapZoom + d)); canIn(S.mapZoom < RANGES.length - 1); canOut(S.mapZoom > 0); draw(); };
  // 게임에서는 마우스가 조준에 잡혀 커서가 없다. 종에 새긴 기호가 곧 키(−, +)이고, 누르면 그 종이 튄다
  S.zoomMap = d => { const art = $(d > 0 ? '.bell.plus' : '.bell.minus', el); zoom(d); art.classList.remove('ding'); art.getBoundingClientRect(); art.classList.add('ding'); };
  zoom(0);
  el.onclick = () => go('map');
  return () => {
    const f = Math.min(1, Math.max(0, S.raid / RAID)), at = 1 - f, near = slash?.(at) ?? at;
    when.style.setProperty('--at', near.toFixed(4));
    $('.left', el).setAttribute('stroke-dasharray', `${f} 1`);
    $('.cone', el).setAttribute('transform', `rotate(${S.aim})`);
    const rung = S.rung > 0, off = !S.alarm && !rung;
    el.classList.toggle('ring', rung || (S.alarm && S.raid < 10)); el.classList.toggle('off', off);
    when.classList.toggle('soon', rung || (S.alarm && S.raid <= 60)); when.classList.toggle('off', off); when.classList.toggle('wake', rung);
    when.setAttribute('aria-pressed', S.alarm); when.setAttribute('aria-label', off ? 'Turn the raid alarm on' : 'Turn the raid alarm off');
  };
}

/** 습격 고블린 얼굴: 알람을 끄면 눈을 감고, 울리면 입을 벌린다. */
const GOBLIN = `<svg viewBox="-3 1 46 36"><g stroke="${INK}" stroke-width="2.600" stroke-linejoin="round" stroke-linecap="round"><path d="M10 16L-1 9q2 12 12 14zM30 16l11-7q-2 12-12 14z" class="skin"/><path d="M8 19Q8 4 20 4t12 15q0 15-12 15T8 19z" class="skin"/><g class="open"><circle cx="15" cy="18" r="4" fill="#fff"/><circle cx="25.500" cy="18" r="4" fill="#fff"/><path d="M16.500 18h.1M27 18h.1" stroke-width="3.600"/><path d="M10.500 11l6 2.500M30 11l-6 2.500"/></g><path class="shut" d="M11 18q4 3 8 0M22 18q4 3 8 0" fill="none"/><path class="grin" d="M14 25q6 3 12 0-1 5-6 5t-6-5z" fill="#fff"/><path class="roar" d="M13 24q7 2 14 0 0 8-7 8t-7-8z" fill="#a3231b"/></g></svg>`;
/** 끄면 고블린이 출발점으로 돌아가 잔다. 켜면 거기서부터 다시 온다(켜자마자 습격이 오지 않게). */
function flipAlarm() { if (S.rung > 0) return; S.alarm = !S.alarm; S.raid = RAID; }
/** 검사의 대검과 검기. 색은 게임의 검기와 같은 하늘색이다. */
const BLADE = `<svg viewBox="0 0 24 34"><g stroke="${INK}" stroke-width="2.600" stroke-linejoin="round"><path d="M8 24V6l4-5 4 5v18z" fill="#33477f"/><path d="M8 9h8M8 14h8" stroke="#ffc93a" stroke-width="2.600"/><path d="M8 24V6l4-5 4 5v18z" fill="none"/><path d="M4 23h16v4H4z" fill="#ffc93a"/><path d="M10 27h4v6h-4z" fill="#a9652f"/></g></svg>`;
const WAVE = `<svg viewBox="0 0 44 38"><path d="M20 5h20M14 19h28M20 33h20" stroke="#7ad8ff" stroke-width="3.500" stroke-linecap="round" opacity=".8"/><path d="M27 1Q-15 19 27 37 15 19 27 1z" fill="#35bfff" stroke="${INK}" stroke-width="2.600" stroke-linejoin="round"/><path d="M13 12Q3 19 13 26 7 19 13 12z" fill="#fff"/></svg>`;
/** R을 누를 때마다 검기 하나: 맞은 고블린이 화나서 1분만큼 집으로 뛴다. 알람을 꺼 두었어도 되고, 집에 닿으면 습격이다. */
function slashPiece(when) {
  const lane = $('.lane', when), gob = $('.gob', when), SWING = .07, HIT = .2, waves = [];
  when.classList.add('right');
  const blade = add(lane, `<span class="bait blade">${BLADE}</span>`), pop = add(lane, `<svg class="pop" viewBox="0 0 40 24"><path d="M20 1l3 7 8-3-4 7 7 5-9 0-2 6-5-5-8 3 3-7-7-5 8-1z" fill="#ffc93a"/></svg>`);
  const el = add(hud, `<button class="call" type="button" aria-label="Bring the raid one minute closer"><span class="key">R</span></button>`);
  let swing = 9, hurt = 9, pos = null, last = performance.now();
  const x = () => 14 + pos * 66;
  S.slash = () => {
    // 이미 날아가는 검기까지 더해 집에 닿으면 더 쏘지 않는다
    if (S.rung > 0 || S.raid - waves.filter(w => !w.done).length * 60 <= 0) return;
    swing = 0; waves.push({ t: 0, done: false, el: add(lane, `<span class="wave">${WAVE}</span>`) });
  };
  el.onclick = () => { S.slash(); el.blur(); };
  return at => {
    const t = performance.now(), dt = Math.min(.1, (t - last) / 1000); last = t;
    pos ??= at; swing += dt; hurt += dt;
    for (const w of [...waves]) {
      w.t += dt;
      const k = (w.t - SWING) / (HIT - SWING);
      if (k >= 1 && !w.done) {
        w.done = true; S.raid = Math.max(0, S.raid - 60); hurt = 0;
        pop.style.left = `${x()}px`; gob.classList.remove('struck'); gob.getBoundingClientRect(); gob.classList.add('struck');
        const note = add(lane, `<b class="minus num">-1 min</b>`); note.style.left = `${x() - 4}px`; setTimeout(() => note.remove(), 800);
      }
      w.el.style.opacity = k < 0 ? 0 : Math.max(0, 1 - Math.max(0, k - 1) / 1.2);
      w.el.style.transform = `translate(${80 + (x() + 8 - 80) * Math.min(k, 1) - Math.max(0, k - 1) * 14}px, 0) scale(${.7 + .4 * Math.min(1, k)})`;
      if (k > 2.2) { w.el.remove(); waves.splice(waves.indexOf(w), 1); }
    }
    const s = Math.min(1, swing / SWING), back = Math.min(1, Math.max(0, (swing - HIT) / .18));
    blade.style.transform = `rotate(${12 + (1 - back) * (40 - 128 * s)}deg) scale(${1 + .3 * (1 - back)})`; blade.style.setProperty('--glow', 1 - back);
    if (hurt > .12) pos += (at - pos) * (1 - Math.exp(-11 * dt));      // 맞고 움찔한 다음 뛴다
    const run = Math.abs(at - pos) > .012;
    pop.classList.toggle('on', hurt < .22);
    when.classList.toggle('dash', run && hurt > .12); when.classList.toggle('mad', hurt < .8); when.classList.toggle('awake', hurt < .8 || S.rung > 0);
    return S.rung > 0 ? Math.max(pos, at) : pos;
  };
}

function linePiece() {
  const el = add(hud, `<div class="line">${svg('0 0 640 150', `<path d="M170 12Q330 42 470 21T646 16" fill="none" stroke="${INK}" stroke-width="8"/><path d="M170 12Q330 42 470 21T646 16" fill="none" stroke="#fffdf8" stroke-width="3.500"/><circle cx="170" cy="12" r="9" fill="#ffc93a" stroke="${INK}" stroke-width="4"/>`, 'width="640" height="150"')}</div>`);
  const items = [
    ['skills', 'Skills', 'T', I.quilt, () => go('skills')], ['relics', 'Relics', 'C', I.shelf, () => go('relics')],
    ['paws', 'Spirits', 'G', I.paw, () => { S.paws = !S.paws; }],
  ];
  const pegs = {};
  items.forEach(([id, name, key, icon, act], i) => {
    const b = pegs[id] = add(el, `<button class="peg" type="button" style="left:${187 + i * 81}px;top:${[25, 32, 29][i]}px"><i>${icon}</i><b>${name}</b><span class="n" hidden></span><span class="key">${key}</span></button>`);
    b.onclick = act;
  });
  const purse = add(el, `<div class="purse">${svg('0 0 200 96', `<path d="M5 9Q100 25 195 7Q191 48 196 86Q172 93 148 87T100 88T52 87T4 88Q9 48 5 9z" fill="#1d1420" opacity=".55" transform="translate(0 5)"/><path class="towel" d="M5 9Q100 25 195 7Q191 48 196 86Q172 93 148 87T100 88T52 87T4 88Q9 48 5 9z" fill="#fffdf8"/><path d="M7 72Q30 77 52 73T100 74T148 73T194 72" fill="none" stroke="#ffc93a" stroke-width="7"/><path d="M5 9Q100 25 195 7Q191 48 196 86Q172 93 148 87T100 88T52 87T4 88Q9 48 5 9z" fill="none" stroke="${INK}" stroke-width="3.500" stroke-linejoin="round"/>`)}<em></em><em></em><span class="coin">${COIN}</span><strong class="num"></strong><small class="num"></small></div>`);
  let shown = S.shown ?? S.gold;
  if (S.gold - shown > 150) purse.classList.add('bump');      // 날아갔다 벌어 온 돈이 얹히면 천이 출렁인다
  return () => {
    shown += (S.gold - shown) * .08; if (Math.abs(S.gold - shown) < 2) shown = S.gold; S.shown = shown;
    text($('strong', purse), short(shown));
    text($('small', purse), `+${short(HEROES.reduce((a, h) => a + h.rate, 0))} a second`);
    const n = buyable().length, r = S.fresh.size;
    for (const [id, k] of [['skills', n], ['relics', r]]) { const q = $('.n', pegs[id]); q.hidden = !k; text(q, String(k)); pegs[id].classList.toggle('new', id === 'relics' && k > 0); }
    pegs.paws.classList.toggle('off', !S.paws); pegs.paws.setAttribute('aria-pressed', S.paws);
  };
}

/** 고양이 얼굴: 평소엔 반쯤 감은 눈, 고르면(.joined) 눈을 뜨고, 모으는 동안(.wiggle) 씰룩거린다. */
const CAT = `<svg class="cat" viewBox="19 12 112 128" aria-hidden="true"><image href="img/cat.webp" width="160" height="160"/><clipPath id="catEyes"><circle cx="50.500" cy="71" r="17"/><circle cx="87.500" cy="73" r="17"/></clipPath><g class="lids"><g clip-path="url(#catEyes)"><path d="M30 50H72V72Q50 67 30 73zM68 50H108V75Q88 69 68 74z" fill="#f59a3c"/><path d="M30 73Q50 67 72 72M68 74Q88 69 108 75" fill="none" stroke="${INK}" stroke-width="3.500"/></g></g></svg>`;
const TEAM = { 1: '', 2: 'Two at once!', 3: 'Three for One', 4: 'All Together' };
function bedsPiece() {
  const el = add(hud, `<div class="beds"></div>`), raid = now === 'raid', team = add(hud, `<div class="team"></div>`), beds = {};
  for (const h of HEROES) {
    const b = beds[h.id] = add(el, `<button class="bed" type="button" style="--c:${FABRIC[h.id]};--f:var(--f-${h.id})" aria-label="${h.name}"><span class="in"><img src="img/${h.id}.png" alt=""><span class="quilt"></span></span><span class="key">${h.key}</span><span class="t num"></span><span class="zz" hidden>Zz</span><span class="tip"></span></button>`);
    b.onclick = () => pickHero(h.id);
  }
  const cat = add(el, `<button class="bed awake" type="button" style="--c:#ffe3bd;--f:var(--f-cat);margin-left:14px" aria-label="Cat"><span class="in">${CAT}<span class="quilt"></span></span><span class="key">5</span><span class="tip"></span></button>`);
  cat.hidden = raid; cat.onclick = pickCat;
  return () => {
    cat.classList.toggle('joined', S.cat); cat.classList.toggle('wiggle', S.cat && S.charging); cat.setAttribute('aria-pressed', S.cat);
    text($('.tip', cat), S.cat ? 'The cat runs the next shot' : 'Cat: click to send it out');
    for (const h of HEROES) {
      const b = beds[h.id], z = h.id === S.main ? 0 : S.sleep[h.id] ?? 0, m = h.id === S.main, j = S.joined.has(h.id);
      b.classList.toggle('main', m); b.classList.toggle('awake', !z); b.classList.toggle('joined', j);
      b.style.setProperty('--sleep', z); $('.zz', b).hidden = !z;
      text($('.t', b), z ? String(Math.ceil(z * h.cool)) : '');
      text($('.tip', b), m ? `${h.name}: +${h.rate} gold a second` : z ? `${h.name} is still asleep` : j ? `${h.name} joins the next shot` : `${h.name}: click to join, hold to play`);
    }
    text(team, S.joined.size ? TEAM[S.joined.size + 1] : '');
  };
}
function pickCat() { S.cat = !S.cat; S.joined.clear(); }
function pickHero(id) {
  S.cat = false;
  if (id === S.main) { S.joined.clear(); return; }
  if (S.sleep[id]) return;
  if (S.joined.has(id)) S.joined.delete(id); else S.joined.add(id);
}

// ---------- 마당: 누르면 모으고 떼면 날아간다 ----------
function yardScreen() {
  world.className = '';
  const ticks = [clockPiece(), linePiece(), bedsPiece()];
  const aim = add(hud, `<div class="aim">${svg('-60 -60 120 120', `<circle class="ringbg" r="34" fill="none" stroke="${INK}" stroke-width="15" opacity="0"/><circle class="ring" r="34" fill="none" stroke="#ffc93a" stroke-width="9" pathLength="1" stroke-dasharray="0 1" transform="rotate(-90)"/><g stroke="${INK}" stroke-width="7" stroke-linecap="round"><path d="M-15 0h-7M15 0h7M0-15v-7M0 15v7"/><circle r="3"/></g><g stroke="#fff" stroke-width="3" stroke-linecap="round"><path d="M-15 0h-7M15 0h7M0-15v-7M0 15v7"/><circle r="2" fill="#fff"/></g>`)}</div>`);
  let from = 0, charge = 0;
  const down = e => { if (e.button) return; world.setPointerCapture?.(e.pointerId); from = performance.now(); };
  const up = () => { if (!from) return; from = 0; const c = Math.max(.25, charge); charge = 0; go('flight', { charge: c }); };
  const move = e => { const r = world.getBoundingClientRect(); S.aim = 62 + ((e.clientX - r.left) / r.width - .5) * 80; };
  world.onpointerdown = down; world.onpointerup = up; world.onpointermove = move; world.onpointercancel = () => { from = 0; charge = 0; };
  return dt => {
    if (from) charge = Math.min(1, (performance.now() - from) / 1100);
    S.charging = !!from;
    $('.ring', aim).setAttribute('stroke-dasharray', `${charge} 1`); $('.ringbg', aim).setAttribute('opacity', charge ? 1 : 0);
    $('.ring', aim).setAttribute('stroke', charge >= 1 ? '#fff' : '#ffc93a'); aim.classList.toggle('full', charge >= 1);
    for (const h of HEROES) if (S.sleep[h.id]) S.sleep[h.id] = Math.max(0, S.sleep[h.id] - dt / h.cool);
    ticks.forEach(t => t(dt));
  };
}

// ---------- 비행: 줄자만 남는다 ----------
function flightScreen({ charge = 1 } = {}) {
  world.className = 'fly';
  const crew = S.joined.size, goal = Math.floor((2700 + crew * 520) * (.45 + .55 * charge) * (.97 + Math.random() * .1)), before = S.best;
  const clock = clockPiece(), beds = bedsPiece(), el = add(hud, `<div class="tape"><canvas></canvas><strong class="num"></strong><span class="num"></span></div>`), gain = add(hud, `<div class="gain num"></div>`), c = $('canvas', el);
  $('.beds').style.opacity = 0;
  let t = 0, done = false;
  return dt => {
    t += dt; const f = Math.min(1, t / 3.6), d = goal * (1 - (1 - f) ** 1.7), kills = Math.floor(d / 11), gold = Math.floor(d * .4 * (1 + crew));
    const { g, X, top, h, W } = drawTape(c, d, 1600, { top: 10, band: 34 });
    for (const m of [200, 1500, 4000, 7500]) if (X(m) > 6 && X(m) < W - 6) pinFlag(g, X(m), top, h, '#2f66d0');
    if (X(before) < W - 30 && X(before) > 30) pinFlag(g, X(before), top, h, '#e23b30');
    g.fillStyle = INK; g.beginPath(); g.moveTo(W / 2 - 13, 0); g.lineTo(W / 2 + 13, 0); g.lineTo(W / 2, 22); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(W / 2 - 7, 2); g.lineTo(W / 2 + 7, 2); g.lineTo(W / 2, 15); g.fill();
    text($('strong', el), metres(d)); text($('span', el), d > before ? 'New best!' : `${kills} down, best in ${metres(before - d)}`);
    text(gain, '+' + short(gold)); clock(); beds();
    if (f >= 1 && !done) {
      done = true;
      for (const id of S.joined) S.sleep[id] = 1; S.joined.clear(); S.cat = false;
      setTimeout(() => {
        if (now !== 'flight') return;
        S.gold += gold;
        if (goal > before) { S.best = goal; go('best', { d: goal, before, kills, gold }); } else go('yard');
      }, 900);
    }
  };
}

// ---------- 스킬: 흰 바탕에 색 테두리 ----------
const FX = { power: 'Power', halfWidth: 'Width', keep: 'Power kept per hit', pierceKeep: 'Power kept per hit', radius: 'Blast radius', chargeTime: 'Charge time', goldMult: 'Gold', flightSpeed: 'Flight speed', sway: 'Aim sway', hitRange: 'Attack range', cooldownMult: 'Team cooldown', size: 'Team attack size', gold: 'Team gold', hp: 'House toughness', chance: 'Crit chance', damage: 'Crit damage', time: 'Blessing time', speed: 'Speed', range: 'Range', allyInterval: 'Ally delay' };
function effectRows(n) {
  return n.fx.slice(0, 3).map(([stat, op, v]) => {
    const key = stat.split('.').pop(), l = lv(n.id), name = FX[key];
    if (!name || typeof v !== 'number') return '';
    const f = k => op === 'mul' ? '×' + (v ** k).toFixed(2) : (v < 0 ? '-' : '+') + (Math.abs(v) < 1 ? Math.round(Math.abs(v) * k * 100) + '%' : +(Math.abs(v) * k).toFixed(1));
    return `<div><span>${name}</span><b class="num">${f(l)}${l < n.max ? ` <em>&rarr; ${f(l + 1)}</em>` : ''}</b></div>`;
  }).join('');
}
const VIEWS = { all: [.5, .5, 1], sword: [-.3, -2.85, 2.3], archer: [4.4, .5, 2.45], mage: [.9, 3.6, 2.4], priest: [-3.6, 0, 2.45], house: [-3.4, 3.9, 2.45] };
const KIDS = id => NODES.filter(n => n.req.includes(id));
/** 집에서 이 조각까지 거쳐 온 조각들(자신 포함) */
const trail = n => { const out = []; for (let x = n; x; x = BY_ID[x.req[0]]) out.push(x); return out; };
function skillsScreen({ view = S.main } = {}) {
  const C = 116, page = add(screen_, `<div class="page skills"><div class="top"><button class="out" type="button">Back <span class="key">Esc</span></button><h2>Skills</h2><span class="sub"></span><div class="money"><i>${COIN}</i><b class="num"></b></div></div>
    <div class="quiltmap"><svg preserveAspectRatio="xMidYMid slice"></svg></div><div class="heroes"></div><aside class="cloth side"></aside></div>`);
  $('.out', page).onclick = () => go('yard');
  const map = $('.quiltmap', page), sheet = $('svg', map), side = $('.side', page), tabs = $('.heroes', page);
  sheet.innerHTML = `<g class="straps"></g><g transform="translate(0 -8)"><rect x="-39" y="-39" width="78" height="78" rx="13" fill="#fffdf8" stroke="${INK}" stroke-width="5"/><svg x="-32" y="-34" width="64" height="64" viewBox="0 0 40 40">${I.house.replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg></g><g class="patches"></g>`;
  const patches = $('.patches', sheet), straps = $('.straps', sheet), els = {};
  for (const n of NODES) {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); els[n.id] = g; g.setAttribute('transform', `translate(${n.x * C} ${n.y * C})`); g.dataset.id = n.id; patches.append(g);
    g.addEventListener('pointerenter', () => tie(n)); g.addEventListener('pointerleave', () => tie(BY_ID[S.node]));
  }
  // 배운 것은 흰 바탕에 영웅 색 테두리, 열렸지만 안 배운 것은 회색 테두리, 잠긴 것은 흐리게 바탕에 묻힌다. 지금 살 수 있는 것만 초록 화살표가 붙는다.
  const draw = n => {
    const st = status(n), l = lv(n.id), on = l > 0, lock = st === 'locked', can = st === 'can', tag = short(price(n)), w = 30 + tag.length * 9;
    const size = Math.max(10, Math.min(14, 14 * 12.5 / n.name.length));      // 긴 이름은 옆 칸을 덮지 않게 작게
    els[n.id].setAttribute('class', `patch ${st}${on ? ' on' : ''}${S.node === n.id ? ' sel' : ''}`);
    els[n.id].innerHTML = `<rect x="-50" y="-50" width="100" height="100" fill="transparent"/><g transform="translate(0 -8)"><g class="lift"><rect class="ring" x="-44" y="-44" width="88" height="88" rx="17"/>
      <rect x="-39" y="-39" width="78" height="78" rx="13" fill="${lock ? '#f0f3f9' : on ? FABRIC[n.b] : '#c2cee3'}" stroke="${lock ? '#cbd5e6' : INK}" stroke-width="${lock ? 2.5 : 4}"/>
      ${lock ? '' : `<rect x="-31" y="-31" width="62" height="62" rx="7" fill="${on ? '#fff' : '#eef2fa'}"/>`}<g class="art">${skillIcon(n.id, -28, on && n.max > 1 ? -31 : -28, 56)}</g>
      ${on && n.max > 1 ? `<rect x="-27" y="21" width="54" height="8" rx="4" fill="#c6d0e4"/><rect x="-27" y="21" width="${54 * l / n.max}" height="8" rx="4" fill="${st === 'max' ? '#2f9e48' : INK}"/>` : ''}
      ${can ? `<g class="up"><g class="far"><circle cx="33" cy="-33" r="17" fill="#2fb350" stroke="${INK}" stroke-width="4"/><path d="M33-24V-41M25-34l8-8 8 8" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></g><g class="close"><rect x="${-w / 2}" y="-46" width="${w}" height="22" rx="11.500" fill="#2fb350" stroke="${INK}" stroke-width="3.500"/><path d="M${-w / 2 + 13}-29.500v-10M${-w / 2 + 8}-35.500l5-5 5 5" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><text x="${-w / 2 + 23}" y="-30">${tag}</text></g></g>` : ''}
      <text class="lab" y="51" style="font-size:${size}px">${n.name}</text></g></g>`;
  };
  /** 줄: 배운 곳은 영웅 색, 다음에 배울 곳은 회색, 아직 먼 곳은 가늘고 흐리다. 고른 조각은 집까지 노란 길이 나고, 막힌 데는 빨갛다. */
  function tie(focus, fresh) {
    const route = new Set(focus ? trail(focus).map(n => n.id) : []), layers = ['', '', '', ''];
    for (const n of NODES) {
      const p = BY_ID[n.req[0]] ?? { x: 0, y: 0 }, d = `M${p.x * C} ${p.y * C - 8}L${n.x * C} ${n.y * C - 8}`, on = lv(n.id) > 0, next = open(n), hot = route.has(n.id), kid = focus && n.req[0] === focus.id;
      const line = (w, c, extra = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" ${extra}/>`;
      if (hot) layers[3] += line(23, INK) + line(15, on ? '#ffc93a' : '#ff5b4d');
      else if (kid) layers[2] += line(17, INK) + line(10, '#ffe9a8');
      else if (on) layers[2] += line(20, INK) + line(13, FABRIC[n.b]);
      else if (next) layers[1] += line(7, '#93a5c8');
      else layers[0] += line(4, '#d3dbea');
      if (fresh === n.id) layers[3] += line(15, '#fff', 'pathLength="1" class="pullthrough"');
    }
    straps.innerHTML = layers.join('');
  }
  function panel() {
    const n = BY_ID[S.node], list = buyable().sort((a, b) => price(a) - price(b)).filter(x => x !== n).slice(0, n ? 3 : 9);
    const st = n && status(n), miss = n && n.req.find(r => !lv(r));
    const kin = n && KIDS(n.id), bit = (x, cls) => `<button type="button" class="bit ${cls} ${status(x)}" data-go="${x.id}" style="--f:${lv(x.id) ? CSS_FABRIC(x.b) : 'var(--cotton)'}" title="${x.name}" aria-label="${x.name}">${svg('-4 -4 72 72', `<circle cx="32" cy="32" r="33" fill="#fffdf8"/>${skillIcon(x.id, 6, 6, 52)}`)}</button>`;
    side.innerHTML = (n ? `<div class="chain" style="--rows:${Math.max(1, kin.length)}"><span class="from">${n.req.length ? bit(BY_ID[n.req[0]], '') : `<span class="bit home">${I.house}</span>`}</span><i></i>${bit(n, 'me')}${kin.length ? `<i></i><span class="kids">${kin.map(x => bit(x, '')).join('')}</span>` : ''}</div>
      <h3>${n.name}</h3><div class="lv">${n.max > 1 ? Array.from({ length: n.max }, (_, i) => `<i class="${i < lv(n.id) ? 'on' : ''}"></i>`).join('') : ''}<b class="num">${lv(n.id)} / ${n.max}</b></div><p>${n.desc}</p><div class="fx">${effectRows(n)}</div>
      <button class="big buy" type="button" ${st === 'can' ? '' : 'disabled'}>${st === 'max' ? 'Max level' : st === 'locked' ? 'Locked' : `Upgrade <span class="coin">${COIN}</span><span class="num">${short(price(n))}</span>`}</button>
      ${st === 'locked' ? `<button class="plain to" type="button" style="margin-top:9px">Needs ${BY_ID[miss].name}</button>` : ''}` : `<h3 style="margin-bottom:10px">Ready to upgrade</h3>`)
      + (list.length ? `<div class="next" style="${n ? '' : 'margin-top:0'}">${n ? '<h4>Also ready</h4>' : ''}${list.map(x => `<button type="button" data-go="${x.id}">${svg('0 0 64 64', skillIcon(x.id))}<span>${x.name}</span><b class="num">${short(price(x))}</b></button>`).join('')}</div>` : '');
    const buy = $('.buy', side); if (buy) hold(buy, () => sew(BY_ID[S.node]));
    const to = $('.to', side); if (to) to.onclick = () => select(miss);
    $$('[data-go]', side).forEach(b => { b.onclick = () => select(b.dataset.go, true); if (b.classList.contains('bit')) { b.onpointerenter = () => tie(BY_ID[b.dataset.go]); b.onpointerleave = () => tie(BY_ID[S.node]); } });
    text($('.money b', page), short(S.gold)); text($('.sub', page), `Lv ${levelSum()}`);
    tabs.innerHTML = [['all', I.quilt, 'All skills'], ...HEROES.map(h => [h.id, `<span class="pic"><img src="img/${h.id}.png" alt=""></span>`, h.name]), ['house', I.house, 'House and raid toys']].map(([id, pic, name]) => {
      const k = id === 'all' ? buyable().length : id === 'house' ? buyable('house').length + buyable('item').length : buyable(id).length;
      return `<button type="button" data-v="${id}" title="${name}" aria-label="${name}" aria-pressed="${id === cur}" style="--c:${FABRIC[id] ?? '#fffdf8'}">${pic}${k ? `<span class="n num">${k}</span>` : ''}</button>`;
    }).join('');
    $$('button', tabs).forEach(b => { b.onclick = () => look(b.dataset.v); });
  }
  function sew(n) {
    if (status(n) !== 'can') return false;
    S.gold -= price(n); S.levels[n.id] = lv(n.id) + 1; NODES.forEach(draw); const e = els[n.id]; e.classList.add('sewn'); tie(n, lv(n.id) === 1 && n.id); panel(); return status(n) === 'can';
  }
  function select(id, show) { S.node = id; NODES.forEach(draw); tie(BY_ID[id]); panel(); if (show && cam.s > 1.3) { to = { x: BY_ID[id].x, y: BY_ID[id].y, s: cam.s }; } }
  // 보는 자리: 107개가 다 들어오는 크기가 1
  let cur = view, cam = { x: 0, y: 0, s: 1 }, to;
  const look = v => { cur = v; const [x, y, s] = VIEWS[v]; to = { x, y, s }; panel(); };
  [cam.x, cam.y, cam.s] = VIEWS[view]; to = { ...cam };
  const unit = () => 654 / (13.3 * C) * cam.s;            // 한 칸 = 화면 몇 px
  let drag = null;
  map.onpointerdown = e => { if (e.button) return; drag = { x: e.clientX, y: e.clientY, moved: false, id: e.target.closest('.patch')?.dataset.id }; map.setPointerCapture(e.pointerId); };
  map.onpointermove = e => {
    if (!drag) return; const k = scale * unit() * C, dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true; map.classList.add('drag'); cam.x -= dx / k; cam.y -= dy / k; to = { ...cam }; drag.x = e.clientX; drag.y = e.clientY;
  };
  map.onpointerup = () => { if (drag && !drag.moved && drag.id) { if (S.node === drag.id) sew(BY_ID[drag.id]); else select(drag.id); } drag = null; map.classList.remove('drag'); };
  map.addEventListener('wheel', e => {
    e.preventDefault(); const r = map.getBoundingClientRect(), k = scale * unit() * C, mx = (e.clientX - r.left - r.width / 2) / k, my = (e.clientY - r.top - r.height / 2) / k, s = Math.min(3.4, Math.max(1, to.s * (e.deltaY < 0 ? 1.18 : 1 / 1.18))), q = 1 - to.s / s;
    to = s === 1 ? { x: .5, y: .5, s } : { x: to.x + mx * q, y: to.y + my * q, s };
  }, { passive: false });
  NODES.forEach(draw); tie(BY_ID[S.node]); panel();
  keys = e => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code];
    if (e.code === 'Enter' && S.node && !e.target.closest?.('button')) sew(BY_ID[S.node]);
    if (!d) return; e.preventDefault();
    const n = BY_ID[S.node] ?? { x: 0, y: 0 };
    const best = NODES.filter(o => (o.x - n.x) * d[0] + (o.y - n.y) * d[1] > 0).sort((a, b) => dist(a) - dist(b))[0];
    function dist(o) { const f = (o.x - n.x) * d[0] + (o.y - n.y) * d[1], s = Math.abs((o.x - n.x) * d[1]) + Math.abs((o.y - n.y) * d[0]); return f + s * 2.4; }
    if (best) select(best.id, true);
  };
  return () => {
    for (const k of ['x', 'y', 's']) cam[k] += (to[k] - cam[k]) * .2;
    const u = unit(), w = 850 / u, h = 654 / u; sheet.setAttribute('viewBox', `${cam.x * C - w / 2} ${cam.y * C - h / 2} ${w} ${h}`); sheet.classList.toggle('near', cam.s > 1.45);
  };
}
/** 누르고 있으면 계속 산다 */
function hold(b, act) {
  let t; const stop = () => { clearTimeout(t); removeEventListener('pointerup', stop); };
  b.onclick = e => { if (!e.detail) act(); };
  b.onpointerdown = e => { if (e.button || b.disabled) return; stop(); let wait = 380; addEventListener('pointerup', stop); const step = () => { if (act()) { t = setTimeout(step, wait); wait = Math.max(70, wait * .75); } }; step(); };
}

// ---------- 유물 선반 ----------
const TIER = { common: ['Common', '#dfe6f3'], rare: ['Rare', '#74c6ff'], epic: ['Heroic', '#cf9cff'], legendary: ['Legendary', '#ffc93a'] };
const RELIC_SETS = { all: () => true, have: r => S.owned.has(r.id), miss: r => !S.owned.has(r.id) };
function relicsScreen() {
  let only = 'all';
  const page = add(screen_, `<div class="page"><div class="top"><button class="out" type="button">Back <span class="key">Esc</span></button><h2>Relic shelf</h2><span class="sub num">${S.owned.size} of ${RELICS.length} found</span></div><div class="wall"><div class="chips"></div><div class="all"></div></div><aside class="cloth side"></aside></div>`);
  $('.out', page).onclick = () => go('yard');
  const side = $('.side', page), T = t => RELICS.filter(r => r.tier === t);
  const thing = (r, s) => `<button type="button" class="thing${S.owned.has(r.id) ? '' : ' miss'}${r.id === S.relic ? ' sel' : ''}${RELIC_SETS[only](r) ? '' : ' dim'}" data-id="${r.id}" style="--s:${s}px" aria-label="${r.name}"><img src="relics/${r.id}.svg" alt="">${S.fresh.has(r.id) ? '<span class="new">New</span>' : ''}</button>`;
  const cap = (t, x) => { const all = T(t); return `<span class="cap num" style="left:${x}px">${TIER[t][0]} ${all.filter(r => S.owned.has(r.id)).length}/${all.length}</span>`; };
  const draw = () => {
    $('.chips', page).innerHTML = [['all', 'Everything'], ['have', 'Found'], ['miss', 'Still missing']].map(([k, n]) => `<button class="plain" type="button" data-k="${k}" aria-pressed="${k === only}">${n}</button>`).join('');
    const c = T('common');
    $('.all', page).innerHTML = `<div class="halves">${['legendary', 'epic'].map(t => `<div class="shelf ${t}">${T(t).map(r => thing(r, 82)).join('')}${cap(t, 14)}</div>`).join('')}</div>
      <div class="shelf rare">${T('rare').map(r => thing(r, 80)).join('')}${cap('rare', 18)}</div><div class="shelf">${c.slice(0, 10).map(r => thing(r, 78)).join('')}${cap('common', 18)}</div><div class="shelf">${c.slice(10).map(r => thing(r, 78)).join('')}</div>`;
    $$('[data-k]', page).forEach(b => { b.onclick = () => { only = b.dataset.k; draw(); }; });
    $$('.thing', page).forEach(b => { b.onclick = () => { S.relic = b.dataset.id; S.fresh.delete(S.relic); draw(); }; });
    const r = RELICS.find(x => x.id === S.relic), have = S.owned.has(r.id), t = TARGETS.find(x => x.id === r.at);
    side.innerHTML = `<div class="stand${have ? '' : ' miss'}" style="--f:${TIER[r.tier][1]}"><img src="relics/${r.id}.svg" alt=""></div><h3>${r.name}</h3><span class="tier" style="--t:${TIER[r.tier][1]}">${TIER[r.tier][0]}</span>
      <p style="font-weight:800;font-size:18px">${r.desc}</p><p style="margin-top:9px">${have ? r.lore || 'On the shelf and always working.' : r.hint}</p>
      ${!have && t ? `<button class="big" type="button" style="margin-top:14px">Show on map</button>` : ''}
      <div class="sum"><h4>Everything on the shelf</h4>${bonus()}</div>`;
    const b = $('.big', side); if (b) b.onclick = () => { S.mark = t.id; go('map'); };
  };
  function bonus() {
    const has = id => S.owned.has(id), rows = [['Power', '×' + ((has('steel_longsword') ? 1.06 : 1) * (has('primordial_greatsword') ? 1.25 : 1)).toFixed(2)], ['Gold', has('gold_ring') ? '×1.06' : '×1.00'], ['Crit chance', has('hawk_ring') ? '8%' : '0%'], ['Charge time', has('storm_gloves') ? '×0.94' : '×1.00']];
    return rows.map(([k, v]) => `<div><span>${k}</span><b class="num">${v}</b></div>`).join('');
  }
  keys = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.code]; if (!d) return; const o = ['legendary', 'epic', 'rare', 'common'].flatMap(T), i = o.findIndex(r => r.id === S.relic); S.relic = o[(i + d + o.length) % o.length].id; S.fresh.delete(S.relic); draw(); };
  draw();
}

// ---------- 천 지도 ----------
function mapScreen() {
  let kind = 'all'; const R = 288;
  const page = add(screen_, `<div class="page"><div class="top"><button class="out" type="button">Back <span class="key">Esc</span></button><h2>Where to?</h2><span class="sub num">Best shot ${metres(S.best)}</span></div>
    <div class="felt"><svg viewBox="-468 -334 936 654">${`<g>${[[-390, -220], [-380, 200], [395, -240], [400, 190], [-415, 30], [420, -20]].map(([x, y]) => `<path d="M${x - 26} ${y}q13-13 26 0t26 0" fill="none" stroke="#fffdf8" stroke-width="5" stroke-linecap="round"/>`).join('')}</g>`}${land(R, true)}<g class="reach"></g><g class="marks"></g></svg></div><aside class="cloth side"></aside></div>`);
  $('.out', page).onclick = () => go('yard');
  const side = $('.side', page), marks = $('.marks', page), [hx, hy] = [0, 0], rr = (REACH() / WORLD) ** SPREAD * R;
  $('.reach', page).innerHTML = `<circle r="${rr}" fill="none" stroke="${INK}" stroke-width="3" stroke-dasharray="3 9" stroke-linecap="round"/><g transform="rotate(-62)"><text y="${-rr - 9}">You can reach this far</text></g>`;
  const strip = s => s.replace(/^<svg[^>]*>|<\/svg>$/g, '');
  const draw = () => {
    const list = waiting().filter(t => kind === 'all' || t.kind === kind || (kind === 'miniboss' && t.kind === 'portal')).sort((a, b) => a.r - b.r), sel = TARGETS.find(t => t.id === S.mark), [sx, sy] = place(sel.deg, sel.r, R);
    marks.innerHTML = `<path class="go" d="M${hx} ${hy}L${sx} ${sy}"/><svg x="-19" y="-22" width="38" height="38" viewBox="0 0 40 40">${strip(I.house)}</svg>`
      + [...list.filter(t => t !== sel), sel].map(t => { const [x, y] = place(t.deg, t.r, R), s = t.kind === 'place' ? 40 : 27, far = t.r > REACH(); return `<g class="mark${t === sel ? ' sel' : ''}" data-id="${t.id}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><circle r="21" fill="transparent"/><g class="m" opacity="${far && t !== sel && t.kind !== 'place' ? .55 : 1}">${t === sel ? `<circle r="${s / 2 + 5}" fill="#ffc93a" stroke="${INK}" stroke-width="3"/>` : ''}<svg x="${-s / 2}" y="${-s / 2}" width="${s}" height="${s}" viewBox="0 0 40 40">${strip(I[t.icon ?? t.kind])}</svg></g>${t.kind === 'place' || t === sel ? `<text y="${t === sel && t.kind !== 'place' ? -s / 2 - 13 : s / 2 + 21}">${t.name}</text>` : ''}</g>`; }).join('');
    const near = list.filter(t => t.r <= REACH()), far = list.filter(t => t.r > REACH());
    const row = t => `<button type="button" data-id="${t.id}" aria-pressed="${t === sel}" class="${t.r > REACH() ? 'far' : ''}"><i>${I[t.icon ?? t.kind]}</i><span>${t.name}</span><b class="num">${metres(t.r)}</b></button>`, at = $('.rows', side)?.scrollTop ?? 0;
    side.innerHTML = `<div class="filters">${[['all', I.all, 'All'], ['chest', I.chest, 'Chests'], ['miniboss', I.miniboss, 'Bosses'], ['place', I.tree, 'Places']].map(([k, i, n]) => `<button type="button" class="plain" data-k="${k}" aria-pressed="${k === kind}">${i}${n}</button>`).join('')}</div>
      <div class="rows">${near.length ? `<h4>In reach</h4>${near.map(row).join('')}` : ''}${far.length ? `<h4 style="margin-top:12px">Too far for now</h4>${far.map(row).join('')}` : ''}</div>
      <div class="pick"><h3>${sel.name}</h3><p>${dirName(sel.deg)}, ${metres(sel.r)}. ${sel.how}</p><button class="big" type="button">Aim here</button></div>`;
    $('.rows', side).scrollTop = at;
    $$('[data-k]', side).forEach(b => { b.onclick = () => { kind = b.dataset.k; draw(); }; });
    $$('.rows [data-id]', side).forEach(b => { b.onclick = () => { S.mark = b.dataset.id; draw(); }; });
    $('.big', side).onclick = () => { S.aim = sel.deg; go('yard'); };
    $$('.mark', marks).forEach(m => { m.onclick = () => { S.mark = m.dataset.id; draw(); $('.rows [aria-pressed=true]', side)?.scrollIntoView({ block: 'nearest' }); }; });
  };
  draw(); $('.rows [aria-pressed=true]', side)?.scrollIntoView({ block: 'nearest' });
  keys = e => { if (e.code === 'Enter' && !e.target.closest?.('button')) $('.pick .big', side).click(); };
}

// ---------- 습격 배치와 습격 ----------
const UNITS = [
  { id: 'sword', name: 'Sword', pic: 'sword', at: [[513, 403]], reach: [230, 34], turn: 105 }, { id: 'archer', name: 'Archer', pic: 'archer', at: [], n: 1, reach: [330, 18], turn: 95 }, { id: 'mage', name: 'Mage', pic: 'mage', at: [[605, 443]], reach: [240, 60], turn: 98 }, { id: 'priest', name: 'Priest', pic: 'priest', at: [], n: 1, reach: [110, 360], turn: 0 },
  { id: 'item_pillow', name: 'Pillow', at: [[624, 359], [618, 409]], reach: [260, 50], turn: 90 }, { id: 'item_clock', name: 'Clock', at: [[480, 229], [516, 284]], reach: [90, 360], turn: 0 }, { id: 'item_fan', name: 'Fan', at: [[466, 486], [414, 526]], reach: [210, 70], turn: 112 },
];
function deployScreen() {
  world.className = 'raid'; let sel = 'mage', drop = {}, turn = Object.fromEntries(UNITS.map(u => [u.id, u.turn]));
  add(hud, `<div class="cloth brief"><h3>Autumn Pass</h3><p class="num">3,999 from the east</p></div>`);
  const field = add(hud, `<div style="position:absolute;inset:0;pointer-events:none"></div>`), dock = add(hud, `<div class="cloth dock"></div>`), start = add(hud, `<button class="big start" type="button">Wake them up</button>`);
  start.onclick = () => go('raid');
  const spots = u => [...u.at, ...(drop[u.id] ? [drop[u.id]] : [])];
  const draw = () => {
    const u = UNITS.find(x => x.id === sel), [len, open_] = u.reach;
    field.innerHTML = spots(u).map(([x, y]) => {
      const a = (turn[u.id] - 90) * Math.PI / 180, h = open_ / 2 * Math.PI / 180, p = k => `${(len * Math.cos(a + k)).toFixed(1)} ${(len * Math.sin(a + k)).toFixed(1)}`;
      return svg(`${-len} ${-len} ${2 * len} ${2 * len}`, open_ === 360 ? `<circle r="${len - 3}" fill="#ffc93a4d" stroke="${INK}" stroke-width="4" stroke-dasharray="12 8"/>` : `<path d="M0 0L${p(-h)}A${len} ${len} 0 0 1 ${p(h)}Z" fill="#ffc93a66" stroke="${INK}" stroke-width="4" stroke-dasharray="12 8" stroke-linejoin="round"/>`, `class="fan" style="left:${x - len}px;top:${y - len}px" width="${2 * len}" height="${2 * len}"`)
        + (open_ === 360 ? '' : `<button class="turn" type="button" aria-label="Turn" style="pointer-events:auto;left:${x + (len * .62) * Math.cos(a)}px;top:${y + (len * .62) * Math.sin(a)}px" data-x="${x}" data-y="${y}">${svg('0 0 24 24', `<path d="M4 12a8 8 0 0 1 14-5l3-3v9h-9l3-3a5 5 0 1 0 1 6l3 2A8 8 0 0 1 4 12z" fill="${INK}"/>`)}</button>`);
    }).join('') + UNITS.flatMap(v => spots(v).map(([x, y], i) => `<button class="spot${v.id === sel ? ' on' : ''}${i >= v.at.length ? ' drop' : ''}" style="pointer-events:auto;left:${x}px;top:${y}px;--c:${FABRIC[v.id]}" type="button" data-u="${v.id}" aria-label="${v.name}">${i >= v.at.length ? `<img src="img/${v.pic}.png" alt="">` : ''}</button>`)).join('');
    dock.innerHTML = UNITS.map((v, i) => { const wait = v.n && !drop[v.id]; return (i === 4 ? '<hr>' : '') + `<button type="button" data-u="${v.id}" aria-pressed="${v.id === sel}" style="${v.pic ? `--c:${FABRIC[v.id]}` : ''}"><i>${v.pic ? `<img src="img/${v.pic}.png" alt="">` : svg('0 0 64 64', skillIcon(v.id))}</i>${v.name}<span class="c num${wait ? ' wait' : ''}">${wait ? 'Place' : v.pic ? 'Ready' : spots(v).length + '/2'}</span></button>`; }).join('');
    $$('[data-u]', hud).forEach(b => { b.onclick = () => { sel = b.dataset.u; draw(); }; });
    $$('.turn', field).forEach(b => { b.onpointerdown = e => { b.setPointerCapture(e.pointerId); const mv = q => { const r = world.getBoundingClientRect(), x = (q.clientX - r.left) / scale - b.dataset.x, y = (q.clientY - r.top) / scale - b.dataset.y; turn[sel] = Math.atan2(y, x) * 180 / Math.PI + 90; redraw(); }; const redraw = () => { draw(); }; world.style.cursor = 'grabbing'; addEventListener('pointermove', mv); addEventListener('pointerup', () => { removeEventListener('pointermove', mv); world.style.cursor = ''; }, { once: true }); }; });
  };
  world.onclick = e => { const u = UNITS.find(x => x.id === sel); if (!u.n) return; const r = world.getBoundingClientRect(); drop[u.id] = [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale]; draw(); };
  world.addEventListener('wheel', spin, { passive: true }); function spin(e) { if (now !== 'deploy') return world.removeEventListener('wheel', spin); turn[sel] += Math.sign(e.deltaY) * 10; draw(); }
  draw();
}
function raidScreen() {
  world.className = 'raid';
  const beds = bedsPiece(), war = add(hud, `<div class="cloth war"><div class="left"><b class="num"></b><span>still coming, 41 m away</span></div><div class="bar" style="--b:#7ccb3f;margin-top:5px"><i></i></div><div class="hp"><label>${I.house}<span class="bar house"><i></i></span></label><label>${I.fence}<span class="bar fence" style="--b:#e39a55"><i></i></span></label></div></div>`);
  const toys = add(hud, `<div class="toys">${['item_pillow', 'item_clock', 'item_fan'].map(id => `<div class="toy">${svg('0 0 64 64', skillIcon(id))}</div>`).join('')}</div>`), all = 3999;
  $('.hp', war).style.cssText = ''; let left = 2874, fence = .72, house = 1, t = 0;
  const wrap = $('.beds'); wrap.style.left = '14px'; wrap.style.transform = 'none'; $('.team').style.left = '260px';
  return dt => {
    t += dt; left = Math.max(0, left - dt * 95 * (1 + S.joined.size)); fence = Math.max(.12, fence - dt * .012); if (fence < .3) house = Math.max(.3, house - dt * .01);
    text($('.left b', war), Math.floor(left).toLocaleString('en')); $$('.bar', war)[0].style.setProperty('--w', left / all * 100 + '%'); $('.house', war).style.setProperty('--w', house * 100 + '%'); $('.fence', war).style.setProperty('--w', fence * 100 + '%');
    $$('.toy', toys).forEach((e, i) => e.style.setProperty('--w', Math.min(100, (t / [2.2, 6, 1.1][i] % 1) * 112) + '%'));
    for (const h of HEROES) if (S.sleep[h.id]) S.sleep[h.id] = Math.max(0, S.sleep[h.id] - dt / h.cool); beds();
  };
}

// ---------- 신기록 ----------
function bestScreen({ d = 4126, before = 3482, kills = 375, gold = 1279 } = {}) {
  world.className = ''; const extra = Math.floor((d - before) * .8);
  const el = add(screen_, `<div style="position:absolute;inset:0"><div class="dimmed"></div>${svg('0 0 1280 30', `<path d="M0 4Q640 34 1280 4" fill="none" stroke="${INK}" stroke-width="9"/><path d="M0 4Q640 34 1280 4" fill="none" stroke="#fffdf8" stroke-width="4"/>`, 'class="ropes"')}
    <div class="cloth hung"><span class="clip" style="left:120px"></span><span class="clip" style="right:120px"></span><h3 class="num">${metres(d)}</h3><div class="m num">New best, ${metres(d - before)} farther!</div><canvas></canvas>
    <div class="bill"><div><b class="num">${kills}</b>knocked out</div><div><b class="num">+${short(gold)}</b>gold picked up</div><div><b class="num">+${short(extra)}</b>record bonus</div></div>
    <div class="total"><strong><i>${COIN}</i><span class="num">+${short(gold + extra)}</span></strong><button class="big" type="button">Back to bed</button></div></div></div>`);
  $('.big', el).onclick = $('.dimmed', el).onclick = () => { S.gold += extra; go('yard'); };
  keys = e => { if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); $('.big', el).click(); } };
  let t = 0; const c = $('canvas', el), end = d * 1.12;
  return dt => {
    t += dt; const at = d * Math.min(1, 1 - (1 - Math.min(1, t / 1.3)) ** 3), { g, X, top, h } = drawTape(c, end / 2, end, { top: 28, band: 34, end: at, step: 100 });
    pinFlag(g, X(before), top, h, '#2f66d0', 'Last best', false); if (at >= d - 1) pinFlag(g, X(d), top, h, '#e23b30', 'Now', true);
  };
}

// ---------- 옷 라벨: 쉬는 중 ----------
function pauseScreen() {
  world.className = '';
  const el = add(screen_, `<div style="position:absolute;inset:0"><div class="dimmed"></div><div class="label"><h3>Resting</h3><button class="big" type="button">Keep playing</button>
    ${[['music', 'Music', 60], ['sound', 'Sound', 80], ['mouse', 'Mouse', 45]].map(([id, n, v]) => `<div class="opt">${I[id]}<label for="o-${id}">${n}</label><input id="o-${id}" type="range" value="${v}"><b class="num">${v}</b></div>`).join('')}
    <div class="opt" style="margin-bottom:14px">${I.lang}<label for="o-lang">Language</label><select id="o-lang"><option>English</option><option>Deutsch</option><option>Español</option><option>日本語</option><option>简体中文</option><option>Português</option><option>Türkçe</option></select></div>
    <button class="plain" type="button">Change the house</button><button class="plain quit" type="button">Save and quit</button><div class="care">${CARE.join('')}</div><p>Nap often. Do not wake.</p></div></div>`);
  $('.big', el).onclick = $('.dimmed', el).onclick = () => go('yard'); $('.quit', el).onclick = () => go('title');
  $$('input', el).forEach(i => { i.oninput = () => text(i.nextElementSibling, i.value); });
}
function titleScreen() {
  const el = add(screen_, `<div class="title"><img class="logo" src="img/logo.webp" alt="Lazy Hero"></div>`);
  [['Continue', `Lv ${levelSum()}, best ${metres(S.best)}`, 40, 349, 264, 64, 'yard'], ['New game', '', 50, 420, 246, 62, 'yard'], ['Options', '', 50, 485, 242, 62, 'pause'], ['Quit', '', 60, 556, 226, 68, 'title']].forEach(([n, s, x, y, w, h, to]) => {
    add(el, `<button type="button" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px">${n}${s ? `<small class="num">${s}</small>` : ''}</button>`).onclick = () => go(to);
  });
}

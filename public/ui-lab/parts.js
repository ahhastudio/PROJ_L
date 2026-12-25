// 여러 화면이 같이 쓰는 조각: 그림, 숫자, 진행 상태, 천 지도.
const INK = '#1d1420';
const FABRIC = { sword: '#e23b30', archer: '#46a552', mage: '#7a55cf', priest: '#ffc93a', common: '#4a86dc', lazy: '#f48fb8', combo: '#2a3a78', house: '#d98a45', item: '#35aeb0' };
const HEROES = [
  { id: 'sword', name: 'Swordsman', key: 1, rate: 41, cool: 0 },
  { id: 'archer', name: 'Archer', key: 2, rate: 27, cool: 14 },
  { id: 'mage', name: 'Mage', key: 3, rate: 34, cool: 20 },
  { id: 'priest', name: 'Priest', key: 4, rate: 6, cool: 17 },
];
const CSS_FABRIC = id => FABRIC[id] ? (['sword', 'archer', 'mage', 'priest'].includes(id) ? `var(--f-${id})` : FABRIC[id]) : '#fff';

const svg = (box, body, extra = '') => `<svg viewBox="${box}" ${extra} aria-hidden="true">${body}</svg>`;
const inked = (body, w = 2.6) => svg('0 0 40 40', `<g stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round">${body}</g>`, 'class="icon"');
const art = id => ART[id] ?? ART[id.replace(/_ii$/, '')] ?? '';
const skillIcon = (id, x = 0, y = 0, s = 64) => `<svg x="${x}" y="${y}" width="${s}" height="${s}" viewBox="0 0 64 64" stroke="#24172b" stroke-linejoin="round" stroke-linecap="round">${art(id)}</svg>`;

/** 조는 얼굴이 새겨진 금화 */
const COIN = svg('0 0 40 40', `<circle cx="20" cy="20" r="18" fill="#4a2408"/><circle cx="20" cy="20" r="15.6" fill="#ffd23a"/><circle cx="20" cy="20" r="12" fill="#b9660c"/><circle cx="20.4" cy="20.6" r="11.3" fill="#ffc52e"/><path d="M11.500 17.500q3.500 3.600 7 0M21.500 17.500q3.500 3.600 7 0" fill="none" stroke="#8f4c08" stroke-width="2.200" stroke-linecap="round"/><ellipse cx="20" cy="25" rx="1.900" ry="2.500" fill="#8f4c08"/>`, 'class="icon"');

const I = {
  quilt: inked(`<path d="M5 6h30v28H5z" fill="#fffdf8"/><path d="M5 6h15v14H5z" fill="#e23b30"/><path d="M20 20h15v14H20z" fill="#7a55cf"/><path d="M20 6h15v14H20z" fill="#ffc93a"/><path d="M5 20h15v14H5z" fill="#46a552"/>`),
  map: JOURNAL.map, book: JOURNAL.book, paw: JOURNAL.guardians,
  shelf: inked(`<path d="M3 29h34v6H3z" fill="#d18d4c"/><path d="M8 29V15l5-6 5 6v14z" fill="#7fc3f2"/><path d="M23 29l-2-9h13l-2 9z" fill="#e23b30"/><path d="M22 20q0-9 5.500-9T33 20" fill="none"/>`),
  house: inked(`<path d="M7 19h26v16H7z" fill="#fffdf8"/><path d="M2 21L20 5l18 16z" fill="#e23b30"/><path d="M16 35V25h8v10z" fill="#a9652f"/>`),
  fence: inked(`<path d="M3 17h34v5H3zM3 27h34v5H3z" fill="#b87436"/><path d="M6 36V12l4-5 4 5v24zM26 36V12l4-5 4 5v24z" fill="#e39a55"/>`),
  chest: inked(`<path d="M5 18h30v16H5z" fill="#c67b32"/><path d="M5 18q0-10 9-10h12q9 0 9 10z" fill="#ffc93a"/><path d="M17 15h6v9h-6z" fill="#fffdf8"/>`),
  miniboss: inked(`<path d="M5 6l6 7q9-6 18 0l6-7q3 12-2 18-3 11-13 11T7 24Q2 18 5 6z" fill="#ff6a4a"/><path d="M12 20l5 3M28 20l-5 3" /><path d="M15 29q5-3 10 0" fill="none"/>`),
  portal: inked(`<path d="M9 9L5 2l9 4M31 9l4-7-9 4" fill="#5a3a86"/><circle cx="20" cy="21" r="15" fill="#7a55cf"/><path d="M20 21q1-3 4-1t1 6-8 2-5-9 9-7 11 9" fill="none" stroke="#f0dcff"/>`),
  castle: inked(`<path d="M5 36V14h5v4h4V7h4v4h4V7h4v11h4v-4h5v22z" fill="#9db8ea"/><path d="M16 36v-7q4-6 8 0v7z" fill="${INK}"/>`),
  demon: inked(`<path d="M5 36V16l4-7 3 8h3l5-14 5 14h3l3-8 4 7v20z" fill="#7a4aa6"/><path d="M16 36v-7q4-6 8 0v7z" fill="${INK}"/>`),
  tree: inked(`<path d="M17 36V22h6v14z" fill="#a9652f"/><path d="M20 3q9 0 9 7 7 1 6 8t-9 7H13q-8 0-8-7t6-8q0-7 9-7z" fill="#ff9d35"/>`),
  dwarf: inked(`<path d="M6 34L20 8l14 26z" fill="#35aeb0"/><path d="M15 34l5-12 5 12z" fill="${INK}"/><path d="M20 8V3l6 2-6 3" fill="#e23b30"/>`),
  dragon: inked(`<path d="M3 9l12 7 4-11 5 10 13 3-7 7-10-2 7 13H9l6-13-10 3 5-9z" fill="#e23b30"/>`),
  bones: inked(`<path d="M8 6a5 5 0 0 0 1 9l16 14a5 5 0 1 0 6-5L16 10a5 5 0 0 0-8-4z" fill="#fffdf8"/>`),
  goblin: inked(`<path d="M10 17L1 11q2 11 11 13zM30 17l9-6q-2 11-11 13z" fill="#6fbb38"/><path d="M9 19Q9 6 20 6t11 13q0 14-11 14T9 19z" fill="#7ccb3f"/><circle cx="15.500" cy="19" r="3" fill="#fff"/><circle cx="24.500" cy="19" r="3" fill="#fff"/><path d="M15 27q5 3 10 0" fill="none"/>`),
  all: inked(`<path d="M5 9h30M5 20h30M5 31h30" stroke-width="5"/>`),
  music: inked(`<path d="M15 9l19-5v21a5 5 0 1 1-4-5V12l-11 3v15a5 5 0 1 1-4-5z" fill="#7a55cf"/>`),
  sound: inked(`<path d="M4 15h8l10-9v28l-10-9H4z" fill="#46a552"/><path d="M28 14q5 6 0 12M33 10q8 10 0 20" fill="none"/>`),
  mouse: inked(`<path d="M10 16q0-12 10-12t10 12v8q0 12-10 12T10 24z" fill="#fffdf8"/><path d="M20 4v12M10 17h20" fill="none"/>`),
  lang: inked(`<circle cx="20" cy="20" r="15" fill="#7fc3f2"/><path d="M5 20h30M20 5q-11 15 0 30M20 5q11 15 0 30" fill="none"/>`),
};
// 다림질·세탁 기호를 흉내 낸 라벨 그림
const CARE = [
  `<path d="M4 12l5 20h22l5-20q-4 4-8 0t-8 0-8 0-8 0z" fill="none"/><text x="20" y="28" font-size="12" text-anchor="middle" fill="${INK}" stroke="none" font-weight="900">Zz</text>`,
  `<path d="M7 7h26v26H7z" fill="none"/><path d="M7 7q13 16 26 0" fill="none"/>`,
  `<circle cx="20" cy="20" r="13" fill="none"/><path d="M7 7l26 26M33 7L7 33" stroke="#e23b30"/>`,
].map(b => inked(b, 2.8));

// ---------- 숫자 ----------
const short = n => {
  if (n < 1e4) return Math.floor(n).toLocaleString('en');
  const u = ['', 'K', 'M', 'B', 'T'], i = Math.min(4, Math.floor(Math.log10(n) / 3)), v = n / 10 ** (3 * i);
  return (v < 100 ? (Math.floor(v * 10) / 10).toFixed(1) : Math.floor(v)) + u[i];
};
const metres = n => Math.floor(n).toLocaleString('en') + ' m';
const clockText = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---------- 시안용 진행 상태 ----------
const S = {
  gold: 7600, best: 3482, aim: 62, raid: 400, alarm: true, rung: 0, mapZoom: 0, paws: true, zoom: 1,
  main: 'sword', joined: new Set(), cat: false, charging: false, sleep: { archer: 0, mage: .62, priest: 0 },
  levels: { sword_root: 10, sword_edge: 6, sword_keep: 2, sword_master: 2, sword_wide: 4, sword_center: 3, sword_draw: 2, common_charge: 3, common_gold: 4, common_flight: 3, common_aim: 5, common_reach: 2, common_swift: 2, common_bounty: 2, common_calm: 1, archer_unlock: 1, archer_power: 6, archer_fletch: 3, archer_keep: 2, archer_crit: 2, archer_heavy: 1, mage_unlock: 1, mage_power: 5, mage_heavy: 2, mage_radius: 1, priest_unlock: 1, priest_long: 2, priest_often: 1, priest_pray: 1, union_power: 1, lazy_nag: 1, lazy_overtime: 2, house_wall: 2, house_fence: 1, item_pillow: 1, item_clock: 1 },
  owned: new Set(['steel_longsword', 'wind_dagger', 'giant_axe', 'piercing_spear', 'hawk_ring', 'fang_necklace', 'storm_gloves', 'gold_ring', 'mage_crystal', 'sage_necklace', 'twin_moons', 'echo_dagger', 'beast_lance', 'frost_scepter', 'primordial_greatsword']),
  fresh: new Set(['echo_dagger', 'gold_ring']),
  node: null, relic: 'primordial_greatsword', mark: 'relic_coffer',
};
const levelSum = () => Object.values(S.levels).reduce((a, b) => a + b, 0);
const BY_ID = Object.fromEntries(NODES.map(n => [n.id, n]));
const lv = id => S.levels[id] ?? 0;
const price = n => Math.floor(n.cost * n.grow ** lv(n.id));
const open = n => n.req.every(r => lv(r) > 0);
const status = n => lv(n.id) >= n.max ? 'max' : !open(n) ? 'locked' : price(n) <= S.gold ? 'can' : 'poor';
// 싼 것부터 사 온 사람처럼 채워 둔다
for (let n; (n = NODES.filter(x => !x.raid && x.b !== 'item' && lv(x.id) < x.max && open(x) && price(x) < 6000).sort((a, b) => price(a) - price(b))[0]);) S.levels[n.id] = lv(n.id) + 1;
const buyable = b => NODES.filter(n => (!b || n.b === b) && status(n) === 'can');

// ---------- 천 무늬(SVG) ----------
document.getElementById('defs').innerHTML = `<defs>
  <pattern id="p-sword" width="20" height="20" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0h20v20H0z" fill="#e23b30"/><path d="M0 0h8v20H0z" fill="#ee5a4d"/></pattern>
  <pattern id="p-archer" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M0 0h24v24H0z" fill="#46a552"/><path d="M0 0h24v12H0zM0 0h12v24H0z" fill="#fff" opacity=".2"/></pattern>
  <pattern id="p-mage" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M0 0h24v24H0z" fill="#7a55cf"/><circle cx="6" cy="7" r="2.600" fill="#ffe48a"/><circle cx="18" cy="18" r="1.700" fill="#d9ccf6"/></pattern>
  <pattern id="p-priest" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M0 0h20v20H0z" fill="#ffc93a"/><circle cx="6" cy="6" r="3.600" fill="#fffdf8"/><circle cx="16" cy="16" r="3.600" fill="#fffdf8"/></pattern>
  <pattern id="p-common" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M0 0h16v16H0z" fill="#4a86dc"/><path d="M0 0h5v16H0z" fill="#7faaea"/></pattern>
  <pattern id="p-lazy" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M0 0h22v22H0z" fill="#f48fb8"/><path d="M0 11q5.500-8 11 0t11 0" fill="none" stroke="#fbc3da" stroke-width="4"/></pattern>
  <pattern id="p-combo" width="26" height="26" patternUnits="userSpaceOnUse"><path d="M0 0h26v26H0z" fill="#2a3a78"/><path d="M8 3l1.700 3.600 3.900.4-2.900 2.700.8 3.900L8 11.700l-3.500 1.900.8-3.900L2.400 7l3.900-.4zM21 17l1 2.200 2.300.2-1.700 1.600.5 2.300-2.100-1.100-2 1.100.4-2.300-1.700-1.600 2.300-.2z" fill="#ffc93a"/></pattern>
  <pattern id="p-house" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M0 0h22v22H0z" fill="#d98a45"/><path d="M0 7h22M7 0v22" stroke="#fbe2c4" stroke-width="2.500"/><path d="M0 16h22M16 0v22" stroke="#a65a1f" stroke-width="2.500"/></pattern>
  <pattern id="p-item" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M0 0h24v24H0z" fill="#35aeb0"/><path d="M0 0h12v12H0zM12 12h12v12H12z" fill="#66c8c9"/></pattern>
  <pattern id="p-batting" width="50" height="50" patternUnits="userSpaceOnUse"><path d="M0 0h50v50H0z" fill="#dbe7f9"/><path d="M0 0l50 50M50 0L0 50" stroke="#aac2ea" stroke-width="2" stroke-dasharray="6 5"/></pattern>
</defs>`;

// ---------- 천 지도 ----------
const SPREAD = .6, WORLD = 10000;
/** 방위(도)와 거리(m)를 반지름 R 지도 위의 자리로 */
const place = (deg, r, R) => { const k = Math.min(1, r / WORLD) ** SPREAD * R, a = deg * Math.PI / 180; return [k * Math.sin(a), -k * Math.cos(a)]; };
const coast = (deg, R) => { const b = deg * Math.PI / 180; return R * (1.035 + .022 * Math.sin(5 * b + 1) + .017 * Math.sin(9 * b + 2) + .009 * Math.sin(17 * b) + (Math.abs(deg > 180 ? deg - 360 : deg) < 7 ? .05 : 0)); };
const pt = (deg, rad) => `${(rad * Math.sin(deg * Math.PI / 180)).toFixed(1)} ${(-rad * Math.cos(deg * Math.PI / 180)).toFixed(1)}`;
function wedge(a, b, r0, r1, R) {
  const ring = r => r === 'coast' ? d => coast((d + 360) % 360, R) : () => (r / WORLD) ** SPREAD * R;
  const o = ring(r1), i = ring(r0), pts = [];
  for (let d = a; d <= b; d += 1.5) pts.push(pt(d, o(d)));
  for (let d = b; d >= a; d -= 1.5) pts.push(pt(d, i(d)));
  return `M${pts.join('L')}Z`;
}
const LANDS = [
  { id: 'north', name: 'Green hills', a: -45, b: 45, c: ['#8fd25a', '#6cb949', '#55a03e'] },
  { id: 'east', name: 'Autumn woods', a: 45, b: 150, c: ['#ffbd5c', '#f29a3b', '#d97b2b'] },
  { id: 'south', name: 'Kingdom', a: 150, b: 210, c: ['#ffe07a', '#ffe07a', '#ffe07a'] },
  { id: 'west', name: 'Snowfields', a: 210, b: 315, c: ['#ffffff', '#e6effa', '#ccdcf0'] },
];
/** 탐험한 만큼 색 천이 덧대어지고, 나머지는 맨 이불솜이다 */
const FOUND = { north: 2, east: 2, south: 3, west: 1 };
function land(R, fine) {
  const w = fine ? 4 : 2.2, out = [];
  let shore = ''; for (let d = 0; d < 360; d += 1.5) shore += (d ? 'L' : 'M') + pt(d, coast(d, R));
  if (fine) out.push(`<path d="${shore}Z" transform="translate(0 9)" fill="#1d142045"/>`);
  out.push(`<path d="${shore}Z" fill="#eef2f8" stroke="${INK}" stroke-width="${w * 2.2}" stroke-linejoin="round"/>`);
  const zones = [0, 1500, 4000, 'coast'];
  for (const l of LANDS) for (let z = 0; z < 3; z++) {
    const d = wedge(l.a, l.b, zones[z], zones[z + 1], R), on = z < FOUND[l.id];
    if (on) out.push(`<path d="${d}" fill="${l.c[z]}" stroke="${INK}" stroke-width="${w * .55}" stroke-linejoin="round"/>` + (fine ? `<path d="${d}" fill="none" stroke="#fffdf8" stroke-width="2.200" stroke-dasharray="7 6" transform="scale(.985)" opacity=".85"/>` : ''));
    else if (fine) out.push(`<path d="${d}" fill="url(#p-batting)" stroke="#8fa9d6" stroke-width="2" stroke-dasharray="9 7"/>`);
  }
  if (fine) {                                             // 덧댄 나무와 집
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const at = LANDS.flatMap(l => Array.from({ length: l.id === 'south' ? 17 : 13 * FOUND[l.id] }, () => ({ l, deg: l.a + 6 + rnd() * (l.b - l.a - 12), r: (l.id === 'south' ? 900 + rnd() * 8200 : 650 + rnd() * [0, 750, 3100][FOUND[l.id]]) })));
    for (const t of at.map(t => ({ ...t, p: place(t.deg, t.r, R) })).sort((a, b) => a.p[1] - b.p[1])) {
      const [x, y] = t.p, k = t.l.id;
      const g = k === 'south' ? `<path d="M-6 6V0h12v6z" fill="#fffdf8"/><path d="M-9 0l9-8 9 8z" fill="#e23b30"/>` : k === 'west' ? `<path d="M0-11L8 6H-8z" fill="#7fb0d8"/><path d="M0-11l4 8.500-4-2-4 2z" fill="#fff"/>` : `<path d="M-1.500 8V0h3v8z" fill="#a9652f"/><circle cy="-4" r="7.500" fill="${k === 'east' ? '#e8622d' : '#2f8a3f'}"/>`;
      out.push(`<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})" stroke="${INK}" stroke-width="1.800" stroke-linejoin="round">${g}</g>`);
    }
  }
  return out.join('');
}
const WONDER_INFO = {
  tree: { name: 'World Tree', how: "Shoot the bees with a full archer charge." }, dwarf: { name: 'Dwarf Camp', how: 'Light the fire with a mage shot.' },
  dragon: { name: "Dragon's Roost", how: 'A full charge wakes it.' }, bones: { name: 'Giant Bones', how: "Swordsman's full charge." },
};
const deg = (x, y) => (Math.atan2(x, y) * 180 / Math.PI + 360) % 360;
const TARGETS = [
  ...MARKS.filter(m => !m.hidden).map(m => ({ ...m, how: m.kind === 'chest' ? (RELICS.find(r => r.at === m.id) ? 'A relic is inside.' : 'Full of gold.') : m.kind === 'miniboss' ? 'Carries a heroic relic.' : 'Break it to wake a castle seal.' })),
  ...WONDERS.map(w => ({ id: w.id, kind: 'place', icon: w.id, deg: deg(w.x, w.y), r: Math.hypot(w.x, w.y), ...WONDER_INFO[w.id] })),
  { id: 'humanCastle', kind: 'place', icon: 'castle', name: 'Human Castle', deg: 180, r: 4600, how: 'All four heroes, no guardians.' },
  { id: 'demonCastle', kind: 'place', icon: 'demon', name: 'Demon Castle', deg: 0, r: 9850, how: 'Break the four seals first.' },
];
/** 유물을 이미 꺼낸 상자와 우두머리는 지도에서 빠진다 */
const waiting = () => TARGETS.filter(t => !['chest', 'miniboss'].includes(t.kind) || !RELICS.some(r => r.at === t.id && S.owned.has(r.id)));
const REACH = () => S.best * 1.35;
const dirName = d => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(d / 45) % 8];

/** 줄자: 가운데 바늘이 지금 거리. span은 화면에 보이는 미터 수 */
function drawTape(c, at, span, opts = {}) {
  const k = 2, W = c.clientWidth || opts.w, H = c.clientHeight || opts.h; if (c.width !== W * k) { c.width = W * k; c.height = H * k; }
  const g = c.getContext('2d'), top = opts.top ?? 6, h = opts.band ?? 40, X = m => W / 2 + (m - at) / span * W;
  g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H);
  const x0 = Math.max(4, X(0)), x1 = Math.min(W - 4, X(opts.end ?? 1e9));
  g.fillStyle = INK; g.fillRect(x0 - 3, top - 3, x1 - x0 + 6, h + 9);
  g.fillStyle = '#ffc93a'; g.fillRect(x0, top, x1 - x0, h);
  g.fillStyle = INK; g.textAlign = 'center'; g.font = '800 15px Grandstander, sans-serif';
  const step = opts.step ?? span / 40, major = step * 5, first = Math.max(0, Math.floor((at - span / 2) / step));
  for (let i = first; i * step <= at + span / 2; i++) {
    const m = i * step, x = X(m); if (x < x0 || x > x1) continue;
    const big = i % 5 === 0; g.fillRect(x - 1, top, 2, big ? h * .46 : h * .24);
    if (big && x > x0 + 16 && x < x1 - 16 && i) g.fillText(Math.round(i / 5 * major).toLocaleString('en'), x, top + h - 4);
  }
  return { g, X, top, h, W };
}
function pinFlag(g, x, top, h, color, label, up) {
  g.fillStyle = INK; g.fillRect(x - 3, top - 5, 6, h + 14); g.fillStyle = color; g.fillRect(x - 1.5, top - 4, 3, h + 11);
  if (!label) return;
  g.font = '800 15px Grandstander, sans-serif'; const w = g.measureText(label).width + 14, y = up ? top - 26 : top + h + 8;
  g.fillStyle = INK; g.fillRect(x - w / 2 - 2, y - 2, w + 4, 24); g.fillStyle = color; g.fillRect(x - w / 2, y, w, 20); g.fillStyle = color === '#ffc93a' ? INK : '#fff'; g.textAlign = 'center'; g.fillText(label, x, y + 16);
}

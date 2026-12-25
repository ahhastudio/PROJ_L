// 시안 껍데기: 화면 바꾸기, 단축키, 지금 버전과 비교, 바뀐 점 설명.
const VIEW = {
  yard: { tab: '마당', make: yardScreen, old: 'now-hud', title: '마당: 누워서 손 닿는 데 다 있다',
    try: '빈 곳을 꾹 눌렀다 떼면 날아갑니다. 동료 침대(2~4)를 누르면 같이 나섭니다. T, M, C, Esc도 됩니다.',
    notes: [['미니맵이 알람시계', '따로 있던 습격 예고 줄을 시계 테두리로 합쳤습니다. 아래 길에서는 고블린이 집으로 다가오고, 집에 닿으면 종이 울립니다. M을 치면 큰 지도가 열리고, 종에 새겨진 −와 + 키를 누르면 축소와 확대가 됩니다.'], ['습격은 플레이어가 정한다', 'Z를 치면 알람이 꺼져 습격이 오지 않습니다. 하고 싶으면 R을 누릅니다. 한 번에 검기 하나가 날아가 고블린이 1분만큼 집으로 뛰고, 집에 닿으면 습격입니다. 꺼 둔 채로도 됩니다.'], ['쿨타임이 덮고 자는 이불', '이불이 다 내려가면 깬 것이라 숫자를 안 읽어도 압니다. 고르면 침대에서 튀어 오릅니다.'], ['고양이는 눈으로 말한다', '평소엔 반쯤 감고 있다가 5를 누르면 눈을 번쩍 뜨고, 꾹 눌러 모으는 동안 씰룩거립니다.'], ['메뉴는 빨랫줄 한 줄', '오른쪽에 세로로 흩어진 단추를 위로 모으고 이름을 붙였습니다. 새 유물이 있으면 그 빨래가 흔들립니다. 골드도 수건에 적어 같이 널었고, 벌어 오면 출렁입니다.'], ['모으기는 조준점 둘레', '화면 아래 막대를 없애고 눈이 보는 자리에 고리로 채웁니다.']] },
  flight: { tab: '비행', make: flightScreen, old: 'now-hud', title: '비행: 거리는 줄자로 잰다',
    try: '날아가고 나면 마당으로 돌아옵니다. 마당에서 동료를 둘 이상 고르고 끝까지 모아 쏘면 신기록 화면이 뜹니다.',
    notes: [['줄자가 풀린다', '눈금이 흘러가서 속도가 느껴지고, 빨간 핀이 최고 기록 자리입니다.'], ['나머지는 숨긴다', '날아가는 동안 못 누르는 메뉴와 침대를 치워 화면을 넓게 씁니다.'], ['남은 거리로 말한다', '기록까지 몇 미터 남았는지 바로 보여 줍니다.']] },
  skills: { tab: '스킬', make: skillsScreen, old: 'now-tree', title: '스킬: 지금 올릴 수 있는 것부터 보인다',
    try: '한 번 누르면 고르고, 한 번 더 누르면 올립니다. 단추는 꾹 누르면 계속 올립니다. 휠로 확대, 끌어서 이동, 화살표 키와 Enter도 됩니다.',
    notes: [['지금 쓰는 영웅부터 크게', '열면 그 영웅의 기술이 이름과 함께 크게 나옵니다. 왼쪽 맨 위 단추를 누르거나 휠을 굴리면 107개가 다 보입니다.'], ['초록 화살표만 찾으면 된다', '지금 올릴 수 있는 기술에만 초록 표시와 값이 붙습니다.'], ['테두리가 곧 상태', '배운 기술은 흰 바탕에 영웅 색 테두리, 열린 기술은 회색 테두리, 잠긴 기술은 흐리게 나옵니다. 아래 막대가 레벨입니다.'], ['줄로 이어진다', '배운 길은 영웅 색, 다음 길은 회색입니다. 올리면 집에서 거기까지 노란 길이 나고, 아직 안 배워 막힌 데는 빨갛게 보입니다.'], ['앞뒤 기술이 옆에', '오른쪽 위에 바로 앞 기술과 여기서 열리는 기술이 나란히 있고, 눌러서 따라갈 수 있습니다.']] },
  map: { tab: '지도', make: mapScreen, old: 'now-map', title: '지도: 목록에서 고르고 바로 조준',
    try: '목록이나 지도에서 고른 뒤 Aim here를 누르면 그쪽을 보며 마당으로 돌아갑니다.',
    notes: [['갈 수 있는 곳부터', '지금 힘으로 닿는 곳과 아직 먼 곳을 나눠, 다음에 뭘 할지 바로 정해집니다.'], ['천을 덧댄 세계', '가 본 땅은 색 천, 안 가 본 땅은 이불솜입니다. 바다는 줄무늬 침대보입니다.'], ['설명을 한곳에', '이름, 방향, 거리, 깨는 방법, 조준 단추가 오른쪽 아래 한 자리에 있습니다.']] },
  relics: { tab: '유물', make: relicsScreen, old: 'now-relics', title: '유물: 침대맡 선반에 모은다',
    try: '못 찾은 유물을 누르고 Show on map을 누르면 지도에서 그 자리가 골라집니다.',
    notes: [['칸이 아니라 물건', '네모 칸을 없애고 선반에 세웠습니다. 맨 위는 반으로 나눠 왼쪽 금색 선반이 전설, 오른쪽 보라색 선반이 영웅 등급입니다.'], ['지도와 이어진다', '글로만 있던 위치 힌트를 누르면 지도로 갑니다. 숨은 상자는 지금처럼 글 힌트만 나옵니다.'], ['합친 효과', '가진 유물이 다 합쳐서 얼마나 세게 해 주는지 아래에 보입니다.']] },
  deploy: { tab: '습격 배치', make: deployScreen, old: 'now-raid', title: '습격 배치: 장난감 상자에서 꺼내 놓기',
    try: 'Archer나 Priest를 고르고 빈 땅을 누르면 놓입니다. 노란 손잡이를 끌거나 휠을 굴리면 방향이 돕니다. 배경에 이미 그려진 것들은 옮겨지지 않습니다.',
    notes: [['아직 안 놓은 것이 빨갛게', '남은 유닛에 Place 표시가 붙어 빠뜨리지 않습니다.'], ['범위가 바로 보인다', '고른 유닛의 공격 범위와 방향이 땅에 그려집니다.'], ['전장이 화면 전체', '양옆의 어두운 여백 없이 전장을 꽉 채웠습니다.']] },
  raid: { tab: '습격', make: raidScreen, old: null, title: '습격: 위는 상황, 아래는 할 일',
    try: '왼쪽 아래 동료를 누르면 합동 공격에 끼고, 적이 더 빨리 줄어듭니다.',
    notes: [['상황은 위 한 판에', '남은 수, 집, 울타리를 한자리에 모았습니다.'], ['영웅은 마당과 같은 자리 모양', '침대와 이불이 그대로라 새로 배울 것이 없습니다.'], ['장난감은 둥글게', '도구의 재사용 시간이 시계처럼 차오릅니다.']] },
  best: { tab: '신기록', make: bestScreen, old: 'now-best', title: '신기록: 줄에 널어 보여 준다',
    try: '아무 데나 누르거나 Enter로 닫습니다.',
    notes: [['얼마나 늘었는지가 그림', '예전 기록과 이번 기록이 같은 줄자 위에 꽂힙니다.'], ['정산은 세 칸', '잡은 수, 주운 돈, 기록 보너스만 크게 보입니다.'], ['비행과 이어진다', '방금 보던 줄자가 그대로 결과표가 됩니다.']] },
  pause: { tab: '설정', make: pauseScreen, old: null, title: '설정: 이불에 달린 세탁 라벨',
    try: '막대와 언어 칸을 움직여 볼 수 있습니다. 언어를 골라도 글자가 바뀌지는 않습니다.',
    notes: [['멈춤과 설정을 한 장에', '들어가고 나오는 단계 없이 바로 소리와 마우스를 고칩니다.'], ['가장 큰 단추가 돌아가기', 'Esc나 바깥을 눌러도 닫힙니다.']] },
  title: { tab: '타이틀', make: titleScreen, old: 'now-title', title: '타이틀: 그림은 그대로, 글자만 통일',
    try: '팻말의 글자를 누르면 넘어갑니다. Quit은 시안에서 움직이지 않습니다.',
    notes: [['그림은 건드리지 않았다', '지금 그림이 이 게임을 가장 잘 보여 줍니다. 시안은 여기 나오는 옷과 침구에서 색과 천을 따왔습니다.'], ['이어하기에 진행도', '레벨과 최고 기록이 같이 보여 어디까지 했는지 압니다.']] },
};
let now = '', tick = null, keys = null, scale = 1;

function go(name, arg) {
  now = name; keys = null; tick = null; hud.replaceChildren(); screen_.replaceChildren();
  for (const k of ['onpointerdown', 'onpointerup', 'onpointermove', 'onpointercancel', 'onclick']) world[k] = null;
  world.style.cursor = '';
  if (['best', 'pause'].includes(name)) world.className = '';
  tick = VIEW[name].make(arg) ?? null;
  for (const b of tabs.children) b.setAttribute('aria-current', b.dataset.v === name);
  const v = VIEW[name]; compare.disabled = !v.old; compare.style.opacity = v.old ? 1 : .45;
  notes.innerHTML = `<h2>${v.title}</h2><p class="try">${v.try}</p>` + v.notes.map(([a, b]) => `<p><b>${a}</b>${b}</p>`).join('');
}
const tabs = $('#tabs'), compare = $('#compare'), notes = $('#notes'), old = $('#old'), frame = $('#frame'), stage = $('#stage');
tabs.innerHTML = Object.entries(VIEW).map(([k, v]) => `<button type="button" data-v="${k}">${v.tab}</button>`).join('');
tabs.onclick = e => { const v = e.target.dataset.v; if (v) go(v); };
const peek = on => { const o = VIEW[now].old; if (on && !o) return; if (on) old.src = `img/${o}.webp`; old.hidden = !on; };
compare.onpointerdown = () => peek(true);
addEventListener('pointerup', () => peek(false)); addEventListener('pointercancel', () => peek(false));
compare.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); peek(true); } }; compare.onkeyup = compare.onblur = () => peek(false);
$('#full').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else frame.requestFullscreen?.().catch(() => {}); };

function fit() {
  const fs = document.fullscreenElement === frame;
  const w = fs ? innerWidth : document.documentElement.clientWidth, h = fs ? innerHeight : Math.max(300, innerHeight - $('header').offsetHeight - 64);
  scale = Math.min(w / 1280, h / 720); stage.style.transform = `scale(${scale})`;
  frame.style.width = fs ? '' : `${1280 * scale}px`; frame.style.height = fs ? '' : `${720 * scale}px`;
}
addEventListener('resize', fit); document.addEventListener('fullscreenchange', fit); fit();

addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('header, input, select')) return;
  if (e.code === 'Escape') return go(now === 'yard' ? 'pause' : 'yard');
  const to = { KeyT: 'skills', KeyM: 'map', KeyC: 'relics' }[e.code];
  if (to) return go(now === to ? 'yard' : to);
  if (now === 'yard' || now === 'raid') {
    const d = { Minus: -1, NumpadSubtract: -1, Equal: 1, NumpadAdd: 1 }[e.code]; if (d) S.zoomMap?.(d);
    if (e.code === 'KeyG') S.paws = !S.paws; if (now === 'yard' && !e.repeat) { if (e.code === 'KeyZ') flipAlarm(); if (e.code === 'KeyR') S.slash?.(); }
    const h = HEROES[+e.code.replace('Digit', '') - 1]; if (h) pickHero(h.id); if (e.code === 'Digit5' && now === 'yard') pickCat();
  }
  keys?.(e);
});

let last = performance.now();
function loop(t) {
  const dt = Math.min(.1, (t - last) / 1000); last = t;
  if (now === 'yard') { S.gold += dt * 108; if (S.rung > 0) { if ((S.rung -= dt) <= 0) { S.rung = 0; S.raid = RAID; go('deploy'); } } else { if (S.alarm) S.raid -= dt; if (S.raid <= 0) S.rung = 1.3; } }
  tick?.(dt); requestAnimationFrame(loop);
}
go(VIEW[location.hash.slice(1)] ? location.hash.slice(1) : 'yard');
requestAnimationFrame(loop);

// 64×64로 그린 스킬 도안. 작은 노드, 상세창, 합동기 이름표가 같은 원화를 공유한다.
const ink = '#24172b', pearl = '#fff8da', ice = '#78ddfa', metal = '#6784a4', gold = '#ffbd28',
  lemon = '#fff579', brown = '#ad5731', leaf = '#5adc83', red = '#ff553c', rose = '#ff88bf', violet = '#ac77fa';
const p = (d: string, fill: string, width = 4) => '<path d="' + d + '" fill="' + fill + '" stroke-width="' + width + '"/>';
const shade = (d: string, fill: string) => p(d, fill, 0);
const line = (d: string, width = 3) => p(d, 'none', width);
const c = (x: number, y: number, r: number, fill: string, width = 4) =>
  '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + fill + '" stroke-width="' + width + '"/>';
function at(art: string, x = 32, y = 32, scale = 1, turn = 0): string {
  return '<g transform="translate(' + x + ' ' + y + ') rotate(' + turn + ') scale(' + scale + ') translate(-32 -32)">' + art + '</g>';
}
const spark = p('M32 3 39 24 60 32 39 39 32 61 24 39 4 32 24 25Z', lemon);
const star = (x: number, y: number, scale = .4) => at(spark, x, y, scale);
const speed = line('M5 36 20 21M4 25 12 17M28 59 45 42', 4);
const zap = p('M37 4 9 36 27 33 19 60 56 21 35 26Z', gold) + shade('M34 14 17 32 33 29 29 42 46 26 31 30Z', lemon);
const moon = p('M41 6C5 0-4 46 24 56Q49 65 59 36Q40 45 32 30Q24 16 41 6Z', gold) +
  shade('M28 10C0 27 21 58 43 49Q20 50 24 20Z', lemon);
const sun = p('M32 3 40 15 52 11 50 24 61 32 49 40 52 53 39 49 32 61 24 49 11 53 14 39 3 32 15 24 12 11 25 15Z', gold) +
  c(32,32,14,lemon,3) + c(28,27,5,pearl,0);
const coin = c(32,32,25,brown) + c(30,29,23,gold,3) + shade('M11 32Q12 10 37 10L15 39Z',lemon) + p('M30 14 41 28 29 44 19 30Z',lemon,3);
const pillow = p('M7 18Q2 3 17 12Q35 16 47 11Q65 6 56 22L54 44Q64 60 46 53Q30 48 16 54Q2 62 8 44Z',pearl) +
  shade('M12 41Q42 47 54 22L51 44L54 50Q34 44 11 51Z',ice) + line('M10 14 18 22M46 43 53 49');
const clock = c(32,34,22,ice) + c(32,34,16,pearl,3) + line('M32 23V35L42 39M21 5H43M32 5V10',5);
const wind = p('M4 26H38C60 22 43 2 34 15C42-6 74 16 52 31Q47 35 33 34H13ZM6 40H36C58 38 50 62 36 55Q47 49 35 48H14Z',ice,3);
const eye = p('M3 32Q30-4 61 32Q34 68 3 32Z',pearl) + c(32,32,14,leaf,3) + c(32,32,7,ink,0) + c(27,26,4,pearl,0);
const wing = p('M56 6Q41 15 20 18Q5 23 10 54Q30 55 39 42L24 41Q43 39 49 29L30 30Q53 26 56 6Z',pearl) +
  shade('M11 49 31 34 20 39 31 26 16 34Z',ice);
const blade = p('M8 52 24 35 30 41 13 58Z',brown) + p('M17 36 45 8 60 4 56 20 29 47Z',pearl) +
  shade('M25 38 56 8 54 18 29 44Z',ice) + p('M7 26 17 28 38 48 39 57 24 48 15 39Z', gold) + c(23,41,5,red,2);
const arrow = p('M5 46 18 33 26 36 29 46 16 59 14 50 5 50Z',leaf) + line('M13 51 46 18',6) +
  p('M32 12 59 5 51 33 45 20Z',pearl) + shade('M46 18 55 10 51 28Z',ice);
const bow = p('M6 10Q46-1 56 56L46 44Q40 19 19 19Z',gold) + line('M6 10 13 52 56 56') + at(arrow,33,33,.85);
const fire = p('M31 3Q58 19 50 34L57 25Q66 53 37 59Q8 64 6 38L17 44Q8 28 25 16L25 30Q38 20 31 3Z',red) +
  shade('M34 57Q16 55 20 41L27 46 39 25Q49 54 34 57',gold) + shade('M30 56 37 42 39 54Z',lemon);
const cross = p('M24 4H40V20H55V35H40L37 58H26L24 35H9V20H24Z',pearl) +
  shade('M34 7H37V23H52V32H36L34 54H29L32 29H12V26H34Z',gold) + c(32,27,6,ice,3);
const crown = p('M5 15 22 27 32 5 43 27 59 15 52 51 13 54Z', gold) +
  shade('M12 25 22 30 32 12 39 25 20 48H15Z',lemon) + line('M13 45 51 42') + p('M32 24 39 33 32 41 25 33Z',red,3);
const gem = p('M4 23 16 9 48 9 60 23 32 56Z',ice) + shade('M5 23 20 23 32 54Z',metal) +
  shade('M7 22 17 11 34 11 21 23Z',pearl) + line('M6 23H58M32 10 20 23 32 54 44 23Z');
const book = p('M6 13Q20 8 31 17Q44 8 58 13V53Q45 48 32 55Q18 48 6 53Z',brown) +
  p('M10 8Q19 6 32 14Q47 6 54 9V46Q44 43 32 50Q20 44 10 46Z',pearl,3) + line('M32 14V49M15 23 25 25M15 31 25 33M39 24 48 21');
const flag = line('M14 60V6',6) + p('M15 10Q28 0 40 10Q52 17 59 9L54 37Q40 42 32 34Q23 29 14 37Z',red) + star(34,21,.32);
const flameShot = speed + at(fire,36,28,.92,-135);
const arch = p('M4 51Q36 43 57 6Q60 46 4 51Z',ice) + shade('M26 46 53 21Q47 39 26 46',pearl);
const shield = p('M6 13 32 4 57 13Q58 44 32 60Q6 45 6 13Z',gold) + p('M14 19 32 12 49 19Q48 41 32 51Q14 37 14 19Z',metal,3) + shade('M17 20 31 15V48Q17 35 17 20',ice);
const target = c(32,32,25,pearl) + c(32,32,17,red,3) + c(32,32,8,pearl,3);
const notes = p('M25 14 54 6V43A9 8 0 1 1 47 36V21L31 25V48A10 9 0 1 1 24 40Z',rose);
const hat = p('M5 45 18 34 30 5 53 14 38 17 47 36 60 45Q35 63 5 45Z',violet) +
  p('M18 33Q32 40 46 32L49 39Q30 48 14 39Z',gold,3) + star(31,25,.28);
const fence = p('M5 25H59V36H5Z',brown) + p('M10 55V18L19 6 28 18V55ZM37 55V18L46 6 55 18V55Z','#f39b53') + line('M17 25V44M44 22V37');
const beams = line('M5 31H12M52 31H59M32 4V11M32 52V60M11 10 16 16M48 48 54 54M53 10 48 16M16 47 10 53',5);
const shining = (art: string) => at(art,30,35,.86) + star(49,14) + star(13,12,.25);
const duo = (a: string, b: string) => at(a,25,24,.79) + at(b,43,42,.64);
const triple = (a: string, b: string, d: string) => at(a,19,24,.57) + at(b,46,22,.57) + at(d,32,43,.64);

// 전투에서 보이는 검기 수, 번개 화살의 진행 방향과 폭발 파편을 작은 도안에도 남긴다.
const slash = p('M3 46Q32 -9 61 46Q32 24 3 46Z','#48d3ff') + shade('M10 38Q32 10 54 38Q32 18 10 38Z','#fff');
const bolt = p('M32 4 49 26 37 23 43 40 31 36 24 60 23 28 31 31 27 22 15 26Z','#66eaff') +
  shade('M32 10 38 21 32 18 26 21Z','#fff');
const ember = c(32,32,14,'#e8391a') + c(32,32,9,'#ff9a1f',0) + c(30,30,5,lemon,0);
const fragments = (count: number) => Array.from({ length: count }, (_, i) =>
  at(line('M32 25V9',4) + at(ember,32,10,.53),32,32,1,90 + i * 360 / count)).join('') + at(ember,32,32,.9);

export const skillArt: Readonly<Record<string, string>> = {
  sword_root: blade,
  sword_edge: shining(blade),
  sword_wide: arch + at(blade,23,25,.72),
  sword_master: speed + at(blade,36,31,.91,12),
  sword_keep: shield + at(blade,36,31,.86),
  sword_center: at(slash,32,32,.98) + at(target,32,30,.58),
  sword_distance: speed + at(slash,36,28,.86,45),
  sword_horizon: sun + at(arch,32,41,.85),
  sword_draw: duo(zap,blade),
  sword_crush: shield + at(zap,35,31,.86),
  sword_swing: at(blade,34,30,.9) + at(slash,26,40,.5,-30) + star(50,12,.3),
  sword_shove: speed + at(blade,38,30,.8,-20) + at(shield,14,42,.4),
  sword_whetstone: at(blade,28,36,.8) + at(arrow,42,22,.6) + star(48,48,.3),
  sword_warcry: duo(notes,blade) + star(50,12,.3),
  sword_final: at(eye,32,35,.99) + at(blade,32,29,.98) + star(17,12,.32),
  common_charge: duo(clock,zap),
  common_gold: p('M14 6 32 11 50 6 42 22Q73 58 32 58Q-8 58 22 22Z',brown) + line('M19 22H46',6) + at(coin,32,40,.56),
  common_flight: wing + speed,
  common_aim: target + at(arrow,45,19,.66),
  common_swift: wind + at(zap,38,32,.9),
  common_bounty: p('M10 6H55L52 57 39 52 30 58 21 53 8 57Z',pearl) + at(coin,32,26,.56) + line('M20 45H43'),
  common_rapid: '<path d="M6 10Q30 4 40 24Q28 14 6 10Z" fill="#fff8da" stroke-width="3"/><path d="M3 27Q30 20 42 42Q27 31 3 27Z" fill="#78ddfa" stroke-width="3"/><path d="M6 45Q28 38 40 58Q26 48 6 45Z" fill="#fff8da" stroke-width="3"/><g transform="translate(46 32) rotate(0) scale(0.72) translate(-32 -32)"><path d="M37 4 9 36 27 33 19 60 56 21 35 26Z" fill="#ffbd28" stroke-width="4"/><path d="M34 14 17 32 33 29 29 42 46 26 31 30Z" fill="#fff579" stroke-width="0"/></g>',
  common_magazine: '<path d="M10 24H54L50 58Q32 64 14 58Z" fill="#78ddfa" stroke-width="4"/><path d="M8 20H56V31H8Z" fill="#fff8da" stroke-width="4"/><path d="M13 20V9Q17.5 1 22 9V20Z" fill="#ffbd28" stroke-width="3"/><path d="M27.5 20V9Q32.0 1 36.5 9V20Z" fill="#ffbd28" stroke-width="3"/><path d="M42 20V9Q46.5 1 51 9V20Z" fill="#ffbd28" stroke-width="3"/><path d="M22 42V50M32 42V52M42 42V50" fill="none" stroke-width="4"/>',
  common_calm: pillow + at(eye,32,32,.76),
  common_greed: triple(coin,coin,coin) + star(33,10,.3),
  common_doze: duo(pillow,clock),
  common_wind: duo(wing,wind),
  common_reach: duo(target,wind) + star(48,12,.3),
  lazy_nag: duo(clock,wind) + star(47,48,.33),
  lazy_warmup: duo(moon,zap) + star(48,12,.3),
  lazy_overtime: duo(clock,moon),
  lazy_barrage: at(arrow,20,22,.63) + at(arrow,41,42,.63) + at(arrow,33,31,.96),
  archer_unlock: bow,
  archer_power: shining(bow),
  archer_keep: arrow + star(20,18,.42),
  archer_fletch: at(wing,22,24,.62) + at(arrow,36,36,.86),
  archer_heavy: at(arrow,30,34,.95) + p('M44 6 58 6 58 20 47 23 41 17Z',metal),
  archer_eagle: eye + at(wing,44,16,.56),
  archer_wide: at(bolt) + p('M18 31 4 41 18 51Z',ice) + p('M46 31 60 41 46 51Z',ice),
  archer_crit: target + at(zap,40,22,.65),
  archer_through: line('M5 21H59M5 43H59',5) + bolt,
  archer_overcharge: beams + at(bolt,32,32,.84),
  archer_breaker: shield + at(bolt,33,29,.88,30),
  archer_ricochet: at(arrow,32,32,.9,-35) + line('M4 12V52M4 52H44',3) + star(50,50,.3),
  archer_tower: p('M18 56 22 18H42L46 56Z',brown) + at(eye,32,16,.55) + at(arrow,45,34,.5),
  archer_spotter: at(target,32,30,.7) + at(fire,48,48,.4) + at(eye,16,14,.45),
  archer_eagle_call: at(eye,28,34,.8) + at(notes,48,16,.55) + star(12,12,.3),
  archer_final: duo(wing,arrow) + star(48,11),
  mage_unlock: hat,
  mage_power: p('M6 48 52 34 58 45 11 59Z',brown) + at(fire,34,25,.78),
  mage_radius: at(fire,15,36,.51) + at(fire,49,36,.51) + at(fire,32,29,.83),
  mage_pierce: flameShot,
  mage_heavy: p('M4 38H60V56H4Z',brown) + c(10,47,8,'#f39b53',3) + at(fire,34,22,.66),
  mage_inferno: at(fire,32,21,.72) + p('M4 55 22 23H42L60 55Z',metal) + shade('M20 26H44L50 43 37 34 30 48 27 34 12 45Z',red),
  mage_chain: duo(fire,zap),
  mage_surge: arch + at(fire,31,37,.6),
  mage_split: fragments(2),
  mage_fragments: fragments(4),
  mage_burn: at(fire,30,22,.75) + line("M5 47Q34 59 59 47M13 56H51",4),
  mage_scorch: at(fire,32,28,.7) + line('M6 56Q20 50 32 56T58 56',4) + star(50,14,.28),
  mage_wildfire: at(fire,18,36,.52) + at(fire,46,28,.52) + line('M26 50 38 44',4) + star(32,10,.3),
  mage_hearth: at(fire,32,34,.7) + at(cross,48,14,.38) + line('M12 58H52',4),
  mage_kindling: at(fire,30,24,.6) + at(zap,42,40,.6) + star(12,50,.3),
  mage_final: sun + at(fire,32,30,.67),
  priest_unlock: c(32,32,25,gold) + c(32,32,19,pearl,3) + at(cross,32,32,.6),
  priest_pray: at(sun,33,27,.86) + p('M4 43Q17 36 33 42T60 41L52 53H13Z',ice),
  priest_hum: notes + star(12,19,.31) + star(40,51,.28),
  priest_tempo: speed + at(notes,38,28,.78),
  priest_allegro: book + at(notes,37,23,.72),
  priest_open: p('M6 9H58V56L42 49 49 32 38 11H25L14 31 23 50 6 55Z',red) + at(sun,32,34,.62),
  priest_glow: at(pillow,32,42,.7) + at(sun,36,18,.5),
  priest_window: p('M6 54V27H19V37H24V17H41V37H47V27H58V54Z',pearl) + at(sun,32,17,.52) + line('M31 43V54',7),
  priest_long: duo(clock,cross),
  priest_often: duo(wing,cross),
  priest_share: beams + at(cross,32,31,.76),
  priest_lullaby: at(moon,24,24,.62) + at(notes,40,40,.6) + star(50,12,.3),
  priest_judgment: at(cross,32,34,.8) + at(zap,48,16,.45) + line('M8 58H56',4),
  priest_edge: at(blade,30,34,.8) + at(cross,48,14,.42),
  priest_group: at(cross,18,34,.5) + at(cross,46,34,.5) + at(sun,32,16,.46),
  priest_noon: line('M6 32 10 17M58 30 54 18',4) + c(32,51,8,brown) + p('M10 50Q18 43 17 28A15 15 0 0 1 47 28Q47 43 54 50Z',gold) + line('M29 11V6H35V11M18 43H46'),
  union_power: duo(notes,crown),
  union_charge: duo(eye,clock),
  union_power2: at(notes,22,30,.7) + at(notes,42,28,.7) + at(crown,32,14,.5),
  union_charge2: at(eye,32,26,.8) + line('M14 50Q32 60 50 50',5),
  union_size: c(32,32,25,ice) + line('M14 32H50M32 14V50',4) + p('M6 32 14 26V38ZM58 32 50 26V38ZM32 6 26 14H38ZM32 58 26 50H38Z',gold),
  union_gold: c(24,38,14,gold) + c(40,30,14,gold) + line('M40 24V36M24 32V44',4),
  house_wall: at(fence,31,32,.94) + p('M5 37 53 19 58 32 10 50Z',gold) + line('M16 41 17 41M46 29 47 29',5),
  house_fence: fence,
  house_spikes: p('M7 49 12 9 23 40 32 4 42 39 55 11 57 49Z',ice) + p('M5 43H59V55H5Z',brown),
  house_wall2: p('M5 12H59V55H5Z',metal) + shade('M8 15H56V22H8Z',ice) + line('M6 27H57M6 41H57M33 13V26M17 27V41M44 27V41M32 41V54'),
  house_rest: at(pillow,32,31,.75) + p('M6 22V56H15V48H49V56H58V29H50V37H14V22Z',brown),
  house_tidy: line('M24 40 56 6',7) + p('M4 42 25 26 39 40 21 60 23 48 15 56Z',gold) + line('M19 35 30 45') + star(12,18),
  house_rest2: p('M4 34H60L48 55H16Z',ice) + line('M7 41H57M18 24Q10 19 18 10M33 24Q23 18 32 6M47 23Q39 17 47 10',4),
  house_tower: flag,
  item_pillow: speed + at(pillow,35,29,.87,-31) + star(47,46),
  item_clock: clock + p('M4 22Q4 0 23 7ZM41 7Q60 0 60 22Z',red) + line('M19 52 15 59M46 52 50 59',5),
  item_fan: c(32,31,27,pearl) + [0,120,240].map(a => at(p('M32 31Q10 9 34 10Q46 10 35 31Z',ice,3),32,32,1,a)).join('') + c(32,31,5,gold,3),
  item_sofa: p('M10 14H54Q58 14 58 20V38H6V20Q6 14 10 14Z',rose) + p('M3 30Q3 24 10 24Q16 24 16 31V52H3Z',red) +
    p('M48 31Q48 24 54 24Q61 24 61 30V52H48Z',red) + p('M16 36H48V50H16Z',pearl) + line('M32 36V50') + line('M8 52V58M56 52V58',5),
  item_sprinkler: p('M27 34H37V54H27Z',metal) + p('M17 52H47V60H17Z',brown) + c(32,28,9,ice) +
    line('M24 21Q14 10 4 12M40 21Q50 10 60 12M32 18V4M27 19Q22 8 15 4M37 19Q42 8 49 4',4),
  device_power: p('M20 10H44V58H20Z',gold) + p('M27 4H37V10H27Z',metal) + p('M34 18 24 36H32L28 50 40 30H32Z',red),
  device_speed: c(32,32,22,metal) + c(32,32,9,pearl) + [0,45,90,135,180,225,270,315].map(a => at(p('M28 6H36V14H28Z',metal),32,32,1,a)).join('') + line('M50 54Q60 46 58 36',4),
  device_range: line('M10 50Q22 20 40 34T58 14',5) + p('M4 44H16V58H4Z',brown) + p('M52 8H62V20H52Z',gold) + line('M55 4V8M59 4V8',3),
  device_pierce: [14,30,46].map(x => c(x,32,7,metal)).join('') + line('M4 32H60',4) + p('M54 24 62 32 54 40Z',red),
};

/** 합동기 표식(HUD·결과 화면). 예전에는 조합별 노드 도안이었다. */
export const unionArt: Readonly<Record<string, string>> = {
  u_sword_archer: wind + blade,
  u_sword_mage: fire + blade,
  u_sword_priest: sun + blade,
  u_archer_mage: triple(arrow,arrow,fire),
  u_archer_priest: sun + arrow,
  u_mage_priest: flameShot + at(cross,35,30,.63),
  u_sword_archer_mage: triple(blade,arrow,fire),
  u_sword_archer_priest: triple(blade,arrow,cross),
  u_sword_mage_priest: triple(blade,fire,cross),
  u_archer_mage_priest: triple(arrow,fire,cross),
  u_sword_archer_mage_priest: beams + at(crown,32,31,.91) + star(32,30,.41),
};

export function skillEmblem(id: string): SVGSVGElement {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('class', 'skill-symbol');
  el.setAttribute('viewBox', '0 0 64 64');
  el.setAttribute('aria-hidden', 'true');
  el.setAttribute('stroke', ink);
  el.setAttribute('stroke-linejoin', 'round');
  el.setAttribute('stroke-linecap', 'round');
  // 둘로 나눈 노드의 뒷부분(id_ii)은 앞부분 그림을 쓴다
  const base = id.endsWith('_ii') ? id.slice(0, -3) : id;
  el.innerHTML = skillArt[base] ?? unionArt[base] ?? spark;
  return el;
}

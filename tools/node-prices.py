#!/usr/bin/env python3
"""스킬 노드 값의 설계표. 노드마다 (처음 사는 분, 끝까지 올리는 분, 값이 분당 수입의 몇 배인가)를 적으면
첫 값 x 배율^단계 를 셈해 src/data/nodes.json에 쓴다. 수입은 MEASURED를 따른다.
  python3 tools/node-prices.py          표와 총액만 본다
  python3 tools/node-prices.py --write  src/data/nodes.json에 쓴다"""
import json, math, re, sys, os
# 그때까지 살 노드를 갖추고 마당에서 잰 분당 수입(--ammo=mix)에 사람의 몫 HUMAN을 곱한다
MEASURED = [(0, 170), (1, 340), (5, 680), (15, 3_200), (30, 11_000), (60, 70_000), (100, 750_000), (150, 2_500_000), (180, 4_000_000)]
HUMAN = .6
def curve(points, t):
    if t >= points[-1][0]: return points[-1][1]
    for (a, x), (b, y) in zip(points, points[1:]):
        if t < b: return x * (y / x) ** ((t - a) / (b - a))
income = lambda t: HUMAN * curve(MEASURED, t)
earned = lambda t: sum(income(k / 10) for k in range(int(t * 10))) / 10
# 살 것이 몰리는 때는 하나하나를 싸게 해서, 쓸 돈과 벌 돈을 맞춘다
CROWD = [(0, 1), (10, 1), (60, .45), (100, .45), (180, .72)]
worth = lambda t, w: w * curve(CROWD, t) * income(t)
PLAN = {}
def plan(w, text):
    for part in text.split(','):
        i, a, b = part.split(); PLAN[i] = (float(a), float(b), w)
plan(.35, 'sword_root 0 60,sword_edge 1 70,sword_wide 2 60,sword_center 5 90,sword_draw 8 110,sword_master 12 75,sword_swing 15 90,sword_shove 25 100,sword_keep 30 170,sword_distance 40 130,sword_crush 50 150,sword_wide_ii 60 160,sword_horizon 75 160,sword_master_ii 75 190,sword_whetstone 80 220,sword_warcry 100 240')
plan(.35, 'common_charge 2 60,common_flight 2 70,common_gold 3 90,common_aim 3 60,common_swift 4 70,common_rapid 4 70,common_reach 5 70,common_magazine 6 80,common_bounty 10 120,common_calm 15 100,lazy_nag 15 100,common_greed 30 160,common_doze 40 130,common_wind 60 180')
plan(.35, 'archer_power 6 75,archer_fletch 8 70,archer_heavy 14 110,archer_crit 16 150,archer_keep 18 130,archer_eagle 20 80,archer_wide 25 140,archer_overcharge 40 160,archer_ricochet 40 130,archer_tower 45 140,archer_breaker 45 170,archer_spotter 50 200,archer_fletch_ii 60 140,archer_eagle_ii 78 190,archer_eagle_call 80 240')
plan(.35, 'mage_power 19 100,mage_radius 24 100,mage_heavy 26 130,mage_pierce 30 140,mage_inferno 32 90,mage_chain 35 130,mage_surge 40 160,mage_split 50 170,mage_burn 50 180,mage_scorch 55 140,mage_wildfire 60 150,mage_fragments 65 180,mage_hearth 80 220,mage_inferno_ii 85 190,mage_radius_ii 90 190,mage_kindling 90 240')
plan(.35, 'priest_long 33 120,priest_often 37 110,priest_pray 42 140,priest_hum 45 150,priest_open 45 150,priest_lullaby 45 130,priest_judgment 55 140,priest_share 60 160,priest_tempo 65 185,priest_glow 65 185,priest_group 70 240,priest_edge 80 220,priest_allegro 100 190,priest_window 100 190')
plan(1.2, 'archer_unlock 6 6'); plan(2, 'mage_unlock 19 19,priest_unlock 33 33')
plan(1.5, 'lazy_warmup 40 70,archer_through 35 64'); plan(3, 'lazy_barrage 35 95'); plan(.35, 'lazy_overtime 7 130')
plan(5, 'sword_final 65 175,archer_final 75 178,mage_final 85 180,priest_noon 95 182')
plan(.8, 'union_power 30 130,union_charge 40 140,union_gold 50 150,union_size 60 160,union_power2 110 195,union_charge2 115 200')
plan(.4, 'house_wall 8 150'); plan(.6, 'house_fence 12 130,house_rest 20 120,house_tidy 25 110,house_spikes 40 150,house_tower 50 160,house_rest2 80 180,house_wall2 90 190')
plan(.8, 'item_pillow 10 100,item_clock 16 115,item_fan 22 130,item_sofa 28 140,item_sprinkler 34 150,device_pierce 45 105'); plan(.4, 'device_power 20 160,device_speed 28 170,device_range 36 150')

def tidy(v, digits=2):
    """값을 앞 두 자리로 다듬는다"""
    if v < 10: return max(1, round(v))
    m = 10 ** (math.floor(math.log10(v)) - digits + 1); return int(round(v / m) * m)
path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../src/data/nodes.json')
if __name__ == '__main__':
    text = open(path, encoding='utf-8', newline='').read(); nodes = json.loads(text); nodes = nodes if isinstance(nodes, list) else nodes['nodes']
    by = {n['id']: n for n in nodes}; assert set(by) == set(PLAN), set(by) ^ set(PLAN)
    out, levels = {}, []
    for i, n in sorted(by.items(), key=lambda q: q[0].endswith('_ii')):
        a, b, w = PLAN[i]; steps = n['maxLevel']
        for r in n['requires'][:1]: assert PLAN[r][0] <= a, (i, r)
        base = tidy(worth(a, w)); growth = round((worth(b, w) / worth(a, w)) ** (1 / (steps - 1)), 2) if steps > 1 else 1
        # 둘로 나눈 노드의 뒷부분은 앞부분의 값과 배율을 이어받는다
        if i + '_ii' in by: growth = round((worth(PLAN[i + '_ii'][1], w) / worth(a, w)) ** (1 / (steps + by[i + '_ii']['maxLevel'] - 1)), 2)
        if i.endswith('_ii'): base, growth = out[i[:-3]][0] * out[i[:-3]][1] ** by[i[:-3]]['maxLevel'], out[i[:-3]][1]
        out[i] = (base, growth); levels += [(a + (b - a) * k / max(1, steps - 1), math.floor(base * growth ** k), i) for k in range(steps)]
    total = sum(c for _, c, _ in levels); g = [v[1] for i, v in out.items() if by[i]['maxLevel'] > 1]
    print(f'노드 {len(out)} 단계 {len(levels)} 총액 {total:,} 배율 {min(g)}~{max(g)}')
    for t in (5, 10, 20, 30, 45, 60, 80, 100, 130, 160, 180, 200, 240):
        spent = sum(c for m, c, _ in levels if m <= t); print(f'{t:4}분 단계 {sum(m <= t for m, _, _ in levels):4} 쓸 돈 {spent:14,} 벌 돈 {earned(t):14,.0f} 비 {spent / earned(t):.2f} 분당 {income(t):,.0f}')
    if '-v' in sys.argv:
        for i, (b, g) in out.items(): print(i, [math.floor(b * g ** k) for k in range(by[i]['maxLevel'])])
    if '--write' in sys.argv:
        lines = text.split('\n')
        for k, l in enumerate(lines):
            if not (m := re.search(r'"id":"(\w+)"', l)): continue
            b, g = out[m[1]]; l = re.sub(r',?"earlyCosts":\s*\[[^\]]*\]', '', l)
            l, one = re.subn(r'"baseCost":\s*[\d.e+]+', f'"baseCost":{b}', l); l, two = re.subn(r'"costGrowth":\s*[\d.]+', f'"costGrowth":{g}', l); assert one == two == 1, m[1]
            lines[k] = l
        open(path, 'w', encoding='utf-8', newline='').write('\n'.join(lines)); json.loads('\n'.join(lines)); print('썼습니다')

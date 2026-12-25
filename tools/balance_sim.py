"""레트로니아 밸런스 시뮬레이터.

data/balance.json 을 읽어 1-1 ~ 7-5 스테이지별 예상 AP·플레이어 힘·적 체력/공격력·처치 타수를 계산하고
docs/02_rules/balance_table.md 로 표를 쓴다.

사용: python tools/balance_sim.py
"""
import json
import os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
B = json.load(open(os.path.join(ROOT, 'data', 'balance.json'), encoding='utf-8'))

ST, AP, GR, TG, SK, RO = B['structure'], B['ap'], B['growth'], B['targets'], B['skills'], B['rotation']
LOG = SK['log']
CRIT = SK['crit']
crit_avg = 1 + CRIT['rate'] * (CRIT['mul'] - 1)


def stages():
    for ch in range(1, ST['chapters'] + 1):
        for i in range(1, ST['stagesPerChapter'] + 1):
            yield ch, i


def reward(ch, i):
    if (ch, i) == (ST['chapters'], ST['stagesPerChapter']):
        return AP['rewardFinal']
    return AP['rewardBoss'] if i == ST['bossStageIndex'] else AP['rewardNormal']


# 4장부터 틸트 합류로 Q 버프 활성화 (1~3장은 Q 버프 미사용)
Q_BUFF_MIN_CHAPTER = 4
# 3장부터 캐시 합류로 자동 드론 지원 (표기 ATK 기준 × 5.0)
CACHE_DRONE_MIN_CHAPTER = 3
CACHE_DRONE_ATK_MUL = 5.0

# 보스전 실전 밸런싱으로 확정된 개별 조정치
STAGE_TUNED_OVERRIDES = {
    '1-5': {'bossHp': 3000, 'bossBigAtk': 26},
    '2-5': {'bossHp': 7400, 'bossBigAtk': 30},
    '4-5': {'bossHp': 10500, 'bossBigAtk': 40, 'mobTelegraphAtk': 14},
}


def cache_drone_damage(atk_rounded):
    """캐시 자동 드론 피해량 (표기 ATK 기준 round(atk * 5.0))."""
    return round(atk_rounded * CACHE_DRONE_ATK_MUL)


def sustained_dps_per_atk(use_q_buff=True):
    """로그 한 명 기준 6초 순환(A 1회, S 1.5회, 나머지 기본 3연타) 초당 계수.
    1~3장은 틸트 합류 전이라 Q 버프를 사용하지 않는다(use_q_buff=False).
    """
    cycle = LOG['A']['cd']
    a = sum(LOG['A']['hits'])
    s_casts = cycle / LOG['S']['cd']
    s = sum(LOG['S']['hits']) * s_casts
    cast = RO['skillCastSeconds']['A'] + RO['skillCastSeconds']['S'] * s_casts
    basic_time = max(0.0, cycle - cast)
    basic = basic_time / RO['basicComboSeconds'] * sum(LOG['basic']['hits'])
    q = LOG['Q']
    buff_avg = 1 + (q['damageMul'] - 1) * q['duration'] / q['cd'] if use_q_buff else 1.0
    return (a + s + basic) / cycle * buff_avg * crit_avg


def main():
    rows = []
    ap = 0
    avg_basic = sum(LOG['basic']['hits']) / len(LOG['basic']['hits'])
    dps_coef_no_q = sustained_dps_per_atk(use_q_buff=False)
    dps_coef_with_q = sustained_dps_per_atk(use_q_buff=True)
    for ch, i in stages():
        stage_key = f'{ch}-{i}'
        atk = GR['baseAtk'] * GR['chapterAtkMul'] ** (ch - 1)
        atk_rounded = round(atk, 1)
        dmg_mul = 1 + AP['valuePerApDamagePct'] / 100 * AP['expectedDamageShare'] * ap
        party = GR['partyFactor'][str(ch)]
        ramp = GR['stageRamp'][i - 1]
        dps_coef = dps_coef_with_q if ch >= Q_BUFF_MIN_CHAPTER else dps_coef_no_q
        hit = atk * avg_basic * dmg_mul * party          # 예상 '한 번 공격' 피해(파티 합)
        mob = round(TG['mobBasicHits'] * hit * ramp)
        elite = round(TG['eliteBasicHits'] * hit * ramp)
        boss = round(TG['bossSeconds'] * atk * dps_coef * dmg_mul * party) if i == ST['bossStageIndex'] else None
        lucid = GR['lucidBaseHp'] * GR['chapterHpMul'] ** (ch - 1)
        hp_pct = TG['enemyHitPct']
        mob_tele = round(lucid * hp_pct['mobTelegraph'])
        boss_big = round(lucid * hp_pct['bossBig'])
        overrides = STAGE_TUNED_OVERRIDES.get(stage_key, {})
        if 'bossHp' in overrides:
            boss = overrides['bossHp']
        if 'bossBigAtk' in overrides:
            boss_big = overrides['bossBigAtk']
        if 'mobTelegraphAtk' in overrides:
            mob_tele = overrides['mobTelegraphAtk']
        cache_drone = cache_drone_damage(atk_rounded) if ch >= CACHE_DRONE_MIN_CHAPTER else None
        row = dict(
            stage=stage_key, ap=ap, atk=atk_rounded, dmgMul=round(dmg_mul, 2), party=party,
            basicHit=round(atk * 1.0 * dmg_mul), A=round(atk * sum(LOG['A']['hits']) * dmg_mul),
            S=round(atk * sum(LOG['S']['hits']) * dmg_mul), F=elite,
            mob=mob, elite=elite, boss=boss, lucid=round(lucid),
            mobAtk=round(lucid * hp_pct['mob']), mobTele=mob_tele, eliteAtk=round(lucid * hp_pct['elite']), bossBig=boss_big,
            cacheDrone=cache_drone,
            mobHitsA=round(mob / (atk * sum(LOG['A']['hits']) * dmg_mul * party), 2),
            apOptimal=round(1 + AP['valuePerApDamagePct'] / 100 * ap, 2),
        )
        rows.append(row)
        ap += reward(ch, i)

    head = ['스테이지', '시작 AP', 'ATK', 'AP 피해배수(예상)', 'AP 피해배수(최적)', '파티',
            '로그 기본 1타', '로그 A', '로그 S', '필살기', '잡몹 HP', '정예 HP', '보스 HP',
            '루시드 HP', '잡몹 공격', '정예 공격', '보스 대기술', '잡몹 처치에 필요한 A(파티)']
    keys = ['stage', 'ap', 'atk', 'dmgMul', 'apOptimal', 'party', 'basicHit', 'A', 'S', 'F', 'mob', 'elite', 'boss',
            'lucid', 'mobAtk', 'eliteAtk', 'bossBig', 'mobHitsA']
    lines = ['# 밸런스 표 (자동 생성 — 직접 고치지 말 것)', '',
             f'생성: `python tools/balance_sim.py` · 원본 `data/balance.json` v{B["version"]} · 상태: {B["status"]}', '',
             f'- 로그 1명 지속 화력 계수: 1~3장 초당 ATK×{dps_coef_no_q:.2f} (Q 버프 미사용), 4장+ 초당 ATK×{dps_coef_with_q:.2f} (Q 버프 포함, 치명 평균·기본 3연타 {RO["basicComboSeconds"]}초 가정)',
             f'- 캐시 드론 피해(3장+): `round(atk * {CACHE_DRONE_ATK_MUL})`',
             f'- 총 AP: 7-5 시작 시 {rows[-1]["ap"]}', '',
             '| ' + ' | '.join(head) + ' |', '|' + '---|' * len(head)]
    for r in rows:
        lines.append('| ' + ' | '.join('—' if r[k] is None else str(r[k]) for k in keys) + ' |')
    out = os.path.join(ROOT, 'docs', '02_rules', 'balance_table.md')
    open(out, 'w', encoding='utf-8', newline='\n').write('\n'.join(lines) + '\n')

    # 스테이지 본편이 읽는 값 (본편에 숫자를 직접 박지 않기 위한 단일 출처)
    stage_values = {
        'version': B['version'],
        'generatedBy': 'tools/balance_sim.py — 직접 고치지 말 것',
        'note': 'atk·dmgMul은 예상 성장치. 실제 AP 스킬트리가 붙으면 웹사이트가 dmgMul 등을 덮어쓴다.',
        'crit': SK['crit'],
        'stages': {
            r['stage']: {
                'atk': r['atk'], 'dmgMul': r['dmgMul'], 'party': r['party'],
                'mobHp': r['mob'], 'eliteHp': r['elite'], 'bossHp': r['boss'], 'ultDamage': r['F'],
                'lucidHp': r['lucid'], 'mobAtk': r['mobAtk'], 'mobTelegraphAtk': r['mobTele'], 'eliteAtk': r['eliteAtk'], 'bossBigAtk': r['bossBig'],
                **({'cacheDrone': r['cacheDrone']} if r['cacheDrone'] is not None else {}),
            } for r in rows
        },
    }
    out2 = os.path.join(ROOT, 'data', 'balance_stages.json')
    open(out2, 'w', encoding='utf-8', newline='\n').write(json.dumps(stage_values, ensure_ascii=False, indent=1) + '\n')
    for r in rows:
        if r['stage'] in ('1-1', '1-5', '2-1', '2-5', '4-1', '6-5', '7-5'):
            print(r)


if __name__ == '__main__':
    main()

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


def sustained_dps_per_atk():
    """로그 한 명 기준 6초 순환(A 1회, S 1.5회, 나머지 기본 3연타) 초당 계수."""
    cycle = LOG['A']['cd']
    a = sum(LOG['A']['hits'])
    s_casts = cycle / LOG['S']['cd']
    s = sum(LOG['S']['hits']) * s_casts
    cast = RO['skillCastSeconds']['A'] + RO['skillCastSeconds']['S'] * s_casts
    basic_time = max(0.0, cycle - cast)
    basic = basic_time / RO['basicComboSeconds'] * sum(LOG['basic']['hits'])
    q = LOG['Q']
    buff_avg = 1 + (q['damageMul'] - 1) * q['duration'] / q['cd']
    return (a + s + basic) / cycle * buff_avg * crit_avg


def main():
    rows = []
    ap = 0
    avg_basic = sum(LOG['basic']['hits']) / len(LOG['basic']['hits'])
    dps_coef = sustained_dps_per_atk()
    for ch, i in stages():
        atk = GR['baseAtk'] * GR['chapterAtkMul'] ** (ch - 1)
        dmg_mul = 1 + AP['valuePerApDamagePct'] / 100 * AP['expectedDamageShare'] * ap
        party = GR['partyFactor'][str(ch)]
        ramp = GR['stageRamp'][i - 1]
        hit = atk * avg_basic * dmg_mul * party          # 예상 '한 번 공격' 피해(파티 합)
        mob = round(TG['mobBasicHits'] * hit * ramp)
        elite = round(TG['eliteBasicHits'] * hit * ramp)
        boss = round(TG['bossSeconds'] * atk * dps_coef * dmg_mul * party) if i == ST['bossStageIndex'] else None
        lucid = GR['lucidBaseHp'] * GR['chapterHpMul'] ** (ch - 1)
        hp_pct = TG['enemyHitPct']
        row = dict(
            stage=f'{ch}-{i}', ap=ap, atk=round(atk, 1), dmgMul=round(dmg_mul, 2), party=party,
            basicHit=round(atk * 1.0 * dmg_mul), A=round(atk * sum(LOG['A']['hits']) * dmg_mul),
            S=round(atk * sum(LOG['S']['hits']) * dmg_mul), F=elite,
            mob=mob, elite=elite, boss=boss, lucid=round(lucid),
            mobAtk=round(lucid * hp_pct['mob']), mobTele=round(lucid * hp_pct['mobTelegraph']), eliteAtk=round(lucid * hp_pct['elite']), bossBig=round(lucid * hp_pct['bossBig']),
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
             f'- 로그 1명 지속 화력 계수: 초당 ATK×{dps_coef:.2f} (버프 가동률·치명 평균 포함, 기본 3연타 {RO["basicComboSeconds"]}초 가정)',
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

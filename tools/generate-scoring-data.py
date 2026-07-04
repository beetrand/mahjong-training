# 点数計算テストデータ生成器
#
# 天鳳の実戦データで検証済みの MahjongRepository/mahjong (MIT) を正解として、
# ランダムな和了形の 役・翻・符・支払い のテストデータ(JSON)を生成する。
# 副露(ポン・チー・明槓)、ドラ(表・裏)、状況役フラグ(一発・海底など)にも対応。
#
# 使い方（グローバル環境を汚さないこと。必ずvenvを使う）:
#   py -m venv .venv
#   .venv\Scripts\python.exe -m pip install mahjong
#   .venv\Scripts\python.exe tools\generate-scoring-data.py 10000 > data\scoring-cases.json

import json
import random
import sys

from mahjong.hand_calculating.hand import HandCalculator
from mahjong.hand_calculating.hand_config import HandConfig, OptionalRules
from mahjong.meld import Meld
from mahjong.constants import EAST, SOUTH, WEST, NORTH

WIND_CONST = {1: EAST, 2: SOUTH, 3: WEST, 4: NORTH}

calculator = HandCalculator()
rng = random.Random(20260704)  # 再現可能にするため固定シード


def index_to_tile_notation(index):
    if index < 9:
        return f'{index + 1}m'
    if index < 18:
        return f'{index - 8}p'
    if index < 27:
        return f'{index - 17}s'
    return f'{index - 26}z'


def counts_to_hand_notation(counts):
    """34種カウント -> このプロジェクトの手牌表記 (例: 123m456p789s11z)"""
    man = ''.join(str(i + 1) * counts[i] for i in range(0, 9))
    pin = ''.join(str(i - 8) * counts[i] for i in range(9, 18))
    sou = ''.join(str(i - 17) * counts[i] for i in range(18, 27))
    honors = ''.join(str(i - 26) * counts[i] for i in range(27, 34))
    parts = []
    if man:
        parts.append(man + 'm')
    if pin:
        parts.append(pin + 'p')
    if sou:
        parts.append(sou + 's')
    if honors:
        parts.append(honors + 'z')
    return ''.join(parts)


# ==== 手牌生成（4面子+1雀頭を構築的に作る） ====
# 戻り値: (counts, sets)  sets=[('seq', 開始index) | ('trip', index)] 面子リスト（副露化の候補）

def generate_regular_hand():
    while True:
        counts = [0] * 34
        sets = []
        for _ in range(4):
            if rng.random() < 0.6:
                suit = rng.randrange(3)
                start = rng.randrange(7)
                base = suit * 9 + start
                for i in range(3):
                    counts[base + i] += 1
                sets.append(('seq', base))
            else:
                tile = rng.randrange(34)
                counts[tile] += 3
                sets.append(('trip', tile))
        counts[rng.randrange(34)] += 2
        if max(counts) <= 4:
            return counts, sets


def generate_flush_hand():
    """染め手寄り（混一色・清一色・九蓮など）"""
    while True:
        counts = [0] * 34
        sets = []
        suit = rng.randrange(3)
        use_honors = rng.random() < 0.5
        for _ in range(4):
            r = rng.random()
            if use_honors and r < 0.3:
                t = 27 + rng.randrange(7)
                counts[t] += 3
                sets.append(('trip', t))
            elif r < 0.75:
                base = suit * 9 + rng.randrange(7)
                for i in range(3):
                    counts[base + i] += 1
                sets.append(('seq', base))
            else:
                t = suit * 9 + rng.randrange(9)
                counts[t] += 3
                sets.append(('trip', t))
        if use_honors and rng.random() < 0.4:
            counts[27 + rng.randrange(7)] += 2
        else:
            counts[suit * 9 + rng.randrange(9)] += 2
        if max(counts) <= 4:
            return counts, sets


TERMINAL_INDICES = [0, 8, 9, 17, 18, 26] + list(range(27, 34))


def generate_terminal_hand():
    """幺九牌寄り（チャンタ・混老頭・字一色・四喜など）"""
    while True:
        counts = [0] * 34
        sets = []
        for _ in range(4):
            if rng.random() < 0.5:
                suit = rng.randrange(3)
                start = 0 if rng.random() < 0.5 else 6
                base = suit * 9 + start
                for i in range(3):
                    counts[base + i] += 1
                sets.append(('seq', base))
            else:
                t = rng.choice(TERMINAL_INDICES)
                counts[t] += 3
                sets.append(('trip', t))
        counts[rng.choice(TERMINAL_INDICES)] += 2
        if max(counts) <= 4:
            return counts, sets


def generate_chiitoitsu_hand():
    if rng.random() < 0.3:
        suit = rng.randrange(3)
        pool = [27 + i for i in range(7)] + [suit * 9 + v for v in range(9)]
        kinds = rng.sample(pool, 7)
    else:
        kinds = rng.sample(range(34), 7)
    counts = [0] * 34
    for k in kinds:
        counts[k] = 2
    return counts, None


def generate_kokushi_hand():
    counts = [0] * 34
    for t in TERMINAL_INDICES:
        counts[t] = 1
    counts[rng.choice(TERMINAL_INDICES)] += 1
    return counts, None


# ==== 136形式のID割り当て ====

class TileIdAllocator:
    """牌種ごとに0-3のコピー番号を割り当てて136形式のIDを発行する"""
    def __init__(self):
        self.used = [0] * 34

    def allocate(self, kind):
        if self.used[kind] >= 4:
            raise ValueError(f'tile kind {kind} exhausted')
        tile_id = kind * 4 + self.used[kind]
        self.used[kind] += 1
        return tile_id

    def can_allocate(self, kind, n=1):
        return self.used[kind] + n <= 4


def generate_case():
    r = rng.random()
    if r < 0.50:
        counts, sets = generate_regular_hand()
    elif r < 0.65:
        counts, sets = generate_flush_hand()
    elif r < 0.80:
        counts, sets = generate_terminal_hand()
    elif r < 0.95:
        counts, sets = generate_chiitoitsu_hand()
    else:
        counts, sets = generate_kokushi_hand()

    # ==== 副露化（ポン・チー・明槓） ====
    concealed = counts[:]
    melds_spec = []  # [{'type': 'pon'|'chi'|'minkan', 'kinds': [kind, ...]}]
    if sets is not None and rng.random() < 0.35:
        open_count = rng.choice([1, 1, 2])
        for set_type, base in rng.sample(sets, min(open_count, len(sets))):
            if set_type == 'seq':
                kinds = [base, base + 1, base + 2]
                melds_spec.append({'type': 'chi', 'kinds': kinds})
            else:
                # 3割でカンに格上げ（その牌種が4枚使えるときのみ）
                if counts[base] == 3 and rng.random() < 0.3:
                    counts[base] += 1
                    melds_spec.append({'type': 'minkan', 'kinds': [base] * 4})
                    kinds = [base] * 4
                else:
                    melds_spec.append({'type': 'pon', 'kinds': [base] * 3})
                    kinds = [base] * 3
            for k in kinds:
                concealed[k] -= 1

    has_melds = len(melds_spec) > 0
    has_kan = any(m['type'] == 'minkan' for m in melds_spec)

    # 和了牌は門前部分から選ぶ
    present = [i for i in range(34) if concealed[i] > 0]
    win_index = rng.choice(present)

    is_tsumo = rng.random() < 0.5
    is_riichi = (not has_melds) and rng.random() < 0.4
    round_wind = rng.choice([1, 2])
    player_wind = rng.choice([1, 2, 3, 4])
    is_dealer = player_wind == 1

    # ==== 状況役フラグ ====
    flags = {
        'ippatsu': False, 'doubleRiichi': False, 'rinshan': False, 'chankan': False,
        'haitei': False, 'houtei': False, 'tenhou': False, 'chiihou': False,
    }
    if is_riichi:
        flags['ippatsu'] = rng.random() < 0.25
        flags['doubleRiichi'] = rng.random() < 0.15
    if is_tsumo:
        r2 = rng.random()
        if r2 < 0.06:
            flags['haitei'] = True
        elif r2 < 0.10 and has_kan:
            flags['rinshan'] = True
    else:
        r2 = rng.random()
        if r2 < 0.06:
            flags['houtei'] = True
        elif r2 < 0.10:
            flags['chankan'] = True
    # 天和・地和は他の状況と排他
    if is_tsumo and not has_melds and not is_riichi and not any(flags.values()):
        if is_dealer and rng.random() < 0.02:
            flags['tenhou'] = True
        elif not is_dealer and rng.random() < 0.02:
            flags['chiihou'] = True

    # ==== 136形式のID割り当て ====
    allocator = TileIdAllocator()
    tiles136 = []
    concealed_ids = {}  # kind -> [id, ...]
    for kind in range(34):
        for _ in range(concealed[kind]):
            tile_id = allocator.allocate(kind)
            tiles136.append(tile_id)
            concealed_ids.setdefault(kind, []).append(tile_id)

    melds = []
    for spec in melds_spec:
        meld_ids = [allocator.allocate(k) for k in spec['kinds']]
        tiles136.extend(meld_ids)
        meld_type = {'chi': Meld.CHI, 'pon': Meld.PON, 'minkan': Meld.KAN}[spec['type']]
        melds.append(Meld(meld_type=meld_type, tiles=meld_ids, opened=True))

    win_tile136 = concealed_ids[win_index][0]

    # ==== ドラ表示牌 ====
    dora_indicators = []
    ura_indicators = []
    if rng.random() < 0.6:
        indicator_count = rng.choice([1, 1, 2])
        for _ in range(indicator_count):
            candidates = [k for k in range(34) if allocator.can_allocate(k)]
            if candidates:
                dora_indicators.append(allocator.allocate(rng.choice(candidates)))
        if is_riichi:
            for _ in range(indicator_count):
                candidates = [k for k in range(34) if allocator.can_allocate(k)]
                if candidates:
                    ura_indicators.append(allocator.allocate(rng.choice(candidates)))

    config = HandConfig(
        is_tsumo=is_tsumo,
        is_riichi=is_riichi,
        is_ippatsu=flags['ippatsu'],
        is_rinshan=flags['rinshan'],
        is_chankan=flags['chankan'],
        is_haitei=flags['haitei'],
        is_houtei=flags['houtei'],
        is_daburu_riichi=flags['doubleRiichi'],
        is_tenhou=flags['tenhou'],
        is_chiihou=flags['chiihou'],
        player_wind=WIND_CONST[player_wind],
        round_wind=WIND_CONST[round_wind],
        options=OptionalRules(
            has_open_tanyao=True,
            has_aka_dora=False,
            has_double_yakuman=False,
        ),
    )

    # 裏ドラはリーチ時のみ有効。ライブラリには表+裏をまとめて渡す
    all_indicators = dora_indicators + (ura_indicators if is_riichi else [])

    result = calculator.estimate_hand_value(
        tiles136, win_tile136,
        melds=melds if melds else None,
        dora_indicators=all_indicators if all_indicators else None,
        config=config,
    )

    case = {
        'hand': counts_to_hand_notation(concealed),
        'melds': [
            {'type': spec['type'], 'tiles': [index_to_tile_notation(k) for k in spec['kinds']]}
            for spec in melds_spec
        ],
        'winTile': index_to_tile_notation(win_index),
        'isTsumo': is_tsumo,
        'isRiichi': is_riichi,
        'roundWind': round_wind,
        'playerWind': player_wind,
        'doraIndicators': [index_to_tile_notation(t // 4) for t in dora_indicators],
        'uraDoraIndicators': [index_to_tile_notation(t // 4) for t in ura_indicators],
        'flags': flags,
    }

    if result.error:
        case['expected'] = {'error': str(result.error)}
    else:
        case['expected'] = {
            'error': None,
            'han': result.han,
            'fu': result.fu,
            'costMain': result.cost['main'],
            'costAdditional': result.cost['additional'],
            'yaku': sorted(str(y) for y in result.yaku),
        }
    return case


def main():
    count = int(sys.argv[1]) if len(sys.argv) > 1 else 1000
    cases = [generate_case() for _ in range(count)]
    json.dump(cases, sys.stdout, ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()

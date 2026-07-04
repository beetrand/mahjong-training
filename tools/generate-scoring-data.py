# 点数計算テストデータ生成器
#
# 天鳳の実戦データで検証済みの MahjongRepository/mahjong (MIT) を正解として、
# ランダムな和了形の 役・翻・符・支払い のテストデータ(JSON)を生成する。
#
# 使い方（グローバル環境を汚さないこと。必ずvenvを使う）:
#   py -m venv .venv
#   .venv\Scripts\python.exe -m pip install mahjong
#   .venv\Scripts\python.exe tools\generate-scoring-data.py 1000 > data\scoring-cases.json

import json
import random
import sys

from mahjong.hand_calculating.hand import HandCalculator
from mahjong.hand_calculating.hand_config import HandConfig, OptionalRules
from mahjong.tile import TilesConverter
from mahjong.constants import EAST, SOUTH, WEST, NORTH

WIND_CONST = {1: EAST, 2: SOUTH, 3: WEST, 4: NORTH}

calculator = HandCalculator()
rng = random.Random(20260704)  # 再現可能にするため固定シード


def counts_to_strings(counts):
    """34種カウント -> (man, pin, sou, honors) の数字文字列"""
    man = ''.join(str(i + 1) * counts[i] for i in range(0, 9))
    pin = ''.join(str(i - 8) * counts[i] for i in range(9, 18))
    sou = ''.join(str(i - 17) * counts[i] for i in range(18, 27))
    honors = ''.join(str(i - 26) * counts[i] for i in range(27, 34))
    return man, pin, sou, honors


def counts_to_hand_notation(counts):
    """34種カウント -> このプロジェクトの手牌表記 (例: 123m456p789s11z)"""
    man, pin, sou, honors = counts_to_strings(counts)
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


def index_to_tile_notation(index):
    if index < 9:
        return f'{index + 1}m'
    if index < 18:
        return f'{index - 8}p'
    if index < 27:
        return f'{index - 17}s'
    return f'{index - 26}z'


def generate_regular_hand():
    """4面子+1雀頭のランダム和了形（34種カウント）"""
    while True:
        counts = [0] * 34
        for _ in range(4):
            if rng.random() < 0.6:
                suit = rng.randrange(3)
                start = rng.randrange(7)
                base = suit * 9 + start
                for i in range(3):
                    counts[base + i] += 1
            else:
                tile = rng.randrange(34)
                counts[tile] += 3
        counts[rng.randrange(34)] += 2
        if max(counts) <= 4:
            return counts


def generate_chiitoitsu_hand():
    """七対子のランダム和了形"""
    kinds = rng.sample(range(34), 7)
    counts = [0] * 34
    for k in kinds:
        counts[k] = 2
    return counts


def generate_kokushi_hand():
    """国士無双のランダム和了形"""
    terminals = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33]
    counts = [0] * 34
    for t in terminals:
        counts[t] = 1
    counts[rng.choice(terminals)] += 1
    return counts


def generate_case():
    r = rng.random()
    if r < 0.85:
        counts = generate_regular_hand()
    elif r < 0.95:
        counts = generate_chiitoitsu_hand()
    else:
        counts = generate_kokushi_hand()

    # 和了牌: 手牌にある牌からランダムに選ぶ
    present = [i for i in range(34) if counts[i] > 0]
    win_index = rng.choice(present)

    is_tsumo = rng.random() < 0.5
    is_riichi = rng.random() < 0.4  # 門前のみ生成するのでリーチ可
    round_wind = rng.choice([1, 2])
    player_wind = rng.choice([1, 2, 3, 4])

    man, pin, sou, honors = counts_to_strings(counts)
    tiles136 = TilesConverter.string_to_136_array(man=man, pin=pin, sou=sou, honors=honors)
    win_notation = index_to_tile_notation(win_index)
    # 手牌の中から和了牌のidを取る
    win_tile136 = next(t for t in tiles136 if t // 4 == win_index)

    config = HandConfig(
        is_tsumo=is_tsumo,
        is_riichi=is_riichi,
        player_wind=WIND_CONST[player_wind],
        round_wind=WIND_CONST[round_wind],
        options=OptionalRules(
            has_open_tanyao=True,
            has_aka_dora=False,
            has_double_yakuman=False,  # このプロジェクトはダブル役満未対応
        ),
    )

    result = calculator.estimate_hand_value(tiles136, win_tile136, config=config)

    case = {
        'hand': counts_to_hand_notation(counts),
        'winTile': win_notation,
        'isTsumo': is_tsumo,
        'isRiichi': is_riichi,
        'roundWind': round_wind,
        'playerWind': player_wind,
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

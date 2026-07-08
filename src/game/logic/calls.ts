// 鳴き（ポン・チー）の成立判定
//
// どちらも「捨て牌と組み合わさる牌が手牌にあるか」という局所的な判定なので
// 面子分解（シャンテン計算）は不要。
// ロン判定は手牌全体の分解が必要なため score.ts (tryScore) が担当する。
// 将来「鳴くべきか」の有利判定を足す場合はここにShantenCalculatorを持ち込む。

import { Tile } from '../../common/tile';

/** ポン可能か: 捨て牌と同種の牌（赤5は同一視）が手牌に2枚以上あるか */
export function canPon(tiles: readonly Tile[], discarded: Tile): boolean {
  return tiles.filter(t => t.equalsIgnoreRed(discarded)).length >= 2;
}

/** チーに使える手牌2枚の組み合わせを探す（重複除去済み） */
export function findChiOptions(tiles: readonly Tile[], discarded: Tile): [Tile, Tile][] {
  if (!discarded.isNumber()) return [];

  const options: [Tile, Tile][] = [];
  const seen = new Set<string>();

  const findTile = (value: number): Tile | undefined => {
    if (value < 1 || value > 9) return undefined;
    return tiles.find(t => t.suit === discarded.suit && t.value === value);
  };

  const patterns: [number, number][] = [
    [discarded.value - 2, discarded.value - 1],
    [discarded.value - 1, discarded.value + 1],
    [discarded.value + 1, discarded.value + 2]
  ];

  for (const [v1, v2] of patterns) {
    const t1 = findTile(v1);
    const t2 = findTile(v2);
    if (t1 && t2) {
      const key = `${t1.toString()}-${t2.toString()}`;
      if (!seen.has(key)) {
        seen.add(key);
        options.push([t1, t2]);
      }
    }
  }
  return options;
}

// リーチ宣言可能な打牌の計算

import { Hand } from '../../common/hand';
import type { Tile } from '../../common/tile';
import type { Component } from '../../common/component';
import { shantenCalculator } from './engines';

/**
 * リーチ宣言できる打牌（捨てた後の13枚がテンパイになるindex）を探す
 * 返り値のindexは手牌0-12、13はツモ切り
 */
export function findRiichiDiscardOptions(
  tiles: readonly Tile[],
  drawnTile: Tile | null,
  melds: readonly Component[],
  wallCount: number
): number[] {
  // 暗槓は門前を崩さないのでリーチ可能。明副露があれば不可
  if (!drawnTile || melds.some(m => !m.isConcealed) || wallCount === 0) return [];

  const fullTiles = [...tiles, drawnTile];
  const options: number[] = [];

  for (let i = 0; i < fullTiles.length; i++) {
    const remaining = fullTiles.filter((_, idx) => idx !== i);
    if (shantenCalculator.calculateShanten(new Hand(remaining, [...melds])).shanten === 0) {
      options.push(i);
    }
  }
  return options;
}

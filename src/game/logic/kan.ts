// カン（暗槓・加槓・大明槓）の成立判定
//
// ポン・チーと同じく「必要な牌が揃っているか」の局所判定のみで、面子分解は不要。
// カン後の嶺上ツモ・カンドラ公開などの進行はストアが担当する。

import { Tile } from '../../common/tile';
import { Component, ComponentType } from '../../common/component';

/**
 * 暗槓できる牌種を列挙（手牌13枚＋ツモ牌の中に同種4枚がある牌の代表牌）
 */
export function findAnkanOptions(tiles: readonly Tile[], drawnTile: Tile | null): Tile[] {
  if (!drawnTile) return [];

  const all = [...tiles, drawnTile];
  const byKind = new Map<number, Tile[]>();
  for (const tile of all) {
    const group = byKind.get(tile.index);
    if (group) {
      group.push(tile);
    } else {
      byKind.set(tile.index, [tile]);
    }
  }

  const options: Tile[] = [];
  for (const group of byKind.values()) {
    if (group.length >= 4) {
      options.push(group[0]);
    }
  }
  return options;
}

/**
 * 加槓できる副露のindexを列挙（ポンの刻子と同種の牌を手牌かツモ牌に持っている）
 */
export function findKakanOptions(
  tiles: readonly Tile[],
  drawnTile: Tile | null,
  melds: readonly Component[]
): number[] {
  if (!drawnTile) return [];

  const all = [...tiles, drawnTile];
  const options: number[] = [];
  melds.forEach((meld, index) => {
    if (meld.type !== ComponentType.TRIPLET || meld.isConcealed) return;
    if (all.some(t => t.equalsIgnoreRed(meld.getTileValue()))) {
      options.push(index);
    }
  });
  return options;
}

/**
 * 大明槓可能か: 捨て牌と同種の牌が手牌に3枚以上あるか
 */
export function canDaiminkan(tiles: readonly Tile[], discarded: Tile): boolean {
  return tiles.filter(t => t.equalsIgnoreRed(discarded)).length >= 3;
}

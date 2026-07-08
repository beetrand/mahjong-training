// 役判定で共用するComponentCombinationヘルパー関数

import { Tile } from '../../common/tile';
import type { ComponentCombination } from '../../common/component';
import { Component, ComponentType } from '../../common/component';
import type { YakuContext } from '../../common/types';

/** 完成面子（順子・刻子・槓子）を取得 */
export function getMelds(combination: ComponentCombination): Component[] {
  return combination.components.filter(c => c.isCompleteMentsu());
}

/** 雀頭を取得 */
export function getPair(combination: ComponentCombination): Component {
  const pair = combination.components.find(c => c.type === ComponentType.PAIR);
  if (!pair) {
    throw new Error('Pair not found in ComponentCombination');
  }
  return pair;
}

/** 全ての牌を取得 */
export function getAllTiles(combination: ComponentCombination): Tile[] {
  return combination.components.flatMap(c => c.tiles);
}

/** 役牌（三元牌・場風・自風）かどうか */
export function isYakuhaiTile(tile: Tile, context: YakuContext): boolean {
  if (tile.isDragon()) return true;
  if (tile.isWind()) {
    return tile.value === context.gameContext.roundWind ||
           tile.value === context.gameContext.playerWind;
  }
  return false;
}

/** 同一順子のペア数（一盃口=1、二盃口=2） */
export function countIdenticalSequencePairs(combination: ComponentCombination): number {
  const sequences = getMelds(combination).filter(m => m.type === ComponentType.SEQUENCE);
  const counts = new Map<number, number>();
  for (const seq of sequences) {
    const key = seq.getTileValue().index;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  let pairs = 0;
  for (const count of counts.values()) {
    pairs += Math.floor(count / 2);
  }
  return pairs;
}

/** 刻子・槓子を取得 */
export function getTripletsAndQuads(combination: ComponentCombination): Component[] {
  return combination.components.filter(c =>
    c.type === ComponentType.TRIPLET || c.type === ComponentType.QUAD
  );
}

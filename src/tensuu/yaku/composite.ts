// 複合形の手役: 三色・三暗刻・混老頭・チャンタ系・小三元・二盃口・染め手

import type { ComponentCombination } from '../../common/component';
import { Component, ComponentType } from '../../common/component';
import type { YakuContext } from '../../common/types';
import { Yaku } from './base';
import { getMelds, getAllTiles, countIdenticalSequencePairs, getTripletsAndQuads } from './helpers';

export class SanshokudoujunYaku extends Yaku {
  public readonly name = '三色同順';
  public readonly hanValue = 2;
  public readonly isYakuman = false;

  public isApplicable(combination: ComponentCombination, _context: YakuContext): boolean {
    const allMelds = getMelds(combination);
    const sequences = allMelds.filter((meld: Component) => meld.type === ComponentType.SEQUENCE);

    // 同じ数字の順子が3色にあるかチェック
    for (let value = 1; value <= 7; value++) {
      const suits = ['man', 'pin', 'sou'] as const;
      const foundSuits = suits.filter(suit =>
        sequences.some((seq: Component) => {
          const firstTile = seq.getTileValue();
          return firstTile.suit === suit && firstTile.value === value;
        })
      );

      if (foundSuits.length === 3) {
        return true;
      }
    }

    return false;
  }

  public getHanValue(_combination: ComponentCombination, context: YakuContext): number {
    // 副露がある場合は1翻（喰い下がり）
    return context.isOpenHand ? 1 : 2;
  }
}

export class SanshokudoukouYaku extends Yaku {
  public readonly name = '三色同刻';
  public readonly hanValue = 2;
  public readonly isYakuman = false;

  public isApplicable(combination: ComponentCombination, _context: YakuContext): boolean {
    const allMelds = getMelds(combination);
    const triplets = allMelds.filter((meld: Component) =>
      meld.type === ComponentType.TRIPLET || meld.type === ComponentType.QUAD
    );

    // 同じ数字の刻子が3色にあるかチェック
    for (let value = 1; value <= 9; value++) {
      const suits = ['man', 'pin', 'sou'] as const;
      const foundSuits = suits.filter(suit =>
        triplets.some((triplet: Component) => {
          const tile = triplet.getTileValue();
          return tile.suit === suit && tile.value === value;
        })
      );

      if (foundSuits.length === 3) {
        return true;
      }
    }

    return false;
  }
}

export class HonroutouYaku extends Yaku {
  public readonly name = '混老頭';
  public readonly hanValue = 2;
  public readonly isYakuman = false;

  public isApplicable(combination: ComponentCombination, _context: YakuContext): boolean {
    // 全て刻子・槓子・対子で構成（順子がない）。対々和形・七対子形の両方に対応
    const validShape = combination.components.every(c =>
      c.type === ComponentType.TRIPLET ||
      c.type === ComponentType.QUAD ||
      c.type === ComponentType.PAIR
    );
    if (!validShape) return false;

    // 全て幺九牌（1・9・字牌）
    return getAllTiles(combination).every(tile => tile.isTerminal());
  }
}

export class SanankoYaku extends Yaku {
  public readonly name = '三暗刻';
  public readonly hanValue = 2;
  public readonly isYakuman = false;

  public isApplicable(combination: ComponentCombination, _context: YakuContext): boolean {
    const concealedTriplets = combination.components.filter((meld: Component) =>
      meld.isConcealed && (meld.type === ComponentType.TRIPLET || meld.type === ComponentType.QUAD)
    );

    return concealedTriplets.length === 3;
  }
}

export class ChantaYaku extends Yaku {
  public readonly name = '混全帯幺九';
  public readonly hanValue = 2;
  public readonly isYakuman = false;

  public isApplicable(combination: ComponentCombination, _context: YakuContext): boolean {
    // 順子を含む（順子なしの幺九のみは混老頭・対々和の領分）
    const hasSequence = combination.components.some(c => c.type === ComponentType.SEQUENCE);
    if (!hasSequence) return false;

    // 全てのコンポーネントが幺九牌（1・9・字牌）を含む
    if (!combination.components.every(c => c.tiles.some(t => t.isTerminal()))) {
      return false;
    }

    // 字牌を含む（含まなければ純全帯幺九）
    return getAllTiles(combination).some(t => t.isHonor());
  }

  public getHanValue(_combination: ComponentCombination, context: YakuContext): number {
    return context.isOpenHand ? 1 : 2;
  }
}

export class JunchanYaku extends Yaku {
  public readonly name = '純全帯幺九';
  public readonly hanValue = 3;
  public readonly isYakuman = false;

  public isApplicable(combination: ComponentCombination, _context: YakuContext): boolean {
    const hasSequence = combination.components.some(c => c.type === ComponentType.SEQUENCE);
    if (!hasSequence) return false;

    // 字牌なし かつ 全てのコンポーネントが数牌の1・9を含む
    const allTiles = getAllTiles(combination);
    if (allTiles.some(t => t.isHonor())) return false;

    return combination.components.every(c =>
      c.tiles.some(t => t.isNumber() && (t.value === 1 || t.value === 9))
    );
  }

  public getHanValue(_combination: ComponentCombination, context: YakuContext): number {
    return context.isOpenHand ? 2 : 3;
  }
}

export class ShousangenYaku extends Yaku {
  public readonly name = '小三元';
  public readonly hanValue = 2;
  public readonly isYakuman = false;

  public isApplicable(combination: ComponentCombination, _context: YakuContext): boolean {
    // 三元牌の刻子2つ + 三元牌の雀頭（3つなら大三元）
    const dragonMelds = getTripletsAndQuads(combination)
      .filter(m => m.getTileValue().isDragon());
    const pair = combination.components.find(c => c.type === ComponentType.PAIR);
    return dragonMelds.length === 2 && !!pair && pair.getTileValue().isDragon();
  }
}

export class RyanpeikouYaku extends Yaku {
  public readonly name = '二盃口';
  public readonly hanValue = 3;
  public readonly isYakuman = false;

  public isApplicable(combination: ComponentCombination, context: YakuContext): boolean {
    if (context.isOpenHand) return false;
    return countIdenticalSequencePairs(combination) === 2;
  }
}

export class HonitsuYaku extends Yaku {
  public readonly name = '混一色';
  public readonly hanValue = 3;
  public readonly isYakuman = false;

  public isApplicable(combination: ComponentCombination, _context: YakuContext): boolean {
    const allTiles = getAllTiles(combination);
    const numberSuits = new Set(allTiles.filter(t => t.isNumber()).map(t => t.suit));
    const hasHonor = allTiles.some(t => t.isHonor());
    // 1種類の数牌 + 字牌あり（字牌なしなら清一色）
    return numberSuits.size === 1 && hasHonor;
  }

  public getHanValue(_combination: ComponentCombination, context: YakuContext): number {
    return context.isOpenHand ? 2 : 3;
  }
}

export class ChinitsuYaku extends Yaku {
  public readonly name = '清一色';
  public readonly hanValue = 6;
  public readonly isYakuman = false;

  public isApplicable(combination: ComponentCombination, _context: YakuContext): boolean {
    const allTiles = getAllTiles(combination);
    const numberSuits = new Set(allTiles.filter(t => t.isNumber()).map(t => t.suit));
    const hasHonor = allTiles.some(t => t.isHonor());
    return numberSuits.size === 1 && !hasHonor;
  }

  public getHanValue(_combination: ComponentCombination, context: YakuContext): number {
    return context.isOpenHand ? 5 : 6;
  }
}

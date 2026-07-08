// 役満

import type { ComponentCombination } from '../../common/component';
import { Component, ComponentType } from '../../common/component';
import type { YakuContext } from '../../common/types';
import { Yaku } from './base';
import { getMelds, getAllTiles, getTripletsAndQuads } from './helpers';

export class TenhouYaku extends Yaku {
  public readonly name = '天和';
  public readonly hanValue = 13;
  public readonly isYakuman = true;

  public isApplicable(_combination: ComponentCombination, context: YakuContext): boolean {
    // 親の配牌ツモ和了
    return !!context.winConditions.isTenhou &&
           context.isTsumo &&
           context.gameContext.playerWind === 1;
  }
}

export class ChiihouYaku extends Yaku {
  public readonly name = '地和';
  public readonly hanValue = 13;
  public readonly isYakuman = true;

  public isApplicable(_combination: ComponentCombination, context: YakuContext): boolean {
    // 子の第1ツモ和了
    return !!context.winConditions.isChiihou &&
           context.isTsumo &&
           context.gameContext.playerWind !== 1;
  }
}

export class TsuuiisouYaku extends Yaku {
  public readonly name = '字一色';
  public readonly hanValue = 13;
  public readonly isYakuman = true;

  public isApplicable(combination: ComponentCombination, _context: YakuContext): boolean {
    // 全て字牌（七対子形も対象）
    return getAllTiles(combination).every(t => t.isHonor());
  }
}

export class ChinroutouYaku extends Yaku {
  public readonly name = '清老頭';
  public readonly hanValue = 13;
  public readonly isYakuman = true;

  public isApplicable(combination: ComponentCombination, _context: YakuContext): boolean {
    // 全て数牌の1・9のみ
    return getAllTiles(combination).every(t => t.isNumber() && (t.value === 1 || t.value === 9));
  }
}

export class RyuuiisouYaku extends Yaku {
  public readonly name = '緑一色';
  public readonly hanValue = 13;
  public readonly isYakuman = true;

  public isApplicable(combination: ComponentCombination, _context: YakuContext): boolean {
    // 全て緑色の牌（索子の23468・發）
    return getAllTiles(combination).every(t =>
      (t.suit === 'sou' && [2, 3, 4, 6, 8].includes(t.value)) ||
      (t.isDragon() && t.value === 2)
    );
  }
}

export class ShousuushiiYaku extends Yaku {
  public readonly name = '小四喜';
  public readonly hanValue = 13;
  public readonly isYakuman = true;

  public isApplicable(combination: ComponentCombination, _context: YakuContext): boolean {
    // 風牌の刻子3つ + 風牌の雀頭
    const windMelds = getTripletsAndQuads(combination)
      .filter(m => m.getTileValue().isWind());
    const pair = combination.components.find(c => c.type === ComponentType.PAIR);
    return windMelds.length === 3 && !!pair && pair.getTileValue().isWind();
  }
}

export class DaisuushiiYaku extends Yaku {
  public readonly name = '大四喜';
  public readonly hanValue = 13;
  public readonly isYakuman = true;

  public isApplicable(combination: ComponentCombination, _context: YakuContext): boolean {
    const windMelds = getTripletsAndQuads(combination)
      .filter(m => m.getTileValue().isWind());
    return windMelds.length === 4;
  }
}

export class ChuurenPoutouYaku extends Yaku {
  public readonly name = '九蓮宝燈';
  public readonly hanValue = 13;
  public readonly isYakuman = true;

  public isApplicable(combination: ComponentCombination, context: YakuContext): boolean {
    if (context.isOpenHand) return false;

    const allTiles = getAllTiles(combination);
    if (allTiles.length !== 14) return false;

    // 清一色であること
    const suits = new Set(allTiles.map(t => t.suit));
    if (suits.size !== 1 || allTiles[0].isHonor()) return false;

    // 1112345678999 + 任意の1枚
    const counts = new Array(10).fill(0);
    for (const tile of allTiles) {
      counts[tile.value]++;
    }
    const required = [0, 3, 1, 1, 1, 1, 1, 1, 1, 3];
    return counts.every((count, value) => count >= required[value]);
  }
}

export class SuukantsuYaku extends Yaku {
  public readonly name = '四槓子';
  public readonly hanValue = 13;
  public readonly isYakuman = true;

  public isApplicable(combination: ComponentCombination, _context: YakuContext): boolean {
    const quads = combination.components.filter(c => c.type === ComponentType.QUAD);
    return quads.length === 4;
  }
}

export class KokushimusouYaku extends Yaku {
  public readonly name = '国士無双';
  public readonly hanValue = 13;
  public readonly isYakuman = true;

  public isApplicable(combination: ComponentCombination, _context: YakuContext): boolean {
    // 14枚全てが幺九牌で、13種類ちょうど（1種のみ対子）
    const allTiles = getAllTiles(combination);
    if (allTiles.length !== 14) return false;

    const terminalTypes = new Set<number>();
    for (const tile of allTiles) {
      if (!tile.isTerminal()) return false;
      terminalTypes.add(tile.index);
    }

    return terminalTypes.size === 13;
  }
}

export class SuuankoYaku extends Yaku {
  public readonly name = '四暗刻';
  public readonly hanValue = 13;
  public readonly isYakuman = true;

  public isApplicable(combination: ComponentCombination, context: YakuContext): boolean {
    const concealedTriplets = combination.components.filter((meld: Component) =>
      meld.isConcealed &&
      (meld.type === ComponentType.TRIPLET || meld.type === ComponentType.QUAD)
    );

    // ツモ和了、または単騎待ち（四暗刻単騎）のみ。シャンポンロンは明刻扱いで不成立
    return concealedTriplets.length === 4 && (context.isTsumo || context.waitType === 'tanki');
  }
}

export class DaisangenYaku extends Yaku {
  public readonly name = '大三元';
  public readonly hanValue = 13;
  public readonly isYakuman = true;

  public isApplicable(combination: ComponentCombination, _context: YakuContext): boolean {
    const allMelds = getMelds(combination);
    const dragonTriplets = allMelds.filter((meld: Component) =>
      (meld.type === ComponentType.TRIPLET || meld.type === ComponentType.QUAD) &&
      meld.getTileValue().isDragon()
    );

    const dragonValues = new Set(dragonTriplets.map(meld => meld.getTileValue().value));
    return dragonValues.size === 3; // 白發中の3種類
  }
}

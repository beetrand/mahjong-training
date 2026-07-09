// 基本手役: 平和・断幺九・役牌・一盃口・七対子・一気通貫・対々和

import type { ComponentCombination } from '../../common/component';
import { Component, ComponentType } from '../../common/component';
import type { YakuContext } from '../../common/types';
import { Yaku } from './base';
import { getMelds, getPair, getAllTiles, isYakuhaiTile, countIdenticalSequencePairs } from './helpers';

export class PinfuYaku extends Yaku {
  public readonly name = '平和';
  public readonly hanValue = 1;
  public readonly isYakuman = false;

  public isApplicable(combination: ComponentCombination, context: YakuContext): boolean {
    if (context.isOpenHand) return false;

    // 4面子が全て順子
    const allMelds = getMelds(combination);
    if (allMelds.length !== 4 || allMelds.some(meld => meld.type !== ComponentType.SEQUENCE)) {
      return false;
    }

    // 雀頭が役牌（三元牌・場風・自風）でない（客風は可）
    const pairTile = getPair(combination).getTileValue();
    if (isYakuhaiTile(pairTile, context)) {
      return false;
    }

    // 両面待ち
    return context.waitType === 'ryanmen';
  }
}

export class TanyaoYaku extends Yaku {
  public readonly name = '断幺九';
  public readonly hanValue = 1;
  public readonly isYakuman = false;

  public isApplicable(combination: ComponentCombination, _context: YakuContext): boolean {
    // 副露がある場合も適用可能（クイタン）。七対子形にも対応するため全Componentの牌で判定
    return getAllTiles(combination).every(tile => tile.isSimple());
  }
}

export class YakuhaiYaku extends Yaku {
  public readonly name = '役牌';
  public readonly hanValue = 1;
  public readonly isYakuman = false;

  public isApplicable(combination: ComponentCombination, context: YakuContext): boolean {
    return this.countYakuhaiMelds(combination, context) > 0;
  }

  public getHanValue(combination: ComponentCombination, context: YakuContext): number {
    // 役牌の刻子・槓子1つにつき1翻（連風牌は場風+自風で2翻になる）
    return this.countYakuhaiMelds(combination, context);
  }

  private countYakuhaiMelds(combination: ComponentCombination, context: YakuContext): number {
    let count = 0;
    for (const meld of getMelds(combination)) {
      if (meld.type !== ComponentType.TRIPLET && meld.type !== ComponentType.QUAD) continue;
      const tile = meld.getTileValue();
      if (tile.isDragon()) {
        count++;
      } else if (tile.isWind()) {
        if (tile.value === context.gameContext.roundWind) count++;
        if (tile.value === context.gameContext.playerWind) count++;
      }
    }
    return count;
  }
}

export class IipeikoYaku extends Yaku {
  public readonly name = '一盃口';
  public readonly hanValue = 1;
  public readonly isYakuman = false;

  public isApplicable(combination: ComponentCombination, context: YakuContext): boolean {
    if (context.isOpenHand) return false;
    // 同一順子のペアがちょうど1組（2組は二盃口）
    return countIdenticalSequencePairs(combination) === 1;
  }
}

export class ChitoitsuYaku extends Yaku {
  public readonly name = '七対子';
  public readonly hanValue = 2;
  public readonly isYakuman = false;

  public isApplicable(combination: ComponentCombination, context: YakuContext): boolean {
    if (context.isOpenHand) return false;

    // 7つの対子で構成され、全て異なる牌種であること
    const components = combination.components;
    if (components.length !== 7 || components.some(c => c.type !== ComponentType.PAIR)) {
      return false;
    }

    const tileKinds = new Set(components.map(c => c.getTileValue().index));
    return tileKinds.size === 7;
  }
}

export class IttsuYaku extends Yaku {
  public readonly name = '一気通貫';
  public readonly hanValue = 2;
  public readonly isYakuman = false;

  public isApplicable(combination: ComponentCombination, _context: YakuContext): boolean {
    const allMelds = getMelds(combination);
    const sequences = allMelds.filter((meld: Component) => meld.type === ComponentType.SEQUENCE);

    for (const suit of ['man', 'pin', 'sou'] as const) {
      const suitSequences = sequences.filter((seq: Component) => seq.getTileValue().suit === suit);

      const has123 = suitSequences.some((seq: Component) => seq.getTileValue().value === 1);
      const has456 = suitSequences.some((seq: Component) => seq.getTileValue().value === 4);
      const has789 = suitSequences.some((seq: Component) => seq.getTileValue().value === 7);

      if (has123 && has456 && has789) {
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

export class ToitoiYaku extends Yaku {
  public readonly name = '対々和';
  public readonly hanValue = 2;
  public readonly isYakuman = false;

  public isApplicable(combination: ComponentCombination, _context: YakuContext): boolean {
    // 4つの面子が全て刻子または槓子
    const allMelds = getMelds(combination);
    const tripletOrQuads = allMelds.filter((meld: Component) =>
      meld.type === ComponentType.TRIPLET || meld.type === ComponentType.QUAD
    );

    return tripletOrQuads.length === 4;
  }
}

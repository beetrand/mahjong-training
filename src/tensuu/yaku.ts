// 役判定システム

import { Tile } from '../common/tile';
import type { ComponentCombination } from '../common/component';
import { Component, ComponentType } from '../common/component';
import type { YakuContext } from '../common/types';

// ComponentCombinationヘルパー関数
function getMelds(combination: ComponentCombination): Component[] {
  return combination.components.filter(c => c.isCompleteMentsu());
}

function getPair(combination: ComponentCombination): Component {
  const pair = combination.components.find(c => c.type === ComponentType.PAIR);
  if (!pair) {
    throw new Error('Pair not found in ComponentCombination');
  }
  return pair;
}

function getAllTiles(combination: ComponentCombination): Tile[] {
  return combination.components.flatMap(c => c.tiles);
}

// 役牌（三元牌・場風・自風）かどうか
function isYakuhaiTile(tile: Tile, context: YakuContext): boolean {
  if (tile.isDragon()) return true;
  if (tile.isWind()) {
    return tile.value === context.gameContext.roundWind ||
           tile.value === context.gameContext.playerWind;
  }
  return false;
}

// 同一順子のペア数（一盃口=1、二盃口=2）
function countIdenticalSequencePairs(combination: ComponentCombination): number {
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

// 刻子・槓子を取得
function getTripletsAndQuads(combination: ComponentCombination): Component[] {
  return combination.components.filter(c =>
    c.type === ComponentType.TRIPLET || c.type === ComponentType.QUAD
  );
}

export interface YakuResult {
  readonly name: string;
  readonly hanValue: number;
  readonly isYakuman: boolean;
  readonly isSuppressed: boolean;
}

export abstract class Yaku {
  public abstract readonly name: string;
  public abstract readonly hanValue: number;
  public abstract readonly isYakuman: boolean;

  public abstract isApplicable(combination: ComponentCombination, context: YakuContext): boolean;
  
  public suppressedBy(): string[] {
    return [];
  }

  public getHanValue(_combination: ComponentCombination, _context: YakuContext): number {
    return this.hanValue;
  }
}

// 1翻役
export class RiichiYaku extends Yaku {
  public readonly name = 'リーチ';
  public readonly hanValue = 1;
  public readonly isYakuman = false;

  public isApplicable(_combination: ComponentCombination, context: YakuContext): boolean {
    // ダブルリーチ時はダブルリーチ(2翻)に置き換わる
    return context.isRiichi && !context.winConditions.isDoubleRiichi;
  }
}

export class DoubleRiichiYaku extends Yaku {
  public readonly name = 'ダブルリーチ';
  public readonly hanValue = 2;
  public readonly isYakuman = false;

  public isApplicable(_combination: ComponentCombination, context: YakuContext): boolean {
    return context.isRiichi && !!context.winConditions.isDoubleRiichi;
  }
}

export class IppatsuYaku extends Yaku {
  public readonly name = '一発';
  public readonly hanValue = 1;
  public readonly isYakuman = false;

  public isApplicable(_combination: ComponentCombination, context: YakuContext): boolean {
    return context.isRiichi && !!context.winConditions.isIppatsu;
  }
}

export class RinshanYaku extends Yaku {
  public readonly name = '嶺上開花';
  public readonly hanValue = 1;
  public readonly isYakuman = false;

  public isApplicable(_combination: ComponentCombination, context: YakuContext): boolean {
    return context.isTsumo && !!context.winConditions.isRinshan;
  }
}

export class ChankanYaku extends Yaku {
  public readonly name = '槍槓';
  public readonly hanValue = 1;
  public readonly isYakuman = false;

  public isApplicable(_combination: ComponentCombination, context: YakuContext): boolean {
    return !context.isTsumo && !!context.winConditions.isChankan;
  }
}

export class HaiteiYaku extends Yaku {
  public readonly name = '海底摸月';
  public readonly hanValue = 1;
  public readonly isYakuman = false;

  public isApplicable(_combination: ComponentCombination, context: YakuContext): boolean {
    return context.isTsumo && !!context.winConditions.isHaitei;
  }
}

export class HouteiYaku extends Yaku {
  public readonly name = '河底撈魚';
  public readonly hanValue = 1;
  public readonly isYakuman = false;

  public isApplicable(_combination: ComponentCombination, context: YakuContext): boolean {
    return !context.isTsumo && !!context.winConditions.isHoutei;
  }
}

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

export class TsumoYaku extends Yaku {
  public readonly name = 'ツモ';
  public readonly hanValue = 1;
  public readonly isYakuman = false;

  public isApplicable(_combination: ComponentCombination, context: YakuContext): boolean {
    return context.isTsumo && context.isOpenHand === false;
  }
}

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

// 2翻役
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

// 副露関連の役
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

// 役満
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

// 役判定エンジン
export class YakuDetector {
  private yakuList: Yaku[];

  constructor() {
    this.yakuList = [
      new RiichiYaku(),
      new DoubleRiichiYaku(),
      new IppatsuYaku(),
      new RinshanYaku(),
      new ChankanYaku(),
      new HaiteiYaku(),
      new HouteiYaku(),
      new TenhouYaku(),
      new ChiihouYaku(),
      new TsumoYaku(),
      new PinfuYaku(),
      new TanyaoYaku(),
      new YakuhaiYaku(),
      new IipeikoYaku(),
      new ChitoitsuYaku(),
      new IttsuYaku(),
      new ToitoiYaku(),
      new SanshokudoujunYaku(),
      new SanshokudoukouYaku(),
      new HonroutouYaku(),
      new SanankoYaku(),
      new ChantaYaku(),
      new ShousangenYaku(),
      new JunchanYaku(),
      new RyanpeikouYaku(),
      new HonitsuYaku(),
      new ChinitsuYaku(),
      new KokushimusouYaku(),
      new SuuankoYaku(),
      new DaisangenYaku(),
      new TsuuiisouYaku(),
      new ChinroutouYaku(),
      new RyuuiisouYaku(),
      new ShousuushiiYaku(),
      new DaisuushiiYaku(),
      new ChuurenPoutouYaku(),
      new SuukantsuYaku(),
    ];
  }

  public detectYaku(combination: ComponentCombination, context: YakuContext): YakuResult[] {
    const results: YakuResult[] = [];
    
    for (const yaku of this.yakuList) {
      if (yaku.isApplicable(combination, context)) {
        // 喰い下がり・役牌の複数などは各役のgetHanValueが考慮する
        results.push({
          name: yaku.name,
          hanValue: yaku.getHanValue(combination, context),
          isYakuman: yaku.isYakuman,
          isSuppressed: false
        });
      }
    }

    return this.applySuppression(results);
  }

  public calculateTotalHan(yakuResults: YakuResult[]): number {
    const activeYaku = yakuResults.filter(result => !result.isSuppressed);
    
    // 役満がある場合は役満のみカウント
    const yakumanYaku = activeYaku.filter(result => result.isYakuman);
    if (yakumanYaku.length > 0) {
      return yakumanYaku.reduce((total, yaku) => total + yaku.hanValue, 0);
    }
    
    return activeYaku.reduce((total, yaku) => total + yaku.hanValue, 0);
  }

  private applySuppression(yakuResults: YakuResult[]): YakuResult[] {
    // 役の抑制関係を適用（平和とツモは両立し、符計算側で平和ツモ20符として扱う）
    const results = [...yakuResults];

    // 役満がある場合は通常役を抑制
    const hasYakuman = results.some(r => r.isYakuman);
    if (hasYakuman) {
      for (let i = 0; i < results.length; i++) {
        if (!results[i].isYakuman) {
          results[i] = { ...results[i], isSuppressed: true };
        }
      }
    }

    return results;
  }

  public addYaku(yaku: Yaku): void {
    this.yakuList.push(yaku);
  }
}
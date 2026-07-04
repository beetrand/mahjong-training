// 麻雀点数計算統合クラス
// 和了判定・手牌分析はHandAnalyzerに委譲し、
// 和了時の面子分解を役判定(YakuDetector)・符計算(FuCalculator)・
// 点数計算(ScoreCalculator)・支払い計算(PaymentCalculator)へ接続する

import { Hand } from '../common/hand';
import { Tile } from '../common/tile';
import { Component, ComponentType } from '../common/component';
import type { ComponentCombination } from '../common/component';
import { ScoringResult, FuCalculator, ScoreCalculator, PaymentCalculator } from './scoring';
import type { FuResult, ScoreResult } from './scoring';
import { YakuDetector } from './yaku';
import type { YakuResult } from './yaku';
import { HandAnalyzer } from './hand-analyzer';
import type { WinningAnalysisResult } from './hand-analyzer';
import { ShantenCalculator } from './shanten-calculator';
import type { ShantenAnalysisResult } from './shanten-calculator';
import { Wind } from '../common/types';
import type {
  GameContext,
  BonusPoints,
  HandAnalysisResult,
  HandState,
  YakuContext,
  FuContext,
  WaitType,
  WinConditions
} from '../common/types';

/**
 * 和了形の候補（完成した面子分解＋待ちタイプ）
 */
interface WinningCandidate {
  combination: ComponentCombination;
  waitType: WaitType | null;
}

/**
 * 評価済み候補（役・符・点数まで計算済み）
 */
interface EvaluatedCandidate {
  candidate: WinningCandidate;
  yakuResults: YakuResult[];
  totalHan: number;
  fuResult: FuResult;
  scoreResult: ScoreResult;
}

export class MahjongScorer {
  private shantenCalculator = new ShantenCalculator();
  private handAnalyzer = new HandAnalyzer();
  private yakuDetector = new YakuDetector();
  private fuCalculator = new FuCalculator();
  private scoreCalculator = new ScoreCalculator();
  private paymentCalculator = new PaymentCalculator();

  /**
   * 手牌のシャンテン数を計算（副露対応）
   */
  public calculateShanten(hand: Hand): ShantenAnalysisResult {
    return this.shantenCalculator.calculateShanten(hand);
  }

  /**
   * 手牌が和了形かチェック
   * ツモ牌を除いた13枚がテンパイし、待ち牌にツモ牌が含まれることで判定
   */
  public isWinningHand(hand: Hand): boolean {
    return this.handAnalyzer.isWinning(hand);
  }

  /**
   * 手牌の状態を分析（和了・テンパイ・未完成と有効牌）
   */
  public analyzeHandState(hand: Hand): HandAnalysisResult {
    const progress = this.handAnalyzer.analyzeHandProgress(hand);
    const isWinning = this.handAnalyzer.isWinning(hand);

    let handState: HandState;
    let message: string;
    let shanten: number;

    if (isWinning) {
      handState = 'winning';
      message = '上がり';
      shanten = -1;
    } else if (progress.isTenpai) {
      handState = 'tenpai';
      message = 'テンパイ';
      shanten = 0;
    } else {
      handState = 'incomplete';
      message = `${progress.shanten}シャンテン`;
      shanten = progress.shanten;
    }

    const usefulTiles = isWinning ? [] : progress.effectiveTiles.map(tile => tile.toString());
    const usefulTileCount = isWinning ? 0 : this.countRemainingTiles(progress.effectiveTiles, hand);

    return {
      handState,
      shanten,
      bestHandType: progress.handType,
      usefulTiles,
      usefulTileCount,
      message
    };
  }

  /**
   * 有効牌の残り枚数を計算（自分から見えている牌を差し引く）
   */
  private countRemainingTiles(usefulTiles: Tile[], hand: Hand): number {
    const allTiles = hand.getAllTiles();
    let remainingCount = 0;

    for (const usefulTile of usefulTiles) {
      const usedCount = allTiles.filter(tile => tile.equalsIgnoreRed(usefulTile)).length;
      remainingCount += Math.max(0, 4 - usedCount);
    }

    return remainingCount;
  }

  /**
   * 和了手牌の点数を計算
   * 複数の面子分解がある場合は最高点の分解を採用する
   */
  public scoreHand(hand: Hand, bonuses: BonusPoints = { riichiSticks: 0, honbaSticks: 0 }): ScoringResult {
    if (!hand.drawnTile) {
      throw new Error('和了牌（drawnTile）が指定されていません');
    }

    const winningAnalysis = this.handAnalyzer.analyzeWinning(hand);
    if (!winningAnalysis.isWinning) {
      const progress = winningAnalysis.handProgress;
      const stateMsg = progress.isTenpai ? 'テンパイ' : `${progress.shanten}シャンテン`;
      throw new Error(`和了形ではありません（${stateMsg}）`);
    }

    const candidates = this.buildWinningCandidates(hand, winningAnalysis);
    if (candidates.length === 0) {
      throw new Error('和了形の面子分解に失敗しました');
    }

    const isDealer = hand.gameContext.playerWind === Wind.EAST;
    const doraResults = this.buildDoraResults(hand);
    const evaluated = this.evaluateCandidates(candidates, hand, isDealer, doraResults);

    if (evaluated.length === 0) {
      throw new Error('役がありません');
    }

    // 最高点の候補を採用（同点なら翻数が多い方、それも同じなら符が高い方）
    const best = evaluated.reduce((a, b) => {
      if (b.scoreResult.finalScore !== a.scoreResult.finalScore) {
        return b.scoreResult.finalScore > a.scoreResult.finalScore ? b : a;
      }
      if (b.totalHan !== a.totalHan) {
        return b.totalHan > a.totalHan ? b : a;
      }
      return b.fuResult.totalFu > a.fuResult.totalFu ? b : a;
    });

    const paymentResult = this.paymentCalculator.calculatePayments(
      best.scoreResult,
      hand.isTsumo,
      isDealer,
      bonuses
    );

    return new ScoringResult(
      candidates.map(c => c.combination),
      best.candidate.combination,
      best.yakuResults,
      best.fuResult,
      best.scoreResult,
      paymentResult
    );
  }

  /**
   * ドラ（表・裏・赤）の翻を計算してYakuResult形式で返す
   * ドラは役ではないため、役が1つ以上ある場合にのみ加算される
   */
  private buildDoraResults(hand: Hand): YakuResult[] {
    const allTiles = hand.getAllTiles();
    const gameContext = hand.gameContext;
    const results: YakuResult[] = [];

    const omoteDora = this.countDora(allTiles, gameContext.doraIndicators);
    if (omoteDora > 0) {
      results.push({ name: 'ドラ', hanValue: omoteDora, isYakuman: false, isSuppressed: false });
    }

    // 裏ドラはリーチ時のみ
    if (hand.isRiichi) {
      const uraDora = this.countDora(allTiles, gameContext.uraDoraIndicators);
      if (uraDora > 0) {
        results.push({ name: '裏ドラ', hanValue: uraDora, isYakuman: false, isSuppressed: false });
      }
    }

    // 赤ドラ
    if (gameContext.hasRedDora) {
      const akaDora = allTiles.filter(tile => tile.isRed).length;
      if (akaDora > 0) {
        results.push({ name: '赤ドラ', hanValue: akaDora, isYakuman: false, isSuppressed: false });
      }
    }

    return results;
  }

  /**
   * 表示牌リストからドラの枚数を数える
   */
  private countDora(tiles: Tile[], indicators: string[]): number {
    let count = 0;
    for (const indicatorStr of indicators) {
      const doraIndex = this.getDoraIndexFromIndicator(Tile.fromString(indicatorStr));
      count += tiles.filter(tile => tile.index === doraIndex).length;
    }
    return count;
  }

  /**
   * 表示牌からドラ牌のインデックスを求める
   * 数牌: 次の数字（9→1）、風牌: 東→南→西→北→東、三元牌: 白→發→中→白
   */
  private getDoraIndexFromIndicator(indicator: Tile): number {
    if (indicator.suit === 'wind') {
      return 27 + (indicator.value % 4);
    }
    if (indicator.suit === 'dragon') {
      return 31 + (indicator.value % 3);
    }
    const suitBase = indicator.index - (indicator.value - 1);
    return suitBase + (indicator.value % 9);
  }

  /**
   * 各候補の役・符・点数を評価（役なし候補は除外）
   */
  private evaluateCandidates(
    candidates: WinningCandidate[],
    hand: Hand,
    isDealer: boolean,
    doraResults: YakuResult[]
  ): EvaluatedCandidate[] {
    const evaluated: EvaluatedCandidate[] = [];

    for (const candidate of candidates) {
      const yakuContext: YakuContext = {
        gameContext: hand.gameContext,
        winningTile: hand.drawnTile!.toString(),
        isTsumo: hand.isTsumo,
        isRiichi: hand.isRiichi,
        isOpenHand: hand.isOpenHand(),
        waitType: candidate.waitType,
        winConditions: hand.winConditions
      };

      let yakuResults = this.yakuDetector.detectYaku(candidate.combination, yakuContext);
      let totalHan = this.yakuDetector.calculateTotalHan(yakuResults);
      if (totalHan === 0) {
        continue;
      }

      // ドラを加算（役満時は加算しない）
      const hasYakuman = yakuResults.some(y => y.isYakuman && !y.isSuppressed);
      if (!hasYakuman && doraResults.length > 0) {
        yakuResults = [...yakuResults, ...doraResults];
        totalHan += doraResults.reduce((sum, d) => sum + d.hanValue, 0);
      }

      const fuContext: FuContext = {
        gameContext: hand.gameContext,
        winningTile: hand.drawnTile!.toString(),
        isTsumo: hand.isTsumo,
        isOpenHand: hand.isOpenHand(),
        waitType: candidate.waitType
      };

      const fuResult = this.fuCalculator.calculateFu(candidate.combination, fuContext);
      const scoreResult = this.scoreCalculator.calculateScore(totalHan, fuResult.totalFu, isDealer);

      evaluated.push({ candidate, yakuResults, totalHan, fuResult, scoreResult });
    }

    return evaluated;
  }

  /**
   * 和了形の候補（面子分解）を全て構築
   * 通常手のテンパイ分解＋和了牌のマージに加え、七対子形・国士形も候補に含める
   */
  private buildWinningCandidates(hand: Hand, winningAnalysis: WinningAnalysisResult): WinningCandidate[] {
    const winningTile = hand.drawnTile!;
    const candidates: WinningCandidate[] = [];

    // 通常手: テンパイ分解の待ちコンポーネントに和了牌をマージ
    if (winningAnalysis.winningInfo) {
      for (const entry of winningAnalysis.winningInfo.compositionsWithWaitTypes) {
        const combination = this.completeComposition(
          entry.composition.components,
          entry.composition.winningTilePosition.componentIndex,
          winningTile,
          hand
        );
        if (combination) {
          candidates.push({
            combination,
            waitType: (entry.waitType || null) as WaitType | null
          });
        }
      }
    }

    // 七対子形（門前のみ）
    const chitoitsuCombination = this.buildChitoitsuCombination(hand);
    if (chitoitsuCombination) {
      candidates.push({ combination: chitoitsuCombination, waitType: 'tanki' });
    }

    // 国士無双形（門前のみ）
    const kokushiCombination = this.buildKokushiCombination(hand);
    if (kokushiCombination) {
      candidates.push({ combination: kokushiCombination, waitType: 'tanki' });
    }

    return candidates;
  }

  /**
   * テンパイ分解の待ちコンポーネントに和了牌をマージして完成形を作る
   */
  private completeComposition(
    components: Component[],
    waitComponentIndex: number,
    winningTile: Tile,
    hand: Hand
  ): ComponentCombination | null {
    const waitComponent = components[waitComponentIndex];
    if (!waitComponent) {
      return null;
    }

    const completedComponent = this.completeComponent(waitComponent, winningTile, hand.isTsumo);
    if (!completedComponent) {
      return null;
    }

    const completedComponents = components.map((component, index) =>
      index === waitComponentIndex ? completedComponent : component
    );

    return {
      components: [...completedComponents, ...hand.openMelds],
      winningTile
    };
  }

  /**
   * 待ちコンポーネント＋和了牌 → 完成コンポーネント
   */
  private completeComponent(component: Component, winningTile: Tile, isTsumo: boolean): Component | null {
    switch (component.type) {
      case ComponentType.TAATSU:
        // 搭子 + 和了牌 = 順子
        return new Component([...component.tiles, winningTile], ComponentType.SEQUENCE, true);

      case ComponentType.PAIR:
        // 対子 + 和了牌 = 刻子（シャンポンロンは明刻扱い）
        return new Component([...component.tiles, winningTile], ComponentType.TRIPLET, isTsumo);

      case ComponentType.ISOLATED:
        // 孤立牌 + 和了牌 = 雀頭（単騎待ち）
        return new Component([component.tiles[0], winningTile], ComponentType.PAIR, true);

      default:
        return null;
    }
  }

  /**
   * 七対子形の分解を構築（該当しない場合はnull）
   */
  private buildChitoitsuCombination(hand: Hand): ComponentCombination | null {
    if (hand.hasMelds()) {
      return null;
    }

    const tiles = hand.getConcealedTiles();
    if (tiles.length !== 14) {
      return null;
    }

    const groups = this.groupTilesByKind(tiles);
    if (groups.size !== 7 || [...groups.values()].some(group => group.length !== 2)) {
      return null;
    }

    const pairs = [...groups.values()].map(group =>
      new Component(group, ComponentType.PAIR, true)
    );

    return { components: pairs, winningTile: hand.drawnTile };
  }

  /**
   * 国士無双形の分解を構築（該当しない場合はnull）
   * 雀頭1つ＋孤立牌12枚として表現する
   */
  private buildKokushiCombination(hand: Hand): ComponentCombination | null {
    if (hand.hasMelds()) {
      return null;
    }

    const tiles = hand.getConcealedTiles();
    if (tiles.length !== 14 || !tiles.every(tile => tile.isTerminal())) {
      return null;
    }

    const groups = this.groupTilesByKind(tiles);
    if (groups.size !== 13) {
      return null;
    }

    const components: Component[] = [];
    for (const group of groups.values()) {
      if (group.length === 2) {
        components.push(new Component(group, ComponentType.PAIR, true));
      } else if (group.length === 1) {
        components.push(new Component(group, ComponentType.ISOLATED, true));
      } else {
        return null;
      }
    }

    return { components, winningTile: hand.drawnTile };
  }

  /**
   * 牌を種類（index）ごとにグループ化
   */
  private groupTilesByKind(tiles: Tile[]): Map<number, Tile[]> {
    const groups = new Map<number, Tile[]>();
    for (const tile of tiles) {
      const group = groups.get(tile.index);
      if (group) {
        group.push(tile);
      } else {
        groups.set(tile.index, [tile]);
      }
    }
    return groups;
  }

  /**
   * 文字列から手牌の状態を分析
   */
  public analyzeHandStateFromString(tilesStr: string, drawnTile: string, gameContext: GameContext): HandAnalysisResult {
    const hand = Hand.fromString(tilesStr, {
      drawnTile,
      isTsumo: true,
      gameContext
    });
    return this.analyzeHandState(hand);
  }

  /**
   * 文字列から点数計算（副露表記対応）
   * 例: scoreHandFromString("123m456p789s1122z3m", "3m", true, gameContext)
   *     scoreHandFromString("123m456p11z22z [777p+] ", "1z", false, gameContext)
   */
  public scoreHandFromString(
    handStr: string,
    drawnTile: string,
    isTsumo: boolean,
    gameContext: GameContext,
    options: {
      isRiichi?: boolean;
      bonuses?: BonusPoints;
      winConditions?: WinConditions;
    } = {}
  ): ScoringResult {
    const hand = Hand.fromString(handStr, {
      drawnTile,
      isTsumo,
      gameContext,
      isRiichi: options.isRiichi || false,
      winConditions: options.winConditions
    });

    const expectedCount = hand.calculateExpectedTileCount();
    if (hand.getConcealedTileCount() !== expectedCount) {
      throw new Error(
        `手牌の枚数が不正です: ${hand.getConcealedTileCount()}枚（期待値: ${expectedCount}枚）`
      );
    }

    return this.scoreHand(hand, options.bonuses || { riichiSticks: 0, honbaSticks: 0 });
  }

  /**
   * 手牌を包括的に評価（シャンテン数に応じて適切な情報を返す）
   */
  public evaluateHand(
    tilesStr: string,
    drawnTile: string,
    gameContext: GameContext,
    options: {
      isTsumo?: boolean;
      isRiichi?: boolean;
      bonuses?: BonusPoints;
    } = {}
  ): {
    analysis: HandAnalysisResult;
    scoring?: ScoringResult;
    recommendations: string[];
  } {
    const hand = Hand.fromString(tilesStr, {
      drawnTile,
      isTsumo: options.isTsumo || false,
      gameContext,
      isRiichi: options.isRiichi
    });
    const analysis = this.analyzeHandState(hand);

    let scoring: ScoringResult | undefined;
    const recommendations: string[] = [];

    switch (analysis.handState) {
      case 'winning':
        try {
          scoring = this.scoreHand(hand, options.bonuses || { riichiSticks: 0, honbaSticks: 0 });
          recommendations.push(`和了！ ${scoring.getDisplayString()}`);
        } catch (error) {
          recommendations.push(`和了形ですが点数計算でエラー: ${error instanceof Error ? error.message : error}`);
        }
        break;

      case 'tenpai':
        recommendations.push(`テンパイ！待ち牌: ${analysis.usefulTiles.join(', ')} (残り${analysis.usefulTileCount}枚)`);
        if (analysis.bestHandType === 'chitoitsu') {
          recommendations.push('七対子でのテンパイです。');
        } else if (analysis.bestHandType === 'kokushi') {
          recommendations.push('国士無双でのテンパイです。');
        }
        break;

      case 'incomplete':
        recommendations.push(`${analysis.shanten}シャンテン`);
        if (analysis.usefulTiles.length > 0) {
          recommendations.push(`有効牌: ${analysis.usefulTiles.join(', ')} (残り${analysis.usefulTileCount}枚)`);
        }

        if (analysis.bestHandType === 'chitoitsu') {
          recommendations.push('七対子を狙っています。');
        } else if (analysis.bestHandType === 'kokushi') {
          recommendations.push('国士無双を狙っています。');
        } else {
          recommendations.push('通常手を狙っています。');
        }
        break;
    }

    return {
      analysis,
      scoring,
      recommendations
    };
  }
}

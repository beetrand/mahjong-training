import { Hand } from '../common/hand';
import { Tile } from '../common/tile';
import { Component } from '../common/component';
import { HandType } from '../common/types';
import { EffectiveTilesCalculator, type TenpaiEffectiveTilesResult } from './effective-tiles-calculator';
import { ShantenCalculator, type MentsuComposition } from './shanten-calculator';

/**
 * 和了分析結果
 */
export interface WinningAnalysisResult {
  isWinning: boolean;
  handProgress: HandProgressResult;  // 常に手牌進行情報を含む
  winningInfo?: {
    winningTile: Tile;
    compositionsWithWaitTypes: WinningCompositionWithWaitType[];
  };
}

/**
 * 手牌進行状況の分析結果
 */
export interface HandProgressResult {
  // 基本情報
  shanten: number;                                 // シャンテン数（0=テンパイ, 1以上=向聴）
  handType: HandType;                              // 最適な手牌タイプ

  // 有効牌情報
  effectiveTiles: Tile[];                          // 有効牌一覧

  // 詳細情報（通常手の場合）
  mentsuCompositions?: MentsuComposition[];         // 面子構成

  // テンパイ時の詳細情報
  tenpaiEffectiveTiles?: TenpaiEffectiveTilesResult;

  // 便利なフラグ
  isTenpai: boolean;     // shanten === 0
  isIshanten: boolean;   // shanten === 1
}

/**
 * 和了時の面子構成
 */
export interface WinningComposition {
  handType: HandType;
  components: Component[];
  winningTilePosition: {
    componentIndex: number;
    positionInComponent: number;
  };
}

/**
 * 和了時の面子構成と待ちタイプのセット
 */
export interface WinningCompositionWithWaitType {
  composition: WinningComposition;
  waitType: string; // 文字列形式の待ちタイプ
}

/**
 * 手牌分析クラス
 * 13枚の手牌に対する進行分析と、和了牌を添えた和了分析を提供する
 */
export class HandAnalyzer {
  private effectiveTilesCalculator: EffectiveTilesCalculator;
  private shantenCalculator: ShantenCalculator;

  constructor() {
    this.effectiveTilesCalculator = new EffectiveTilesCalculator();
    this.shantenCalculator = new ShantenCalculator();
  }

  /**
   * 和了判定（ツモ・ロン共通）
   * 判定はShantenCalculator.isWinningHandに一本化されている
   */
  public isWinning(hand: Hand, winningTile: Tile): boolean {
    return this.shantenCalculator.isWinningHand(hand, winningTile);
  }

  /**
   * 包括的な和了分析
   */
  public analyzeWinning(hand: Hand, winningTile: Tile): WinningAnalysisResult {
    // 和了分析では汎用の有効牌スキャン（34種を1枚ずつ試す重い処理）は不要。
    // 必要なのはシャンテンと待ち種別だけなので includeEffectiveTiles=false で省く。
    const progress = this.analyzeHandProgress(hand, false);

    if (!this.isWinning(hand, winningTile)) {
      return {
        isWinning: false,
        handProgress: progress
      };
    }

    // 和了の場合 - 和了牌に関連する面子構成と待ちタイプのみを抽出
    const winningCompositionsWithWaitTypes = this.extractWinningCompositions(winningTile, progress);

    return {
      isWinning: true,
      handProgress: progress,
      winningInfo: {
        winningTile,
        compositionsWithWaitTypes: winningCompositionsWithWaitTypes
      }
    };
  }

  /**
   * 手牌の進行状況を包括的に分析
   * シャンテン数、有効牌情報を提供
   * @param includeEffectiveTiles 汎用の有効牌スキャン（34種を1枚ずつ試す重い処理）を行うか。
   *   表示用の待ち牌一覧が必要なときはtrue。和了分析など不要なときはfalseで大幅に高速化する。
   */
  public analyzeHandProgress(hand: Hand, includeEffectiveTiles: boolean = true): HandProgressResult {
    const shantenResult = this.shantenCalculator.calculateShanten(hand);

    // 有効牌を計算（不要な呼び出し元ではスキップ）
    const effectiveTiles = includeEffectiveTiles
      ? this.effectiveTilesCalculator.calculateEffectiveTiles(hand).tiles
      : [];

    // テンパイの場合はテンパイ専用のメソッドを呼び出す（待ち種別の判定に必要なので常に計算）
    let tenpaiEffectiveTiles: TenpaiEffectiveTilesResult | undefined;
    if (shantenResult.shanten === 0) {
      tenpaiEffectiveTiles = this.effectiveTilesCalculator.calculateTenpaiEffectiveTiles(hand) || undefined;
    }

    return {
      shanten: shantenResult.shanten,
      handType: shantenResult.handType,
      effectiveTiles,
      mentsuCompositions: shantenResult.optimalStates,
      tenpaiEffectiveTiles,

      // 便利なフラグ
      isTenpai: shantenResult.shanten === 0,
      isIshanten: shantenResult.shanten === 1
    };
  }

  /**
   * 和了牌に関連する面子構成と待ちタイプを抽出
   */
  private extractWinningCompositions(winningTile: Tile, progress: HandProgressResult): WinningCompositionWithWaitType[] {
    const winningCompositions: WinningCompositionWithWaitType[] = [];

    // テンパイでない場合は空配列を返す
    if (!progress.isTenpai || !progress.tenpaiEffectiveTiles) {
      return winningCompositions;
    }

    // 各面子構成について、和了牌に関連するものだけを抽出
    for (const compositionInfo of progress.tenpaiEffectiveTiles.compositionsWithEffectiveTiles) {
      for (const componentInfo of compositionInfo.componentsWithEffectiveTiles) {
        // この待ちコンポーネントが和了牌を含むかチェック（赤5は通常5と同一視）
        if (componentInfo.effectiveTiles.some(tile => tile.equalsIgnoreRed(winningTile))) {
          // 和了時の面子構成を作成（簡略化版）
          const winningComposition: WinningComposition = {
            handType: progress.handType,
            components: compositionInfo.composition.components,
            winningTilePosition: {
              componentIndex: componentInfo.componentIndex,
              positionInComponent: 0 // 実際の位置計算は点数計算時に行う
            }
          };

          winningCompositions.push({
            composition: winningComposition,
            waitType: componentInfo.waitType
          });
        }
      }
    }

    return winningCompositions;
  }
}

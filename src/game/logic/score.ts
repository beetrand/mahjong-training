// tensuu層（分析・点数計算）への橋渡し
//
// ストアの状態から WinContext / GameContext を組み立てる写像はすべてここに集約する。
// 生のTile[]はここで初めてHand（イミュータブルな分析用値オブジェクト）に変換される。

import { Hand } from '../../common/hand';
import { Tile } from '../../common/tile';
import type { Component } from '../../common/component';
import type { GameContext, Wind, WinConditions } from '../../common/types';
import type { ScoringResult } from '../../tensuu/scoring';
import { handAnalyzer, scorer } from './engines';
import type { HandAnalysis, RiichiState } from '../types';

/** プレイヤーは東家固定（東場・自風東） */
export function buildGameContext(round: {
  doraIndicators: Tile[];
  uraDoraIndicators: Tile[];
}): GameContext {
  return {
    roundWind: 1 as Wind,
    playerWind: 1 as Wind,
    doraIndicators: round.doraIndicators.map(t => t.toString()),
    uraDoraIndicators: round.uraDoraIndicators.map(t => t.toString()),
    hasRedDora: true
  };
}

/**
 * 手牌が変わったときに1回だけ呼ぶ分析（シャンテン数と待ち牌）
 * 結果はストアに派生状態として保存し、表示側は保存値を読むだけにする
 */
export function analyzeHand(tiles: readonly Tile[], melds: readonly Component[]): HandAnalysis {
  const hand = new Hand([...tiles], [...melds]);
  const progress = handAnalyzer.analyzeHandProgress(hand);
  return {
    shanten: progress.shanten,
    waitingTiles: progress.isTenpai ? progress.effectiveTiles : []
  };
}

export interface TryScoreArgs {
  tiles: readonly Tile[];
  melds: readonly Component[];
  riichi: RiichiState;
  winningTile: Tile;
  isTsumo: boolean;
  wallCount: number;              // 和了牌をツモ/放銃された時点の残り山
  turn: number;
  playerDiscardCount: number;
  doraIndicators: Tile[];
  uraDoraIndicators: Tile[];
  isRinshan?: boolean;            // 和了牌が嶺上牌か（カン直後のツモ）
}

/**
 * ツモ・ロン共通の和了判定＋点数計算
 * 和了形でない・役がない場合はnullを返す
 */
export function tryScore(args: TryScoreArgs): ScoringResult | null {
  const hand = new Hand([...args.tiles], [...args.melds]);
  if (!handAnalyzer.isWinning(hand, args.winningTile)) return null;

  const winConditions: WinConditions = {
    isIppatsu: args.riichi.ippatsuActive,
    isDoubleRiichi: args.riichi.isDouble,
    isRinshan: args.isTsumo && !!args.isRinshan,
    // 嶺上牌での和了は海底扱いにしない
    isHaitei: args.isTsumo && args.wallCount === 0 && !args.isRinshan,
    isHoutei: !args.isTsumo && args.wallCount === 0,
    isTenhou: args.isTsumo && args.turn === 1 &&
              args.playerDiscardCount === 0 && args.melds.length === 0
  };

  try {
    return scorer.scoreHand(hand, {
      winningTile: args.winningTile,
      isTsumo: args.isTsumo,
      isRiichi: args.riichi.declared,
      gameContext: buildGameContext(args),
      winConditions
    });
  } catch {
    return null; // 役なし
  }
}

// tensuu層（分析）への橋渡し
//
// 対局中の分析（シャンテン・待ち牌）を提供する。
// 和了時の点数計算はエンジン側の engine/scoring.ts (tryScoreSeat) が担当する。

import { Hand } from '../../common/hand';
import type { Tile } from '../../common/tile';
import type { Component } from '../../common/component';
import { handAnalyzer } from './engines';
import type { HandAnalysis } from '../types';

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

// UI向けビュー型
//
// ゲームの真実はengine/types.tsのEngineState（4席対称）。
// ここにあるのは人間（席0）視点にマッピングした表示用の形で、
// ストアがエンジン状態から毎回導出する。

import type { Tile } from '../common/tile';
import type { Component } from '../common/component';
import type { ScoringResult } from '../tensuu/scoring';

export type GamePhase =
  | 'playerTurn'      // プレイヤーの打牌待ち（ツモ和了・リーチ宣言も可能）
  | 'opponentsTurn'   // 相手の進行中
  | 'callChance'      // 相手の捨て牌にロン・ポン・カン・チーが可能
  | 'finished';       // 和了 or 流局

/** リーチ関連の表示状態 */
export interface RiichiView {
  declared: boolean;
  isDouble: boolean;
  declaring: boolean;        // リーチ宣言モード（捨て牌選択待ち）
  discardOptions: number[];  // リーチ宣言できる打牌index（13=ツモ切り）
}

export interface PlayerView {
  tiles: Tile[];
  melds: Component[];
  drawnTile: Tile | null;
  discards: Tile[];
  riichi: RiichiView;
  mustDiscardAfterCall: boolean;
}

export interface OpponentView {
  hand: Tile[];
  discards: Tile[];
}

export interface PendingCallView {
  tile: Tile;
  from: number;                // 相手のindex (0-2)
  ron: boolean;
  canPon: boolean;
  canKan: boolean;
  chiOptions: [Tile, Tile][];
}

export interface GameResultView {
  type: 'tsumo' | 'ron' | 'ryuukyoku';
  scoring?: ScoringResult;
  winningTile?: Tile;
  fromOpponent?: number;       // 相手のindex (0-2)
  isPlayerTenpai?: boolean;
}

export interface RoundView {
  wall: Tile[];
  doraIndicators: Tile[];
  uraDoraIndicators: Tile[];
  turn: number;
  phase: GamePhase;
  pendingTsumo: boolean;       // ツモ和了できるか
  pendingCall: PendingCallView | null;
  result: GameResultView | null;
}

export interface SessionState {
  roundNumber: number;
  totalPoints: number;
}

/** 手牌が変わったときに1回だけ再計算される分析結果 */
export interface HandAnalysis {
  shanten: number;
  waitingTiles: Tile[];
}

/** プレイヤーの手番中に可能なカン */
export interface KanOptions {
  ankan: Tile[];
  kakan: number[];
}

// ゲーム層の状態型定義
//
// 状態は責務ごとに3分割する:
// - PlayerState:  プレイヤーの手牌と局中状態（リーチはここ = 手牌ではなくプレイヤーに帰属）
// - RoundState:   局の進行状態（山・ドラ・フェーズ・保留中の判定）
// - SessionState: 局をまたぐ状態（局数・累計点）

import type { Tile } from '../common/tile';
import type { Component } from '../common/component';
import type { ScoringResult } from '../tensuu/scoring';

export type GamePhase =
  | 'playerTurn'      // プレイヤーの打牌待ち（ツモ和了・リーチ宣言も可能）
  | 'opponentsTurn'   // 相手の打牌が進行中
  | 'callChance'      // 相手の捨て牌にロン・ポン・チーが可能
  | 'finished';       // 和了 or 流局

/** リーチ関連の局中状態（プレイヤーに帰属する） */
export interface RiichiState {
  declared: boolean;         // リーチ中か
  isDouble: boolean;         // ダブルリーチか
  ippatsuActive: boolean;    // 一発が生きているか
  declaring: boolean;        // リーチ宣言モード（捨て牌選択待ち）
  discardOptions: number[];  // リーチ宣言できる打牌index（13=ツモ切り）
}

export interface PlayerState {
  tiles: Tile[];             // 門前牌（ソート済み、ツモ牌は含まない）
  melds: Component[];        // 副露
  drawnTile: Tile | null;    // ツモ牌
  discards: Tile[];          // 河
  riichi: RiichiState;
  mustDiscardAfterCall: boolean;  // 鳴いた直後の打牌待ち
}

export interface OpponentState {
  hand: Tile[];
  discards: Tile[];
}

export interface PendingCall {
  tile: Tile;
  from: number;                // 捨てた相手のindex (0-2)
  ron: ScoringResult | null;   // ロン可能なら点数計算結果
  canPon: boolean;
  canKan: boolean;             // 大明槓可能か
  chiOptions: [Tile, Tile][];  // チーに使う手牌2枚の組み合わせ
}

/** プレイヤーの手番中に可能なカン */
export interface KanOptions {
  ankan: Tile[];    // 暗槓できる牌種の代表牌
  kakan: number[];  // 加槓できる副露のindex（melds内）
}

export interface GameResult {
  type: 'tsumo' | 'ron' | 'ryuukyoku';
  scoring?: ScoringResult;
  winningTile?: Tile;
  fromOpponent?: number;
  isPlayerTenpai?: boolean;
}

export interface RoundState {
  id: number;                  // 局の世代トークン（古い非同期進行の破棄に使う）
  wall: Tile[];
  doraIndicators: Tile[];      // 公開中のドラ表示牌（初期1枚、カンごとに1枚追加）
  uraDoraIndicators: Tile[];   // 公開中と同数の裏ドラ表示牌
  doraStock: Tile[];           // 王牌内の未公開ドラ表示牌
  uraDoraStock: Tile[];        // 王牌内の未公開裏ドラ表示牌
  rinshanTiles: Tile[];        // 王牌内の嶺上牌（残り）
  turn: number;                // 巡目
  phase: GamePhase;
  pendingCall: PendingCall | null;
  pendingTsumo: ScoringResult | null;  // ツモ和了可能なら点数計算結果
  result: GameResult | null;
}

export interface SessionState {
  roundNumber: number;
  totalPoints: number;   // 累計和了得点
}

/** 手牌が変わったときに1回だけ再計算される分析結果 */
export interface HandAnalysis {
  shanten: number;
  waitingTiles: Tile[];  // テンパイ時の待ち牌（テンパイ以外は空）
}

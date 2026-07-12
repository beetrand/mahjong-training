// ゲームエンジンの型定義
//
// 中心の抽象化: 4人全員が同一の SeatState（席の対称化）。
// 人間もランダム相手も台本も、エンジンには同じ「アクション」として入力される。
// エンジン自体は乱数もタイマーも持たない純粋な状態機械。

import type { Tile } from '../../common/tile';
import type { Component } from '../../common/component';
import type { ScoringResult } from '../../tensuu/scoring';
import type { Wind } from '../../common/types';

/** リーチ関連の局中状態（席ごと） */
export interface SeatRiichi {
  declared: boolean;
  isDouble: boolean;
  ippatsuActive: boolean;
}

/** 席の状態（4席すべて同じ形。人間は「ポリシーがUIである席」にすぎない） */
export interface SeatState {
  wind: Wind;                // 自風（席0=東=親）
  tiles: Tile[];             // 門前牌（ソート済み、ツモ牌含まず）
  melds: Component[];        // 固定面子（副露＋暗槓）
  drawnTile: Tile | null;
  discards: Tile[];          // 河
  riichi: SeatRiichi;
}

/**
 * アクション: プレイヤーの手も相手の手も台本も、すべて同じ形の入力。
 * draw は牌を持つ一級アクション（実戦はドライバが山の先頭から自動発行、
 * テストでは任意の牌を書いてチートできる。山は枚数だけ消費される）。
 */
export type GameAction =
  | { type: 'draw'; seat: number; tile: Tile }
  | { type: 'discard'; seat: number; tile: Tile }
  | { type: 'riichi'; seat: number; tile: Tile }        // リーチ宣言＋打牌
  | { type: 'tsumo'; seat: number }                     // ツモ和了
  | { type: 'ron'; seat: number }                       // ロン（reaction中のみ）
  | { type: 'pon'; seat: number }
  | { type: 'chi'; seat: number; tiles: [Tile, Tile] }  // 手牌から使う2枚
  | { type: 'daiminkan'; seat: number }
  | { type: 'ankan'; seat: number; tile: Tile }         // カンする牌種
  | { type: 'kakan'; seat: number; meldIndex: number }
  | { type: 'pass'; seat: number };                     // 鳴き・ロンを見送る

/**
 * エンジンのフェーズ = 「次に誰の・どんな入力を待っているか」
 */
export type EnginePhase =
  | { type: 'draw'; seat: number; rinshan: boolean }    // seatのdrawアクション待ち
  | { type: 'action'; seat: number; rinshan: boolean }  // seatの手番アクション待ち（rinshan=直前のツモが嶺上牌）
  | {
      type: 'reaction';                                 // 捨て牌/加槓への応答待ち
      from: number;                                     // 捨てた/加槓した席
      tile: Tile;                                       // 対象の牌
      chankan: boolean;                                 // 加槓へのロン（槍槓）か
      pending: number[];                                // まだ応答していない席
      claims: GameAction[];                             // 提出済みの主張（ron/pon/chi/daiminkan）
    }
  | { type: 'finished' };

export type EngineResult =
  | { type: 'tsumo'; seat: number; scoring: ScoringResult; winningTile: Tile }
  | { type: 'ron'; seat: number; from: number; scoring: ScoringResult; winningTile: Tile; chankan: boolean }
  | { type: 'ryuukyoku'; tenpaiSeats: number[] };

export interface EngineState {
  seats: SeatState[];          // 常に4席
  wall: Tile[];                // ツモキュー（[0]が次にツモる牌）
  doraIndicators: Tile[];      // 公開中のドラ表示
  uraDoraIndicators: Tile[];
  doraStock: Tile[];           // カンで公開される残り
  uraDoraStock: Tile[];
  rinshanTiles: Tile[];        // 嶺上牌（[0]が次）
  drawCount: number;           // 総ツモ回数（表示・天和判定補助）
  anyCallMade: boolean;        // 局中に鳴き（カン含む）があったか
  phase: EnginePhase;
  result: EngineResult | null;
}

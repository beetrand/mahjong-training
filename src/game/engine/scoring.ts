// エンジン → tensuu層（点数計算）への橋渡し
//
// 席ごとの自風・状況（一発・海底・嶺上・槍槓・天和/地和）を
// WinContext に翻訳して scorer を呼ぶ。役なし・和了形でなければ null。

import { Hand } from '../../common/hand';
import type { Tile } from '../../common/tile';
import { Wind } from '../../common/types';
import type { GameContext, WinConditions } from '../../common/types';
import type { ScoringResult } from '../../tensuu/scoring';
import { handAnalyzer, scorer } from '../logic/engines';
import type { EngineState } from './types';

export interface WinFlags {
  isTsumo: boolean;
  isRinshan?: boolean;
  isChankan?: boolean;
}

function buildGameContext(state: EngineState, seatIndex: number): GameContext {
  return {
    roundWind: Wind.EAST,  // 東場固定（複数局は将来）
    playerWind: state.seats[seatIndex].wind,
    doraIndicators: state.doraIndicators.map(t => t.toString()),
    uraDoraIndicators: state.uraDoraIndicators.map(t => t.toString()),
    hasRedDora: true
  };
}

/**
 * 席seatIndexがwinningTileで和了した場合の点数計算。
 * 和了形でない・役がない場合はnull。
 */
export function tryScoreSeat(
  state: EngineState,
  seatIndex: number,
  winningTile: Tile,
  flags: WinFlags
): ScoringResult | null {
  const seat = state.seats[seatIndex];
  const hand = new Hand([...seat.tiles], [...seat.melds]);
  if (!handAnalyzer.isWinning(hand, winningTile)) return null;

  const isDealer = seat.wind === Wind.EAST;
  const noDiscardYet = seat.discards.length === 0 && !state.anyCallMade;

  const winConditions: WinConditions = {
    isIppatsu: seat.riichi.ippatsuActive,
    isDoubleRiichi: seat.riichi.isDouble,
    isRinshan: flags.isTsumo && !!flags.isRinshan,
    isChankan: !flags.isTsumo && !!flags.isChankan,
    // 嶺上牌での和了は海底扱いにしない
    isHaitei: flags.isTsumo && state.wall.length === 0 && !flags.isRinshan,
    isHoutei: !flags.isTsumo && state.wall.length === 0,
    isTenhou: flags.isTsumo && isDealer && noDiscardYet,
    isChiihou: flags.isTsumo && !isDealer && noDiscardYet
  };

  try {
    return scorer.scoreHand(hand, {
      winningTile,
      isTsumo: flags.isTsumo,
      isRiichi: seat.riichi.declared,
      gameContext: buildGameContext(state, seatIndex),
      winConditions
    });
  } catch {
    return null; // 役なし
  }
}

/** 席がテンパイか（流局時のテンパイ判定用） */
export function isSeatTenpai(state: EngineState, seatIndex: number): boolean {
  const seat = state.seats[seatIndex];
  const hand = new Hand([...seat.tiles], [...seat.melds]);
  return handAnalyzer.analyzeHandProgress(hand, false).isTenpai;
}

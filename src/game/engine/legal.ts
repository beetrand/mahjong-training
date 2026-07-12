// 合法アクションの列挙
//
// availableActions(state, seat) は「その席がいま取れる手」を返す。
// UI（ボタン表示）・ポリシー（判断）・reducer（reaction参加者の決定）が共用する。
// フリテン等のルール追加はここに条件を足すだけで全員に効く。

import { Tile } from '../../common/tile';
import { Hand } from '../../common/hand';
import { canPon, findChiOptions } from '../logic/calls';
import { canDaiminkan, findAnkanOptions, findKakanOptions } from '../logic/kan';
import { shantenCalculator } from '../logic/engines';
import { tryScoreSeat } from './scoring';
import type { EngineState, GameAction } from './types';

/** カン（暗槓・加槓・大明槓共通）が物理的に可能か（王牌・山の残り） */
function kanAvailable(state: EngineState): boolean {
  return state.wall.length > 0 &&
         state.rinshanTiles.length > 0 &&
         state.doraStock.length > 0;
}

/** 重複を除いた打牌候補（手牌＋ツモ牌） */
function distinctDiscards(tiles: readonly Tile[], drawnTile: Tile | null): Tile[] {
  const seen = new Set<string>();
  const out: Tile[] = [];
  for (const t of [...tiles, ...(drawnTile ? [drawnTile] : [])]) {
    const key = t.toString();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(t);
    }
  }
  return out;
}

/** リーチ宣言できる打牌（捨てた後13枚がテンパイになる牌） */
function riichiOptions(state: EngineState, seatIndex: number): Tile[] {
  const seat = state.seats[seatIndex];
  if (seat.riichi.declared || !seat.drawnTile || state.wall.length === 0) return [];
  if (!seat.melds.every(m => m.isConcealed)) return [];

  const full = [...seat.tiles, seat.drawnTile];
  const seen = new Set<string>();
  const out: Tile[] = [];
  for (let i = 0; i < full.length; i++) {
    const key = full[i].toString();
    if (seen.has(key)) continue;
    seen.add(key);
    const remaining = full.filter((_, j) => j !== i);
    if (shantenCalculator.calculateShanten(new Hand(remaining, [...seat.melds])).shanten === 0) {
      out.push(full[i]);
    }
  }
  return out;
}

/**
 * 捨て牌/加槓牌に対して席が出せる主張（ron / pon / daiminkan / chi）。
 * reducerがreaction参加者を決めるのにも使う。
 */
export function getClaims(
  state: EngineState,
  seatIndex: number,
  from: number,
  tile: Tile,
  chankan: boolean
): GameAction[] {
  if (seatIndex === from) return [];
  const seat = state.seats[seatIndex];
  const claims: GameAction[] = [];

  // ロン（槍槓時はロンのみ）。役なしロンはここで弾かれる
  if (tryScoreSeat(state, seatIndex, tile, { isTsumo: false, isChankan: chankan })) {
    claims.push({ type: 'ron', seat: seatIndex });
  }
  if (chankan) return claims;

  // 鳴き: リーチ中・山切れ間際は不可
  const canCall = !seat.riichi.declared && state.wall.length > 0;
  if (canCall && canPon(seat.tiles, tile)) {
    claims.push({ type: 'pon', seat: seatIndex });
  }
  if (canCall && kanAvailable(state) && canDaiminkan(seat.tiles, tile)) {
    claims.push({ type: 'daiminkan', seat: seatIndex });
  }
  // チーは上家からのみ（from の下家 = from+1 が claimer）
  if (canCall && seatIndex === (from + 1) % 4) {
    for (const option of findChiOptions(seat.tiles, tile)) {
      claims.push({ type: 'chi', seat: seatIndex, tiles: option });
    }
  }
  return claims;
}

/** その席がいま取れる合法アクション */
export function availableActions(state: EngineState, seatIndex: number): GameAction[] {
  const phase = state.phase;
  const seat = state.seats[seatIndex];

  switch (phase.type) {
    case 'draw': {
      if (phase.seat !== seatIndex) return [];
      const source = phase.rinshan ? state.rinshanTiles : state.wall;
      if (source.length === 0) return [];
      return [{ type: 'draw', seat: seatIndex, tile: source[0] }];
    }

    case 'action': {
      if (phase.seat !== seatIndex) return [];
      const actions: GameAction[] = [];

      // 打牌（リーチ中はツモ切りのみ）
      const discards = seat.riichi.declared && seat.drawnTile
        ? [seat.drawnTile]
        : distinctDiscards(seat.tiles, seat.drawnTile);
      for (const tile of discards) {
        actions.push({ type: 'discard', seat: seatIndex, tile });
      }

      // ツモ和了
      if (seat.drawnTile &&
          tryScoreSeat(state, seatIndex, seat.drawnTile, { isTsumo: true, isRinshan: phase.rinshan })) {
        actions.push({ type: 'tsumo', seat: seatIndex });
      }

      // リーチ宣言
      for (const tile of riichiOptions(state, seatIndex)) {
        actions.push({ type: 'riichi', seat: seatIndex, tile });
      }

      // カン（リーチ中は不可・ツモ牌があるときのみ）
      if (!seat.riichi.declared && seat.drawnTile && kanAvailable(state)) {
        for (const tile of findAnkanOptions(seat.tiles, seat.drawnTile)) {
          actions.push({ type: 'ankan', seat: seatIndex, tile });
        }
        for (const meldIndex of findKakanOptions(seat.tiles, seat.drawnTile, seat.melds)) {
          actions.push({ type: 'kakan', seat: seatIndex, meldIndex });
        }
      }
      return actions;
    }

    case 'reaction': {
      if (!phase.pending.includes(seatIndex)) return [];
      return [
        ...getClaims(state, seatIndex, phase.from, phase.tile, phase.chankan),
        { type: 'pass', seat: seatIndex }
      ];
    }

    case 'finished':
      return [];
  }
}

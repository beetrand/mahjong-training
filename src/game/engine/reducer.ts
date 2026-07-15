// エンジンの心臓部: applyAction(state, action) → 新しい state
//
// 乱数もタイマーも持たない純関数。同じ状態＋同じアクション列は必ず同じ結末になる。
// したがって「初期状態＋アクション列」がそのままシナリオ（＝牌譜＝テスト）になる。

import { Tile } from '../../common/tile';
import { Component, ComponentType } from '../../common/component';
import type { MeldFrom } from '../../common/types';
import { getClaims } from './legal';
import { tryScoreSeat, isSeatTenpai } from './scoring';
import type { EngineState, EnginePhase, GameAction, SeatState } from './types';

// ==== 複製（外から見て純粋にするため、クローンを書き換えて返す） ====

function cloneSeat(seat: SeatState): SeatState {
  return {
    ...seat,
    tiles: [...seat.tiles],
    melds: [...seat.melds],
    discards: [...seat.discards],
    riichi: { ...seat.riichi }
  };
}

function cloneState(state: EngineState): EngineState {
  return {
    ...state,
    seats: state.seats.map(cloneSeat),
    wall: [...state.wall],
    doraIndicators: [...state.doraIndicators],
    uraDoraIndicators: [...state.uraDoraIndicators],
    doraStock: [...state.doraStock],
    uraDoraStock: [...state.uraDoraStock],
    rinshanTiles: [...state.rinshanTiles]
  };
}

// ==== 小さなヘルパー ====

/** 牌配列から1枚取り除く（まず厳密一致、なければ赤5同一視で一致） */
function takeTile(tiles: Tile[], target: Tile): Tile {
  let index = tiles.findIndex(t => t.equals(target));
  if (index === -1) index = tiles.findIndex(t => t.equalsIgnoreRed(target));
  if (index === -1) {
    throw new Error(`牌 ${target.toString()} が手牌にありません`);
  }
  return tiles.splice(index, 1)[0];
}

/** 鳴きの方向: 鳴いた席から見た相手の位置 */
function meldFromOf(claimer: number, from: number): MeldFrom {
  const diff = (from - claimer + 4) % 4;
  if (diff === 1) return 'shimocha';
  if (diff === 2) return 'toimen';
  return 'kamicha';
}

/** 全席の一発を消す（鳴き・カンが入ったとき） */
function clearAllIppatsu(s: EngineState): void {
  for (const seat of s.seats) {
    seat.riichi.ippatsuActive = false;
  }
}

/** カンドラ・カン裏を1枚公開 */
function revealKanDora(s: EngineState): void {
  const dora = s.doraStock.shift();
  const ura = s.uraDoraStock.shift();
  if (!dora || !ura) throw new Error('カンドラの在庫がありません');
  s.doraIndicators.push(dora);
  s.uraDoraIndicators.push(ura);
}

/** 手牌＋ツモ牌からtileを1枚捨てて河に置く（状態遷移はしない） */
function discardTile(s: EngineState, seatIndex: number, tile: Tile): void {
  const seat = s.seats[seatIndex];
  if (seat.drawnTile && (seat.drawnTile.equals(tile) || seat.drawnTile.equalsIgnoreRed(tile))) {
    // ツモ切り
    seat.discards.push(seat.drawnTile);
    seat.drawnTile = null;
    return;
  }
  if (seat.riichi.declared) {
    throw new Error('リーチ中はツモ切りしかできません');
  }
  const taken = takeTile(seat.tiles, tile);
  if (seat.drawnTile) {
    seat.tiles.push(seat.drawnTile);
    seat.tiles.sort(Tile.compare);
    seat.drawnTile = null;
  }
  seat.discards.push(taken);
}

/** 打牌後の遷移: 主張できる席があればreaction、なければ次の席のツモ（山切れなら流局） */
function afterDischarge(s: EngineState, from: number, tile: Tile): void {
  const pending: number[] = [];
  for (let i = 0; i < 4; i++) {
    if (i !== from && getClaims(s, i, from, tile, false).length > 0) {
      pending.push(i);
    }
  }
  if (pending.length > 0) {
    s.phase = { type: 'reaction', from, tile, chankan: false, pending, claims: [] };
    return;
  }
  advanceToNextDraw(s, from);
}

/** 次の席のツモへ。山が尽きていれば流局 */
function advanceToNextDraw(s: EngineState, from: number): void {
  if (s.wall.length === 0) {
    finishRyuukyoku(s);
    return;
  }
  s.phase = { type: 'draw', seat: (from + 1) % 4, rinshan: false };
}

function finishRyuukyoku(s: EngineState): void {
  const tenpaiSeats: number[] = [];
  for (let i = 0; i < 4; i++) {
    if (isSeatTenpai(s, i)) tenpaiSeats.push(i);
  }
  s.result = { type: 'ryuukyoku', tenpaiSeats };
  s.phase = { type: 'finished' };
}

/** reaction: 全員の応答が揃ったら優先順位で解決する */
function resolveReaction(s: EngineState, phase: Extract<EnginePhase, { type: 'reaction' }>): void {
  // 1. ロン優先（複数なら捨てた席から近い順 = 頭ハネ）
  const rons = phase.claims
    .filter(c => c.type === 'ron')
    .sort((a, b) =>
      ((a.seat - phase.from + 4) % 4) - ((b.seat - phase.from + 4) % 4)
    );
  if (rons.length > 0) {
    const winner = rons[0].seat;
    const scoring = tryScoreSeat(s, winner, phase.tile, { isTsumo: false, isChankan: phase.chankan });
    if (!scoring) throw new Error('ロン解決時に点数計算に失敗しました');
    s.result = {
      type: 'ron',
      seat: winner,
      from: phase.from,
      scoring,
      winningTile: phase.tile,
      chankan: phase.chankan
    };
    s.phase = { type: 'finished' };
    return;
  }

  // 槍槓で誰もロンしなかった → 加槓した席が嶺上ツモへ
  if (phase.chankan) {
    s.phase = { type: 'draw', seat: phase.from, rinshan: true };
    return;
  }

  // 2. カン・ポン
  const kan = phase.claims.find(c => c.type === 'daiminkan');
  const pon = phase.claims.find(c => c.type === 'pon');
  const chi = phase.claims.find(c => c.type === 'chi');

  if (kan || pon || chi) {
    const claim = (kan ?? pon ?? chi)!;
    const claimer = s.seats[claim.seat];
    // 鳴かれた牌は河から取り除く
    s.seats[phase.from].discards.pop();
    s.anyCallMade = true;
    clearAllIppatsu(s);

    const meldInfo = { from: meldFromOf(claim.seat, phase.from), calledTile: phase.tile };

    if (claim.type === 'daiminkan') {
      const used = [takeTile(claimer.tiles, phase.tile), takeTile(claimer.tiles, phase.tile), takeTile(claimer.tiles, phase.tile)];
      claimer.melds.push(new Component([...used, phase.tile], ComponentType.QUAD, false, meldInfo));
      revealKanDora(s);
      s.phase = { type: 'draw', seat: claim.seat, rinshan: true };
      return;
    }
    if (claim.type === 'pon') {
      const used = [takeTile(claimer.tiles, phase.tile), takeTile(claimer.tiles, phase.tile)];
      claimer.melds.push(new Component([...used, phase.tile], ComponentType.TRIPLET, false, meldInfo));
    } else if (claim.type === 'chi') {
      const used = claim.tiles.map(t => takeTile(claimer.tiles, t));
      claimer.melds.push(new Component([...used, phase.tile], ComponentType.SEQUENCE, false, meldInfo));
    }
    // ポン・チー後はその席の打牌待ち（ツモ牌なし）
    s.phase = { type: 'action', seat: claim.seat, rinshan: false };
    return;
  }

  // 3. 全員パス
  advanceToNextDraw(s, phase.from);
}

// ==== 本体 ====

export function applyAction(state: EngineState, action: GameAction): EngineState {
  const s = cloneState(state);
  const phase = s.phase;

  switch (action.type) {
    case 'draw': {
      if (phase.type !== 'draw' || phase.seat !== action.seat) {
        throw new Error(`draw不可: phase=${phase.type}`);
      }
      const source = phase.rinshan ? s.rinshanTiles : s.wall;
      if (source.length === 0) throw new Error('ツモる牌がありません');
      source.shift();  // キューの先頭を消費（チート時は指定牌と異なっていても枚数だけ減る）
      s.drawCount++;
      s.seats[action.seat].drawnTile = action.tile;
      s.phase = { type: 'action', seat: action.seat, rinshan: phase.rinshan };
      return s;
    }

    case 'discard': {
      if (phase.type !== 'action' || phase.seat !== action.seat) {
        throw new Error(`discard不可: phase=${phase.type}`);
      }
      const seat = s.seats[action.seat];
      // リーチ後の打牌で一発権消滅（宣言打牌はriichiアクション側なのでここには来ない）
      if (seat.riichi.declared) seat.riichi.ippatsuActive = false;
      discardTile(s, action.seat, action.tile);
      afterDischarge(s, action.seat, action.tile);
      return s;
    }

    case 'riichi': {
      if (phase.type !== 'action' || phase.seat !== action.seat) {
        throw new Error(`riichi不可: phase=${phase.type}`);
      }
      const seat = s.seats[action.seat];
      if (seat.riichi.declared) throw new Error('すでにリーチしています');
      if (!seat.melds.every(m => m.isConcealed)) throw new Error('明副露があるためリーチできません');
      if (s.wall.length === 0) throw new Error('山がないためリーチできません');
      const isDouble = seat.discards.length === 0 && !s.anyCallMade;
      discardTile(s, action.seat, action.tile);
      seat.riichi = { declared: true, isDouble, ippatsuActive: true };
      afterDischarge(s, action.seat, action.tile);
      return s;
    }

    case 'tsumo': {
      if (phase.type !== 'action' || phase.seat !== action.seat) {
        throw new Error(`tsumo不可: phase=${phase.type}`);
      }
      const seat = s.seats[action.seat];
      if (!seat.drawnTile) throw new Error('ツモ牌がありません');
      const scoring = tryScoreSeat(s, action.seat, seat.drawnTile, {
        isTsumo: true,
        isRinshan: phase.rinshan
      });
      if (!scoring) throw new Error('ツモ和了できません（和了形でないか役なし）');
      s.result = { type: 'tsumo', seat: action.seat, scoring, winningTile: seat.drawnTile };
      s.phase = { type: 'finished' };
      return s;
    }

    case 'ankan': {
      if (phase.type !== 'action' || phase.seat !== action.seat) {
        throw new Error(`ankan不可: phase=${phase.type}`);
      }
      const seat = s.seats[action.seat];
      if (seat.riichi.declared) throw new Error('リーチ中はカンできません（簡略化ルール）');
      if (!seat.drawnTile) throw new Error('ツモ牌がないためカンできません');
      const all = [...seat.tiles, seat.drawnTile];
      const used: Tile[] = [];
      const rest: Tile[] = [];
      for (const t of all) {
        if (used.length < 4 && t.equalsIgnoreRed(action.tile)) used.push(t);
        else rest.push(t);
      }
      if (used.length < 4) throw new Error(`暗槓できません: ${action.tile.toString()}が4枚ありません`);
      seat.tiles = rest.sort(Tile.compare);
      seat.drawnTile = null;
      seat.melds.push(new Component(used, ComponentType.QUAD, true));
      s.anyCallMade = true;
      clearAllIppatsu(s);
      revealKanDora(s);
      s.phase = { type: 'draw', seat: action.seat, rinshan: true };
      return s;
    }

    case 'kakan': {
      if (phase.type !== 'action' || phase.seat !== action.seat) {
        throw new Error(`kakan不可: phase=${phase.type}`);
      }
      const seat = s.seats[action.seat];
      if (seat.riichi.declared) throw new Error('リーチ中はカンできません（簡略化ルール）');
      if (!seat.drawnTile) throw new Error('ツモ牌がないためカンできません');
      const target = seat.melds[action.meldIndex];
      if (!target || target.type !== ComponentType.TRIPLET || target.isConcealed) {
        throw new Error('加槓対象のポンがありません');
      }
      const all = [...seat.tiles, seat.drawnTile];
      const fourthIndex = all.findIndex(t => t.equalsIgnoreRed(target.getTileValue()));
      if (fourthIndex === -1) throw new Error('加槓する4枚目を持っていません');
      const fourth = all[fourthIndex];
      seat.tiles = all.filter((_, i) => i !== fourthIndex).sort(Tile.compare);
      seat.drawnTile = null;
      seat.melds[action.meldIndex] = new Component(
        [...target.tiles, fourth], ComponentType.QUAD, false, target.meldInfo
      );
      s.anyCallMade = true;
      clearAllIppatsu(s);
      revealKanDora(s);

      // 槍槓: 加槓牌にロンできる席がいればreaction、いなければ嶺上ツモへ
      const pending: number[] = [];
      for (let i = 0; i < 4; i++) {
        if (i !== action.seat && getClaims(s, i, action.seat, fourth, true).length > 0) {
          pending.push(i);
        }
      }
      if (pending.length > 0) {
        s.phase = { type: 'reaction', from: action.seat, tile: fourth, chankan: true, pending, claims: [] };
      } else {
        s.phase = { type: 'draw', seat: action.seat, rinshan: true };
      }
      return s;
    }

    case 'ron':
    case 'pon':
    case 'chi':
    case 'daiminkan':
    case 'pass': {
      if (phase.type !== 'reaction') {
        throw new Error(`${action.type}不可: phase=${phase.type}`);
      }
      if (!phase.pending.includes(action.seat)) {
        throw new Error(`${action.type}不可: 席${action.seat}は応答対象ではありません`);
      }
      const newPhase = {
        ...phase,
        pending: phase.pending.filter(i => i !== action.seat),
        claims: action.type === 'pass' ? [...phase.claims] : [...phase.claims, action]
      };
      s.phase = newPhase;
      if (newPhase.pending.length === 0) {
        resolveReaction(s, newPhase);
      }
      return s;
    }
  }
}

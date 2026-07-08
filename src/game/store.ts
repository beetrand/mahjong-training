// ゲーム状態のZustandストア
//
// 状態を変更できるのはここのアクションだけ。判定・計算はlogic/の純関数に委譲する。
// UIはセレクタで必要な部分だけを購読する（例: useGameStore(s => s.player.tiles)）。
//
// 非同期の相手ターン進行は局IDトークン（round.id）で世代管理し、
// 局が変わったら古い進行ループは静かに破棄される。

import { create } from 'zustand';
import { Tile } from '../common/tile';
import { Component, ComponentType } from '../common/component';
import type { MeldFrom } from '../common/types';
import { createDeal } from './logic/deal';
import { canPon, findChiOptions } from './logic/calls';
import { canDaiminkan, findAnkanOptions, findKakanOptions } from './logic/kan';
import { findRiichiDiscardOptions } from './logic/riichi';
import { analyzeHand, tryScore } from './logic/score';
import type {
  GameResult,
  HandAnalysis,
  KanOptions,
  OpponentState,
  PendingCall,
  PlayerState,
  RiichiState,
  RoundState,
  SessionState
} from './types';

// 相手index → 鳴きの方向（プレイヤーは東家: 相手1=下家, 相手2=対面, 相手3=上家）
const MELD_FROM: MeldFrom[] = ['shimocha', 'toimen', 'kamicha'];

const DELAY_MS = 350;
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

const initialRiichi = (): RiichiState => ({
  declared: false,
  isDouble: false,
  ippatsuActive: false,
  declaring: false,
  discardOptions: []
});

const noKanOptions = (): KanOptions => ({ ankan: [], kakan: [] });

interface GameStore {
  player: PlayerState;
  opponents: OpponentState[];
  round: RoundState;
  session: SessionState;
  analysis: HandAnalysis;
  kanOptions: KanOptions;   // 手番中に可能なカン（暗槓・加槓）

  /** 次の局を開始する（初回配牌も含む） */
  startNewRound(): void;
  /** 打牌する。index 0-12: 手牌、13: ツモ切り */
  discard(index: number): Promise<void>;
  startRiichiDeclaration(): void;
  cancelRiichiDeclaration(): void;
  declareTsumo(): void;
  declareRon(): void;
  callPon(): Promise<void>;
  callChi(optionIndex: number): Promise<void>;
  /** 暗槓する（kanOptions.ankanのindex指定） */
  callAnkan(optionIndex: number): void;
  /** 加槓する（kanOptions.kakanのindex指定） */
  callKakan(optionIndex: number): void;
  /** 大明槓する（相手の捨て牌に対して） */
  callDaiminkan(): void;
  skipCall(): Promise<void>;
}

export const useGameStore = create<GameStore>((set, get) => {

  // ==== 内部ヘルパー（状態遷移の実装） ====

  function finishWin(result: GameResult): void {
    set(s => ({
      session: {
        ...s.session,
        totalPoints: s.session.totalPoints + (result.scoring?.getFinalScore() ?? 0)
      },
      round: { ...s.round, phase: 'finished', result }
    }));
  }

  function finishRyuukyoku(): void {
    set(s => ({
      round: {
        ...s.round,
        phase: 'finished',
        result: { type: 'ryuukyoku', isPlayerTenpai: s.analysis.shanten === 0 }
      }
    }));
  }

  /** プレイヤーのツモ。ツモ和了判定とリーチ候補計算もここで行う */
  function playerDraw(): void {
    const { round, player } = get();
    const wall = [...round.wall];
    const tile = wall.pop();
    if (!tile) {
      finishRyuukyoku();
      return;
    }
    const turn = round.turn + 1;

    // ツモ和了できるか（役があるかまで確認）
    const pendingTsumo = tryScore({
      tiles: player.tiles,
      melds: player.melds,
      riichi: player.riichi,
      winningTile: tile,
      isTsumo: true,
      wallCount: wall.length,
      turn,
      playerDiscardCount: player.discards.length,
      doraIndicators: round.doraIndicators,
      uraDoraIndicators: round.uraDoraIndicators
    });

    // リーチ宣言可能な捨て牌を計算（リーチ中・明副露ありは対象外）
    const discardOptions = player.riichi.declared
      ? []
      : findRiichiDiscardOptions(player.tiles, tile, player.melds, wall.length);

    set(s => ({
      player: {
        ...s.player,
        drawnTile: tile,
        riichi: { ...s.player.riichi, discardOptions }
      },
      round: { ...s.round, wall, turn, phase: 'playerTurn', pendingTsumo },
      kanOptions: buildKanOptions(player.tiles, tile, player.melds, wall.length)
    }));

    // リーチ中はツモ和了できなければ自動ツモ切り
    if (get().player.riichi.declared && !pendingTsumo) {
      void get().discard(13);
    }
  }

  /** カン可能か（リーチ中不可・山と王牌の残りが必要）を判定して候補を作る */
  function buildKanOptions(
    tiles: Tile[],
    drawnTile: Tile,
    melds: Component[],
    wallCount: number
  ): KanOptions {
    const s = get();
    const kanAvailable = !s.player.riichi.declared &&
                         wallCount > 0 &&
                         s.round.rinshanTiles.length > 0 &&
                         s.round.doraStock.length > 0;
    if (!kanAvailable) return noKanOptions();
    return {
      ankan: findAnkanOptions(tiles, drawnTile),
      kakan: findKakanOptions(tiles, drawnTile, melds)
    };
  }

  /**
   * カンの共通後処理: カンドラ公開 → 嶺上ツモ → 嶺上開花判定
   * tiles/meldsはカン成立後の手牌・副露
   */
  function performKan(tiles: Tile[], melds: Component[]): void {
    const s = get();
    const doraStock = [...s.round.doraStock];
    const uraDoraStock = [...s.round.uraDoraStock];
    const rinshanTiles = [...s.round.rinshanTiles];
    const doraIndicators = [...s.round.doraIndicators, doraStock.shift()!];
    const uraDoraIndicators = [...s.round.uraDoraIndicators, uraDoraStock.shift()!];
    const rinshanTile = rinshanTiles.shift()!;

    // 嶺上牌でのツモ和了チェック（新しいカンドラ込みで計算）
    const pendingTsumo = tryScore({
      tiles,
      melds,
      riichi: s.player.riichi,
      winningTile: rinshanTile,
      isTsumo: true,
      wallCount: s.round.wall.length,
      turn: s.round.turn,
      playerDiscardCount: s.player.discards.length,
      doraIndicators,
      uraDoraIndicators,
      isRinshan: true
    });

    // 暗槓のみなら門前が保たれるのでリーチ宣言候補も計算し直す
    const discardOptions = s.player.riichi.declared
      ? []
      : findRiichiDiscardOptions(tiles, rinshanTile, melds, s.round.wall.length);

    // 連続カン（嶺上牌でさらにカン）の候補
    const kanAvailable = s.round.wall.length > 0 &&
                         rinshanTiles.length > 0 &&
                         doraStock.length > 0;
    const kanOptions = kanAvailable
      ? { ankan: findAnkanOptions(tiles, rinshanTile), kakan: findKakanOptions(tiles, rinshanTile, melds) }
      : noKanOptions();

    set(st => ({
      player: {
        ...st.player,
        tiles,
        melds,
        drawnTile: rinshanTile,
        riichi: { ...st.player.riichi, ippatsuActive: false, discardOptions }, // カンで一発は消える
        mustDiscardAfterCall: false
      },
      round: {
        ...st.round,
        doraIndicators,
        uraDoraIndicators,
        doraStock,
        uraDoraStock,
        rinshanTiles,
        phase: 'playerTurn',
        pendingCall: null,
        pendingTsumo
      },
      analysis: analyzeHand(tiles, melds),
      kanOptions
    }));
  }

  /** 相手の捨て牌に対するロン・ポン・チーの可否を調べる */
  function checkCalls(tile: Tile, from: number): PendingCall | null {
    const { player, round } = get();

    const ron = tryScore({
      tiles: player.tiles,
      melds: player.melds,
      riichi: player.riichi,
      winningTile: tile,
      isTsumo: false,
      wallCount: round.wall.length,
      turn: round.turn,
      playerDiscardCount: player.discards.length,
      doraIndicators: round.doraIndicators,
      uraDoraIndicators: round.uraDoraIndicators
    });

    // リーチ中・山切れ間際は鳴けない
    const canCall = !player.riichi.declared && round.wall.length > 0;
    const pon = canCall && canPon(player.tiles, tile);
    // 大明槓は嶺上牌・カンドラの残りも必要
    const kan = canCall &&
                round.rinshanTiles.length > 0 &&
                round.doraStock.length > 0 &&
                canDaiminkan(player.tiles, tile);
    // チーは上家（相手3 = index 2）からのみ
    const chiOptions = canCall && from === 2 ? findChiOptions(player.tiles, tile) : [];

    if (!ron && !pon && !kan && chiOptions.length === 0) {
      return null;
    }
    return { tile, from, ron, canPon: pon, canKan: kan, chiOptions };
  }

  /** 相手たちのツモ→ランダム打牌を進める（1枚ずつディレイ付き） */
  async function runOpponents(startFrom: number): Promise<void> {
    const roundId = get().round.id;
    set(s => ({ round: { ...s.round, phase: 'opponentsTurn' } }));

    for (let i = startFrom; i < get().opponents.length; i++) {
      await sleep(DELAY_MS);
      const s = get();
      if (s.round.id !== roundId || s.round.phase !== 'opponentsTurn') return; // 局が変わった等

      const wall = [...s.round.wall];
      const tile = wall.pop();
      if (!tile) {
        set(st => ({ round: { ...st.round, wall } }));
        finishRyuukyoku();
        return;
      }

      const hand = [...s.opponents[i].hand, tile];
      const discardIndex = Math.floor(Math.random() * hand.length);
      const discarded = hand.splice(discardIndex, 1)[0];
      set(st => ({
        opponents: st.opponents.map((o, j) =>
          j === i ? { hand, discards: [...o.discards, discarded] } : o
        ),
        round: { ...st.round, wall }
      }));

      // ロン・ポン・チーのチェック
      const call = checkCalls(discarded, i);
      if (call) {
        set(st => ({ round: { ...st.round, phase: 'callChance', pendingCall: call } }));
        return;
      }
    }

    await sleep(DELAY_MS);
    const s = get();
    if (s.round.id !== roundId || s.round.phase !== 'opponentsTurn') return;
    playerDraw();
  }

  /** 鳴きの共通後処理: 手牌・副露を確定し打牌待ちに移行 */
  function completeCall(tiles: Tile[], melds: Component[]): void {
    set(s => ({
      player: {
        ...s.player,
        tiles,
        melds,
        riichi: { ...s.player.riichi, ippatsuActive: false, discardOptions: [] }, // 鳴きが入ると一発は消える
        mustDiscardAfterCall: true
      },
      round: { ...s.round, pendingCall: null, pendingTsumo: null, phase: 'playerTurn' },
      analysis: analyzeHand(tiles, melds),
      kanOptions: noKanOptions()  // ツモ牌がないのでカン不可
    }));
  }

  // ==== 公開アクション ====

  return {
    player: {
      tiles: [],
      melds: [],
      drawnTile: null,
      discards: [],
      riichi: initialRiichi(),
      mustDiscardAfterCall: false
    },
    opponents: [],
    round: {
      id: 0,
      wall: [],
      doraIndicators: [],
      uraDoraIndicators: [],
      doraStock: [],
      uraDoraStock: [],
      rinshanTiles: [],
      turn: 0,
      phase: 'finished',
      pendingCall: null,
      pendingTsumo: null,
      result: null
    },
    session: { roundNumber: 0, totalPoints: 0 },
    analysis: { shanten: 8, waitingTiles: [] },
    kanOptions: noKanOptions(),

    startNewRound(): void {
      const deal = createDeal();
      set(s => ({
        player: {
          tiles: deal.playerTiles,
          melds: [],
          drawnTile: null,
          discards: [],
          riichi: initialRiichi(),
          mustDiscardAfterCall: false
        },
        opponents: deal.opponents,
        round: {
          id: s.round.id + 1,
          wall: deal.wall,
          doraIndicators: deal.doraIndicators,
          uraDoraIndicators: deal.uraDoraIndicators,
          doraStock: deal.doraStock,
          uraDoraStock: deal.uraDoraStock,
          rinshanTiles: deal.rinshanTiles,
          turn: 0,
          phase: 'playerTurn',
          pendingCall: null,
          pendingTsumo: null,
          result: null
        },
        session: { ...s.session, roundNumber: s.session.roundNumber + 1 },
        analysis: analyzeHand(deal.playerTiles, []),
        kanOptions: noKanOptions()
      }));
      playerDraw();
    },

    async discard(index: number): Promise<void> {
      const { player, round } = get();
      if (round.phase !== 'playerTurn') return;
      if (player.riichi.declaring && !player.riichi.discardOptions.includes(index)) return;

      let discarded: Tile;
      const tiles = [...player.tiles];
      let riichi: RiichiState;
      let mustDiscardAfterCall = player.mustDiscardAfterCall;

      if (player.drawnTile) {
        if (index === 13) {
          discarded = player.drawnTile;
        } else {
          if (index < 0 || index >= tiles.length) return;
          discarded = tiles[index];
          tiles.splice(index, 1);
          tiles.push(player.drawnTile);
          tiles.sort(Tile.compare);
        }

        // リーチ関連の状態更新
        if (player.riichi.declaring) {
          riichi = {
            declared: true,
            isDouble: player.discards.length === 0, // 第1打なら
            ippatsuActive: true,
            declaring: false,
            discardOptions: []
          };
        } else if (player.riichi.declared) {
          // リーチ宣言打の次の打牌で一発消滅
          riichi = { ...player.riichi, ippatsuActive: false, discardOptions: [] };
        } else {
          riichi = { ...player.riichi, discardOptions: [] };
        }
      } else if (mustDiscardAfterCall) {
        // 鳴いた直後の打牌
        if (index < 0 || index >= tiles.length) return;
        discarded = tiles.splice(index, 1)[0];
        mustDiscardAfterCall = false;
        riichi = player.riichi;
      } else {
        return;
      }

      set(s => ({
        player: {
          ...s.player,
          tiles,
          drawnTile: null,
          discards: [...s.player.discards, discarded],
          riichi,
          mustDiscardAfterCall
        },
        round: { ...s.round, pendingTsumo: null },
        analysis: analyzeHand(tiles, s.player.melds),
        kanOptions: noKanOptions()
      }));

      await runOpponents(0);
    },

    /** リーチボタン: 宣言モードに入る（捨て牌選択待ち） */
    startRiichiDeclaration(): void {
      const { player, round } = get();
      if (round.phase !== 'playerTurn' || player.riichi.declared ||
          player.riichi.discardOptions.length === 0) return;
      set(s => ({ player: { ...s.player, riichi: { ...s.player.riichi, declaring: true } } }));
    },

    cancelRiichiDeclaration(): void {
      set(s => ({ player: { ...s.player, riichi: { ...s.player.riichi, declaring: false } } }));
    },

    /** ツモ和了を宣言 */
    declareTsumo(): void {
      const { player, round } = get();
      if (round.phase !== 'playerTurn' || !round.pendingTsumo || !player.drawnTile) return;
      finishWin({
        type: 'tsumo',
        scoring: round.pendingTsumo,
        winningTile: player.drawnTile
      });
    },

    /** ロンを宣言 */
    declareRon(): void {
      const { round } = get();
      if (round.phase !== 'callChance' || !round.pendingCall?.ron) return;
      finishWin({
        type: 'ron',
        scoring: round.pendingCall.ron,
        winningTile: round.pendingCall.tile,
        fromOpponent: round.pendingCall.from
      });
    },

    /** ポンする */
    async callPon(): Promise<void> {
      const { player, round } = get();
      const pendingCall = round.pendingCall;
      if (round.phase !== 'callChance' || !pendingCall?.canPon) return;

      const tiles = [...player.tiles];
      const used: Tile[] = [];
      for (let i = tiles.length - 1; i >= 0 && used.length < 2; i--) {
        if (tiles[i].equalsIgnoreRed(pendingCall.tile)) {
          used.push(tiles.splice(i, 1)[0]);
        }
      }
      const meld = new Component([...used, pendingCall.tile], ComponentType.TRIPLET, false, {
        from: MELD_FROM[pendingCall.from],
        calledTile: pendingCall.tile
      });
      completeCall(tiles, [...player.melds, meld]);
    },

    /** チーする */
    async callChi(optionIndex: number): Promise<void> {
      const { player, round } = get();
      if (round.phase !== 'callChance') return;
      const pendingCall = round.pendingCall;
      const option = pendingCall?.chiOptions[optionIndex];
      if (!pendingCall || !option) return;

      const tiles = [...player.tiles];
      const used: Tile[] = [];
      for (const target of option) {
        const idx = tiles.findIndex(t => t.equals(target));
        if (idx >= 0) {
          used.push(tiles.splice(idx, 1)[0]);
        }
      }
      const meld = new Component([...used, pendingCall.tile], ComponentType.SEQUENCE, false, {
        from: MELD_FROM[pendingCall.from],
        calledTile: pendingCall.tile
      });
      completeCall(tiles, [...player.melds, meld]);
    },

    /** 暗槓する */
    callAnkan(optionIndex: number): void {
      const { player, round, kanOptions } = get();
      if (round.phase !== 'playerTurn' || !player.drawnTile || player.riichi.declaring) return;
      const kind = kanOptions.ankan[optionIndex];
      if (!kind) return;

      const all = [...player.tiles, player.drawnTile];
      const used: Tile[] = [];
      const rest: Tile[] = [];
      for (const tile of all) {
        if (used.length < 4 && tile.equalsIgnoreRed(kind)) {
          used.push(tile);
        } else {
          rest.push(tile);
        }
      }
      if (used.length < 4) return;
      rest.sort(Tile.compare);

      const meld = new Component(used, ComponentType.QUAD, true); // 暗槓（門前維持）
      performKan(rest, [...player.melds, meld]);
    },

    /** 加槓する（ポンの刻子に4枚目を追加） */
    callKakan(optionIndex: number): void {
      const { player, round, kanOptions } = get();
      if (round.phase !== 'playerTurn' || !player.drawnTile || player.riichi.declaring) return;
      const meldIndex = kanOptions.kakan[optionIndex];
      const target = player.melds[meldIndex];
      if (!target) return;

      const all = [...player.tiles, player.drawnTile];
      const fourthIndex = all.findIndex(t => t.equalsIgnoreRed(target.getTileValue()));
      if (fourthIndex === -1) return;
      const fourth = all[fourthIndex];
      const rest = all.filter((_, i) => i !== fourthIndex).sort(Tile.compare);

      const upgraded = new Component(
        [...target.tiles, fourth],
        ComponentType.QUAD,
        false,
        target.meldInfo
      );
      const melds = player.melds.map((m, i) => (i === meldIndex ? upgraded : m));
      performKan(rest, melds);
    },

    /** 大明槓する（相手の捨て牌＋手牌3枚） */
    callDaiminkan(): void {
      const { player, round } = get();
      const pendingCall = round.pendingCall;
      if (round.phase !== 'callChance' || !pendingCall?.canKan) return;

      const tiles = [...player.tiles];
      const used: Tile[] = [];
      for (let i = tiles.length - 1; i >= 0 && used.length < 3; i--) {
        if (tiles[i].equalsIgnoreRed(pendingCall.tile)) {
          used.push(tiles.splice(i, 1)[0]);
        }
      }
      if (used.length < 3) return;

      const meld = new Component([...used, pendingCall.tile], ComponentType.QUAD, false, {
        from: MELD_FROM[pendingCall.from],
        calledTile: pendingCall.tile
      });
      performKan(tiles, [...player.melds, meld]);
    },

    /** ロン・ポン・チーを見送る */
    async skipCall(): Promise<void> {
      const { round } = get();
      if (round.phase !== 'callChance' || !round.pendingCall) return;
      const resumeFrom = round.pendingCall.from + 1;
      set(s => ({ round: { ...s.round, pendingCall: null } }));
      await runOpponents(resumeFrom);
    }
  };
});

// アプリ起動時に最初の局を開始する
useGameStore.getState().startNewRound();

// デバッグ用: ブラウザコンソールから状態を確認・操作できるようにする
declare global {
  interface Window { gameStore?: typeof useGameStore }
}
if (typeof window !== 'undefined') {
  window.gameStore = useGameStore;
}

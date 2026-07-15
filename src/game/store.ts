// ゲームストア: エンジンとUIの間の薄いアダプタ
//
// ゲームの真実は engine/（純粋な状態機械）にある。ここがやるのは:
// - GameDriverで局を駆動する（席0=人間、席1-3=RandomPolicy）
// - エンジン状態を人間視点のビュー（player/opponents/round）に写す
// - UIのボタン操作をGameActionに変換してdispatchする
// ゲームルールの判断はここには無い（合法手はengine/legal.tsが唯一の出所）。

import { create } from 'zustand';
import { Tile } from '../common/tile';
import { availableActions } from './engine/legal';
import { GameDriver } from './engine/driver';
import { RandomPolicy } from './engine/policy';
import { createInitialState } from './engine/setup';
import type { EngineState, GameAction } from './engine/types';
import { analyzeHand } from './logic/score';
import type {
  GamePhase,
  GameResultView,
  HandAnalysis,
  KanOptions,
  OpponentView,
  PendingCallView,
  PlayerView,
  RoundView,
  SessionState
} from './types';

const HUMAN = 0;

interface GameStore {
  player: PlayerView;
  opponents: OpponentView[];
  round: RoundView;
  session: SessionState;
  analysis: HandAnalysis;
  kanOptions: KanOptions;

  startNewRound(): void;
  /** 打牌する。index 0-12: 手牌、13: ツモ切り。リーチ宣言モード中はリーチ打牌になる */
  discard(index: number): void;
  startRiichiDeclaration(): void;
  cancelRiichiDeclaration(): void;
  declareTsumo(): void;
  declareRon(): void;
  callPon(): void;
  callChi(optionIndex: number): void;
  callAnkan(optionIndex: number): void;
  callKakan(optionIndex: number): void;
  callDaiminkan(): void;
  skipCall(): void;
}

/** エンジン状態＋UI補助状態 → 人間視点のビュー一式 */
function buildViews(
  engine: EngineState,
  legal: GameAction[],
  riichiDeclaring: boolean
): Pick<GameStore, 'player' | 'opponents' | 'round' | 'kanOptions'> {
  const seat = engine.seats[HUMAN];
  const phase = engine.phase;

  // フェーズの写像
  let uiPhase: GamePhase;
  if (phase.type === 'finished') uiPhase = 'finished';
  else if (phase.type === 'action' && phase.seat === HUMAN) uiPhase = 'playerTurn';
  else if (phase.type === 'reaction' && phase.pending.includes(HUMAN)) uiPhase = 'callChance';
  else uiPhase = 'opponentsTurn';

  // リーチ宣言可能な打牌 → index（0-12は手牌、13はツモ切り）
  const full = [...seat.tiles, ...(seat.drawnTile ? [seat.drawnTile] : [])];
  const riichiTiles = new Set(
    legal.filter(a => a.type === 'riichi').map(a => (a as { tile: Tile }).tile.toString())
  );
  const discardOptions: number[] = [];
  full.forEach((tile, i) => {
    if (riichiTiles.has(tile.toString())) {
      discardOptions.push(i === seat.tiles.length ? 13 : i);
    }
  });

  // 鳴き応答のビュー
  let pendingCall: PendingCallView | null = null;
  if (phase.type === 'reaction' && phase.pending.includes(HUMAN)) {
    const chiOptions = legal
      .filter(a => a.type === 'chi')
      .map(a => (a as Extract<GameAction, { type: 'chi' }>).tiles);
    pendingCall = {
      tile: phase.tile,
      from: phase.from - 1,   // 相手index (0-2)
      ron: legal.some(a => a.type === 'ron'),
      canPon: legal.some(a => a.type === 'pon'),
      canKan: legal.some(a => a.type === 'daiminkan'),
      chiOptions
    };
  }

  // 結果のビュー
  let result: GameResultView | null = null;
  const er = engine.result;
  if (er) {
    if (er.type === 'ryuukyoku') {
      result = { type: 'ryuukyoku', isPlayerTenpai: er.tenpaiSeats.includes(HUMAN) };
    } else if (er.type === 'tsumo') {
      result = { type: 'tsumo', scoring: er.scoring, winningTile: er.winningTile };
    } else {
      result = {
        type: 'ron',
        scoring: er.scoring,
        winningTile: er.winningTile,
        fromOpponent: er.from - 1
      };
    }
  }

  return {
    player: {
      tiles: seat.tiles,
      melds: seat.melds,
      drawnTile: seat.drawnTile,
      discards: seat.discards,
      riichi: {
        declared: seat.riichi.declared,
        isDouble: seat.riichi.isDouble,
        declaring: riichiDeclaring,
        discardOptions
      },
      mustDiscardAfterCall:
        phase.type === 'action' && phase.seat === HUMAN && seat.drawnTile === null
    },
    opponents: engine.seats.slice(1).map(s => ({ hand: s.tiles, discards: s.discards })),
    round: {
      wall: engine.wall,
      doraIndicators: engine.doraIndicators,
      uraDoraIndicators: engine.uraDoraIndicators,
      turn: Math.ceil(engine.drawCount / 4),
      phase: uiPhase,
      pendingTsumo: legal.some(a => a.type === 'tsumo'),
      pendingCall,
      result
    },
    kanOptions: {
      ankan: legal
        .filter(a => a.type === 'ankan')
        .map(a => (a as Extract<GameAction, { type: 'ankan' }>).tile),
      kakan: legal
        .filter(a => a.type === 'kakan')
        .map(a => (a as Extract<GameAction, { type: 'kakan' }>).meldIndex)
    }
  };
}

export const useGameStore = create<GameStore>((set, get) => {
  let driver: GameDriver | null = null;
  let riichiDeclaring = false;
  let analysisKey = '';
  let analysis: HandAnalysis = { shanten: 8, waitingTiles: [] };
  let lastResultCounted = false;

  /** エンジン状態が変わるたびに呼ばれ、ビューを作り直す */
  function sync(engine: EngineState): void {
    const seat = engine.seats[HUMAN];

    // 手牌が変わったときだけ分析を再計算
    const key = seat.tiles.map(t => t.toString()).join(',') + '|' + seat.melds.length;
    if (key !== analysisKey) {
      analysisKey = key;
      analysis = analyzeHand(seat.tiles, seat.melds);
    }

    // 終局時: 自分の和了なら累計点に加算（1回だけ）
    if (engine.result && !lastResultCounted) {
      lastResultCounted = true;
      const r = engine.result;
      if ((r.type === 'tsumo' || r.type === 'ron') && r.seat === HUMAN) {
        set(s => ({
          session: { ...s.session, totalPoints: s.session.totalPoints + r.scoring.getFinalScore() }
        }));
      }
    }

    const legal = availableActions(engine, HUMAN);
    set({ ...buildViews(engine, legal, riichiDeclaring), analysis });

    // リーチ中はツモ和了できない限り自動でツモ切りする（UIは手出しを無効化しているため）
    if (engine.phase.type === 'action' && engine.phase.seat === HUMAN &&
        seat.riichi.declared && seat.drawnTile &&
        !legal.some(a => a.type === 'tsumo')) {
      const tile = seat.drawnTile;
      queueMicrotask(() => {
        if (driver && driver.state === engine) {  // 状態が進んでいなければ
          dispatch({ type: 'discard', seat: HUMAN, tile });
        }
      });
    }
  }

  /** 人間のアクションを送る（合法でなければ無視） */
  function dispatch(action: GameAction): void {
    if (!driver) return;
    try {
      void driver.dispatch(action);
    } catch {
      // 不正な操作は無視（ボタン連打等）
    }
  }

  function currentLegal(): GameAction[] {
    return driver ? availableActions(driver.state, HUMAN) : [];
  }

  const empty = buildViews(
    createInitialState({ wall: [], hands: [[], [], [], []] }),
    [],
    false
  );

  return {
    ...empty,
    session: { roundNumber: 0, totalPoints: 0 },
    analysis,
    kanOptions: { ankan: [], kakan: [] },

    startNewRound(): void {
      driver?.stop();
      riichiDeclaring = false;
      analysisKey = '';
      lastResultCounted = false;
      const initial = createInitialState();  // 実戦: シャッフル配牌
      driver = new GameDriver(
        initial,
        [null, new RandomPolicy(), new RandomPolicy(), new RandomPolicy()],
        sync
      );
      set(s => ({ session: { ...s.session, roundNumber: s.session.roundNumber + 1 } }));
      sync(initial);
      void driver.run();
    },

    discard(index: number): void {
      const { player } = get();
      const tile = index === 13 ? player.drawnTile : player.tiles[index];
      if (!tile) return;

      if (riichiDeclaring) {
        if (!player.riichi.discardOptions.includes(index)) return;
        riichiDeclaring = false;
        dispatch({ type: 'riichi', seat: HUMAN, tile });
        return;
      }
      dispatch({ type: 'discard', seat: HUMAN, tile });
    },

    startRiichiDeclaration(): void {
      const { player, round } = get();
      if (round.phase !== 'playerTurn' || player.riichi.declared ||
          player.riichi.discardOptions.length === 0) return;
      riichiDeclaring = true;
      if (driver) sync(driver.state);
    },

    cancelRiichiDeclaration(): void {
      riichiDeclaring = false;
      if (driver) sync(driver.state);
    },

    declareTsumo(): void {
      if (currentLegal().some(a => a.type === 'tsumo')) {
        dispatch({ type: 'tsumo', seat: HUMAN });
      }
    },

    declareRon(): void {
      if (currentLegal().some(a => a.type === 'ron')) {
        dispatch({ type: 'ron', seat: HUMAN });
      }
    },

    callPon(): void {
      if (currentLegal().some(a => a.type === 'pon')) {
        dispatch({ type: 'pon', seat: HUMAN });
      }
    },

    callChi(optionIndex: number): void {
      const { round } = get();
      const option = round.pendingCall?.chiOptions[optionIndex];
      if (!option) return;
      dispatch({ type: 'chi', seat: HUMAN, tiles: option });
    },

    callAnkan(optionIndex: number): void {
      const tile = get().kanOptions.ankan[optionIndex];
      if (!tile) return;
      dispatch({ type: 'ankan', seat: HUMAN, tile });
    },

    callKakan(optionIndex: number): void {
      const meldIndex = get().kanOptions.kakan[optionIndex];
      if (meldIndex === undefined) return;
      dispatch({ type: 'kakan', seat: HUMAN, meldIndex });
    },

    callDaiminkan(): void {
      if (currentLegal().some(a => a.type === 'daiminkan')) {
        dispatch({ type: 'daiminkan', seat: HUMAN });
      }
    },

    skipCall(): void {
      if (currentLegal().some(a => a.type === 'pass')) {
        dispatch({ type: 'pass', seat: HUMAN });
      }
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

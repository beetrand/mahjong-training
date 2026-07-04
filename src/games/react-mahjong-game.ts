// React UI用のシンプル麻雀ゲームコントローラ（React非依存のロジック層）
//
// 役・点数計算エンジンのテストが目的のひとり麻雀:
// - プレイヤーは東家固定。相手3人はツモ→ランダム打牌のみ（鳴き・和了なし）
// - ロン・ポン・チーは相手の捨て牌に対して提示される（チーは上家=相手3のみ）
// - ロンは「和了形かつ役がある」ときだけ提示される
// - リーチ（一発・裏ドラ・ダブルリーチ）、海底・河底・天和が自然に発生する
// - 相手の打牌はディレイ付きで1枚ずつ進む

import { Tile } from '../common/tile';
import { Hand } from '../common/hand';
import { Component, ComponentType } from '../common/component';
import { TileGenerator } from '../common/tile-generator';
import { HandAnalyzer } from '../tensuu/hand-analyzer';
import { MahjongScorer } from '../tensuu/mahjong-scorer';
import { ShantenCalculator } from '../tensuu/shanten-calculator';
import { ScoringResult } from '../tensuu/scoring';
import type { GameContext, WinConditions, Wind, MeldFrom } from '../common/types';

export type GamePhase =
  | 'playerTurn'      // プレイヤーの打牌待ち（ツモ和了・リーチ宣言も可能）
  | 'opponentsTurn'   // 相手の打牌が進行中
  | 'callChance'      // 相手の捨て牌にロン・ポン・チーが可能
  | 'finished';       // 和了 or 流局

export interface OpponentState {
  hand: Tile[];
  discards: Tile[];
}

export interface PendingCall {
  tile: Tile;
  from: number;                // 捨てた相手のindex (0-2)
  ron: ScoringResult | null;   // ロン可能なら点数計算結果
  canPon: boolean;
  chiOptions: [Tile, Tile][];  // チーに使う手牌2枚の組み合わせ
}

export interface GameResult {
  type: 'tsumo' | 'ron' | 'ryuukyoku';
  scoring?: ScoringResult;
  winningTile?: Tile;
  fromOpponent?: number;
  isPlayerTenpai?: boolean;
}

// 相手index → 鳴きの方向（プレイヤーは東家: 相手1=下家, 相手2=対面, 相手3=上家）
const MELD_FROM: MeldFrom[] = ['shimocha', 'toimen', 'kamicha'];

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export class ReactMahjongGame {
  public wall: Tile[] = [];
  public playerTiles: Tile[] = [];       // 門前部分（ソート済み、ツモ牌は含まない）
  public melds: Component[] = [];        // プレイヤーの副露
  public drawnTile: Tile | null = null;
  public playerDiscards: Tile[] = [];
  public opponents: OpponentState[] = [];
  public doraIndicators: Tile[] = [];
  public uraDoraIndicators: Tile[] = [];

  public isRiichi = false;
  public isDoubleRiichi = false;
  public riichiDeclaring = false;
  public riichiDiscardOptions: number[] = [];
  private ippatsuActive = false;

  public phase: GamePhase = 'playerTurn';
  public turn = 0;
  public roundNumber = 0;
  public totalPoints = 0;               // 累計和了得点
  public mustDiscardAfterCall = false;  // 鳴いた直後の打牌待ち
  public pendingCall: PendingCall | null = null;
  public pendingTsumo: ScoringResult | null = null;
  public result: GameResult | null = null;

  private analyzer = new HandAnalyzer();
  private scorer = new MahjongScorer();
  private shantenCalculator = new ShantenCalculator();
  private readonly notify: () => void;
  private readonly delayMs: number;

  constructor(onChange?: () => void, options: { delayMs?: number } = {}) {
    this.notify = onChange ?? (() => {});
    this.delayMs = options.delayMs ?? 350;
    this.startNewGame();
  }

  public startNewGame(): void {
    const deck = TileGenerator.createShuffledDeck();
    this.playerTiles = deck.slice(0, 13).sort(Tile.compare);
    this.opponents = [0, 1, 2].map(i => ({
      hand: deck.slice(13 * (i + 1), 13 * (i + 2)),
      discards: []
    }));
    this.doraIndicators = [deck[52]];
    this.uraDoraIndicators = [deck[53]];
    this.wall = deck.slice(54);

    this.melds = [];
    this.drawnTile = null;
    this.playerDiscards = [];
    this.isRiichi = false;
    this.isDoubleRiichi = false;
    this.riichiDeclaring = false;
    this.riichiDiscardOptions = [];
    this.ippatsuActive = false;
    this.mustDiscardAfterCall = false;
    this.pendingCall = null;
    this.pendingTsumo = null;
    this.result = null;
    this.turn = 0;
    this.roundNumber++;

    this.playerDraw();
    this.notify();
  }

  // ==== ゲーム進行 ====

  private playerDraw(): void {
    const tile = this.wall.pop();
    if (!tile) {
      this.finishRyuukyoku();
      return;
    }
    this.turn++;
    this.drawnTile = tile;
    this.phase = 'playerTurn';

    // ツモ和了できるか（役があるかまで確認）
    this.pendingTsumo = this.tryScoreTsumo();

    // リーチ宣言可能な捨て牌を計算（門前のみ）
    this.riichiDiscardOptions =
      this.isRiichi || this.melds.length > 0 ? [] : this.findRiichiDiscardOptions();

    // リーチ中はツモ和了できなければ自動ツモ切り
    if (this.isRiichi && !this.pendingTsumo) {
      void this.discard(13);
    }
  }

  /**
   * 打牌する
   * @param index 0-12: 手牌、13: ツモ牌（鳴き直後はツモ牌なしで手牌のみ）
   */
  public async discard(index: number): Promise<void> {
    if (this.phase !== 'playerTurn') return;
    if (this.riichiDeclaring && !this.riichiDiscardOptions.includes(index)) return;

    let discarded: Tile;
    if (this.drawnTile) {
      if (index === 13) {
        discarded = this.drawnTile;
      } else {
        discarded = this.playerTiles[index];
        this.playerTiles.splice(index, 1);
        this.playerTiles.push(this.drawnTile);
        this.playerTiles.sort(Tile.compare);
      }
      this.drawnTile = null;

      // リーチ関連の状態更新
      if (this.riichiDeclaring) {
        this.riichiDeclaring = false;
        this.isRiichi = true;
        this.isDoubleRiichi = this.playerDiscards.length === 0; // 第1打なら
        this.ippatsuActive = true;
      } else if (this.isRiichi) {
        this.ippatsuActive = false; // リーチ宣言打の次の打牌で一発消滅
      }
    } else if (this.mustDiscardAfterCall) {
      // 鳴いた直後の打牌
      if (index < 0 || index >= this.playerTiles.length) return;
      discarded = this.playerTiles.splice(index, 1)[0];
      this.mustDiscardAfterCall = false;
    } else {
      return;
    }

    this.playerDiscards.push(discarded);
    this.pendingTsumo = null;
    this.riichiDiscardOptions = [];
    this.notify();

    await this.runOpponents(0);
  }

  /** リーチボタン: 宣言モードに入る（捨て牌選択待ち） */
  public startRiichiDeclaration(): void {
    if (this.phase !== 'playerTurn' || this.isRiichi || this.riichiDiscardOptions.length === 0) return;
    this.riichiDeclaring = true;
    this.notify();
  }

  public cancelRiichiDeclaration(): void {
    this.riichiDeclaring = false;
    this.notify();
  }

  /** ツモ和了を宣言 */
  public declareTsumo(): void {
    if (this.phase !== 'playerTurn' || !this.pendingTsumo || !this.drawnTile) return;
    this.finishWin({
      type: 'tsumo',
      scoring: this.pendingTsumo,
      winningTile: this.drawnTile
    });
  }

  /** ロンを宣言 */
  public declareRon(): void {
    if (this.phase !== 'callChance' || !this.pendingCall?.ron) return;
    this.finishWin({
      type: 'ron',
      scoring: this.pendingCall.ron,
      winningTile: this.pendingCall.tile,
      fromOpponent: this.pendingCall.from
    });
  }

  /** ポンする */
  public async callPon(): Promise<void> {
    if (this.phase !== 'callChance' || !this.pendingCall?.canPon) return;
    const { tile, from } = this.pendingCall;

    const used: Tile[] = [];
    for (let i = this.playerTiles.length - 1; i >= 0 && used.length < 2; i--) {
      if (this.playerTiles[i].equalsIgnoreRed(tile)) {
        used.push(this.playerTiles.splice(i, 1)[0]);
      }
    }
    this.melds.push(
      new Component([...used, tile], ComponentType.TRIPLET, false, {
        from: MELD_FROM[from],
        calledTile: tile
      })
    );
    this.completeCall();
  }

  /** チーする */
  public async callChi(optionIndex: number): Promise<void> {
    if (this.phase !== 'callChance') return;
    const option = this.pendingCall?.chiOptions[optionIndex];
    if (!option) return;
    const { tile, from } = this.pendingCall!;

    const used: Tile[] = [];
    for (const target of option) {
      const idx = this.playerTiles.findIndex(t => t.equals(target));
      if (idx >= 0) {
        used.push(this.playerTiles.splice(idx, 1)[0]);
      }
    }
    this.melds.push(
      new Component([...used, tile], ComponentType.SEQUENCE, false, {
        from: MELD_FROM[from],
        calledTile: tile
      })
    );
    this.completeCall();
  }

  /** 鳴きの共通後処理: 打牌待ちに移行 */
  private completeCall(): void {
    this.pendingCall = null;
    this.ippatsuActive = false; // 鳴きが入ると一発は消える
    this.mustDiscardAfterCall = true;
    this.pendingTsumo = null;
    this.riichiDiscardOptions = [];
    this.phase = 'playerTurn';
    this.notify();
  }

  /** ロン・ポン・チーを見送る */
  public async skipCall(): Promise<void> {
    if (this.phase !== 'callChance' || !this.pendingCall) return;
    const resumeFrom = this.pendingCall.from + 1;
    this.pendingCall = null;
    await this.runOpponents(resumeFrom);
  }

  /** 相手たちのツモ→ランダム打牌を進める（1枚ずつディレイ付き） */
  private async runOpponents(startFrom: number): Promise<void> {
    this.phase = 'opponentsTurn';
    this.notify();

    for (let i = startFrom; i < this.opponents.length; i++) {
      await sleep(this.delayMs);
      if (this.phase !== 'opponentsTurn') return; // 新しい局が始まった等

      const opponent = this.opponents[i];
      const tile = this.wall.pop();
      if (!tile) {
        this.finishRyuukyoku();
        return;
      }
      opponent.hand.push(tile);
      const discardIndex = Math.floor(Math.random() * opponent.hand.length);
      const discarded = opponent.hand.splice(discardIndex, 1)[0];
      opponent.discards.push(discarded);
      this.notify();

      // ロン・ポン・チーのチェック
      const call = this.checkCalls(discarded, i);
      if (call) {
        this.pendingCall = call;
        this.phase = 'callChance';
        this.notify();
        return;
      }
    }

    await sleep(this.delayMs);
    if (this.phase !== 'opponentsTurn') return;
    this.playerDraw();
    this.notify();
  }

  /** 相手の捨て牌に対するロン・ポン・チーの可否を調べる */
  private checkCalls(tile: Tile, from: number): PendingCall | null {
    const ron = this.tryScoreRon(tile);

    // リーチ中・山切れ間際は鳴けない
    const canCall = !this.isRiichi && this.wall.length > 0;

    const canPon =
      canCall && this.playerTiles.filter(t => t.equalsIgnoreRed(tile)).length >= 2;

    // チーは上家（相手3 = index 2）からのみ
    const chiOptions: [Tile, Tile][] =
      canCall && from === 2 && tile.isNumber() ? this.findChiOptions(tile) : [];

    if (!ron && !canPon && chiOptions.length === 0) {
      return null;
    }
    return { tile, from, ron, canPon, chiOptions };
  }

  /** チーに使える手牌2枚の組み合わせを探す */
  private findChiOptions(tile: Tile): [Tile, Tile][] {
    const options: [Tile, Tile][] = [];
    const seen = new Set<string>();

    const findTile = (value: number): Tile | undefined => {
      if (value < 1 || value > 9) return undefined;
      return this.playerTiles.find(t => t.suit === tile.suit && t.value === value);
    };

    const patterns: [number, number][] = [
      [tile.value - 2, tile.value - 1],
      [tile.value - 1, tile.value + 1],
      [tile.value + 1, tile.value + 2]
    ];

    for (const [v1, v2] of patterns) {
      const t1 = findTile(v1);
      const t2 = findTile(v2);
      if (t1 && t2) {
        const key = `${t1.toString()}-${t2.toString()}`;
        if (!seen.has(key)) {
          seen.add(key);
          options.push([t1, t2]);
        }
      }
    }
    return options;
  }

  private finishWin(result: GameResult): void {
    this.result = result;
    this.totalPoints += result.scoring?.getFinalScore() ?? 0;
    this.phase = 'finished';
    this.notify();
  }

  private finishRyuukyoku(): void {
    const hand = this.buildCurrentHand();
    const shanten = this.shantenCalculator.calculateShanten(hand, this.drawnTile !== null).shanten;
    this.result = {
      type: 'ryuukyoku',
      isPlayerTenpai: shanten <= 0
    };
    this.phase = 'finished';
    this.notify();
  }

  // ==== 和了判定・点数計算 ====

  private buildGameContext(): GameContext {
    return {
      roundWind: 1 as Wind,
      playerWind: 1 as Wind,
      doraIndicators: this.doraIndicators.map(t => t.toString()),
      uraDoraIndicators: this.uraDoraIndicators.map(t => t.toString()),
      hasRedDora: true
    };
  }

  /** 現在の手牌（ツモ牌があれば含む）のHandを作る */
  private buildCurrentHand(): Hand {
    const tiles = this.drawnTile ? [...this.playerTiles, this.drawnTile] : [...this.playerTiles];
    return Hand.create(tiles, [...this.melds], {
      drawnTile: this.drawnTile ? this.drawnTile.toString() : null,
      isTsumo: false,
      gameContext: this.buildGameContext()
    });
  }

  private tryScoreTsumo(): ScoringResult | null {
    if (!this.drawnTile) return null;

    const winConditions: WinConditions = {
      isTenhou: this.turn === 1 && this.playerDiscards.length === 0 && this.melds.length === 0,
      isHaitei: this.wall.length === 0,
      isIppatsu: this.ippatsuActive,
      isDoubleRiichi: this.isDoubleRiichi
    };

    const hand = Hand.create([...this.playerTiles, this.drawnTile], [...this.melds], {
      drawnTile: this.drawnTile.toString(),
      isTsumo: true,
      isRiichi: this.isRiichi,
      gameContext: this.buildGameContext(),
      winConditions
    });

    if (!this.analyzer.isWinning(hand)) return null;
    try {
      return this.scorer.scoreHand(hand);
    } catch {
      return null; // 役なし
    }
  }

  private tryScoreRon(ronTile: Tile): ScoringResult | null {
    const winConditions: WinConditions = {
      isHoutei: this.wall.length === 0,
      isIppatsu: this.ippatsuActive,
      isDoubleRiichi: this.isDoubleRiichi
    };

    const hand = Hand.create([...this.playerTiles, ronTile], [...this.melds], {
      drawnTile: ronTile.toString(),
      isTsumo: false,
      isRiichi: this.isRiichi,
      gameContext: this.buildGameContext(),
      winConditions
    });

    if (!this.analyzer.isWinning(hand)) return null;
    try {
      return this.scorer.scoreHand(hand);
    } catch {
      return null; // 役なし
    }
  }

  /** リーチ宣言できる捨て牌（捨てた後13枚がテンパイになるindex）を探す */
  private findRiichiDiscardOptions(): number[] {
    if (!this.drawnTile || this.wall.length === 0) return [];

    const options: number[] = [];
    const fullTiles = [...this.playerTiles, this.drawnTile];

    for (let i = 0; i < fullTiles.length; i++) {
      const remaining = fullTiles.filter((_, idx) => idx !== i);
      const hand = Hand.create(remaining, [], {
        drawnTile: null,
        isTsumo: false,
        gameContext: this.buildGameContext()
      });
      if (this.shantenCalculator.calculateShanten(hand).shanten === 0) {
        options.push(i === 13 ? 13 : i);
      }
    }
    return options;
  }

  // ==== 表示用ヘルパー ====

  /** プレイヤーの現在のシャンテン数（表示用） */
  public getPlayerShanten(): number {
    return this.shantenCalculator.calculateShanten(this.buildCurrentHand(), this.drawnTile !== null).shanten;
  }

  /** テンパイ時の待ち牌（表示用） */
  public getWaitingTiles(): Tile[] {
    if (this.getPlayerShanten() !== 0) return [];
    return this.analyzer.analyzeHandProgress(this.buildCurrentHand()).effectiveTiles;
  }
}

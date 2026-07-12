// ドライバ: 純粋エンジンを実時間で駆動する
//
// - draw（機械的なツモ）は全席自動で発行（山/嶺上の先頭から）
// - ポリシーを持つ席は自動で手を選ぶ（表示用ディレイつき）
// - ポリシーがnullの席（人間）の入力が必要になったら停止し、dispatch()を待つ
// - stop()で破棄（局の作り直し時に古いループを殺す）

import { availableActions } from './legal';
import { applyAction } from './reducer';
import type { SeatPolicy } from './policy';
import type { EngineState, GameAction } from './types';

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export interface DriverOptions {
  /** ポリシー相手の1手ごとの表示用ディレイ(ms)。テストは0 */
  delayMs?: number;
}

export class GameDriver {
  private _state: EngineState;
  private policies: (SeatPolicy | null)[];
  private onChange: (state: EngineState) => void;
  private delayMs: number;
  private alive = true;
  private running = false;

  constructor(
    initial: EngineState,
    policies: (SeatPolicy | null)[],
    onChange: (state: EngineState) => void,
    options: DriverOptions = {}
  ) {
    this._state = initial;
    this.policies = policies;
    this.onChange = onChange;
    this.delayMs = options.delayMs ?? 350;
  }

  get state(): EngineState {
    return this._state;
  }

  /** このドライバを破棄する（以後の自動進行を止める） */
  stop(): void {
    this.alive = false;
  }

  /** 人間（ポリシーなし席）のアクションを適用して自動進行を再開 */
  async dispatch(action: GameAction): Promise<void> {
    if (!this.alive) return;
    this.apply(action);
    await this.run();
  }

  /** 自動進行: 人間の入力が必要になるか終局まで進める */
  async run(): Promise<void> {
    if (this.running) return;  // 再入防止
    this.running = true;
    try {
      while (this.alive) {
        const phase = this._state.phase;

        if (phase.type === 'finished') return;

        // ツモは機械的動作: 全席自動（山/嶺上の先頭）
        if (phase.type === 'draw') {
          const source = phase.rinshan ? this._state.rinshanTiles : this._state.wall;
          if (source.length === 0) return;  // 発生しない想定（reducerが流局させる）
          this.apply({ type: 'draw', seat: phase.seat, tile: source[0] });
          continue;
        }

        // 入力が必要な席を決める
        const seats = phase.type === 'action' ? [phase.seat] : phase.pending;

        // 人間の席が含まれていれば停止して入力待ち
        const humanSeat = seats.find(seat => this.policies[seat] === null);
        if (humanSeat !== undefined) return;

        // ポリシー席に1手選ばせる（表示用ディレイつき）
        const seat = seats[0];
        const policy = this.policies[seat]!;
        const options = availableActions(this._state, seat);
        if (options.length === 0) {
          throw new Error(`席${seat}に合法手がありません`);
        }
        if (this.delayMs > 0 && phase.type === 'action') {
          await sleep(this.delayMs);
          if (!this.alive) return;
        }
        this.apply(policy.decide(this._state, seat, options));
      }
    } finally {
      this.running = false;
    }
  }

  private apply(action: GameAction): void {
    this._state = applyAction(this._state, action);
    this.onChange(this._state);
  }
}

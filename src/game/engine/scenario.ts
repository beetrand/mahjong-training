// シナリオビルダー
//
// 「初期状態＋アクション列」を流暢に書くためのテスト用DSL。
// 実戦の牌譜（アクションログ）の再生にもそのまま使える。
//
//   scenario({ hands: [...], wall: [...] })
//     .draw(0, '9s')        // チートツモも可
//     .discard(0, '1z')
//     .passAll()            // reactionの残り全員がパス
//     .ron(0)
//     .state                // 最終状態を検証

import { Tile } from '../../common/tile';
import { createInitialState } from './setup';
import type { SetupOptions } from './setup';
import { applyAction } from './reducer';
import type { EngineState, GameAction } from './types';

export class Scenario {
  private _state: EngineState;
  private _log: GameAction[] = [];

  constructor(options: SetupOptions = {}) {
    this._state = createInitialState(options);
  }

  /** 現在の状態 */
  get state(): EngineState {
    return this._state;
  }

  /** 適用済みアクションの列（＝牌譜） */
  get log(): readonly GameAction[] {
    return this._log;
  }

  /** 任意のアクションを適用 */
  act(action: GameAction): this {
    this._state = applyAction(this._state, action);
    this._log.push(action);
    return this;
  }

  draw(seat: number, tile: string): this {
    return this.act({ type: 'draw', seat, tile: new Tile(tile) });
  }

  /** 山の先頭を正直にツモる（チートしない） */
  drawFromWall(seat: number): this {
    const phase = this._state.phase;
    if (phase.type !== 'draw') throw new Error('drawフェーズではありません');
    const source = phase.rinshan ? this._state.rinshanTiles : this._state.wall;
    if (source.length === 0) throw new Error('ツモる牌がありません');
    return this.act({ type: 'draw', seat, tile: source[0] });
  }

  discard(seat: number, tile: string): this {
    return this.act({ type: 'discard', seat, tile: new Tile(tile) });
  }

  riichi(seat: number, tile: string): this {
    return this.act({ type: 'riichi', seat, tile: new Tile(tile) });
  }

  tsumo(seat: number): this {
    return this.act({ type: 'tsumo', seat });
  }

  ron(seat: number): this {
    return this.act({ type: 'ron', seat });
  }

  pon(seat: number): this {
    return this.act({ type: 'pon', seat });
  }

  chi(seat: number, tiles: [string, string]): this {
    return this.act({
      type: 'chi',
      seat,
      tiles: [new Tile(tiles[0]), new Tile(tiles[1])]
    });
  }

  daiminkan(seat: number): this {
    return this.act({ type: 'daiminkan', seat });
  }

  ankan(seat: number, tile: string): this {
    return this.act({ type: 'ankan', seat, tile: new Tile(tile) });
  }

  kakan(seat: number, meldIndex: number): this {
    return this.act({ type: 'kakan', seat, meldIndex });
  }

  pass(seat: number): this {
    return this.act({ type: 'pass', seat });
  }

  /** reactionで応答待ちの席全員をパスさせる */
  passAll(): this {
    while (this._state.phase.type === 'reaction') {
      const pending = this._state.phase.pending;
      if (pending.length === 0) break;
      this.pass(pending[0]);
    }
    return this;
  }

  /**
   * 「ツモって切るだけ」を1手分進める（山の先頭を正直にツモってツモ切り）。
   * 主張が発生したら例外（台本で明示的に扱うこと）
   */
  drawAndDiscard(seat: number): this {
    const phase = this._state.phase;
    if (phase.type !== 'draw' || phase.seat !== seat) {
      throw new Error(`drawAndDiscard不可: phase=${phase.type}`);
    }
    const tile = this._state.wall[0];
    if (!tile) throw new Error('山が空です');
    this.draw(seat, tile.toString());
    this.discard(seat, tile.toString());
    if (this._state.phase.type === 'reaction') {
      throw new Error(
        `drawAndDiscard: ${tile.toString()}に主張が発生しました。台本で明示してください`
      );
    }
    return this;
  }
}

export function scenario(options: SetupOptions = {}): Scenario {
  return new Scenario(options);
}

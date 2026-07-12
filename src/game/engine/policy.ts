// 席のポリシー: 「その席の次の一手」を供給する差し替え可能な入力源
//
// 実戦のランダム相手・将来のAI・テストの台本は、すべてこのインターフェースの実装。
// 人間の席はポリシーを持たず、ドライバのdispatch（UI入力）で動く。

import type { EngineState, GameAction } from './types';

export interface SeatPolicy {
  /** 合法手optionsから1つ選ぶ（同期でよい） */
  decide(state: EngineState, seat: number, options: GameAction[]): GameAction;
}

/**
 * 現行の相手挙動: ランダム打牌のみ。
 * 鳴き・ロン・和了はしない（reactionでは常にパス）。
 */
export class RandomPolicy implements SeatPolicy {
  decide(_state: EngineState, _seat: number, options: GameAction[]): GameAction {
    const discards = options.filter(o => o.type === 'discard');
    if (discards.length > 0) {
      return discards[Math.floor(Math.random() * discards.length)];
    }
    const pass = options.find(o => o.type === 'pass');
    if (pass) return pass;
    return options[0];
  }
}

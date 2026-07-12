// シナリオDSLによるルール回帰テスト
// エンジン単体テスト(engine.test.ts)で未カバーのルールを台本で固定する:
// チー、鳴きによる一発消し、海底摸月、河底撈魚

import { scenario } from '../game/engine/scenario';
import { ComponentType } from '../../src/common/component';
import type { EngineState } from '../game/engine/types';

const JUNK = '1m 4m 7m 2p 5p 8p 3s 6s 9s 1z 2z 3z 4z'.split(' ');
const TENPAI_69S = '2m 3m 4m 5p 6p 7p 2s 3s 4s 6s 6s 7s 8s'.split(' ');

function yakuNames(state: EngineState): string[] {
  const result = state.result;
  if (!result || result.type === 'ryuukyoku') return [];
  return result.scoring.yakuResults.filter(y => !y.isSuppressed).map(y => y.name);
}

describe('チー', () => {
  test('上家の捨て牌をチーできる（下家以外は不可）', () => {
    // 席1は席0の下家 → 席0の捨て牌をチーできる
    const seat1 = '4p 6p 7p 8p 1m 4m 7m 3s 6s 9s 1z 2z 3z'.split(' ');
    const s = scenario({
      hands: [JUNK, seat1, JUNK, JUNK],
      wall: ['5p', '1z', '1z']
    })
      .draw(0, '5p')
      .discard(0, '5p')   // 席1が4p6p/6p7pでチー可能
      .chi(1, ['4p', '6p'])
      .state;

    expect(s.seats[1].melds).toHaveLength(1);
    expect(s.seats[1].melds[0].type).toBe(ComponentType.SEQUENCE);
    expect(s.seats[1].melds[0].isConcealed).toBe(false);
    expect(s.seats[0].discards).toHaveLength(0);  // 鳴かれた牌は河から消える
    expect(s.phase).toEqual({ type: 'action', seat: 1, rinshan: false });
  });
});

describe('一発の消滅', () => {
  test('リーチ後に鳴きが入ると一発が消える', () => {
    const seat2 = '5p 5p 1m 4m 7m 2p 8p 3s 6s 9s 1z 2z 3z'.split(' ');
    const s = scenario({
      hands: [TENPAI_69S, JUNK, seat2, JUNK],
      wall: ['1z', '5p', '1z', '1z', '9s']
    })
      .draw(0, '1z').riichi(0, '1z')       // 席0リーチ（一発権あり）
      .draw(1, '5p').discard(1, '5p')      // 席1の捨て牌を…
      .pon(2)                              // 席2がポン → 一発消滅
      .discard(2, '1z')
      .draw(3, '1z').discard(3, '1z')
      .draw(0, '9s')                       // リーチ後最初のツモで和了だが…
      .tsumo(0)
      .state;

    const names = yakuNames(s);
    expect(names).toContain('ダブルリーチ');  // 第1打リーチなのでダブル
    expect(names).toContain('ツモ');
    expect(names).not.toContain('一発');   // 鳴きが入ったので一発なし
  });
});

describe('海底摸月・河底撈魚', () => {
  test('山の最後の牌でツモると海底摸月', () => {
    const s = scenario({
      hands: [TENPAI_69S, JUNK, JUNK, JUNK],
      wall: ['1z', '1z', '1z', '1z', '9s']  // 5枚
    })
      .drawAndDiscard(0)
      .drawAndDiscard(1)
      .drawAndDiscard(2)
      .drawAndDiscard(3)
      .draw(0, '9s')                        // 山の最後の1枚（正直ツモ）
      .tsumo(0)
      .state;

    expect(yakuNames(s)).toContain('海底摸月');
  });

  test('最後の捨て牌でロンすると河底撈魚', () => {
    const s = scenario({
      hands: [TENPAI_69S, JUNK, JUNK, JUNK],
      wall: ['1z', '9s']  // 席1のツモで山が尽きる
    })
      .drawAndDiscard(0)
      .draw(1, '9s')       // 最後の牌をツモ（正直）
      .discard(1, '9s')    // 河底の捨て牌
      .ron(0)
      .state;

    expect(s.result?.type).toBe('ron');
    expect(yakuNames(s)).toContain('河底撈魚');
  });
});

describe('牌譜（アクションログ）', () => {
  test('logに全アクションが記録され、同じ列を再生すると同じ結果になる', () => {
    const setup = {
      hands: [TENPAI_69S, JUNK, JUNK, JUNK],
      wall: ['1z', '9s']
    };
    const first = scenario(setup)
      .draw(0, '1z').discard(0, '1z')
      .draw(1, '9s').discard(1, '9s')
      .ron(0);

    expect(first.log).toHaveLength(5);

    // 同じ初期状態に同じログを流すと同じ結末（決定性）
    const replay = first.log.reduce(
      (sc, action) => sc.act(action),
      scenario(setup)
    );
    expect(replay.state.result?.type).toBe('ron');
    expect(replay.state.result).toEqual(first.state.result);
  });
});

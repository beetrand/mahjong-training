// ドライバのテスト: ポリシー差し替えでエンジンが自動進行すること

import { createInitialState } from '../game/engine/setup';
import { GameDriver } from '../game/engine/driver';
import { RandomPolicy } from '../game/engine/policy';
import type { EngineState, GameAction } from '../game/engine/types';
import { Tile } from '../common/tile';

// JUNKは全13種バラバラ・同スート内の間隔3。これにより
// ロン（テンパイ不可）・ポン（同種2枚なし）・チー（隣接2枚を持ち得ない）が
// 構造的に発生せず、相手がランダム打牌でもクレームチャンスが起きない
const JUNK = '1m 4m 7m 2p 5p 8p 3s 6s 9s 1z 2z 3z 4z'.split(' ');
// 同種4枚制限に触れないよう、山は多様な牌で作る
const VARIED_WALL_20 = '1m 2m 3m 4m 5m 6m 7m 8m 9m 1p 2p 3p 4p 5p 6p 7p 8p 9p 1s 2s'.split(' ');
const VARIED_WALL_10 = '5z 6z 7z 5m 6m 2p 3p 7s 8s 5s'.split(' ');

describe('GameDriver', () => {
  test('全席ランダムなら流局まで自動で完走する', async () => {
    // 全員ランダム（誰も和了しない）→ 山が尽きて流局
    const initial = createInitialState({
      hands: [JUNK, JUNK, JUNK, JUNK],
      wall: VARIED_WALL_20
    });
    let last: EngineState = initial;
    const driver = new GameDriver(
      initial,
      [new RandomPolicy(), new RandomPolicy(), new RandomPolicy(), new RandomPolicy()],
      s => { last = s; },
      { delayMs: 0 }
    );
    await driver.run();

    expect(last.phase.type).toBe('finished');
    expect(last.result?.type).toBe('ryuukyoku');
    expect(last.wall).toHaveLength(0);
  });

  test('人間席の手番で停止し、dispatchで再開する', async () => {
    // 全席JUNK: クレームチャンスによる停止が発生しないため、
    // 「停止＝人間の手番」だけを決定的に検証できる
    const initial = createInitialState({
      hands: [JUNK, JUNK, JUNK, JUNK],
      wall: VARIED_WALL_10
    });
    let last: EngineState = initial;
    const driver = new GameDriver(
      initial,
      [null, new RandomPolicy(), new RandomPolicy(), new RandomPolicy()],  // 席0=人間
      s => { last = s; },
      { delayMs: 0 }
    );

    await driver.run();
    // 席0が自動ツモした後、人間の入力待ちで停止しているはず
    expect(last.phase).toEqual({ type: 'action', seat: 0, rinshan: false });
    expect(last.seats[0].drawnTile).not.toBeNull();

    // 人間がツモ切り → 相手3人が自動で回って再び席0で停止
    const discard: GameAction = { type: 'discard', seat: 0, tile: new Tile('5z') };
    await driver.dispatch(discard);
    expect(last.phase).toEqual({ type: 'action', seat: 0, rinshan: false });
    expect(last.seats[1].discards.length).toBe(1);
    expect(last.seats[2].discards.length).toBe(1);
    expect(last.seats[3].discards.length).toBe(1);
  });

  test('stop()で自動進行が止まる', async () => {
    const initial = createInitialState({
      hands: [JUNK, JUNK, JUNK, JUNK],
      wall: VARIED_WALL_20
    });
    let count = 0;
    const driver = new GameDriver(
      initial,
      [new RandomPolicy(), new RandomPolicy(), new RandomPolicy(), new RandomPolicy()],
      () => { count++; },
      { delayMs: 0 }
    );
    driver.stop();
    await driver.run();
    expect(count).toBe(0);  // 1手も進んでいない
  });
});

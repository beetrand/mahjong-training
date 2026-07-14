// ゲーム層の純ロジック（鳴き判定・リーチ判定・手牌分析）のテスト

import { Tile } from '../common/tile';
import { Component, ComponentType } from '../common/component';
import { canPon, findChiOptions } from '../game/logic/calls';
import { findRiichiDiscardOptions } from '../game/logic/riichi';
import { analyzeHand } from '../game/logic/score';
import { createTilesFromString } from '../common/test-helpers';

describe('canPon（ポン成立判定）', () => {
  test('同種2枚あればポン可能', () => {
    const tiles = createTilesFromString('5p 5p 1m 2m 3m');
    expect(canPon(tiles, new Tile('5p'))).toBe(true);
  });

  test('同種1枚ではポン不可', () => {
    const tiles = createTilesFromString('5p 1m 2m 3m');
    expect(canPon(tiles, new Tile('5p'))).toBe(false);
  });

  test('赤5と通常5は同一視される', () => {
    const tiles = createTilesFromString('5pr 5p 1m');
    expect(canPon(tiles, new Tile('5p'))).toBe(true);
  });

  test('字牌もポン可能', () => {
    const tiles = createTilesFromString('7z 7z 1m');
    expect(canPon(tiles, new Tile('7z'))).toBe(true);
  });
});

describe('findChiOptions（チー候補）', () => {
  test('両側のパターンを列挙する', () => {
    // 5pに対して手牌4p6p7p8p → [4p,6p] と [6p,7p] の2通り
    const tiles = createTilesFromString('4p 6p 7p 8p');
    const options = findChiOptions(tiles, new Tile('5p'));
    expect(options).toHaveLength(2);
    const keys = options.map(([a, b]) => `${a.toString()}${b.toString()}`);
    expect(keys).toContain('4p6p');
    expect(keys).toContain('6p7p');
  });

  test('端の牌は片側のみ', () => {
    // 1pに対しては [2p,3p] しかない
    const tiles = createTilesFromString('2p 3p 9p');
    const options = findChiOptions(tiles, new Tile('1p'));
    expect(options).toHaveLength(1);
    expect(options[0][0].toString()).toBe('2p');
    expect(options[0][1].toString()).toBe('3p');
  });

  test('字牌はチー不可', () => {
    const tiles = createTilesFromString('1z 2z 3z');
    expect(findChiOptions(tiles, new Tile('1z'))).toHaveLength(0);
  });

  test('スートが違えば不成立', () => {
    const tiles = createTilesFromString('4m 6m');
    expect(findChiOptions(tiles, new Tile('5p'))).toHaveLength(0);
  });
});

describe('findRiichiDiscardOptions（リーチ宣言可能打牌）', () => {
  const tenpai13 = createTilesFromString('1m 2m 3m 4p 5p 6p 7s 8s 9s 1z 1z 2z 2z');

  test('捨てるとテンパイになる牌だけが候補になる', () => {
    // ツモ9m: 9m（index13=ツモ切り）を捨てたときだけテンパイ維持
    const options = findRiichiDiscardOptions(tenpai13, new Tile('9m'), [], 50);
    expect(options).toEqual([13]);
  });

  test('明副露があればリーチ不可（暗槓は可なので明で判定）', () => {
    const melds = [Component.create(ComponentType.TRIPLET, [0, 0, 0], false)];
    expect(findRiichiDiscardOptions(tenpai13, new Tile('9m'), melds, 50)).toEqual([]);
  });

  test('山がなければリーチ不可', () => {
    expect(findRiichiDiscardOptions(tenpai13, new Tile('9m'), [], 0)).toEqual([]);
  });

  test('ツモ牌がなければリーチ不可', () => {
    expect(findRiichiDiscardOptions(tenpai13, null, [], 50)).toEqual([]);
  });
});

describe('analyzeHand（手牌分析）', () => {
  test('テンパイなら待ち牌が入る', () => {
    const tiles = createTilesFromString('1m 2m 3m 4p 5p 6p 7s 8s 9s 1z 1z 2z 2z');
    const analysis = analyzeHand(tiles, []);
    expect(analysis.shanten).toBe(0);
    const waits = analysis.waitingTiles.map(t => t.toString()).sort();
    expect(waits).toEqual(['1z', '2z']);  // シャンポン待ち
  });

  test('ノーテンなら待ち牌は空', () => {
    // 注意: 19牌+字牌13種は国士13面待ちのテンパイになるので、バラバラの中張牌を使う
    const tiles = createTilesFromString('1m 4m 7m 2p 5p 8p 3s 6s 9s 1z 2z 3z 4z');
    const analysis = analyzeHand(tiles, []);
    expect(analysis.shanten).toBeGreaterThan(0);
    expect(analysis.waitingTiles).toHaveLength(0);
  });
});

// 和了判定＋点数計算のテストはエンジン側（engine.test.ts / engine-scenarios.test.ts）に移行した

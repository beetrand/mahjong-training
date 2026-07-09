// カン（暗槓・加槓・大明槓）関連のテスト

import { Tile } from '../common/tile';
import { Component, ComponentType } from '../common/component';
import { Hand } from '../common/hand';
import { findAnkanOptions, findKakanOptions, canDaiminkan } from '../game/logic/kan';
import { findRiichiDiscardOptions } from '../game/logic/riichi';
import { tryScore } from '../game/logic/score';
import { createTilesFromString } from '../common/test-helpers';
import type { RiichiState } from '../game/types';

const noRiichi: RiichiState = {
  declared: false,
  isDouble: false,
  ippatsuActive: false,
  declaring: false,
  discardOptions: []
};

const ponMeld = (tileStr: string) =>
  new Component(
    [new Tile(tileStr), new Tile(tileStr), new Tile(tileStr)],
    ComponentType.TRIPLET,
    false,
    { from: 'toimen', calledTile: new Tile(tileStr) }
  );

const ankanMeld = (tileStr: string) =>
  new Component(
    [new Tile(tileStr), new Tile(tileStr), new Tile(tileStr), new Tile(tileStr)],
    ComponentType.QUAD,
    true
  );

describe('findAnkanOptions（暗槓候補）', () => {
  test('手牌3枚＋ツモ牌で4枚なら暗槓可能', () => {
    const tiles = createTilesFromString('1z 1z 1z 2m 3m');
    const options = findAnkanOptions(tiles, new Tile('1z'));
    expect(options).toHaveLength(1);
    expect(options[0].toString()).toBe('1z');
  });

  test('手牌に4枚あればツモ牌と無関係に暗槓可能', () => {
    const tiles = createTilesFromString('5p 5p 5p 5p 2m');
    const options = findAnkanOptions(tiles, new Tile('9s'));
    expect(options).toHaveLength(1);
    expect(options[0].toString()).toBe('5p');
  });

  test('赤5込みの4枚も暗槓可能', () => {
    const tiles = createTilesFromString('5pr 5p 5p 5p');
    const options = findAnkanOptions(tiles, new Tile('1m'));
    expect(options).toHaveLength(1);
  });

  test('3枚では暗槓不可', () => {
    const tiles = createTilesFromString('1z 1z 1z 2m');
    expect(findAnkanOptions(tiles, new Tile('3m'))).toHaveLength(0);
  });

  test('ツモ牌がなければ暗槓不可', () => {
    const tiles = createTilesFromString('1z 1z 1z 1z');
    expect(findAnkanOptions(tiles, null)).toHaveLength(0);
  });
});

describe('findKakanOptions（加槓候補）', () => {
  test('ポンの刻子と同種の牌が手牌にあれば加槓可能', () => {
    const melds = [ponMeld('7z')];
    const tiles = createTilesFromString('7z 2m 3m');
    const options = findKakanOptions(tiles, new Tile('9s'), melds);
    expect(options).toEqual([0]);
  });

  test('4枚目がツモ牌でも加槓可能', () => {
    const melds = [ponMeld('7z')];
    const tiles = createTilesFromString('2m 3m 4m');
    const options = findKakanOptions(tiles, new Tile('7z'), melds);
    expect(options).toEqual([0]);
  });

  test('4枚目を持っていなければ加槓不可', () => {
    const melds = [ponMeld('7z')];
    const tiles = createTilesFromString('2m 3m 4m');
    expect(findKakanOptions(tiles, new Tile('9s'), melds)).toHaveLength(0);
  });

  test('チーの順子は加槓対象外', () => {
    const chi = new Component(
      [new Tile('1m'), new Tile('2m'), new Tile('3m')],
      ComponentType.SEQUENCE,
      false,
      { from: 'kamicha', calledTile: new Tile('1m') }
    );
    const tiles = createTilesFromString('1m 2m 3m');
    expect(findKakanOptions(tiles, new Tile('1m'), [chi])).toHaveLength(0);
  });
});

describe('canDaiminkan（大明槓判定）', () => {
  test('手牌に同種3枚あれば大明槓可能', () => {
    const tiles = createTilesFromString('5s 5s 5s 1m');
    expect(canDaiminkan(tiles, new Tile('5s'))).toBe(true);
  });

  test('2枚では大明槓不可', () => {
    const tiles = createTilesFromString('5s 5s 1m');
    expect(canDaiminkan(tiles, new Tile('5s'))).toBe(false);
  });
});

describe('暗槓と門前の関係', () => {
  test('暗槓しても門前（isMenzen）が保たれる', () => {
    const hand = new Hand(createTilesFromString('2m 3m 4m 5p 6p 7p 5s 5s 6s 7s'), [ankanMeld('1z')]);
    expect(hand.isMenzen()).toBe(true);
    expect(hand.isOpenHand()).toBe(false);
  });

  test('ポンがあれば門前ではない', () => {
    const hand = new Hand(createTilesFromString('2m 3m 4m 5p 6p 7p 5s 5s 6s 7s'), [ponMeld('1z')]);
    expect(hand.isMenzen()).toBe(false);
    expect(hand.isOpenHand()).toBe(true);
  });

  test('暗槓があってもリーチ宣言できる', () => {
    // 暗槓1つ＋10枚: 234m 456p 55s 67s、ツモ8s → 5s切りで 234m/456p/678s/5s単騎テンパイ
    const tiles = createTilesFromString('2m 3m 4m 4p 5p 6p 5s 5s 6s 7s');
    const options = findRiichiDiscardOptions(tiles, new Tile('8s'), [ankanMeld('1z')], 50);
    expect(options.length).toBeGreaterThan(0);
  });

  test('明副露（ポン）があればリーチ不可', () => {
    const tiles = createTilesFromString('2m 3m 4m 4p 5p 6p 5s 5s 6s 7s');
    const options = findRiichiDiscardOptions(tiles, new Tile('8s'), [ponMeld('1z')], 50);
    expect(options).toHaveLength(0);
  });
});

describe('嶺上開花の点数計算', () => {
  const baseArgs = {
    riichi: noRiichi,
    wallCount: 50,
    turn: 5,
    playerDiscardCount: 4,
    doraIndicators: [new Tile('3z')],
    uraDoraIndicators: [new Tile('4z')]
  };

  test('暗槓後の嶺上ツモで嶺上開花＋門前ツモが付く', () => {
    // 暗槓2z + 手牌: 234m 456p 55s 66s、嶺上ツモ6s
    const tiles = createTilesFromString('2m 3m 4m 4p 5p 6p 5s 5s 6s 6s');
    const result = tryScore({
      ...baseArgs,
      tiles,
      melds: [ankanMeld('2z')],
      winningTile: new Tile('6s'),
      isTsumo: true,
      isRinshan: true
    });
    expect(result).not.toBeNull();
    const names = result!.yakuResults.filter(y => !y.isSuppressed).map(y => y.name);
    expect(names).toContain('嶺上開花');
    expect(names).toContain('ツモ');  // 暗槓は門前を崩さない
  });

  test('明槓（ポン由来の加槓相当）後の嶺上ツモは門前ツモが付かない', () => {
    const openQuad = new Component(
      [new Tile('2z'), new Tile('2z'), new Tile('2z'), new Tile('2z')],
      ComponentType.QUAD,
      false,
      { from: 'toimen', calledTile: new Tile('2z') }
    );
    const tiles = createTilesFromString('2m 3m 4m 4p 5p 6p 5s 5s 6s 6s');
    const result = tryScore({
      ...baseArgs,
      tiles,
      melds: [openQuad],
      winningTile: new Tile('6s'),
      isTsumo: true,
      isRinshan: true
    });
    expect(result).not.toBeNull();
    const names = result!.yakuResults.filter(y => !y.isSuppressed).map(y => y.name);
    expect(names).toContain('嶺上開花');
    expect(names).not.toContain('ツモ');
  });
});

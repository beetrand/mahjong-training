// 配牌: シャッフル済みの山から各プレイヤーの手牌・王牌・残り山を切り出す
//
// 王牌は本式どおり14枚:
//   ドラ表示牌5枚（初期1枚公開、カンごとに1枚公開） + 裏ドラ表示牌5枚 + 嶺上牌4枚
// 残り山は 136 - 52 - 14 = 70枚

import { Tile } from '../../common/tile';
import { TileGenerator } from '../../common/tile-generator';
import type { OpponentState } from '../types';

export interface Deal {
  playerTiles: Tile[];
  opponents: OpponentState[];
  doraIndicators: Tile[];
  uraDoraIndicators: Tile[];
  doraStock: Tile[];
  uraDoraStock: Tile[];
  rinshanTiles: Tile[];
  wall: Tile[];
}

export function createDeal(): Deal {
  const deck = TileGenerator.createShuffledDeck();
  const deadWall = deck.slice(52, 66);  // 王牌14枚
  return {
    playerTiles: deck.slice(0, 13).sort(Tile.compare),
    opponents: [0, 1, 2].map(i => ({
      hand: deck.slice(13 * (i + 1), 13 * (i + 2)),
      discards: []
    })),
    doraIndicators: [deadWall[0]],
    doraStock: deadWall.slice(1, 5),
    uraDoraIndicators: [deadWall[5]],
    uraDoraStock: deadWall.slice(6, 10),
    rinshanTiles: deadWall.slice(10, 14),
    wall: deck.slice(66)
  };
}

// 配牌: シャッフル済みの山から各プレイヤーの手牌・ドラ表示・残り山を切り出す

import { Tile } from '../../common/tile';
import { TileGenerator } from '../../common/tile-generator';
import type { OpponentState } from '../types';

export interface Deal {
  playerTiles: Tile[];
  opponents: OpponentState[];
  doraIndicators: Tile[];
  uraDoraIndicators: Tile[];
  wall: Tile[];
}

export function createDeal(): Deal {
  const deck = TileGenerator.createShuffledDeck();
  return {
    playerTiles: deck.slice(0, 13).sort(Tile.compare),
    opponents: [0, 1, 2].map(i => ({
      hand: deck.slice(13 * (i + 1), 13 * (i + 2)),
      discards: []
    })),
    doraIndicators: [deck[52]],
    uraDoraIndicators: [deck[53]],
    wall: deck.slice(54)
  };
}

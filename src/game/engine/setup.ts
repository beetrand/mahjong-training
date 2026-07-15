// エンジンの初期状態を作る
//
// デフォルトはシャッフルされた実戦配牌（王牌14枚 = ドラ表示5+裏5+嶺上4、山70枚）。
// テストでは wall / hands などを固定して決定的な初期状態を作れる。
// カンを含むテストは rinshanTiles / doraStock / uraDoraStock も与えること。

import { Tile } from '../../common/tile';
import { TileGenerator } from '../../common/tile-generator';
import { Wind } from '../../common/types';
import type { EngineState, SeatState } from './types';

export type TileLike = Tile | string;

export interface SetupOptions {
  /** ツモキュー（[0]が次にツモる牌）。省略時はシャッフルした山 */
  wall?: TileLike[];
  /** 4席の配牌（各13枚）。省略時は山から配る（wall省略時のみ有効） */
  hands?: TileLike[][];
  doraIndicators?: TileLike[];
  uraDoraIndicators?: TileLike[];
  doraStock?: TileLike[];
  uraDoraStock?: TileLike[];
  rinshanTiles?: TileLike[];
}

export function toTile(t: TileLike): Tile {
  return typeof t === 'string' ? new Tile(t) : t;
}

export function toTiles(ts: TileLike[] | undefined): Tile[] {
  return (ts ?? []).map(toTile);
}

const SEAT_WINDS: Wind[] = [Wind.EAST, Wind.SOUTH, Wind.WEST, Wind.NORTH];

function createSeat(wind: Wind, tiles: Tile[]): SeatState {
  return {
    wind,
    tiles: [...tiles].sort(Tile.compare),
    melds: [],
    drawnTile: null,
    discards: [],
    riichi: { declared: false, isDouble: false, ippatsuActive: false }
  };
}

/**
 * 初期状態を作る。phaseは席0（親）のdraw待ちから始まる。
 */
export function createInitialState(options: SetupOptions = {}): EngineState {
  let hands: Tile[][];
  let wall: Tile[];
  let doraIndicators: Tile[];
  let uraDoraIndicators: Tile[];
  let doraStock: Tile[];
  let uraDoraStock: Tile[];
  let rinshanTiles: Tile[];

  if (options.wall !== undefined || options.hands !== undefined) {
    // テスト用の固定セットアップ（整合性は作者責任。チート可）
    hands = (options.hands ?? [[], [], [], []]).map(toTiles);
    while (hands.length < 4) hands.push([]);
    wall = toTiles(options.wall);
    doraIndicators = toTiles(options.doraIndicators);
    uraDoraIndicators = toTiles(options.uraDoraIndicators);
    doraStock = toTiles(options.doraStock);
    uraDoraStock = toTiles(options.uraDoraStock);
    rinshanTiles = toTiles(options.rinshanTiles);
  } else {
    // 実戦デフォルト: シャッフルして配牌＋王牌14枚
    const deck = TileGenerator.createShuffledDeck();
    hands = [0, 1, 2, 3].map(i => deck.slice(13 * i, 13 * (i + 1)));
    const deadWall = deck.slice(52, 66);
    doraIndicators = [deadWall[0]];
    doraStock = deadWall.slice(1, 5);
    uraDoraIndicators = [deadWall[5]];
    uraDoraStock = deadWall.slice(6, 10);
    rinshanTiles = deadWall.slice(10, 14);
    wall = deck.slice(66);
  }

  return {
    seats: hands.map((h, i) => createSeat(SEAT_WINDS[i], h)),
    wall,
    doraIndicators,
    uraDoraIndicators,
    doraStock,
    uraDoraStock,
    rinshanTiles,
    drawCount: 0,
    anyCallMade: false,
    phase: { type: 'draw', seat: 0, rinshan: false },
    result: null
  };
}

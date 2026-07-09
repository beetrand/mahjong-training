// 手牌クラス（13枚モデル）
//
// 門前牌と副露のみを持つイミュータブルな値オブジェクト。
// ツモ牌・和了牌・対局状況（リーチ、場況、和了条件）は持たない。
// それらは分析・点数計算の際に引数として手牌に添えて渡す。
// ツモとロンは「13枚の手牌 + 外から来た1枚」として同じ形で扱える。

import { Tile } from './tile';
import { HandParser } from './hand-parser';
import { TileCount } from './tile-count';
import { Component } from './component';

export class Hand {
  public readonly tiles: readonly Tile[];          // 門前牌（ソート済み）
  public readonly openMelds: readonly Component[];

  private readonly _tileCount: TileCount;

  constructor(tiles: Tile[], openMelds: Component[] = []) {
    this.tiles = [...tiles].sort(Tile.compare);
    this.openMelds = [...openMelds];

    const tileCount = new TileCount();
    for (const tile of this.tiles) {
      tileCount.addTile(tile);
    }
    this._tileCount = tileCount;
  }

  /**
   * 門前牌の牌種別カウントを取得（コピーを返す）
   */
  public getTileCount(): TileCount {
    return this._tileCount.clone();
  }

  /**
   * 門前牌の期待枚数 = 13 - 3×副露数
   * カンは4枚使うが嶺上牌で補充されるため3枚分として数える
   */
  public calculateExpectedTileCount(): number {
    return 13 - this.openMelds.length * 3;
  }

  public getAllTiles(): Tile[] {
    const allTiles = [...this.tiles];
    for (const meld of this.openMelds) {
      allTiles.push(...meld.tiles);
    }
    return allTiles;
  }

  public getConcealedTiles(): Tile[] {
    return [...this.tiles];
  }

  public getConcealedTileCount(): number {
    return this.tiles.length;
  }

  public getTotalTileCount(): number {
    const meldTiles = this.openMelds.reduce((total, meld) => {
      return total + (meld.type === 'quad' ? 4 : 3);
    }, 0);
    return this.tiles.length + meldTiles;
  }

  public isOpenHand(): boolean {
    return !this.isMenzen();
  }

  /**
   * 門前かどうか（暗槓は門前を崩さない）
   */
  public isMenzen(): boolean {
    return this.openMelds.every(meld => meld.isConcealed);
  }

  /**
   * 必要な面子数を取得（副露考慮）
   * 4面子1雀頭から副露面子数を差し引いた残り面子数
   */
  public getRequiredMentsuCount(): number {
    return 4 - this.openMelds.length;
  }

  public getMeldCount(): number {
    return this.openMelds.length;
  }

  public hasMelds(): boolean {
    return this.openMelds.length > 0;
  }

  /**
   * 指定牌を1枚除いた新しいHandを返す（打牌検討用）
   */
  public without(tile: Tile): Hand {
    const tiles = [...this.tiles];
    const index = tiles.findIndex(t => t.equals(tile));
    if (index === -1) {
      throw new Error(`Tile ${tile.toString()} not found in hand`);
    }
    tiles.splice(index, 1);
    return new Hand(tiles, [...this.openMelds]);
  }

  /**
   * 指定牌を1枚加えた新しいHandを返す
   */
  public with(tile: Tile): Hand {
    return new Hand([...this.tiles, tile], [...this.openMelds]);
  }

  public static create(tiles: Tile[], openMelds: Component[] = []): Hand {
    return new Hand(tiles, openMelds);
  }

  /**
   * 文字列から手牌を作成（副露表記対応）
   * 例: "123m456p789s11z" または "123m456p11z [777p+] <234s=>"
   */
  public static fromString(handStr: string): Hand {
    const { concealed, melds } = HandParser.parseHandWithMelds(handStr);
    const tiles = HandParser.parseHandString(concealed);
    return new Hand(tiles, melds);
  }
}

import * as readline from 'readline';
import { Hand } from '../common/hand';
import { Tile } from '../common/tile';
import { TileGenerator } from '../common/tile-generator';
import { HandAnalyzer } from '../tensuu/hand-analyzer';
import { MahjongScorer } from '../tensuu/mahjong-scorer';
import type { GameContext, Wind } from '../common/types';

export class SimpleMahjongGame {
  private rl: readline.Interface;
  private tiles: Tile[] = [];             // 門前13枚（ソート済み、ツモ牌含まず）
  private drawnTile: Tile | null = null;  // ツモ牌
  private mountain: Tile[];
  private handAnalyzer: HandAnalyzer;
  private scorer: MahjongScorer;
  private gameContext: GameContext;
  private turnCount: number;
  private discardedTiles: Tile[];

  constructor() {
    this.rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });
    this.mountain = [];
    this.handAnalyzer = new HandAnalyzer();
    this.scorer = new MahjongScorer();

    this.gameContext = {
      roundWind: 1 as Wind,
      playerWind: 1 as Wind,
      doraIndicators: [],
      uraDoraIndicators: [],
      hasRedDora: true
    };

    this.turnCount = 0;
    this.discardedTiles = [];
  }

  public async start(): Promise<void> {
    console.log('=== 簡易麻雀ゲーム ===\n');
    console.log('ルール: 自摸→捨牌を繰り返します。');
    console.log('捨て牌は番号で選択してください。\n');

    this.initializeGame();
    await this.gameLoop();
  }

  private initializeGame(): void {
    // ランダムな手牌13枚を生成
    this.tiles = TileGenerator.generateRandomHand(13).sort(Tile.compare);
    this.drawnTile = null;

    // 山牌を作成（手牌の牌は除外）
    this.mountain = TileGenerator.createMountain(this.tiles);

    console.log('初期手牌が配られました！\n');
  }

  private buildHand(): Hand {
    return new Hand(this.tiles);
  }

  private async gameLoop(): Promise<void> {
    while (this.mountain.length > 0) {
      this.turnCount++;

      // ターミナルをクリア
      console.clear();

      console.log(`--- ターン ${this.turnCount} (山牌残り: ${this.mountain.length}枚) ---`);

      // 捨て牌一覧を表示
      if (this.discardedTiles.length > 0) {
        console.log(`捨て牌: ${this.discardedTiles.map(t => this.formatTile(t)).join(' ')}`);
        console.log('');
      }

      // シャンテン数を計算・表示
      this.displayShanten();

      // 自摸
      const drawnTile = TileGenerator.drawFromMountain(this.mountain);
      if (!drawnTile) break;
      this.drawnTile = drawnTile;

      // 和了判定
      const winAnalysis = this.handAnalyzer.analyzeWinning(this.buildHand(), drawnTile);
      if (winAnalysis.isWinning) {
        console.log('\n🎉 和了！おめでとうございます！');

        // 和了詳細情報を表示
        this.displayWinningDetails(winAnalysis);

        // 点数計算結果を表示
        this.displayScore(drawnTile);
        break;
      }

      // 捨て牌選択を促す
      this.displayHandWithNumbers();

      const discardedTile = await this.askForDiscard();
      this.discardedTiles.push(discardedTile);
      console.log(`捨牌: ${this.formatTile(discardedTile)}`);
    }

    console.log('\n=== ゲーム終了 ===');
    console.log('山牌がなくなりました。');
    this.rl.close();
  }

  private displayHandWithNumbers(): void {
    console.log('\n手牌（番号付き）:');

    let numberLine = '';
    let tileLine = '';

    // 門前13枚（すでにソート済み・ツモ牌なし）
    this.tiles.forEach((tile, index) => {
      const num = (index + 1).toString();
      const tileStr = tile.toString(); // 色なしの文字列
      const formattedTileStr = this.formatTile(tile); // 色付きの文字列

      // 見た目の長さで計算（赤ドラは3文字、それ以外は2文字）
      const visibleLength = tileStr.length;
      const cellWidth = 4; // 各セルの幅を4文字に固定

      // 番号を右寄せで表示
      numberLine += num.padStart(cellWidth, ' ');

      // 牌を表示（色付き）
      tileLine += ' '.repeat(cellWidth - visibleLength) + formattedTileStr;
    });

    // ツモ牌は右端に離して表示
    if (this.drawnTile) {
      const formattedTsumoStr = this.formatTile(this.drawnTile);
      numberLine += '     t';
      tileLine += '    ' + formattedTsumoStr;
    }

    console.log(numberLine);
    console.log(tileLine);
    console.log('\n(t = 自摸切り)');
  }

  private displayShanten(): void {
    // HandAnalyzerを使用して包括的な分析を実行
    const handProgress = this.handAnalyzer.analyzeHandProgress(this.buildHand());

    if (handProgress.isTenpai) {
      console.log('テンパイ！');

      // テンパイ時の詳細情報を表示
      this.displayTenpaiDetails(handProgress);
    } else {
      console.log(`シャンテン数: ${handProgress.shanten}`);
    }

    console.log(`手牌タイプ: ${this.getHandTypeName(handProgress.handType)}`);

    // 有効牌を表示（テンパイしていない場合のみ）
    if (handProgress.shanten > 0) {
      if (handProgress.effectiveTiles.length > 0) {
        // 有効牌を種類別にグループ化
        const groupedTiles = this.groupTilesByType(handProgress.effectiveTiles);
        console.log(`有効牌: ${groupedTiles}`);
      } else {
        console.log('有効牌: なし');
      }
    }
  }

  private displayTenpaiDetails(handProgress: any): void {
    if (!handProgress.tenpaiEffectiveTiles) {
      // 通常の有効牌表示
      if (handProgress.effectiveTiles.length > 0) {
        const groupedTiles = this.groupTilesByType(handProgress.effectiveTiles);
        console.log(`待ち牌: ${groupedTiles}`);
      }
      return;
    }

    const tenpaiInfo = handProgress.tenpaiEffectiveTiles;

    // 待ち牌を表示
    if (tenpaiInfo.allEffectiveTiles.length > 0) {
      const groupedTiles = this.groupTilesByType(tenpaiInfo.allEffectiveTiles);
      console.log(`待ち牌: ${groupedTiles}`);
    }

    // 詳細な待ち情報を表示
    if (tenpaiInfo.compositionsWithEffectiveTiles.length > 0) {
      console.log('待ちの詳細:');

      tenpaiInfo.compositionsWithEffectiveTiles.forEach((comp: any) => {
        if (comp.componentsWithEffectiveTiles.length > 0) {
          comp.componentsWithEffectiveTiles.forEach((compInfo: any) => {
            const waitTypeName = this.getWaitTypeName(compInfo.waitType);
            const effectiveTilesStr = compInfo.effectiveTiles.map((t: any) => this.formatTile(t)).join(' ');
            console.log(`  ${waitTypeName}: ${effectiveTilesStr}`);
          });
        }
      });
    }
  }

  private displayWinningDetails(winAnalysis: any): void {
    const finalTiles = this.drawnTile ? [...this.tiles, this.drawnTile] : [...this.tiles];
    console.log(`最終手牌: ${finalTiles.map(t => this.formatTile(t)).join(' ')}`);

    if (!winAnalysis.winningInfo) {
      return;
    }

    const winningInfo = winAnalysis.winningInfo;
    const progress = winAnalysis.handProgress;

    // 和了牌を強調表示
    console.log(`和了牌: ${this.formatTile(winningInfo.winningTile)} (自摸)`);

    // 手牌タイプを表示
    console.log(`手牌タイプ: ${this.getHandTypeName(progress.handType)}`);

    // 待ちタイプを表示
    if (winningInfo.compositionsWithWaitTypes.length > 0) {
      const waitTypes = winningInfo.compositionsWithWaitTypes.map((cwt: any) => cwt.waitType as string);
      const uniqueWaitTypes = [...new Set(waitTypes)];
      const waitTypesStr = uniqueWaitTypes.map(wt => this.getWaitTypeName(wt as string)).join('・');
      console.log(`待ちの種類: ${waitTypesStr}`);

      // 面子構成の詳細を表示
      console.log('\n面子構成の詳細:');
      winningInfo.compositionsWithWaitTypes.forEach((cwt: any, index: number) => {
        console.log(`  パターン${index + 1}: ${this.getWaitTypeName(cwt.waitType as string)}`);

        // 面子構成を表示
        if (cwt.composition && cwt.composition.components) {
          cwt.composition.components.forEach((component: any, compIndex: number) => {
            const tilesStr = component.tiles.map((t: any) => this.formatTile(t)).join(' ');
            const componentType = this.getComponentTypeName(component.type);

            // 和了牌が入った面子を強調
            if (compIndex === cwt.composition.winningTilePosition.componentIndex) {
              console.log(`    ${componentType}: [${tilesStr}] ← 和了牌が入った面子`);
            } else {
              console.log(`    ${componentType}: [${tilesStr}]`);
            }
          });
        }
      });
    }

    // テンパイ時の待ち牌情報も表示
    if (progress.tenpaiEffectiveTiles && progress.tenpaiEffectiveTiles.allEffectiveTiles.length > 0) {
      const allWaitingTiles = this.groupTilesByType(progress.tenpaiEffectiveTiles.allEffectiveTiles);
      console.log(`\n全待ち牌: ${allWaitingTiles}`);
    }
  }

  /**
   * 点数計算結果（役・符内訳・点数）を表示
   */
  private displayScore(winningTile: Tile): void {
    try {
      const result = this.scorer.scoreHand(this.buildHand(), {
        winningTile,
        isTsumo: true,
        gameContext: this.gameContext
      });

      console.log('\n━━━ 点数計算 ━━━');

      // 役の一覧
      const activeYaku = result.yakuResults.filter(y => !y.isSuppressed);
      console.log('役:');
      for (const yaku of activeYaku) {
        console.log(`  ${yaku.name}: ${yaku.isYakuman ? '役満' : `${yaku.hanValue}翻`}`);
      }

      // 符の内訳（役満以外）
      if (!result.scoreResult.isLimitHand || result.scoreResult.limitHandType !== 'yakuman') {
        const b = result.fuResult.breakdown;
        const parts: string[] = [`基本符${b.baseFu}`];
        if (b.meldsFu > 0) parts.push(`面子${b.meldsFu}`);
        if (b.pairFu > 0) parts.push(`雀頭${b.pairFu}`);
        if (b.waitFu > 0) parts.push(`待ち${b.waitFu}`);
        if (b.winningMethodFu > 0) parts.push(`ツモ${b.winningMethodFu}`);
        console.log(`符内訳: ${parts.join(' + ')} → ${result.getTotalFu()}符`);
      }

      // 合計
      console.log(`結果: ${result.getDisplayString()}`);
    } catch (error) {
      console.log(`点数計算エラー: ${error instanceof Error ? error.message : error}`);
    }
  }

  private getComponentTypeName(componentType: string): string {
    switch (componentType) {
      case 'sequence': return '順子';
      case 'triplet': return '刻子';
      case 'quad': return '槓子';
      case 'pair': return '対子';
      case 'taatsu': return '塔子';
      case 'isolated': return '孤立牌';
      default: return componentType;
    }
  }

  private getHandTypeName(handType: string): string {
    switch (handType) {
      case 'regular': return '通常手';
      case 'chitoitsu': return '七対子';
      case 'kokushi': return '国士無双';
      default: return handType;
    }
  }

  private getWaitTypeName(waitType: string): string {
    switch (waitType) {
      case 'tanki': return '単騎待ち';
      case 'ryanmen': return '両面待ち';
      case 'kanchan': return '嵌張待ち';
      case 'penchan': return '辺張待ち';
      case 'shanpon': return '双碰待ち';
      default: return waitType;
    }
  }

  protected formatTile(tile: Tile): string {
    const str = tile.toString();

    // 数牌の色分け
    if (tile.suit === 'man') {
      return `\x1b[31m${str}\x1b[0m`; // 萬子（赤）
    } else if (tile.suit === 'pin') {
      return `\x1b[34m${str}\x1b[0m`; // 筒子（青）
    } else if (tile.suit === 'sou') {
      return `\x1b[32m${str}\x1b[0m`; // 索子（緑）
    }

    // 字牌は無色
    return str;
  }

  private groupTilesByType(tiles: Tile[]): string {
    // 重複を除去してソート
    const uniqueTiles = Array.from(new Set(tiles.map(t => t.toString())))
      .map(str => new Tile(str))
      .sort(Tile.compare);

    if (uniqueTiles.length === 0) return 'なし';

    // 色付きで表示
    return uniqueTiles.map(tile => this.formatTile(tile)).join(' ');
  }

  /**
   * 捨て牌を選択させ、手牌・ツモ牌の状態を更新して捨てた牌を返す
   */
  private askForDiscard(): Promise<Tile> {
    return new Promise((resolve) => {
      this.rl.question('\nどの牌を捨てますか？ (番号または t を入力): ', (answer) => {
        // 自摸切りの場合
        if (answer.toLowerCase() === 't') {
          if (this.drawnTile) {
            const discarded = this.drawnTile;
            this.drawnTile = null;
            resolve(discarded);
            return;
          }
          console.log('自摸牌がありません。');
          this.askForDiscard().then(resolve);
          return;
        }

        // 番号入力の場合
        const num = parseInt(answer, 10);
        if (isNaN(num) || num < 1 || num > this.tiles.length) {
          console.log('無効な番号です。もう一度入力してください。');
          this.askForDiscard().then(resolve);
          return;
        }

        // 手牌から取り除き、ツモ牌を手牌に加える
        const discarded = this.tiles.splice(num - 1, 1)[0];
        if (this.drawnTile) {
          this.tiles.push(this.drawnTile);
          this.tiles.sort(Tile.compare);
          this.drawnTile = null;
        }
        resolve(discarded);
      });
    });
  }
}

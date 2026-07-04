// シャンテン数計算の検証スクリプト
// data/p_normal_10000.txt の各行（14牌のインデックス + 期待値3つ）と
// ShantenCalculatorの計算結果を照合する
//
// 使い方: npx tsx src/tests/shanten-validation.ts [件数]
//   件数省略時は全件（10000件）を検証

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { Tile } from '../common/tile';
import { TileCount } from '../common/tile-count';
import { ShantenCalculator } from '../tensuu/shanten-calculator';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const limit = parseInt(process.argv[2] || '0', 10) || Number.MAX_SAFE_INTEGER;
const dataPath = path.join(scriptDir, '../../data/p_normal_10000.txt');

const lines = fs.readFileSync(dataPath, 'utf-8')
  .split('\n')
  .map(line => line.trim())
  .filter(line => line.length > 0)
  .slice(0, limit);

const calculator = new ShantenCalculator();

let checked = 0;
let mismatches = 0;
const startTime = Date.now();

for (const line of lines) {
  const numbers = line.split(/\s+/).map(Number);
  if (numbers.length !== 17) {
    console.warn(`スキップ（列数不正）: ${line}`);
    continue;
  }

  const tileIndices = numbers.slice(0, 14);
  const [expectedRegular, expectedKokushi, expectedChitoitsu] = numbers.slice(14);

  const tileCount = new TileCount();
  for (const index of tileIndices) {
    tileCount.addTile(new Tile(index));
  }

  const actualRegular = calculator.calculateRegularShanten(tileCount, 0).shanten;
  const actualKokushi = calculator.calculateKokushiShanten(tileCount, false);
  const actualChitoitsu = calculator.calculateChitoitsuShanten(tileCount, false);

  checked++;

  if (actualRegular !== expectedRegular ||
      actualKokushi !== expectedKokushi ||
      actualChitoitsu !== expectedChitoitsu) {
    mismatches++;
    if (mismatches <= 10) {
      const handStr = tileIndices.map(i => new Tile(i).toString()).join(' ');
      console.error(`不一致: [${handStr}]`);
      console.error(`  通常手: 期待=${expectedRegular} 実際=${actualRegular}`);
      console.error(`  国士  : 期待=${expectedKokushi} 実際=${actualKokushi}`);
      console.error(`  七対子: 期待=${expectedChitoitsu} 実際=${actualChitoitsu}`);
    }
  }
}

const elapsed = Date.now() - startTime;
console.log(`検証完了: ${checked}件 / 不一致: ${mismatches}件 / ${elapsed}ms`);

if (mismatches > 0) {
  process.exit(1);
}

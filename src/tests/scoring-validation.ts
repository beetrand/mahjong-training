// 点数計算の検証スクリプト
// data/scoring-cases.json（MahjongRepository/mahjong による正解データ）と
// MahjongScorer の計算結果（役・翻・符・支払い）を照合する
//
// 使い方: npx tsx src/tests/scoring-validation.ts [件数]
//
// 本プロジェクト未実装の役（一盃口・混一色など）を含むケースは
// 「未対応」として集計のみ行い、照合はスキップする。

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { MahjongScorer } from '../tensuu/mahjong-scorer';
import { createGameContext } from '../index';

interface ScoringCase {
  hand: string;
  winTile: string;
  isTsumo: boolean;
  isRiichi: boolean;
  roundWind: number;
  playerWind: number;
  expected: {
    error: string | null;
    han?: number;
    fu?: number;
    costMain?: number;
    costAdditional?: number;
    yaku?: string[];
  };
}

// 正解データの役名 → 本プロジェクトの役名
const YAKU_NAME_MAP: Record<string, string> = {
  'Menzen Tsumo': 'ツモ',
  'Riichi': 'リーチ',
  'Pinfu': '平和',
  'Tanyao': '断幺九',
  'Chiitoitsu': '七対子',
  'Ittsu': '一気通貫',
  'Toitoi': '対々和',
  'San Ankou': '三暗刻',
  'Sanshoku': '三色同順',
  'Sanshoku Doukou': '三色同刻',
  'Honroto': '混老頭',
  'Kokushi Musou': '国士無双',
  'Suu Ankou': '四暗刻',
  'Suu Ankou Tanki': '四暗刻',
  'Daisangen': '大三元',
};

function isYakuhai(name: string): boolean {
  return name.startsWith('Yakuhai');
}

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const dataPath = path.join(scriptDir, '../../data/scoring-cases.json');
const limit = parseInt(process.argv[2] || '0', 10) || Number.MAX_SAFE_INTEGER;

const cases: ScoringCase[] = JSON.parse(fs.readFileSync(dataPath, 'utf-8')).slice(0, limit);
const scorer = new MahjongScorer();

let passed = 0;
let failed = 0;
let skippedUnsupported = 0;
const unsupportedYakuCount: Record<string, number> = {};
const failures: string[] = [];

for (const testCase of cases) {
  const { hand, winTile, isTsumo, isRiichi, roundWind, playerWind, expected } = testCase;
  const gameContext = createGameContext(roundWind, playerWind);
  const caseLabel = `${hand} ${isTsumo ? 'ツモ' : 'ロン'}${winTile}${isRiichi ? ' リーチ' : ''} 場風${roundWind}自風${playerWind}`;

  // 未対応役を含むケースはスキップして集計
  if (!expected.error) {
    const unsupported = expected.yaku!.filter(y => !isYakuhai(y) && !YAKU_NAME_MAP[y]);
    if (unsupported.length > 0) {
      skippedUnsupported++;
      for (const y of unsupported) {
        unsupportedYakuCount[y] = (unsupportedYakuCount[y] || 0) + 1;
      }
      continue;
    }
  }

  try {
    const result = scorer.scoreHandFromString(hand, winTile, isTsumo, gameContext, { isRiichi });

    if (expected.error) {
      failed++;
      failures.push(`${caseLabel}\n  期待: エラー(${expected.error}) / 実際: ${result.getDisplayString()}`);
      continue;
    }

    const problems: string[] = [];

    // 役の照合（役牌は個数を翻数として集約して比較）
    const activeYaku = result.yakuResults.filter(y => !y.isSuppressed);
    const actualYakuSet = new Map<string, number>();
    for (const y of activeYaku) {
      actualYakuSet.set(y.name, (actualYakuSet.get(y.name) || 0) + y.hanValue);
    }
    const expectedYakuSet = new Map<string, number>();
    for (const y of expected.yaku!) {
      if (isYakuhai(y)) {
        expectedYakuSet.set('役牌', (expectedYakuSet.get('役牌') || 0) + 1);
      } else {
        const name = YAKU_NAME_MAP[y];
        const han = name === '国士無双' || name === '四暗刻' ? 13
          : name === '七対子' ? 2
          : name === '一気通貫' || name === '対々和' || name === '三暗刻' || name === '三色同順' || name === '三色同刻' || name === '混老頭' ? 2
          : 1;
        expectedYakuSet.set(name, han);
      }
    }
    const yakuMismatch =
      actualYakuSet.size !== expectedYakuSet.size ||
      [...expectedYakuSet].some(([name, han]) => actualYakuSet.get(name) !== han);
    if (yakuMismatch) {
      const fmt = (m: Map<string, number>) => [...m].map(([n, h]) => `${n}(${h})`).join('・');
      problems.push(`役: 期待[${fmt(expectedYakuSet)}] 実際[${fmt(actualYakuSet)}]`);
    }

    // 翻数
    if (result.getTotalHan() !== expected.han) {
      problems.push(`翻: 期待${expected.han} 実際${result.getTotalHan()}`);
    }

    // 符（役満は符不問）
    const isYakuman = activeYaku.some(y => y.isYakuman);
    if (!isYakuman && result.getTotalFu() !== expected.fu) {
      problems.push(`符: 期待${expected.fu} 実際${result.getTotalFu()}`);
    }

    // 支払い
    const payment = result.paymentResult;
    if (isTsumo) {
      if (playerWind === 1) {
        // 親ツモ: 子3人が均等払い
        if (payment.nonDealerPayment !== expected.costMain) {
          problems.push(`親ツモ払い: 期待${expected.costMain}オール 実際${payment.nonDealerPayment}`);
        }
      } else {
        // 子ツモ: 親がcostMain、子がcostAdditional
        if (payment.dealerPayment !== expected.costMain || payment.nonDealerPayment !== expected.costAdditional) {
          problems.push(`子ツモ払い: 期待${expected.costAdditional}/${expected.costMain} 実際${payment.nonDealerPayment}/${payment.dealerPayment}`);
        }
      }
    } else {
      // ロン: 放銃者がcostMain
      if (payment.totalPayment !== expected.costMain) {
        problems.push(`ロン払い: 期待${expected.costMain} 実際${payment.totalPayment}`);
      }
    }

    if (problems.length > 0) {
      failed++;
      failures.push(`${caseLabel}\n  ${problems.join('\n  ')}`);
    } else {
      passed++;
    }
  } catch (error) {
    if (expected.error) {
      passed++; // 役なし等のエラーが正しく発生
    } else {
      failed++;
      failures.push(`${caseLabel}\n  予期しないエラー: ${error instanceof Error ? error.message : error} (期待: ${expected.han}翻${expected.fu}符)`);
    }
  }
}

console.log(`検証完了: 全${cases.length}件`);
console.log(`  一致: ${passed}件 / 不一致: ${failed}件 / 未対応役スキップ: ${skippedUnsupported}件`);

if (Object.keys(unsupportedYakuCount).length > 0) {
  console.log('\n未対応役の内訳（今後の実装候補）:');
  for (const [name, count] of Object.entries(unsupportedYakuCount).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${name}: ${count}件`);
  }
}

if (failures.length > 0) {
  console.log(`\n不一致の詳細（最大20件表示）:`);
  for (const f of failures.slice(0, 20)) {
    console.log(`- ${f}`);
  }
  process.exit(1);
}

// 点数計算の検証スクリプト
// data/scoring-cases.json（MahjongRepository/mahjong による正解データ）と
// MahjongScorer の計算結果（役・翻・符・支払い）を照合する
//
// 使い方: npx tsx src/tests/scoring-validation.ts [件数]
//
// 照合内容:
// - 役の構成（名前の集合。役牌は個数、ドラは有無で比較）
// - 合計翻数（喰い下がり・ドラ込み）
// - 符（役満は除く）
// - 支払い額（親ツモ/子ツモ/ロン別）
// - 役なしエラーの再現

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { MahjongScorer } from '../tensuu/mahjong-scorer';
import { createGameContext } from '../index';

interface MeldSpec {
  type: 'pon' | 'chi' | 'minkan';
  tiles: string[];
}

interface ScoringCase {
  hand: string;
  melds: MeldSpec[];
  winTile: string;
  isTsumo: boolean;
  isRiichi: boolean;
  roundWind: number;
  playerWind: number;
  doraIndicators: string[];
  uraDoraIndicators: string[];
  flags: {
    ippatsu: boolean;
    doubleRiichi: boolean;
    rinshan: boolean;
    chankan: boolean;
    haitei: boolean;
    houtei: boolean;
    tenhou: boolean;
    chiihou: boolean;
  };
  expected: {
    error: string | null;
    han?: number;
    fu?: number;
    costMain?: number;
    costAdditional?: number;
    yaku?: string[];
  };
}

// 正解データの役名 → 本プロジェクトの役名（表記ゆれの別名も含む）
const YAKU_NAME_MAP: Record<string, string> = {
  'Menzen Tsumo': 'ツモ',
  'Riichi': 'リーチ',
  'Daburu Riichi': 'ダブルリーチ',
  'Double Riichi': 'ダブルリーチ',
  'Ippatsu': '一発',
  'Rinshan Kaihou': '嶺上開花',
  'Chankan': '槍槓',
  'Haitei Raoyue': '海底摸月',
  'Houtei Raoyui': '河底撈魚',
  'Tenhou': '天和',
  'Chiihou': '地和',
  'Pinfu': '平和',
  'Tanyao': '断幺九',
  'Iipeiko': '一盃口',
  'Chiitoitsu': '七対子',
  'Ittsu': '一気通貫',
  'Toitoi': '対々和',
  'San Ankou': '三暗刻',
  'Sanshoku': '三色同順',
  'Sanshoku Doujun': '三色同順',
  'Sanshoku Doukou': '三色同刻',
  'Honroto': '混老頭',
  'Honroutou': '混老頭',
  'Chantai': '混全帯幺九',
  'Junchan': '純全帯幺九',
  'Shou Sangen': '小三元',
  'Shousangen': '小三元',
  'Ryanpeikou': '二盃口',
  'Honitsu': '混一色',
  'Chinitsu': '清一色',
  'Dora': 'ドラ',
  'Aka Dora': '赤ドラ',
  'Kokushi Musou': '国士無双',
  'Kokushi Musou Juusanmen Matchi': '国士無双',
  'Suu Ankou': '四暗刻',
  'Suu Ankou Tanki': '四暗刻',
  'Daisangen': '大三元',
  'Tsuu Iisou': '字一色',
  'Tsuuiisou': '字一色',
  'Chinroutou': '清老頭',
  'Ryuuiisou': '緑一色',
  'Shou Suushii': '小四喜',
  'Shousuushii': '小四喜',
  'Dai Suushii': '大四喜',
  'Daisuushii': '大四喜',
  'Chuuren Poutou': '九蓮宝燈',
  'Daburu Chuuren Poutou': '九蓮宝燈',
  'Suu Kantsu': '四槓子',
};

function isYakuhai(name: string): boolean {
  return name.startsWith('Yakuhai');
}

// 'Dora 3' のように翻数込みで出力されるためパターンで判定
function mapYakuName(name: string): string | undefined {
  if (/^Dora \d+$/.test(name)) return 'ドラ';
  return YAKU_NAME_MAP[name];
}

// 副露をこのプロジェクトの表記に変換 (例: [777p+] <123s+> (1111m+))
function meldToNotation(meld: MeldSpec): string {
  const tilesStr = meld.tiles.join('');
  switch (meld.type) {
    case 'pon': return `[${tilesStr}+]`;
    case 'chi': return `<${tilesStr}+>`;
    case 'minkan': return `(${tilesStr}+)`;
  }
}

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const dataPath = path.join(scriptDir, '../../data/scoring-cases.json');
const limit = parseInt(process.argv[2] || '0', 10) || Number.MAX_SAFE_INTEGER;

const cases: ScoringCase[] = JSON.parse(fs.readFileSync(dataPath, 'utf-8')).slice(0, limit);
const scorer = new MahjongScorer();

let passed = 0;
let failed = 0;
const unmappedYakuCount: Record<string, number> = {};
const failures: string[] = [];

for (const testCase of cases) {
  const { hand, melds, winTile, isTsumo, isRiichi, roundWind, playerWind, doraIndicators, uraDoraIndicators, flags, expected } = testCase;
  const gameContext = createGameContext(roundWind, playerWind, doraIndicators, uraDoraIndicators, false);

  const handStr = [hand, ...melds.map(meldToNotation)].join(' ');
  const flagsStr = Object.entries(flags).filter(([, v]) => v).map(([k]) => k).join(',');
  const caseLabel = `${handStr} ${isTsumo ? 'ツモ' : 'ロン'}${winTile}${isRiichi ? ' リーチ' : ''}` +
    ` 場風${roundWind}自風${playerWind}` +
    (doraIndicators.length ? ` ドラ表示[${doraIndicators.join(',')}]` : '') +
    (uraDoraIndicators.length ? ` 裏[${uraDoraIndicators.join(',')}]` : '') +
    (flagsStr ? ` flags[${flagsStr}]` : '');

  // 正解データ側に未知の役名があれば集計（マップの漏れ検出用）
  if (!expected.error) {
    const unmapped = expected.yaku!.filter(y => !isYakuhai(y) && !mapYakuName(y));
    if (unmapped.length > 0) {
      for (const y of unmapped) {
        unmappedYakuCount[y] = (unmappedYakuCount[y] || 0) + 1;
      }
      continue;
    }
  }

  try {
    const result = scorer.scoreHandFromString(handStr, winTile, isTsumo, gameContext, {
      isRiichi,
      winConditions: {
        isIppatsu: flags.ippatsu,
        isDoubleRiichi: flags.doubleRiichi,
        isRinshan: flags.rinshan,
        isChankan: flags.chankan,
        isHaitei: flags.haitei,
        isHoutei: flags.houtei,
        isTenhou: flags.tenhou,
        isChiihou: flags.chiihou,
      },
    });

    if (expected.error) {
      failed++;
      failures.push(`${caseLabel}\n  期待: エラー(${expected.error}) / 実際: ${result.getDisplayString()}`);
      continue;
    }

    const problems: string[] = [];

    // 役の構成を比較（名前の出現数。役牌は個数=翻数、ドラは裏を表に合算して有無のみ）
    const activeYaku = result.yakuResults.filter(y => !y.isSuppressed);
    const actualNames = new Map<string, number>();
    let actualDoraHan = 0;
    for (const y of activeYaku) {
      if (y.name === 'ドラ' || y.name === '裏ドラ') {
        actualDoraHan += y.hanValue;
      } else if (y.name === '役牌') {
        actualNames.set('役牌', y.hanValue);
      } else {
        actualNames.set(y.name, (actualNames.get(y.name) || 0) + 1);
      }
    }
    if (actualDoraHan > 0) {
      actualNames.set('ドラ', 1);
    }

    const expectedNames = new Map<string, number>();
    for (const y of expected.yaku!) {
      if (isYakuhai(y)) {
        expectedNames.set('役牌', (expectedNames.get('役牌') || 0) + 1);
      } else {
        const name = mapYakuName(y)!;
        expectedNames.set(name, (expectedNames.get(name) || 0) + 1);
      }
    }

    const namesMismatch =
      actualNames.size !== expectedNames.size ||
      [...expectedNames].some(([name, count]) => actualNames.get(name) !== count);
    if (namesMismatch) {
      const fmt = (m: Map<string, number>) => [...m].map(([n, c]) => (c > 1 ? `${n}×${c}` : n)).join('・');
      problems.push(`役: 期待[${fmt(expectedNames)}] 実際[${fmt(actualNames)}]`);
    }

    // 翻数（ドラ・喰い下がり込みの合計）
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
        if (payment.nonDealerPayment !== expected.costMain) {
          problems.push(`親ツモ払い: 期待${expected.costMain}オール 実際${payment.nonDealerPayment}`);
        }
      } else {
        if (payment.dealerPayment !== expected.costMain || payment.nonDealerPayment !== expected.costAdditional) {
          problems.push(`子ツモ払い: 期待${expected.costAdditional}/${expected.costMain} 実際${payment.nonDealerPayment}/${payment.dealerPayment}`);
        }
      }
    } else {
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
console.log(`  一致: ${passed}件 / 不一致: ${failed}件`);

if (Object.keys(unmappedYakuCount).length > 0) {
  console.log('\n未知の役名（YAKU_NAME_MAPの追加が必要）:');
  for (const [name, count] of Object.entries(unmappedYakuCount).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${name}: ${count}件`);
  }
  process.exit(1);
}

if (failures.length > 0) {
  console.log(`\n不一致の詳細（最大20件表示）:`);
  for (const f of failures.slice(0, 20)) {
    console.log(`- ${f}`);
  }
  process.exit(1);
}

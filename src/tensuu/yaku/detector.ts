// 役判定エンジン
// 登録された全役のisApplicableを評価し、抑制関係を適用して結果を返す

import type { ComponentCombination } from '../../common/component';
import type { YakuContext } from '../../common/types';
import { Yaku } from './base';
import type { YakuResult } from './base';
import {
  RiichiYaku,
  DoubleRiichiYaku,
  IppatsuYaku,
  TsumoYaku,
  RinshanYaku,
  ChankanYaku,
  HaiteiYaku,
  HouteiYaku
} from './situational';
import {
  PinfuYaku,
  TanyaoYaku,
  YakuhaiYaku,
  IipeikoYaku,
  ChitoitsuYaku,
  IttsuYaku,
  ToitoiYaku
} from './basic';
import {
  SanshokudoujunYaku,
  SanshokudoukouYaku,
  HonroutouYaku,
  SanankoYaku,
  ChantaYaku,
  JunchanYaku,
  ShousangenYaku,
  RyanpeikouYaku,
  HonitsuYaku,
  ChinitsuYaku
} from './composite';
import {
  TenhouYaku,
  ChiihouYaku,
  KokushimusouYaku,
  SuuankoYaku,
  DaisangenYaku,
  TsuuiisouYaku,
  ChinroutouYaku,
  RyuuiisouYaku,
  ShousuushiiYaku,
  DaisuushiiYaku,
  ChuurenPoutouYaku,
  SuukantsuYaku
} from './yakuman';

export class YakuDetector {
  private yakuList: Yaku[];

  constructor() {
    this.yakuList = [
      new RiichiYaku(),
      new DoubleRiichiYaku(),
      new IppatsuYaku(),
      new RinshanYaku(),
      new ChankanYaku(),
      new HaiteiYaku(),
      new HouteiYaku(),
      new TenhouYaku(),
      new ChiihouYaku(),
      new TsumoYaku(),
      new PinfuYaku(),
      new TanyaoYaku(),
      new YakuhaiYaku(),
      new IipeikoYaku(),
      new ChitoitsuYaku(),
      new IttsuYaku(),
      new ToitoiYaku(),
      new SanshokudoujunYaku(),
      new SanshokudoukouYaku(),
      new HonroutouYaku(),
      new SanankoYaku(),
      new ChantaYaku(),
      new ShousangenYaku(),
      new JunchanYaku(),
      new RyanpeikouYaku(),
      new HonitsuYaku(),
      new ChinitsuYaku(),
      new KokushimusouYaku(),
      new SuuankoYaku(),
      new DaisangenYaku(),
      new TsuuiisouYaku(),
      new ChinroutouYaku(),
      new RyuuiisouYaku(),
      new ShousuushiiYaku(),
      new DaisuushiiYaku(),
      new ChuurenPoutouYaku(),
      new SuukantsuYaku(),
    ];
  }

  public detectYaku(combination: ComponentCombination, context: YakuContext): YakuResult[] {
    const results: YakuResult[] = [];

    for (const yaku of this.yakuList) {
      if (yaku.isApplicable(combination, context)) {
        // 喰い下がり・役牌の複数などは各役のgetHanValueが考慮する
        results.push({
          name: yaku.name,
          hanValue: yaku.getHanValue(combination, context),
          isYakuman: yaku.isYakuman,
          isSuppressed: false
        });
      }
    }

    return this.applySuppression(results);
  }

  public calculateTotalHan(yakuResults: YakuResult[]): number {
    const activeYaku = yakuResults.filter(result => !result.isSuppressed);

    // 役満がある場合は役満のみカウント
    const yakumanYaku = activeYaku.filter(result => result.isYakuman);
    if (yakumanYaku.length > 0) {
      return yakumanYaku.reduce((total, yaku) => total + yaku.hanValue, 0);
    }

    return activeYaku.reduce((total, yaku) => total + yaku.hanValue, 0);
  }

  private applySuppression(yakuResults: YakuResult[]): YakuResult[] {
    // 役の抑制関係を適用（平和とツモは両立し、符計算側で平和ツモ20符として扱う）
    // 相互排他的な役（リーチ/ダブルリーチ、一盃口/二盃口など）は各役のisApplicableで排他済み
    const results = [...yakuResults];

    // 役満がある場合は通常役を抑制
    const hasYakuman = results.some(r => r.isYakuman);
    if (hasYakuman) {
      for (let i = 0; i < results.length; i++) {
        if (!results[i].isYakuman) {
          results[i] = { ...results[i], isSuppressed: true };
        }
      }
    }

    return results;
  }

  public addYaku(yaku: Yaku): void {
    this.yakuList.push(yaku);
  }
}

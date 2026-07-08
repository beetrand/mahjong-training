// 役判定システムの公開API
// 役クラスは分類ごとのファイルに分割されている:
//   situational.ts - 状況役（リーチ・ツモ・海底など）
//   basic.ts       - 基本手役（平和・断幺九・役牌など）
//   composite.ts   - 複合形の手役（三色・チャンタ系・染め手など）
//   yakuman.ts     - 役満
//   detector.ts    - 役判定エンジン

export { Yaku } from './base';
export type { YakuResult } from './base';
export { YakuDetector } from './detector';
export {
  RiichiYaku,
  DoubleRiichiYaku,
  IppatsuYaku,
  TsumoYaku,
  RinshanYaku,
  ChankanYaku,
  HaiteiYaku,
  HouteiYaku
} from './situational';
export {
  PinfuYaku,
  TanyaoYaku,
  YakuhaiYaku,
  IipeikoYaku,
  ChitoitsuYaku,
  IttsuYaku,
  ToitoiYaku
} from './basic';
export {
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
export {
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

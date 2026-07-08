// 状況役: 手牌の形ではなく和了時の状況（リーチ・ツモ・海底など）で決まる役

import type { ComponentCombination } from '../../common/component';
import type { YakuContext } from '../../common/types';
import { Yaku } from './base';

export class RiichiYaku extends Yaku {
  public readonly name = 'リーチ';
  public readonly hanValue = 1;
  public readonly isYakuman = false;

  public isApplicable(_combination: ComponentCombination, context: YakuContext): boolean {
    // ダブルリーチ時はダブルリーチ(2翻)に置き換わる
    return context.isRiichi && !context.winConditions.isDoubleRiichi;
  }
}

export class DoubleRiichiYaku extends Yaku {
  public readonly name = 'ダブルリーチ';
  public readonly hanValue = 2;
  public readonly isYakuman = false;

  public isApplicable(_combination: ComponentCombination, context: YakuContext): boolean {
    return context.isRiichi && !!context.winConditions.isDoubleRiichi;
  }
}

export class IppatsuYaku extends Yaku {
  public readonly name = '一発';
  public readonly hanValue = 1;
  public readonly isYakuman = false;

  public isApplicable(_combination: ComponentCombination, context: YakuContext): boolean {
    return context.isRiichi && !!context.winConditions.isIppatsu;
  }
}

export class TsumoYaku extends Yaku {
  public readonly name = 'ツモ';
  public readonly hanValue = 1;
  public readonly isYakuman = false;

  public isApplicable(_combination: ComponentCombination, context: YakuContext): boolean {
    return context.isTsumo && context.isOpenHand === false;
  }
}

export class RinshanYaku extends Yaku {
  public readonly name = '嶺上開花';
  public readonly hanValue = 1;
  public readonly isYakuman = false;

  public isApplicable(_combination: ComponentCombination, context: YakuContext): boolean {
    return context.isTsumo && !!context.winConditions.isRinshan;
  }
}

export class ChankanYaku extends Yaku {
  public readonly name = '槍槓';
  public readonly hanValue = 1;
  public readonly isYakuman = false;

  public isApplicable(_combination: ComponentCombination, context: YakuContext): boolean {
    return !context.isTsumo && !!context.winConditions.isChankan;
  }
}

export class HaiteiYaku extends Yaku {
  public readonly name = '海底摸月';
  public readonly hanValue = 1;
  public readonly isYakuman = false;

  public isApplicable(_combination: ComponentCombination, context: YakuContext): boolean {
    return context.isTsumo && !!context.winConditions.isHaitei;
  }
}

export class HouteiYaku extends Yaku {
  public readonly name = '河底撈魚';
  public readonly hanValue = 1;
  public readonly isYakuman = false;

  public isApplicable(_combination: ComponentCombination, context: YakuContext): boolean {
    return !context.isTsumo && !!context.winConditions.isHoutei;
  }
}

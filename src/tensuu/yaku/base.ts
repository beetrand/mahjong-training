// 役の基底クラスと判定結果の型

import type { ComponentCombination } from '../../common/component';
import type { YakuContext } from '../../common/types';

export interface YakuResult {
  readonly name: string;
  readonly hanValue: number;
  readonly isYakuman: boolean;
  readonly isSuppressed: boolean;
}

export abstract class Yaku {
  public abstract readonly name: string;
  public abstract readonly hanValue: number;
  public abstract readonly isYakuman: boolean;

  public abstract isApplicable(combination: ComponentCombination, context: YakuContext): boolean;

  public getHanValue(_combination: ComponentCombination, _context: YakuContext): number {
    return this.hanValue;
  }
}

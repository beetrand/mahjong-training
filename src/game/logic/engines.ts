// tensuu層の計算器はすべてステートレスなので、ゲーム層で共有する単一インスタンスを置く

import { ShantenCalculator } from '../../tensuu/shanten-calculator';
import { HandAnalyzer } from '../../tensuu/hand-analyzer';
import { MahjongScorer } from '../../tensuu/mahjong-scorer';

export const shantenCalculator = new ShantenCalculator();
export const handAnalyzer = new HandAnalyzer();
export const scorer = new MahjongScorer();

// ゲームエンジン（純粋reducer）のテスト
//
// 「初期状態＋アクション列」がそのままシナリオになることを検証する。
// drawは一級アクション: 山の先頭が何であれ指定牌をツモれる（チート）。

import { Tile } from '../common/tile';
import { ComponentType } from '../common/component';
import { createInitialState } from '../game/engine/setup';
import { applyAction } from '../game/engine/reducer';
import { availableActions } from '../game/engine/legal';
import type { EngineState, GameAction } from '../game/engine/types';

// ==== ヘルパー ====

const JUNK = '1m 4m 7m 2p 5p 8p 3s 6s 9s 1z 2z 3z 4z';          // 最悪形（鳴けない・和了れない）
const TENPAI_69S = '2m 3m 4m 5p 6p 7p 2s 3s 4s 6s 6s 7s 8s';    // 6s/9s待ち

const h = (s: string) => s.split(' ');

/** アクション列を順に適用 */
function play(state: EngineState, actions: GameAction[]): EngineState {
  return actions.reduce((s, a) => applyAction(s, a), state);
}

const draw = (seat: number, tile: string): GameAction => ({ type: 'draw', seat, tile: new Tile(tile) });
const discard = (seat: number, tile: string): GameAction => ({ type: 'discard', seat, tile: new Tile(tile) });
const riichi = (seat: number, tile: string): GameAction => ({ type: 'riichi', seat, tile: new Tile(tile) });
const tsumo = (seat: number): GameAction => ({ type: 'tsumo', seat });
const ron = (seat: number): GameAction => ({ type: 'ron', seat });
const pon = (seat: number): GameAction => ({ type: 'pon', seat });
const pass = (seat: number): GameAction => ({ type: 'pass', seat });
const ankan = (seat: number, tile: string): GameAction => ({ type: 'ankan', seat, tile: new Tile(tile) });
const kakan = (seat: number, meldIndex: number): GameAction => ({ type: 'kakan', seat, meldIndex });

function yakuNames(state: EngineState): string[] {
  const result = state.result;
  if (!result || result.type === 'ryuukyoku') return [];
  return result.scoring.yakuResults.filter(y => !y.isSuppressed).map(y => y.name);
}

// ==== テスト ====

describe('基本フロー: draw→discard→次の席', () => {
  test('誰も主張できない打牌は次の席のツモへ進む', () => {
    let s = createInitialState({
      hands: [h(JUNK), h(JUNK), h(JUNK), h(JUNK)],
      wall: ['5z', '6z', '7z', '5z', '6z']
    });

    expect(s.phase).toEqual({ type: 'draw', seat: 0, rinshan: false });
    // 合法手はdrawのみ（山の先頭の牌）
    const legal = availableActions(s, 0);
    expect(legal).toHaveLength(1);
    expect(legal[0].type).toBe('draw');

    s = play(s, [draw(0, '5z'), discard(0, '5z')]);
    expect(s.phase).toEqual({ type: 'draw', seat: 1, rinshan: false });
    expect(s.seats[0].discards.map(t => t.toString())).toEqual(['5z']);
    expect(s.wall).toHaveLength(4);
  });

  test('手番でない席の合法手は空', () => {
    const s = createInitialState({ hands: [h(JUNK), h(JUNK), h(JUNK), h(JUNK)], wall: ['5z'] });
    expect(availableActions(s, 1)).toHaveLength(0);
  });
});

describe('ツモ和了（チートdraw）', () => {
  test('親の第1ツモ和了は天和になる', () => {
    let s = createInitialState({
      hands: [h(TENPAI_69S), h(JUNK), h(JUNK), h(JUNK)],
      wall: ['1z']  // 先頭は1zだが…
    });
    s = play(s, [draw(0, '9s')]);  // チートで9sをツモる
    expect(s.wall).toHaveLength(0);  // 山は枚数だけ減る

    const legal = availableActions(s, 0);
    expect(legal.some(a => a.type === 'tsumo')).toBe(true);

    s = play(s, [tsumo(0)]);
    expect(s.result?.type).toBe('tsumo');
    expect(yakuNames(s)).toContain('天和');  // 親の配牌即和了＝天和（役満なのでツモは抑制）
  });

  test('2巡目以降のツモ和了は通常の門前ツモ', () => {
    let s = createInitialState({
      hands: [h(TENPAI_69S), h(JUNK), h(JUNK), h(JUNK)],
      wall: ['1z', '1z', '1z', '1z', '1z', '9s']
    });
    s = play(s, [
      draw(0, '1z'), discard(0, '1z'),
      draw(1, '1z'), discard(1, '1z'),
      draw(2, '1z'), discard(2, '1z'),
      draw(3, '1z'), discard(3, '1z'),
      draw(0, '9s'), tsumo(0)
    ]);
    expect(s.result?.type).toBe('tsumo');
    expect(yakuNames(s)).toContain('ツモ');
    expect(yakuNames(s)).not.toContain('天和');
  });
});

describe('ロン（reaction）', () => {
  test('捨て牌に対してロンできる', () => {
    let s = createInitialState({
      hands: [h(TENPAI_69S), h(JUNK), h(JUNK), h(JUNK)],
      wall: ['1z', '9s']
    });
    s = play(s, [
      draw(0, '1z'), discard(0, '1z'),   // 席0はツモ切り
      draw(1, '9s'), discard(1, '9s')    // 席1が当たり牌を捨てる
    ]);

    // 席0だけが応答対象（ロン可能）
    expect(s.phase.type).toBe('reaction');
    const legal = availableActions(s, 0);
    expect(legal.some(a => a.type === 'ron')).toBe(true);
    expect(legal.some(a => a.type === 'pass')).toBe(true);

    s = play(s, [ron(0)]);
    expect(s.result?.type).toBe('ron');
    if (s.result?.type === 'ron') {
      expect(s.result.seat).toBe(0);
      expect(s.result.from).toBe(1);
      expect(s.result.chankan).toBe(false);
    }
  });

  test('ロンを見送る（pass）と局が続く', () => {
    let s = createInitialState({
      hands: [h(TENPAI_69S), h(JUNK), h(JUNK), h(JUNK)],
      wall: ['1z', '9s', '2z']
    });
    s = play(s, [
      draw(0, '1z'), discard(0, '1z'),
      draw(1, '9s'), discard(1, '9s'),
      pass(0)
    ]);
    expect(s.phase).toEqual({ type: 'draw', seat: 2, rinshan: false });
  });
});

describe('ポン', () => {
  test('ポン成立: 面子追加・河から牌が消える・打牌待ちへ', () => {
    const seat2 = '5p 5p 1m 4m 7m 2p 8p 3s 6s 9s 1z 2z 3z';
    let s = createInitialState({
      hands: [h(JUNK), h(JUNK), h(seat2), h(JUNK)],
      wall: ['5p', '1z']
    });
    s = play(s, [draw(0, '5p'), discard(0, '5p')]);

    expect(s.phase.type).toBe('reaction');
    s = play(s, [pon(2)]);

    expect(s.seats[2].melds).toHaveLength(1);
    expect(s.seats[2].melds[0].type).toBe(ComponentType.TRIPLET);
    expect(s.seats[2].melds[0].isConcealed).toBe(false);
    expect(s.seats[0].discards).toHaveLength(0);  // 鳴かれた牌は河から消える
    expect(s.anyCallMade).toBe(true);
    expect(s.phase).toEqual({ type: 'action', seat: 2, rinshan: false });

    // ポン後はツモ牌なしの打牌のみ
    const legal = availableActions(s, 2);
    expect(legal.every(a => a.type === 'discard')).toBe(true);

    s = play(s, [discard(2, '1z')]);
    expect(s.phase).toEqual({ type: 'draw', seat: 3, rinshan: false });
  });
});

describe('暗槓 → カンドラ → 嶺上開花', () => {
  test('暗槓でカンドラが増え、嶺上牌でツモると嶺上開花', () => {
    const seat0 = '1z 1z 1z 2m 3m 4m 5p 6p 7p 6s 6s 7s 8s';
    let s = createInitialState({
      hands: [h(seat0), h(JUNK), h(JUNK), h(JUNK)],
      wall: ['5z', '5z'],
      doraIndicators: ['3z'],
      uraDoraIndicators: ['4z'],
      doraStock: ['5z', '5z', '5z', '5z'],
      uraDoraStock: ['6z', '6z', '6z', '6z'],
      rinshanTiles: ['9s', '8s', '7s', '6s']
    });

    s = play(s, [draw(0, '1z')]);
    expect(availableActions(s, 0).some(a => a.type === 'ankan')).toBe(true);

    s = play(s, [ankan(0, '1z')]);
    expect(s.seats[0].melds[0].type).toBe(ComponentType.QUAD);
    expect(s.seats[0].melds[0].isConcealed).toBe(true);
    expect(s.doraIndicators).toHaveLength(2);            // カンドラ公開
    expect(s.phase).toEqual({ type: 'draw', seat: 0, rinshan: true });

    s = play(s, [draw(0, '9s'), tsumo(0)]);              // 嶺上牌9sで和了
    expect(s.result?.type).toBe('tsumo');
    expect(yakuNames(s)).toContain('嶺上開花');
    expect(yakuNames(s)).toContain('ツモ');              // 暗槓は門前維持
  });
});

describe('加槓 → 槍槓', () => {
  test('加槓の牌でロンすると槍槓が付く', () => {
    const seat0 = '2m 3m 4m 5p 6p 7p 2s 3s 4s 6s 6s 6s 7z';  // 7z単騎（役なし形＝通常はロン不可）
    const seat1 = '7z 7z 1m 4m 9m 2p 5p 8p 3s 6s 9s 1z 2z';  // 7zのポン材料持ち
    let s = createInitialState({
      hands: [h(seat0), h(seat1), h(JUNK), h(JUNK)],
      wall: ['5z', '5z', '5z', '5z', '5z', '5z', '5z', '5z'],
      doraIndicators: ['3z'],
      uraDoraIndicators: ['4z'],
      doraStock: ['5z', '5z', '5z', '5z'],
      uraDoraStock: ['6z', '6z', '6z', '6z'],
      rinshanTiles: ['9m', '8m', '7m', '6m']
    });

    s = play(s, [
      draw(0, '5z'), discard(0, '5z'),
      draw(1, '5z'), discard(1, '5z'),
      draw(2, '5z'), discard(2, '5z'),
      draw(3, '7z'), discard(3, '7z')    // 席3が7zを捨てる
    ]);

    // 席0は7z待ちだが役なしなのでロンは提示されず、席1のポンだけがreaction対象
    expect(s.phase.type).toBe('reaction');
    expect(availableActions(s, 0)).toHaveLength(0);
    expect(availableActions(s, 1).some(a => a.type === 'pon')).toBe(true);

    s = play(s, [
      pon(1),                             // 席1が7zをポン
      discard(1, '1z'),
      draw(2, '5z'), discard(2, '5z'),
      draw(3, '5z'), discard(3, '5z'),
      draw(0, '5z'), discard(0, '5z'),
      draw(1, '7z'),                      // 席1が4枚目の7zをツモ（チート）
      kakan(1, 0)                         // 加槓！
    ]);

    // 槍槓のreactionになり、席0にロンが提示される（槍槓が役になるため）
    expect(s.phase.type).toBe('reaction');
    if (s.phase.type === 'reaction') {
      expect(s.phase.chankan).toBe(true);
      expect(s.phase.pending).toEqual([0]);
    }
    expect(availableActions(s, 0).some(a => a.type === 'ron')).toBe(true);

    s = play(s, [ron(0)]);
    expect(s.result?.type).toBe('ron');
    if (s.result?.type === 'ron') {
      expect(s.result.chankan).toBe(true);
      expect(s.result.seat).toBe(0);
      expect(s.result.from).toBe(1);
    }
    expect(yakuNames(s)).toContain('槍槓');
  });

  test('槍槓を見送ると加槓した席が嶺上ツモへ進む', () => {
    const seat0 = '2m 3m 4m 5p 6p 7p 2s 3s 4s 6s 6s 6s 7z';
    const seat1 = '7z 7z 1m 4m 9m 2p 5p 8p 3s 6s 9s 1z 2z';
    let s = createInitialState({
      hands: [h(seat0), h(seat1), h(JUNK), h(JUNK)],
      wall: ['5z', '5z', '5z', '5z', '5z', '5z', '5z', '5z'],
      doraStock: ['5z', '5z', '5z', '5z'],
      uraDoraStock: ['6z', '6z', '6z', '6z'],
      rinshanTiles: ['9m', '8m', '7m', '6m']
    });
    s = play(s, [
      draw(0, '5z'), discard(0, '5z'),
      draw(1, '5z'), discard(1, '5z'),
      draw(2, '5z'), discard(2, '5z'),
      draw(3, '7z'), discard(3, '7z'),
      pon(1), discard(1, '1z'),
      draw(2, '5z'), discard(2, '5z'),
      draw(3, '5z'), discard(3, '5z'),
      draw(0, '5z'), discard(0, '5z'),
      draw(1, '7z'), kakan(1, 0),
      pass(0)                             // 槍槓見送り
    ]);
    expect(s.phase).toEqual({ type: 'draw', seat: 1, rinshan: true });
  });
});

describe('リーチ → 一発ツモ', () => {
  test('ダブルリーチ＋一発＋ツモが複合する', () => {
    let s = createInitialState({
      hands: [h(TENPAI_69S), h(JUNK), h(JUNK), h(JUNK)],
      wall: ['1z', '1z', '1z', '1z', '9s']
    });

    s = play(s, [draw(0, '1z')]);
    // リーチ宣言（1z切り）が合法手に含まれる
    expect(availableActions(s, 0).some(a => a.type === 'riichi')).toBe(true);

    s = play(s, [
      riichi(0, '1z'),
      draw(1, '1z'), discard(1, '1z'),
      draw(2, '1z'), discard(2, '1z'),
      draw(3, '1z'), discard(3, '1z'),
      draw(0, '9s'), tsumo(0)             // 1巡以内のツモ＝一発
    ]);

    expect(s.seats[0].riichi.declared).toBe(true);
    expect(s.seats[0].riichi.isDouble).toBe(true);
    const names = yakuNames(s);
    expect(names).toContain('ダブルリーチ');
    expect(names).toContain('一発');
    expect(names).toContain('ツモ');
  });

  test('リーチ中は手出しできない（ツモ切りのみ）', () => {
    let s = createInitialState({
      hands: [h(TENPAI_69S), h(JUNK), h(JUNK), h(JUNK)],
      wall: ['1z', '1z', '1z', '1z', '2z']
    });
    s = play(s, [
      draw(0, '1z'), riichi(0, '1z'),
      draw(1, '1z'), discard(1, '1z'),
      draw(2, '1z'), discard(2, '1z'),
      draw(3, '1z'), discard(3, '1z'),
      draw(0, '2z')
    ]);
    // 合法手はツモ切り（2z）のみ
    const legal = availableActions(s, 0);
    expect(legal).toHaveLength(1);
    expect(legal[0].type).toBe('discard');
    if (legal[0].type === 'discard') {
      expect(legal[0].tile.toString()).toBe('2z');
    }
    // 手出しは例外
    expect(() => applyAction(s, discard(0, '2m'))).toThrow();
  });
});

describe('流局', () => {
  test('山が尽きたら流局し、テンパイ席が記録される', () => {
    let s = createInitialState({
      hands: [h(TENPAI_69S), h(JUNK), h(JUNK), h(JUNK)],
      wall: ['1z', '1z', '1z', '1z']
    });
    s = play(s, [
      draw(0, '1z'), discard(0, '1z'),
      draw(1, '1z'), discard(1, '1z'),
      draw(2, '1z'), discard(2, '1z'),
      draw(3, '1z'), discard(3, '1z')
    ]);
    expect(s.result?.type).toBe('ryuukyoku');
    if (s.result?.type === 'ryuukyoku') {
      expect(s.result.tenpaiSeats).toContain(0);
      expect(s.result.tenpaiSeats).not.toContain(1);
    }
  });
});

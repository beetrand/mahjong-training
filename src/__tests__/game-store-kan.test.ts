// ストアのカンアクション（暗槓・加槓・大明槓 → カンドラ公開 → 嶺上ツモ）のテスト
// setStateで局面を直接セットし、アクション後の状態遷移を検証する

import { useGameStore } from '../game/store';
import { Tile } from '../common/tile';
import { Component, ComponentType } from '../common/component';
import { createTilesFromString } from '../common/test-helpers';
import type { RiichiState, RoundState } from '../game/types';

const noRiichi = (): RiichiState => ({
  declared: false,
  isDouble: false,
  ippatsuActive: false,
  declaring: false,
  discardOptions: []
});

const baseRound = (): RoundState => ({
  id: 999,
  wall: createTilesFromString('9p 9p 8p 8p 7p 7p'),
  doraIndicators: [new Tile('3z')],
  uraDoraIndicators: [new Tile('4z')],
  doraStock: createTilesFromString('5z 5z 5z 5z'),
  uraDoraStock: createTilesFromString('6z 6z 6z 6z'),
  rinshanTiles: createTilesFromString('9s 8s 7s 6s'),
  turn: 3,
  phase: 'playerTurn',
  pendingCall: null,
  pendingTsumo: null,
  result: null
});

function setupPlayerTurn(tilesStr: string, drawnStr: string, melds: Component[] = []) {
  useGameStore.setState({
    player: {
      tiles: createTilesFromString(tilesStr),
      melds,
      drawnTile: new Tile(drawnStr),
      discards: createTilesFromString('1m 2m'),
      riichi: noRiichi(),
      mustDiscardAfterCall: false
    },
    round: baseRound(),
    analysis: { shanten: 2, waitingTiles: [] },
    kanOptions: { ankan: [], kakan: [] }
  });
}

describe('callAnkan（暗槓）', () => {
  test('暗槓成立: 面子追加・カンドラ公開・嶺上ツモ', () => {
    setupPlayerTurn('1z 1z 1z 3m 4m 5m 5p 6p 7p 5s 6s 7s 9m', '1z');
    useGameStore.setState({ kanOptions: { ankan: [new Tile('1z')], kakan: [] } });

    useGameStore.getState().callAnkan(0);
    const s = useGameStore.getState();

    // 副露に暗槓が追加され、手牌から4枚消える
    expect(s.player.melds).toHaveLength(1);
    expect(s.player.melds[0].type).toBe(ComponentType.QUAD);
    expect(s.player.melds[0].isConcealed).toBe(true);
    expect(s.player.tiles).toHaveLength(10);

    // カンドラ・裏ドラが1枚ずつ公開される
    expect(s.round.doraIndicators).toHaveLength(2);
    expect(s.round.doraIndicators[1].toString()).toBe('5z');
    expect(s.round.uraDoraIndicators).toHaveLength(2);
    expect(s.round.doraStock).toHaveLength(3);

    // 嶺上牌をツモっている（山は減らない）
    expect(s.player.drawnTile!.toString()).toBe('9s');
    expect(s.round.rinshanTiles).toHaveLength(3);
    expect(s.round.wall).toHaveLength(6);
    expect(s.round.phase).toBe('playerTurn');
  });
});

describe('callKakan（加槓）', () => {
  test('加槓成立: ポンの刻子が明槓になり副露情報が引き継がれる', () => {
    const pon = new Component(
      [new Tile('7z'), new Tile('7z'), new Tile('7z')],
      ComponentType.TRIPLET,
      false,
      { from: 'toimen', calledTile: new Tile('7z') }
    );
    setupPlayerTurn('7z 3m 4m 5m 5p 6p 7p 5s 6s 7s', '2p', [pon]);
    useGameStore.setState({ kanOptions: { ankan: [], kakan: [0] } });

    useGameStore.getState().callKakan(0);
    const s = useGameStore.getState();

    expect(s.player.melds).toHaveLength(1);
    expect(s.player.melds[0].type).toBe(ComponentType.QUAD);
    expect(s.player.melds[0].isConcealed).toBe(false);
    expect(s.player.melds[0].meldInfo?.from).toBe('toimen');
    // 手牌の7zが消費され、ツモ牌2pは手牌側に残る（副露1つなので門前は10枚のまま）
    expect(s.player.tiles).toHaveLength(10);
    expect(s.player.tiles.some(t => t.toString() === '2p')).toBe(true);
    expect(s.player.drawnTile!.toString()).toBe('9s');
    expect(s.round.doraIndicators).toHaveLength(2);
  });
});

describe('callDaiminkan（大明槓）', () => {
  test('大明槓成立: 相手の捨て牌＋手牌3枚で明槓', () => {
    useGameStore.setState({
      player: {
        tiles: createTilesFromString('5s 5s 5s 3m 4m 5m 5p 6p 7p 1z 1z 2z 3z'),
        melds: [],
        drawnTile: null,
        discards: [],
        riichi: noRiichi(),
        mustDiscardAfterCall: false
      },
      round: {
        ...baseRound(),
        phase: 'callChance',
        pendingCall: {
          tile: new Tile('5s'),
          from: 1,
          ron: null,
          canPon: true,
          canKan: true,
          chiOptions: []
        }
      },
      analysis: { shanten: 2, waitingTiles: [] },
      kanOptions: { ankan: [], kakan: [] }
    });

    useGameStore.getState().callDaiminkan();
    const s = useGameStore.getState();

    expect(s.player.melds).toHaveLength(1);
    expect(s.player.melds[0].type).toBe(ComponentType.QUAD);
    expect(s.player.melds[0].isConcealed).toBe(false);
    expect(s.player.melds[0].meldInfo?.from).toBe('toimen');
    expect(s.player.tiles).toHaveLength(10);
    // 嶺上ツモがあるので通常の打牌フローに戻る（drawnTileあり）
    expect(s.player.drawnTile!.toString()).toBe('9s');
    expect(s.round.phase).toBe('playerTurn');
    expect(s.round.pendingCall).toBeNull();
    expect(s.round.doraIndicators).toHaveLength(2);
  });
});

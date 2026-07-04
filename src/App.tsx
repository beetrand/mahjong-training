import { useRef, useState } from "react";
import { ReactMahjongGame } from "./games/react-mahjong-game";
import { Tile } from "./common/tile";
import "./App.css";

const SUIT_CLASS: Record<string, string> = {
  man: "tile-man",
  pin: "tile-pin",
  sou: "tile-sou",
  wind: "tile-honor",
  dragon: "tile-honor",
};

const FROM_LABEL: Record<string, string> = {
  shimocha: "相手1",
  toimen: "相手2",
  kamicha: "相手3",
};

function TileText({ tile, small = false }: { tile: Tile; small?: boolean }) {
  const classes = [
    "tile",
    SUIT_CLASS[tile.suit],
    small ? "tile-small" : "",
    tile.isRed ? "tile-red" : "",
  ];
  return (
    <span className={classes.filter(Boolean).join(" ")}>{tile.toString()}</span>
  );
}

function App() {
  const [, setTick] = useState(0);
  const gameRef = useRef<ReactMahjongGame | null>(null);
  if (!gameRef.current) {
    gameRef.current = new ReactMahjongGame(() => setTick((tick) => tick + 1));
  }
  const game = gameRef.current;

  const shanten = game.getPlayerShanten();
  const waitingTiles = game.getWaitingTiles();

  const canDiscardFromDraw =
    game.phase === "playerTurn" && game.drawnTile !== null && !game.isRiichi;
  const canDiscardAfterCall =
    game.phase === "playerTurn" && game.mustDiscardAfterCall;
  const discardable = (index: number) => {
    if (canDiscardAfterCall) return index < game.playerTiles.length;
    if (!canDiscardFromDraw) return false;
    return !game.riichiDeclaring || game.riichiDiscardOptions.includes(index);
  };

  const scoring = game.result?.scoring;
  const activeYaku = scoring?.yakuResults.filter((y) => !y.isSuppressed) ?? [];

  return (
    <div className="table">
      <header className="info-bar">
        <span className="title">シンプル麻雀（役テスト用）</span>
        <span>第{game.roundNumber}局</span>
        <span>
          ドラ表示:{" "}
          {game.doraIndicators.map((t, i) => (
            <TileText key={i} tile={t} small />
          ))}
        </span>
        <span>山: {game.wall.length}枚</span>
        <span>{game.turn}巡目</span>
        <span>累計: {game.totalPoints}点</span>
        {game.isRiichi && (
          <span className="riichi-badge">
            {game.isDoubleRiichi ? "ダブルリーチ" : "リーチ"}中
          </span>
        )}
      </header>

      <section className="opponents">
        {game.opponents.map((opponent, i) => (
          <div key={i} className="opponent">
            <span className="opponent-name">
              相手{i + 1}
              {i === 2 && <small>（上家）</small>}
            </span>
            <span className="discards">
              {opponent.discards.map((t, j) => (
                <TileText key={j} tile={t} small />
              ))}
            </span>
          </div>
        ))}
      </section>

      <section className="player-discards">
        <span className="opponent-name">自分の捨て牌</span>
        <span className="discards">
          {game.playerDiscards.map((t, i) => (
            <TileText key={i} tile={t} small />
          ))}
        </span>
      </section>

      <section className="player-area">
        <div className="hand-info">
          {shanten === -1 ? (
            "和了形！"
          ) : shanten === 0 ? (
            <>
              テンパイ 待ち:{" "}
              {waitingTiles.map((t, i) => (
                <TileText key={i} tile={t} small />
              ))}
            </>
          ) : (
            `${shanten}シャンテン`
          )}
          {game.riichiDeclaring && (
            <strong>　リーチ宣言: 捨てる牌を選んでください</strong>
          )}
          {canDiscardAfterCall && <strong>　鳴きました: 捨てる牌を選んでください</strong>}
          {game.phase === "opponentsTurn" && "　相手の番…"}
        </div>

        <div className="hand-row">
          <div className="hand">
            {game.playerTiles.map((tile, i) => (
              <button
                key={i}
                className={`tile-button ${game.riichiDeclaring && game.riichiDiscardOptions.includes(i) ? "riichi-option" : ""}`}
                disabled={!discardable(i)}
                onClick={() => void game.discard(i)}
              >
                <TileText tile={tile} />
              </button>
            ))}
            {game.drawnTile && (
              <button
                className={`tile-button drawn ${game.riichiDeclaring && game.riichiDiscardOptions.includes(13) ? "riichi-option" : ""}`}
                disabled={!discardable(13)}
                onClick={() => void game.discard(13)}
              >
                <TileText tile={game.drawnTile} />
              </button>
            )}
          </div>
          {game.melds.length > 0 && (
            <div className="melds">
              {game.melds.map((meld, i) => (
                <span key={i} className="meld">
                  {meld.tiles.map((t, j) => (
                    <TileText key={j} tile={t} />
                  ))}
                  <small>{FROM_LABEL[meld.meldInfo?.from ?? ""] ?? ""}</small>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="actions">
          {game.phase === "playerTurn" && game.pendingTsumo && (
            <button
              className="action-button win"
              onClick={() => game.declareTsumo()}
            >
              ツモ和了
            </button>
          )}
          {game.phase === "playerTurn" &&
            !game.isRiichi &&
            !game.riichiDeclaring &&
            game.riichiDiscardOptions.length > 0 && (
              <button
                className="action-button"
                onClick={() => game.startRiichiDeclaration()}
              >
                リーチ
              </button>
            )}
          {game.riichiDeclaring && (
            <button
              className="action-button"
              onClick={() => game.cancelRiichiDeclaration()}
            >
              リーチ取消
            </button>
          )}
          {game.phase === "callChance" && game.pendingCall && (
            <>
              <span className="ron-info">
                相手{game.pendingCall.from + 1}の捨て牌{" "}
                <TileText tile={game.pendingCall.tile} />
              </span>
              {game.pendingCall.ron && (
                <button
                  className="action-button win"
                  onClick={() => game.declareRon()}
                >
                  ロン
                </button>
              )}
              {game.pendingCall.canPon && (
                <button
                  className="action-button call"
                  onClick={() => void game.callPon()}
                >
                  ポン
                </button>
              )}
              {game.pendingCall.chiOptions.map((option, i) => (
                <button
                  key={i}
                  className="action-button call"
                  onClick={() => void game.callChi(i)}
                >
                  チー（{option[0].toString()} {option[1].toString()}）
                </button>
              ))}
              <button
                className="action-button"
                onClick={() => void game.skipCall()}
              >
                スキップ
              </button>
            </>
          )}
          {game.phase === "finished" && (
            <button
              className="action-button"
              onClick={() => game.startNewGame()}
            >
              次の局へ
            </button>
          )}
        </div>
      </section>

      {game.result && (
        <section className="result">
          {game.result.type === "ryuukyoku" ? (
            <h2>
              流局（{game.result.isPlayerTenpai ? "テンパイ" : "ノーテン"}）
            </h2>
          ) : (
            <>
              <h2>
                {game.result.type === "tsumo"
                  ? "ツモ和了！"
                  : `ロン和了！（相手${(game.result.fromOpponent ?? 0) + 1}から）`}
                　和了牌:{" "}
                {game.result.winningTile && (
                  <TileText tile={game.result.winningTile} />
                )}
              </h2>
              {scoring && (
                <div className="score-detail">
                  <table className="yaku-table">
                    <tbody>
                      {activeYaku.map((yaku, i) => (
                        <tr key={i}>
                          <td>{yaku.name}</td>
                          <td>
                            {yaku.isYakuman ? "役満" : `${yaku.hanValue}翻`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!scoring.scoreResult.isLimitHand && (
                    <div className="fu-detail">
                      符: 基本{scoring.fuResult.breakdown.baseFu}
                      {scoring.fuResult.breakdown.meldsFu > 0 &&
                        ` + 面子${scoring.fuResult.breakdown.meldsFu}`}
                      {scoring.fuResult.breakdown.pairFu > 0 &&
                        ` + 雀頭${scoring.fuResult.breakdown.pairFu}`}
                      {scoring.fuResult.breakdown.waitFu > 0 &&
                        ` + 待ち${scoring.fuResult.breakdown.waitFu}`}
                      {scoring.fuResult.breakdown.winningMethodFu > 0 &&
                        ` + 和了方${scoring.fuResult.breakdown.winningMethodFu}`}
                      {` → ${scoring.getTotalFu()}符`}
                    </div>
                  )}
                  {game.isRiichi && (
                    <div className="fu-detail">
                      裏ドラ表示:{" "}
                      {game.uraDoraIndicators.map((t, i) => (
                        <TileText key={i} tile={t} small />
                      ))}
                    </div>
                  )}
                  <div className="final-score">
                    {scoring.getDisplayString()}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}

export default App;

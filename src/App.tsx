import { useGameStore } from "./game/store";
import { Tile } from "./common/tile";
import "./App.css";

// 各セクションは自分が使う状態だけをセレクタで購読する。
// 状態のうち購読部分が変わったコンポーネントだけが再描画される。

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

function InfoBar() {
  const roundNumber = useGameStore((s) => s.session.roundNumber);
  const totalPoints = useGameStore((s) => s.session.totalPoints);
  const doraIndicators = useGameStore((s) => s.round.doraIndicators);
  const wallCount = useGameStore((s) => s.round.wall.length);
  const turn = useGameStore((s) => s.round.turn);
  const riichi = useGameStore((s) => s.player.riichi);

  return (
    <header className="info-bar">
      <span className="title">シンプル麻雀（役テスト用）</span>
      <span>第{roundNumber}局</span>
      <span>
        ドラ表示:{" "}
        {doraIndicators.map((t, i) => (
          <TileText key={i} tile={t} small />
        ))}
      </span>
      <span>山: {wallCount}枚</span>
      <span>{turn}巡目</span>
      <span>累計: {totalPoints}点</span>
      {riichi.declared && (
        <span className="riichi-badge">
          {riichi.isDouble ? "ダブルリーチ" : "リーチ"}中
        </span>
      )}
    </header>
  );
}

function Opponents() {
  const opponents = useGameStore((s) => s.opponents);

  return (
    <section className="opponents">
      {opponents.map((opponent, i) => (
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
  );
}

function PlayerDiscards() {
  const discards = useGameStore((s) => s.player.discards);

  return (
    <section className="player-discards">
      <span className="opponent-name">自分の捨て牌</span>
      <span className="discards">
        {discards.map((t, i) => (
          <TileText key={i} tile={t} small />
        ))}
      </span>
    </section>
  );
}

function HandInfo() {
  const analysis = useGameStore((s) => s.analysis);
  const phase = useGameStore((s) => s.round.phase);
  const declaring = useGameStore((s) => s.player.riichi.declaring);
  const mustDiscardAfterCall = useGameStore((s) => s.player.mustDiscardAfterCall);

  return (
    <div className="hand-info">
      {analysis.shanten === 0 ? (
        <>
          テンパイ 待ち:{" "}
          {analysis.waitingTiles.map((t, i) => (
            <TileText key={i} tile={t} small />
          ))}
        </>
      ) : (
        `${analysis.shanten}シャンテン`
      )}
      {declaring && <strong>　リーチ宣言: 捨てる牌を選んでください</strong>}
      {phase === "playerTurn" && mustDiscardAfterCall && (
        <strong>　鳴きました: 捨てる牌を選んでください</strong>
      )}
      {phase === "opponentsTurn" && "　相手の番…"}
    </div>
  );
}

function HandTiles() {
  const tiles = useGameStore((s) => s.player.tiles);
  const drawnTile = useGameStore((s) => s.player.drawnTile);
  const melds = useGameStore((s) => s.player.melds);
  const riichi = useGameStore((s) => s.player.riichi);
  const mustDiscardAfterCall = useGameStore((s) => s.player.mustDiscardAfterCall);
  const phase = useGameStore((s) => s.round.phase);
  const discard = useGameStore((s) => s.discard);

  const canDiscardFromDraw =
    phase === "playerTurn" && drawnTile !== null && !riichi.declared;
  const canDiscardAfterCall = phase === "playerTurn" && mustDiscardAfterCall;
  const discardable = (index: number) => {
    if (canDiscardAfterCall) return index < tiles.length;
    if (!canDiscardFromDraw) return false;
    return !riichi.declaring || riichi.discardOptions.includes(index);
  };

  return (
    <div className="hand-row">
      <div className="hand">
        {tiles.map((tile, i) => (
          <button
            key={i}
            className={`tile-button ${riichi.declaring && riichi.discardOptions.includes(i) ? "riichi-option" : ""}`}
            disabled={!discardable(i)}
            onClick={() => void discard(i)}
          >
            <TileText tile={tile} />
          </button>
        ))}
        {drawnTile && (
          <button
            className={`tile-button drawn ${riichi.declaring && riichi.discardOptions.includes(13) ? "riichi-option" : ""}`}
            disabled={!discardable(13)}
            onClick={() => void discard(13)}
          >
            <TileText tile={drawnTile} />
          </button>
        )}
      </div>
      {melds.length > 0 && (
        <div className="melds">
          {melds.map((meld, i) => (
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
  );
}

function Actions() {
  const phase = useGameStore((s) => s.round.phase);
  const pendingTsumo = useGameStore((s) => s.round.pendingTsumo);
  const pendingCall = useGameStore((s) => s.round.pendingCall);
  const riichi = useGameStore((s) => s.player.riichi);
  const melds = useGameStore((s) => s.player.melds);
  const kanOptions = useGameStore((s) => s.kanOptions);
  const declareTsumo = useGameStore((s) => s.declareTsumo);
  const declareRon = useGameStore((s) => s.declareRon);
  const startRiichiDeclaration = useGameStore((s) => s.startRiichiDeclaration);
  const cancelRiichiDeclaration = useGameStore((s) => s.cancelRiichiDeclaration);
  const callPon = useGameStore((s) => s.callPon);
  const callChi = useGameStore((s) => s.callChi);
  const callAnkan = useGameStore((s) => s.callAnkan);
  const callKakan = useGameStore((s) => s.callKakan);
  const callDaiminkan = useGameStore((s) => s.callDaiminkan);
  const skipCall = useGameStore((s) => s.skipCall);
  const startNewRound = useGameStore((s) => s.startNewRound);

  return (
    <div className="actions">
      {phase === "playerTurn" && pendingTsumo && (
        <button className="action-button win" onClick={() => declareTsumo()}>
          ツモ和了
        </button>
      )}
      {phase === "playerTurn" &&
        !riichi.declared &&
        !riichi.declaring &&
        riichi.discardOptions.length > 0 && (
          <button className="action-button" onClick={() => startRiichiDeclaration()}>
            リーチ
          </button>
        )}
      {riichi.declaring && (
        <button className="action-button" onClick={() => cancelRiichiDeclaration()}>
          リーチ取消
        </button>
      )}
      {phase === "playerTurn" &&
        !riichi.declaring &&
        kanOptions.ankan.map((tile, i) => (
          <button
            key={`ankan-${i}`}
            className="action-button call"
            onClick={() => callAnkan(i)}
          >
            カン（{tile.toString()}）
          </button>
        ))}
      {phase === "playerTurn" &&
        !riichi.declaring &&
        kanOptions.kakan.map((meldIndex, i) => (
          <button
            key={`kakan-${i}`}
            className="action-button call"
            onClick={() => callKakan(i)}
          >
            加カン（{melds[meldIndex]?.getTileValue().toString()}）
          </button>
        ))}
      {phase === "callChance" && pendingCall && (
        <>
          <span className="ron-info">
            相手{pendingCall.from + 1}の捨て牌 <TileText tile={pendingCall.tile} />
          </span>
          {pendingCall.ron && (
            <button className="action-button win" onClick={() => declareRon()}>
              ロン
            </button>
          )}
          {pendingCall.canPon && (
            <button className="action-button call" onClick={() => void callPon()}>
              ポン
            </button>
          )}
          {pendingCall.canKan && (
            <button className="action-button call" onClick={() => callDaiminkan()}>
              カン
            </button>
          )}
          {pendingCall.chiOptions.map((option, i) => (
            <button
              key={i}
              className="action-button call"
              onClick={() => void callChi(i)}
            >
              チー（{option[0].toString()} {option[1].toString()}）
            </button>
          ))}
          <button className="action-button" onClick={() => void skipCall()}>
            スキップ
          </button>
        </>
      )}
      {phase === "finished" && (
        <button className="action-button" onClick={() => startNewRound()}>
          次の局へ
        </button>
      )}
    </div>
  );
}

function Result() {
  const result = useGameStore((s) => s.round.result);
  const uraDoraIndicators = useGameStore((s) => s.round.uraDoraIndicators);
  const riichiDeclared = useGameStore((s) => s.player.riichi.declared);

  if (!result) return null;

  const scoring = result.scoring;
  const activeYaku = scoring?.yakuResults.filter((y) => !y.isSuppressed) ?? [];

  return (
    <section className="result">
      {result.type === "ryuukyoku" ? (
        <h2>流局（{result.isPlayerTenpai ? "テンパイ" : "ノーテン"}）</h2>
      ) : (
        <>
          <h2>
            {result.type === "tsumo"
              ? "ツモ和了！"
              : `ロン和了！（相手${(result.fromOpponent ?? 0) + 1}から）`}
            　和了牌: {result.winningTile && <TileText tile={result.winningTile} />}
          </h2>
          {scoring && (
            <div className="score-detail">
              <table className="yaku-table">
                <tbody>
                  {activeYaku.map((yaku, i) => (
                    <tr key={i}>
                      <td>{yaku.name}</td>
                      <td>{yaku.isYakuman ? "役満" : `${yaku.hanValue}翻`}</td>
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
              {riichiDeclared && (
                <div className="fu-detail">
                  裏ドラ表示:{" "}
                  {uraDoraIndicators.map((t, i) => (
                    <TileText key={i} tile={t} small />
                  ))}
                </div>
              )}
              <div className="final-score">{scoring.getDisplayString()}</div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function App() {
  return (
    <div className="table">
      <InfoBar />
      <Opponents />
      <PlayerDiscards />
      <section className="player-area">
        <HandInfo />
        <HandTiles />
        <Actions />
      </section>
      <Result />
    </div>
  );
}

export default App;

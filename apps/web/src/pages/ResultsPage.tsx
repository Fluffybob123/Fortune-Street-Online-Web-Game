import { Link, Navigate, useNavigate } from "react-router-dom";
import {
  calculateNetWorth,
  getPublicView,
  getStandings,
  sharesMarketValueAll,
  totalShopValue,
} from "@fortune-avenue/engine";
import { getSeatDefinition } from "@fortune-avenue/shared";
import { useGameStore } from "../store/gameStore";
import { configFromSetup, draftFromSetup, freshSeed } from "../lib/setup";
import { characterForPlayer } from "../lib/characters";
import { controllerLabel, formatGold, formatNumber } from "../lib/format";
import { SiteFooter, SiteHeader } from "../components/ui/SiteHeader";
import { Avatar } from "../components/art/Avatar";
import { BrandMark, hexToRgba } from "../components/art/Glyphs";
import { SeatMark } from "../components/art/SeatMark";
import { Standee } from "../components/art/Standee";

const CONFETTI_COLORS = ["#d99a2b", "#b23a3a", "#1f5aa6", "#2f7d4b", "#6d3fa0", "#0f766e"];

export function ResultsPage() {
  const navigate = useNavigate();
  const game = useGameStore((state) => state.game);
  const savedAt = useGameStore((state) => state.savedAt);
  const startGame = useGameStore((state) => state.startGame);
  const setSetupDraft = useGameStore((state) => state.setSetupDraft);

  const view = game ? getPublicView(game) : null;

  if (!view) {
    return <Navigate to="/" replace />;
  }
  if (view.phase !== "gameOver") {
    return <Navigate to="/game" replace />;
  }

  const winner = view.players[view.winnerSeat ?? 0] ?? view.players[0]!;
  const winnerDef = getSeatDefinition(winner.seat);
  const winnerCharacter = characterForPlayer(winner);
  const winnerWorth = calculateNetWorth(view, winner.seat);
  const standings = getStandings(view, (seat) => calculateNetWorth(view, seat));
  const target = view.setup.targetNetWorth;
  const humanCount = view.players.filter((player) => player.controller === "human").length;
  const cpuCount = view.players.length - humanCount;
  const finishedLabel = savedAt
    ? new Date(savedAt).toLocaleString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : null;

  const handlePlayAgain = () => {
    startGame(configFromSetup(view.setup, freshSeed()));
    navigate("/game");
  };

  const handleChangeSetup = () => {
    setSetupDraft(draftFromSetup(view.setup));
    navigate("/setup");
  };

  return (
    <div className="min-h-screen">
      <SiteHeader resumeAvailable />

      <main className="mx-auto max-w-5xl px-3 py-4 sm:px-5 sm:py-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="eyebrow">Final Results</p>
            <h1 className="mt-0.5 font-display text-3xl font-black leading-[1.02] tracking-tight sm:text-4xl">
              That&apos;s a wrap!
            </h1>
          </div>
          <p className="text-xs font-bold text-ink-soft">
            {view.board.name} · {view.round} round{view.round === 1 ? "" : "s"}
            {finishedLabel ? ` · Finished ${finishedLabel}` : ""}
          </p>
        </div>

        {/* Winner hero */}
        <section
          aria-labelledby="winner-heading"
          className="relative mt-3 overflow-hidden rounded-2xl border-2 border-ink shadow-story-lg"
          style={{
            backgroundColor: hexToRgba(winnerDef.color, 0.12),
            backgroundImage: `radial-gradient(circle at 12% 20%, ${hexToRgba(winnerDef.color, 0.2)}, transparent 40%), radial-gradient(rgba(43,37,35,0.07) 1px, transparent 1.3px)`,
            backgroundSize: "auto, 20px 20px",
          }}
        >
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            {Array.from({ length: 26 }).map((_, index) => {
              const left = (index * 37 + 11) % 100;
              const top = (index * 23 + 7) % 100;
              const size = 6 + (index % 4) * 3;
              const color = CONFETTI_COLORS[index % CONFETTI_COLORS.length];
              const rotate = (index * 47) % 180;
              return (
                <span
                  key={index}
                  className="absolute block rounded-[2px] border border-ink/30"
                  style={{
                    left: `${left}%`,
                    top: `${top}%`,
                    width: size,
                    height: index % 3 === 0 ? size : Math.max(3, size / 2),
                    backgroundColor: color,
                    transform: `rotate(${rotate}deg)`,
                    opacity: index % 25 === 0 ? 0.35 : 0.8,
                  }}
                />
              );
            })}
          </div>

          <div className="relative grid items-center gap-3 p-4 sm:grid-cols-[1fr_auto] sm:p-5">
            <div className="relative z-10">
              <p className="inline-flex items-center gap-1.5 rounded-full border-2 border-ink bg-marigold px-3 py-1 text-[0.66rem] font-black uppercase tracking-[0.16em] shadow-ink-sm">
                <TrophyIcon /> Champion
              </p>
              <h2 id="winner-heading" className="mt-2 font-display text-3xl font-black leading-[0.98] tracking-tight sm:text-4xl">
                {winner.name} wins!
              </h2>
              <p className="mt-1.5 max-w-xl text-sm font-bold leading-relaxed text-ink-soft">
                Finished with <strong className="tab-num text-ink">{formatGold(winnerWorth)}</strong> net worth against a
                target of {formatGold(target)} after {view.round} round{view.round === 1 ? "" : "s"} on {view.board.name}.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span
                  className="inline-flex items-center gap-1.5 rounded-full border-2 border-ink px-2.5 py-1 text-xs font-black"
                  style={{ backgroundColor: winnerDef.color, color: winnerDef.ink }}
                >
                  <SeatMark seat={winner.seat} size={14} title="" />
                  Seat {winner.seat + 1} · {winnerDef.label} {winnerDef.glyph}
                </span>
                <span className="chip bg-cream">
                  {controllerLabel(winner.controller, winner.difficulty)} · Level {winner.level}
                </span>
                <span className="chip bg-cream">
                  {formatNumber(winnerWorth)} / {formatNumber(target)} G
                </span>
              </div>
            </div>

            <div className="relative mx-auto w-28 sm:mx-0 sm:w-36">
              <div
                className="absolute inset-x-2 bottom-4 top-3 rounded-[45%] border-2 border-ink/20"
                style={{ backgroundColor: hexToRgba(winnerDef.color, 0.22) }}
                aria-hidden="true"
              />
              <Standee character={winnerCharacter} className="relative h-36 w-full sm:h-44" />
              <span className="absolute -right-1 top-2 rotate-[8deg] rounded-full border-2 border-ink bg-cream px-2 py-0.5 text-[0.6rem] font-black uppercase tracking-wider shadow-ink-sm">
                Winner
              </span>
            </div>
          </div>
        </section>

        {/* Game stats */}
        <section aria-label="Game stats" className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: "Board", value: view.board.name },
            { label: "Target", value: formatGold(target) },
            { label: "Rounds", value: String(view.round) },
            { label: "Seats", value: `${view.players.length} total` },
            { label: "Humans / CPU", value: `${humanCount} / ${cpuCount}` },
            { label: "Starting cash", value: formatGold(view.setup.startingCash) },
          ].map((stat) => (
            <div key={stat.label} className="paper-panel px-2.5 py-2">
              <p className="text-[0.58rem] font-extrabold uppercase tracking-wider text-ink-soft">{stat.label}</p>
              <p className="mt-0.5 break-words font-display text-sm font-black leading-tight" title={stat.value}>
                {stat.value}
              </p>
            </div>
          ))}
        </section>

        {/* Final standings */}
        <section aria-labelledby="standings-heading" className="mt-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="eyebrow">Net worth breakdown</p>
              <h2 id="standings-heading" className="font-display text-2xl font-black leading-tight">
                Final standings
              </h2>
            </div>
            <p className="text-xs font-bold text-ink-soft">Ranked by final net worth · bankrupt players last</p>
          </div>

          <ol className="mt-3 space-y-2">
            {standings.map((seat, index) => {
              const player = view.players[seat];
              if (!player) return null;
              const def = getSeatDefinition(player.seat);
              const character = characterForPlayer(player);
              const worth = calculateNetWorth(view, player.seat);
              const shopValue = totalShopValue(view, player.seat);
              const stockValue = sharesMarketValueAll(view, player.seat);
              const shopCount = view.board.tiles.filter(
                (tile) => tile.type === "shop" && view.shopStates[tile.id]?.owner === player.seat,
              ).length;
              const isWinner = player.seat === winner.seat;
              const progress = Math.max(0, Math.min(100, (worth / target) * 100));
              return (
                <li
                  key={player.seat}
                  className={`paper-panel relative overflow-hidden p-3 ${
                    isWinner ? "bg-[#fffdf7]" : ""
                  }`}
                  style={{
                    borderLeftColor: def.color,
                    borderLeftWidth: "8px",
                    ...(isWinner
                      ? { boxShadow: `0 0 0 3px ${hexToRgba(def.color, 0.28)}, 5px 5px 0 0 #2b2523` }
                      : {}),
                  }}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-ink font-display text-base font-black shadow-ink-sm"
                        style={{ backgroundColor: index === 0 ? "#f6d88f" : "#efe3cc" }}
                        aria-label={`Rank ${index + 1}`}
                      >
                        {index + 1}
                      </span>
                      <div className="relative shrink-0">
                        <Avatar character={character} ringColor={def.color} className="h-10 w-10" />
                        <SeatMark
                          seat={player.seat}
                          size={18}
                          title=""
                          className="absolute -bottom-1 -right-1 rounded-full ring-2 ring-cream"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <h3 className="truncate font-display text-lg font-black leading-tight">{player.name}</h3>
                          {isWinner ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-ink bg-marigold px-2 py-0.5 text-[0.6rem] font-black uppercase tracking-wider shadow-[1px_1px_0_#2b2523]">
                              <TrophyIcon /> Winner
                            </span>
                          ) : null}
                          {player.bankrupt ? (
                            <span className="rounded-full border border-brick bg-blush px-2 py-0.5 text-[0.6rem] font-black uppercase tracking-wider text-brick">
                              Bankrupt
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-[0.7rem] font-bold text-ink-soft">
                          Seat {player.seat + 1} · {def.label} {def.glyph} ·{" "}
                          {controllerLabel(player.controller, player.difficulty)} · Level {player.level}
                        </p>
                        <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                          <div className="rounded-lg border border-ink/15 bg-cream/80 px-2 py-1">
                            <p className="text-[0.55rem] font-extrabold uppercase tracking-wider text-ink-soft">Cash</p>
                            <p className="tab-num text-[0.8rem] font-black leading-tight">{formatGold(player.cash)}</p>
                          </div>
                          <div className="rounded-lg border border-ink/15 bg-cream/80 px-2 py-1">
                            <p className="text-[0.55rem] font-extrabold uppercase tracking-wider text-ink-soft">
                              Shops ({shopCount})
                            </p>
                            <p className="tab-num text-[0.8rem] font-black leading-tight">{formatGold(shopValue)}</p>
                          </div>
                          <div className="rounded-lg border border-ink/15 bg-cream/80 px-2 py-1">
                            <p className="text-[0.55rem] font-extrabold uppercase tracking-wider text-ink-soft">Stocks</p>
                            <p className="tab-num text-[0.8rem] font-black leading-tight">{formatGold(stockValue)}</p>
                          </div>
                        </div>
                        <div className="mt-1.5 flex items-center gap-2">
                          <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full border-2 border-ink/50 bg-[#eadbc2]">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${player.bankrupt ? 0 : progress}%`,
                                backgroundColor: def.color,
                              }}
                            />
                          </div>
                          <span className="tab-num shrink-0 text-[0.66rem] font-extrabold text-ink-soft">
                            {player.bankrupt ? "0%" : `${Math.floor(progress)}% of target`}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 rounded-xl border-2 border-ink bg-[#fffaf0] px-3 py-1.5 text-right shadow-[2px_2px_0_#2b2523] sm:min-w-[8.5rem]">
                      <p className="text-[0.58rem] font-extrabold uppercase tracking-wider text-ink-soft">Net worth</p>
                      <p className="tab-num font-display text-xl font-black leading-tight">{formatGold(worth)}</p>
                      <p className="text-[0.62rem] font-bold text-ink-soft">
                        {player.bankrupt ? "Out of the game" : `${formatNumber(worth)} / ${formatNumber(target)} G`}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        {/* Actions */}
        <section aria-label="Next steps" className="parchment-card mt-5 rounded-2xl border-2 border-ink p-4 shadow-story sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <BrandMark size={36} className="shrink-0" />
              <div>
                <h2 className="font-display text-xl font-black leading-tight">What&apos;s next?</h2>
                <p className="mt-0.5 text-xs font-bold text-ink-soft sm:text-sm">
                  Run it back with the same table, tweak the setup, or head home. This finished game stays saved until a
                  new game starts.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/" className="ink-button btn-dark">
                Home
              </Link>
              <button type="button" className="ink-button btn-secondary" onClick={handleChangeSetup}>
                Change Setup
              </button>
              <button type="button" className="ink-button btn-primary" onClick={handlePlayAgain} data-autofocus>
                Play Again
              </button>
            </div>
          </div>
          <p className="mt-3 text-[0.68rem] font-bold text-ink-soft">
            Play Again keeps the same board, seats, controllers, and house rules, and chooses a fresh seed. Change Setup
            opens the setup screen with these table settings filled in.
          </p>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

function TrophyIcon() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true">
      <path d="M6 2.5 H14 V8.5 C14 11.3 12.3 13 10 13 C7.7 13 6 11.3 6 8.5 Z" fill="#fffaf0" stroke="#2b2523" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M10 13 V16.5 M7 17 H13" stroke="#2b2523" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M6 5 H3.2 V7.2 C3.2 8.8 4.5 9.5 6 9.5 M14 5 H16.8 V7.2 C16.8 8.8 15.5 9.5 14 9.5" fill="none" stroke="#2b2523" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

import { Link } from "react-router-dom";
import {
  BUILT_IN_BOARDS,
  STARTER_CHARACTERS,
  getSeatDefinition,
} from "@fortune-avenue/shared";
import { getPublicView } from "@fortune-avenue/engine";
import { useGameStore } from "../store/gameStore";
import { SiteFooter, SiteHeader } from "../components/ui/SiteHeader";
import { TownHeroArt, StorySwirl } from "../components/art/TownArt";
import { BrandMark, hexToRgba } from "../components/art/Glyphs";
import { SeatMark } from "../components/art/SeatMark";
import { Standee } from "../components/art/Standee";
import { BoardThumbnail } from "../components/art/BoardThumbnail";
import { formatGold, formatNumber } from "../lib/format";

function SavedGameStrip() {
  const game = useGameStore((state) => state.game);
  const savedAt = useGameStore((state) => state.savedAt);
  if (!game) return null;
  const view = getPublicView(game);
  const finished = view.phase === "gameOver";
  const winner = view.winnerSeat !== null ? view.players[view.winnerSeat] : null;
  const savedLabel = savedAt
    ? new Date(savedAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    : null;

  return (
    <section aria-label="Saved local game" className="mx-auto mt-4 max-w-5xl px-4 sm:px-6">
      <div className="parchment-card relative overflow-hidden rounded-xl border-2 border-ink bg-cream p-3.5 shadow-story sm:p-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-ink shadow-ink-sm"
            style={{ backgroundColor: finished ? "#dcebd5" : "#f6d88f" }}
            aria-hidden="true"
          >
            {finished ? (
              <svg viewBox="0 0 32 32" className="h-8 w-8">
                <path d="M9 5 H23 V14 C23 18 20.5 20 16 20 C11.5 20 9 18 9 14 Z" fill="#fffaf0" stroke="#2b2523" strokeWidth="2" strokeLinejoin="round" />
                <path d="M16 20 V26 M11 26 H21" stroke="#2b2523" strokeWidth="2.2" strokeLinecap="round" />
                <path d="M9 8 H5 V11 C5 13.5 7 14.5 9 14.5 M23 8 H27 V11 C27 13.5 25 14.5 23 14.5" fill="none" stroke="#2b2523" strokeWidth="2" strokeLinejoin="round" />
              </svg>
            ) : (
              <BrandMark size={30} />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="eyebrow">{finished ? "Finished game saved" : "Saved game on this device"}</p>
            <h2 className="font-display text-lg font-black leading-tight sm:text-xl">
              {finished && winner ? `${winner.name} won on ${view.board.name}` : `${view.board.name} · Round ${view.round}`}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-bold text-ink-soft">
              <span className="inline-flex flex-wrap items-center gap-1">
                {view.players.map((player) => (
                  <SeatMark key={player.seat} seat={player.seat} size={15} title={player.name} />
                ))}
                <span className="ml-0.5">{view.players.map((player) => player.name.split(" ")[0]).join(" · ")}</span>
              </span>
              {savedLabel ? <span>· Saved {savedLabel}</span> : null}
              <span>· {finished ? "Complete" : "In progress"}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {finished ? (
              <Link to="/results" className="ink-button btn-secondary">
                View final results
              </Link>
            ) : null}
            <Link to="/game" className="ink-button btn-primary">
              Resume Local Game
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

const HOW_IT_PLAYS = [
  {
    step: "01",
    title: "Roll and roam",
    body: "Roll one die and travel the avenue. At a fork, pick your path. Passing the Bank or a suit tile counts.",
  },
  {
    step: "02",
    title: "Build your corner",
    body: "Buy unowned shops, invest in your own, or pay a rival's fee first and then buy out the shop for five times its value.",
  },
  {
    step: "03",
    title: "Collect, promote, win",
    body: "Gather all four suits and return to the Bank to promote for a salary. Reach the net worth target to win.",
  },
];

export function HomePage() {
  const game = useGameStore((state) => state.game);
  const savedComplete = game ? getPublicView(game).phase === "gameOver" : false;

  return (
    <div className="min-h-screen">
      <SiteHeader resumeAvailable={!!game} />

      <main>
        <section className="relative overflow-hidden">
          <div className="hero-sun pointer-events-none absolute -right-24 -top-24 h-[28rem] w-[28rem] rounded-full opacity-70" aria-hidden="true" />
          <div className="relative mx-auto grid max-w-[1400px] items-center gap-6 px-4 pb-6 pt-5 sm:px-6 sm:pt-8 lg:grid-cols-[1.02fr_1fr] lg:gap-8 lg:pb-8">
            <div>
              <p className="eyebrow inline-flex items-center gap-2 rounded-full border-2 border-ink/80 bg-cream px-3 py-1 text-ink shadow-ink-sm">
                <span className="inline-block h-2 w-2 rounded-full bg-brick" aria-hidden="true" />
                Stage 1 · Local hot-seat edition
              </p>
              <h1 className="mt-2.5 font-display text-3xl font-black leading-[1] tracking-tight sm:text-4xl lg:text-[3.2rem]">
                A storybook market game of{" "}
                <span className="relative inline-block text-harbor">
                  shops, suits
                  <svg viewBox="0 0 220 14" className="absolute -bottom-2 left-0 h-3 w-full" preserveAspectRatio="none" aria-hidden="true">
                    <path d="M3 9 C48 3 102 12 150 6 C178 3 202 6 217 5" fill="none" stroke="#d99a2b" strokeWidth="5" strokeLinecap="round" />
                  </svg>
                </span>{" "}
                &amp; sharp deals.
              </h1>
              <p className="mt-3 max-w-xl text-sm font-semibold leading-relaxed text-ink-soft sm:text-base">
                Fortune Avenue is a roll-and-move board game for 2–4 players. Play with friends around one screen, add CPU
                rivals, and build a little business empire on four hand-drawn avenues.
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                {game && !savedComplete ? (
                  <>
                    <Link to="/game" className="ink-button btn-primary px-5 py-2.5 text-sm">
                      Resume Local Game
                    </Link>
                    <Link to="/setup" className="ink-button btn-secondary px-4 py-2.5 text-sm">
                      Start Local Game
                    </Link>
                  </>
                ) : (
                  <>
                    <Link to="/setup" className="ink-button btn-primary px-5 py-2.5 text-sm">
                      Start Local Game
                    </Link>
                    {game && savedComplete ? (
                      <Link to="/results" className="ink-button btn-secondary px-4 py-2.5 text-sm">
                        View Final Results
                      </Link>
                    ) : null}
                  </>
                )}
                <Link to="/how-to-play" className="link-underline px-2 py-2 text-sm">
                  How to Play
                </Link>
              </div>

              <ul className="mt-4 flex flex-wrap gap-2" aria-label="Game facts">
                {["2–4 players", "Human + CPU seats", "4 built-in boards", "Autosaves locally", "Original SVG art"].map((fact) => (
                  <li key={fact} className="chip bg-cream text-xs">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-marigold" aria-hidden="true" />
                    {fact}
                  </li>
                ))}
              </ul>
            </div>

            <div className="relative">
              <div className="absolute -inset-2 -rotate-1 rounded-[2rem] border-2 border-dashed border-ink/25 bg-[#f9ead0]/70" aria-hidden="true" />
              <TownHeroArt className="relative drop-shadow-[0_10px_0_rgba(43,37,35,0.12)]" />
              <div className="absolute -bottom-4 left-4 hidden rotate-[-2deg] rounded-xl border-2 border-ink bg-cream px-3 py-2 shadow-ink-sm sm:block">
                <p className="text-[0.6rem] font-black uppercase tracking-[0.16em] text-ink-soft">Tonight&apos;s goal</p>
                <p className="font-display text-sm font-black leading-tight">First to the net worth target wins</p>
              </div>
            </div>
          </div>
        </section>

        <SavedGameStrip />

        <section className="mx-auto max-w-[1400px] px-4 pt-8 sm:px-6" aria-labelledby="boards-heading">
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <p className="eyebrow">Choose your avenue</p>
              <h2 id="boards-heading" className="font-display text-2xl font-black leading-tight sm:text-3xl">
                Four built-in boards
              </h2>
              <p className="mt-1.5 max-w-2xl text-sm font-semibold text-ink-soft">
                Each board is a complete original map with its own loop or shortcut, districts, shops, and branches.
                Pick one on the setup screen, or start with any card below.
              </p>
            </div>
            <StorySwirl className="h-8 w-28 shrink-0 text-marigold" />
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {BUILT_IN_BOARDS.map((board, index) => {
              const shopCount = board.tiles.filter((tile) => tile.type === "shop").length;
              const themeColor = board.districts[0]?.color ?? "#9a5b17";
              return (
                <article
                  key={board.id}
                  className="paper-panel flex flex-col overflow-hidden transition duration-150 hover:-translate-y-1 hover:shadow-story-lg"
                >
                  <div className="grid gap-2.5 p-3 sm:grid-cols-[1.05fr_1fr] sm:gap-3">
                    <div className="relative">
                      <BoardThumbnail board={board} />
                      <span className="absolute left-2 top-2 rounded-full border border-ink bg-cream/95 px-2 py-0.5 font-display text-[0.65rem] font-black">
                        Board {String(index + 1).padStart(2, "0")}
                      </span>
                    </div>
                    <div className="flex min-w-0 flex-col">
                      <p
                        className="text-[0.64rem] font-black uppercase tracking-[0.16em]"
                        style={{ color: themeColor }}
                      >
                        {board.theme}
                      </p>
                      <h3 className="mt-0.5 font-display text-xl font-black leading-tight">{board.name}</h3>
                      <p className="mt-1 text-xs font-semibold leading-snug text-ink-soft sm:text-sm">{board.description}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="chip">{board.tiles.length} tiles</span>
                        <span className="chip">{board.districts.length} districts</span>
                        <span className="chip">{shopCount} shops</span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5" aria-label={`${board.name} districts`}>
                        {board.districts.map((district) => (
                          <span
                            key={district.id}
                            className="inline-flex items-center gap-1 rounded-full border border-ink/20 py-0.5 pl-1 pr-2 text-[0.66rem] font-extrabold"
                            style={{ backgroundColor: hexToRgba(district.color, 0.12) }}
                            title={district.name}
                          >
                            <span
                              className="inline-block h-2.5 w-2.5 rounded-full border border-ink/60"
                              style={{ backgroundColor: district.color }}
                              aria-hidden="true"
                            />
                            {district.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t-2 border-ink/10 bg-[#f8eddb] px-3 py-2">
                    <p className="text-xs font-extrabold text-ink-soft">
                      Start {formatGold(board.startingCash)} · Target {formatGold(board.targetNetWorth)}
                    </p>
                    <Link to={`/setup?board=${board.id}`} className="ink-button btn-secondary px-3 py-1.5 text-xs">
                      Play on {board.name}
                      <span aria-hidden="true">→</span>
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section className="mx-auto max-w-[1400px] px-4 pt-9 sm:px-6" aria-labelledby="turn-heading">
          <div className="rounded-2xl border-2 border-ink bg-ink px-4 py-5 text-cream shadow-story-lg sm:px-6">
            <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-end">
              <div>
                <p className="text-[0.7rem] font-extrabold uppercase tracking-[0.18em] text-marigold">How a turn feels</p>
                <h2 id="turn-heading" className="mt-1 font-display text-2xl font-black leading-tight text-cream sm:text-3xl">
                  Simple to start. Plenty to scheme about.
                </h2>
              </div>
              <Link to="/how-to-play" className="inline-flex items-center gap-1.5 text-sm font-extrabold text-marigold underline decoration-marigold/60 decoration-2 underline-offset-4 hover:text-cream">
                Read the full rules <span aria-hidden="true">→</span>
              </Link>
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              {HOW_IT_PLAYS.map((item) => (
                <div key={item.step} className="rounded-xl border border-cream/20 bg-[#3a322e] p-3.5">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border-2 border-marigold bg-marigold/15 font-display text-sm font-black text-marigold">
                    {item.step}
                  </span>
                  <h3 className="mt-2 font-display text-lg font-black text-cream">{item.title}</h3>
                  <p className="mt-1 text-xs font-semibold leading-relaxed text-cream/75 sm:text-sm">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1400px] px-4 pt-9 sm:px-6" aria-labelledby="starters-heading">
          <div className="text-center">
            <p className="eyebrow">Four original starters</p>
            <h2 id="starters-heading" className="mt-1 font-display text-2xl font-black leading-tight sm:text-3xl">
              Meet your market neighbours
            </h2>
            <p className="mx-auto mt-1.5 max-w-2xl text-sm font-semibold text-ink-soft">
              Every seat picks a different starter character. Human seats are controlled by the people at your screen;
              CPU seats use the Easy, Normal, or Hard rival.
            </p>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {STARTER_CHARACTERS.map((starter, index) => {
              const seat = getSeatDefinition(index);
              return (
                <article
                  key={starter.id}
                  className="paper-panel relative flex flex-col items-center overflow-hidden px-3 pb-3 pt-4 text-center"
                >
                  <div
                    className="absolute inset-x-0 top-0 h-24 opacity-70"
                    style={{
                      background: `radial-gradient(circle at 50% 20%, ${hexToRgba(seat.color, 0.3)}, transparent 70%)`,
                    }}
                    aria-hidden="true"
                  />
                  <div className="relative h-28 w-20">
                    <Standee character={starter.character} decorative className="h-full w-full" />
                  </div>
                  <span
                    className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-ink px-2.5 py-0.5 text-[0.65rem] font-black uppercase tracking-wide"
                    style={{ backgroundColor: seat.color, color: seat.ink }}
                  >
                    <SeatMark seat={index} size={13} title="" />
                    {seat.label} {seat.glyph}
                  </span>
                  <h3 className="mt-1.5 font-display text-lg font-black leading-tight">{starter.character.name}</h3>
                  <p className="mt-0.5 text-[0.68rem] font-bold text-ink-soft">
                    {[
                      "Runs the stationery stall",
                      "Grows the greenest storefronts",
                      "Keeps the harbour books",
                      "Trades in bright ideas",
                    ][index] ?? "Ready to make a deal"}
                  </p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-4 pt-9 sm:px-6">
          <div className="parchment-card flex flex-col items-center gap-3 rounded-2xl border-2 border-ink px-5 py-6 text-center shadow-story sm:px-8">
            <BrandMark size={44} />
            <h2 className="font-display text-2xl font-black leading-tight sm:text-3xl">The avenue is open.</h2>
            <p className="max-w-xl text-sm font-semibold text-ink-soft sm:text-base">
              Set the table, pick your starters, and take the first roll. Everything runs in your browser and saves on
              this device.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link to="/setup" className="ink-button btn-primary px-5 py-2.5 text-sm">
                Start Local Game
              </Link>
              <Link to="/how-to-play" className="ink-button btn-secondary px-4 py-2.5 text-sm">
                How to Play
              </Link>
            </div>
            <p className="text-xs font-bold text-ink-soft">
              Built-in boards: {BUILT_IN_BOARDS.map((board) => board.name).join(" · ")} · Target examples from{" "}
              {formatNumber(BUILT_IN_BOARDS[0]?.targetNetWorth ?? 12_000)} G
            </p>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import {
  getBotAction,
  getDefaultAction,
  getPublicView,
  type GameAction,
} from "@fortune-avenue/engine";
import { useGameStore } from "../store/gameStore";
import { configFromSetup, freshSeed } from "../lib/setup";
import { BrandMark } from "../components/art/Glyphs";
import { ActionBanner } from "../components/game/ActionBanner";
import { GameBoard } from "../components/game/GameBoard";
import { PlayerPanel } from "../components/game/PlayerPanel";
import { DistrictPanel } from "../components/game/DistrictPanel";
import { EventLog } from "../components/game/EventLog";
import {
  AbandonConfirmDialog,
  GameDialogs,
  GameOverDialog,
  ManagePropertiesDialog,
  StockSellDialog,
} from "../components/game/GameDialogs";

const HOP_MS = 260;
const HOP_TAIL_MS = 200;

function logicalPositions(view: { players: { seat: number; position: string }[] }): Record<number, string> {
  const next: Record<number, string> = {};
  for (const player of view.players) next[player.seat] = player.position;
  return next;
}

function samePositions(a: Record<number, string>, b: Record<number, string>): boolean {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => a[Number(key)] === b[Number(key)]);
}

type ErrorToast = { id: number; message: string };

export function GamePage() {
  const navigate = useNavigate();
  const game = useGameStore((state) => state.game);
  const savedAt = useGameStore((state) => state.savedAt);
  const startGame = useGameStore((state) => state.startGame);
  const dispatch = useGameStore((state) => state.dispatch);
  const abandonGame = useGameStore((state) => state.abandonGame);

  const view = useMemo(() => (game ? getPublicView(game) : null), [game]);

  const [visualPositions, setVisualPositions] = useState<Record<number, string>>(() =>
    game ? logicalPositions(game) : {},
  );
  const [animatingSeat, setAnimatingSeat] = useState<number | null>(null);
  const [hopTick, setHopTick] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);
  const [errorToast, setErrorToast] = useState<ErrorToast | null>(null);
  const [showAbandon, setShowAbandon] = useState(false);
  const [showStockSell, setShowStockSell] = useState(false);
  const [showManageProperties, setShowManageProperties] = useState(false);

  // The movement path already present on mount (a resumed save) counts as animated.
  const lastAnimRef = useRef<{ seq: number; length: number }>({
    seq: view?.movement?.seq ?? 0,
    length: view?.movement?.path.length ?? 0,
  });

  // Hop animation: walk newly appended movement path tiles one by one before the next choice.
  useLayoutEffect(() => {
    if (!view) return;

    if (view.phase === "awaitRoll" || view.phase === "awaitDirection" || !view.movement) {
      const next = logicalPositions(view);
      lastAnimRef.current = {
        seq: view.movement?.seq ?? lastAnimRef.current.seq,
        length: view.movement?.path.length ?? 0,
      };
      setVisualPositions((previous) => (samePositions(previous, next) ? previous : next));
      setIsAnimating(false);
      setAnimatingSeat(null);
      return;
    }

    const movement = view.movement;
    let last = lastAnimRef.current;
    if (movement.seq !== last.seq) {
      last = { seq: movement.seq, length: 1 };
      lastAnimRef.current = last;
    }

    const startIndex = last.length;
    if (movement.path.length <= startIndex) {
      setIsAnimating(false);
      setAnimatingSeat(null);
      return;
    }

    const steps = movement.path.slice(startIndex);
    const seat = movement.seat;
    const startTile = movement.path[startIndex - 1] ?? movement.path[0];
    if (!startTile) {
      setIsAnimating(false);
      setAnimatingSeat(null);
      return;
    }

    setVisualPositions((previous) => (previous[seat] === startTile ? previous : { ...previous, [seat]: startTile }));
    setIsAnimating(true);
    setAnimatingSeat(seat);

    const timers: number[] = [];
    let cancelled = false;

    steps.forEach((tileId, index) => {
      timers.push(
        window.setTimeout(() => {
          if (cancelled) return;
          lastAnimRef.current = { seq: movement.seq, length: startIndex + index + 1 };
          setVisualPositions((previous) => ({ ...previous, [seat]: tileId }));
          setHopTick((tick) => tick + 1);
        }, (index + 1) * HOP_MS),
      );
    });

    timers.push(
      window.setTimeout(() => {
        if (cancelled) return;
        setIsAnimating(false);
        setAnimatingSeat(null);
      }, steps.length * HOP_MS + HOP_TAIL_MS),
    );

    return () => {
      cancelled = true;
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [view]);

  // CPU turns: wait for animation and a short thinking pause, then dispatch the bot's choice.
  // The loop pauses while the abandon confirmation is open so the game cannot move on behind it.
  useEffect(() => {
    if (!view || view.phase === "gameOver" || isAnimating || showAbandon) return;
    const active = view.players[view.activeSeat];
    if (!active || active.controller === "human") return;

    const delay = active.difficulty === "easy" ? 720 : active.difficulty === "hard" ? 480 : 600;
    const seat = active.seat;

    const timer = window.setTimeout(() => {
      const current = useGameStore.getState().game;
      if (!current) return;
      const currentView = getPublicView(current);
      if (currentView.phase === "gameOver" || currentView.activeSeat !== seat) return;
      const currentPlayer = currentView.players[seat];
      if (!currentPlayer || currentPlayer.controller === "human") return;

      const chosen =
        getBotAction(current, seat, currentPlayer.difficulty ?? "normal") ??
        getDefaultAction(currentView, seat);
      if (!chosen) return;

      let result = dispatch(chosen);
      if (!result.ok) {
        const fallback = getDefaultAction(currentView, seat);
        if (fallback) result = dispatch(fallback);
      }
      if (!result.ok) {
        setErrorToast({ id: Date.now(), message: `CPU could not act: ${result.error.message}` });
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [view, isAnimating, showAbandon, dispatch]);

  useEffect(() => {
    if (!errorToast) return;
    const timer = window.setTimeout(() => setErrorToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [errorToast]);

  const canSellBeforeRoll = Boolean(
    view && view.phase === "awaitRoll" && view.players[view.activeSeat]?.controller === "human" && !isAnimating,
  );
  const canManageBeforeRoll = Boolean(
    view &&
      (view.phase === "awaitRoll" || view.phase === "awaitDirection") &&
      view.players[view.activeSeat]?.controller === "human" &&
      !isAnimating,
  );

  // The pre-roll dialogs are only valid while a human is waiting to roll.
  useEffect(() => {
    if (!canSellBeforeRoll) setShowStockSell(false);
    if (!canManageBeforeRoll) setShowManageProperties(false);
  }, [canSellBeforeRoll, canManageBeforeRoll]);

  const reportError = useCallback((message: string) => {
    setErrorToast({ id: Date.now(), message });
  }, []);

  const handleAction = useCallback(
    (action: GameAction) => {
      if (isAnimating) return;
      const result = dispatch(action);
      if (!result.ok) {
        reportError(result.error.message);
      } else {
        setErrorToast(null);
      }
    },
    [dispatch, isAnimating, reportError],
  );

  const handleChooseExit = useCallback(
    (exit: string) => {
      if (!view) return;
      handleAction({ type: "chooseExit", seat: view.activeSeat, exit });
    },
    [handleAction, view],
  );

  const handleAbandon = useCallback(() => {
    abandonGame();
    setShowAbandon(false);
    setErrorToast(null);
    navigate("/", { replace: true });
  }, [abandonGame, navigate]);

  const handlePlayAgain = useCallback(() => {
    if (!view) return;
    startGame(configFromSetup(view.setup, freshSeed()));
    setErrorToast(null);
    setShowAbandon(false);
    setShowStockSell(false);
    setShowManageProperties(false);
    setIsAnimating(false);
    setAnimatingSeat(null);
    lastAnimRef.current = { seq: 0, length: 0 };
  }, [startGame, view]);

  if (!view) {
    return <Navigate to="/" replace />;
  }

  const activePlayer = view.players[view.activeSeat]!;
  const activeTileId = visualPositions[view.activeSeat] ?? activePlayer.position;
  const humans = view.players.filter((player) => player.controller === "human").length;
  const lastSavedLabel = savedAt
    ? new Date(savedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    : null;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b-2 border-ink/80 bg-cream/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-1.5 sm:px-4">
          <Link to="/" className="group flex items-center gap-2" aria-label="Fortune Avenue home">
            <BrandMark size={30} className="shrink-0 transition group-hover:-rotate-3" />
            <span className="font-display text-base font-black leading-none tracking-tight">Fortune Avenue</span>
          </Link>
          <span className="hidden h-6 w-px bg-ink/20 sm:block" aria-hidden="true" />
          <div className="flex flex-wrap items-center gap-1.5 text-[0.68rem] font-extrabold">
            <span className="hidden rounded-full border border-ink/30 bg-[#fffaf0] px-2.5 py-1 sm:inline">{view.board.name}</span>
            <span className="hidden rounded-full border border-ink/30 bg-[#fffaf0] px-2 py-0.5 sm:inline sm:px-2.5 sm:py-1">Round {view.round}</span>
            <span
              className="hidden items-center gap-1 rounded-full border border-fern/40 bg-[#e4f0de] px-2.5 py-1 text-[#1f6039] sm:inline-flex"
              title={lastSavedLabel ? `Last autosaved at ${lastSavedLabel}` : "Progress autosaves in this browser"}
            >
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-fern" aria-hidden="true" />
              Autosaved
            </span>
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <Link to="/how-to-play" className="ink-button btn-secondary px-2.5 py-1 text-[0.68rem] sm:px-3 sm:py-1.5 sm:text-xs">
              <span className="sm:hidden">Rules</span>
              <span className="hidden sm:inline">How to Play</span>
            </Link>
            {view.phase !== "gameOver" ? (
              <button
                type="button"
                className="ink-button btn-secondary px-2.5 py-1 text-[0.68rem] sm:px-3 sm:py-1.5 sm:text-xs"
                onClick={() => setShowAbandon(true)}
                disabled={isAnimating}
              >
                <span className="sm:hidden">Abandon</span>
                <span className="hidden sm:inline">Abandon game</span>
              </button>
            ) : null}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] px-2 py-2.5 sm:px-4">
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_350px]">
          <div className="min-w-0">
            <ActionBanner
              view={view}
              isAnimating={isAnimating}
              animatingSeat={animatingSeat}
              onAction={handleAction}
              busy={isAnimating}
              onSellStocks={() => setShowStockSell(true)}
              onManageProperties={canManageBeforeRoll ? () => setShowManageProperties(true) : undefined}
            />
            <GameBoard
              view={view}
              visualPositions={visualPositions}
              animatingSeat={animatingSeat}
              hopTick={hopTick}
              activeTileId={activeTileId}
              isAnimating={isAnimating}
              onChooseExit={handleChooseExit}
            />
            <p className="mt-1.5 px-1 text-[0.68rem] font-bold text-ink-soft">
              Tap the highlighted exit tile or use the exit buttons above when you must choose a path. Tile badges show
              Buy/Build prices for unowned shops and plots, and Rent/Fee for owned ones. Landing on an Arcade tile starts one of
              four random minigames; arcade cards can also start them. Before you roll, use Manage properties to renovate a
              plot building or start an auction. Hover or focus a tile for details. On a narrow screen, swipe the board
              sideways to see all tiles.
            </p>
          </div>

          <aside className="min-w-0 space-y-3" aria-label="Players, districts, and event log">
            <section aria-label="Players">
              <div className="mb-1.5 flex items-center justify-between px-1">
                <h2 className="font-display text-lg font-black leading-tight">Players</h2>
                <span className="text-[0.68rem] font-extrabold text-ink-soft">
                  {humans} human · {view.players.length - humans} CPU
                </span>
              </div>
              <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-1">
                {view.players.map((player) => (
                  <PlayerPanel key={player.seat} view={view} player={player} />
                ))}
              </div>
            </section>
            <DistrictPanel view={view} />
            <EventLog view={view} />
          </aside>
        </div>
      </main>

      {!isAnimating && view.phase !== "gameOver" ? (
        <GameDialogs view={view} busy={isAnimating} onAction={handleAction} />
      ) : null}

      {activePlayer.controller === "human" ? (
        <ManagePropertiesDialog
          open={showManageProperties && canManageBeforeRoll}
          view={view}
          player={activePlayer}
          busy={isAnimating}
          onAction={handleAction}
          onClose={() => setShowManageProperties(false)}
        />
      ) : null}

      {activePlayer.controller === "human" ? (
        <StockSellDialog
          open={showStockSell && canSellBeforeRoll}
          view={view}
          player={activePlayer}
          busy={isAnimating}
          onAction={handleAction}
          onClose={() => setShowStockSell(false)}
        />
      ) : null}

      {!isAnimating && view.phase === "gameOver" ? (
        <GameOverDialog
          view={view}
          onViewResults={() => navigate("/results")}
          onPlayAgain={handlePlayAgain}
          onHome={() => navigate("/")}
        />
      ) : null}

      <AbandonConfirmDialog open={showAbandon} onCancel={() => setShowAbandon(false)} onConfirm={handleAbandon} />

      {errorToast ? (
        <div
          role="alert"
          className="fixed bottom-4 left-1/2 z-[70] flex w-[min(92vw,560px)] -translate-x-1/2 items-start gap-3 rounded-2xl border-2 border-brick bg-[#fff5ef] px-4 py-3 shadow-ink"
        >
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-blush text-xs font-black text-brick">
            !
          </span>
          <p className="min-w-0 flex-1 text-sm font-bold leading-snug text-ink">{errorToast.message}</p>
          <button
            type="button"
            className="shrink-0 rounded-full border border-ink/30 bg-cream px-2 py-0.5 text-xs font-extrabold hover:bg-[#f6e8cf]"
            onClick={() => setErrorToast(null)}
          >
            Dismiss
          </button>
        </div>
      ) : null}
    </div>
  );
}

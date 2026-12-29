import type { CSSProperties, ReactNode } from "react";
import {
  describeTile,
  findTile,
  getLegalActions,
  movementExits,
  tileDisplayName,
  type GameAction,
  type PublicGameView,
} from "@fortune-avenue/engine";
import { getSeatDefinition } from "@fortune-avenue/shared";
import { Avatar } from "../art/Avatar";
import { SeatMark } from "../art/SeatMark";
import { characterForPlayer } from "../../lib/characters";
import { controllerLabel, phaseWaitingLabel } from "../../lib/format";

const PIP_POSITIONS: Record<number, [number, number][]> = {
  1: [[28, 28]],
  2: [
    [17, 17],
    [39, 39],
  ],
  3: [
    [17, 17],
    [28, 28],
    [39, 39],
  ],
  4: [
    [17, 17],
    [39, 17],
    [17, 39],
    [39, 39],
  ],
  5: [
    [17, 17],
    [39, 17],
    [28, 28],
    [17, 39],
    [39, 39],
  ],
  6: [
    [17, 16],
    [39, 16],
    [17, 28],
    [39, 28],
    [17, 40],
    [39, 40],
  ],
};

export function DieFace({ value, size = 54, rolling = false }: { value: number; size?: number; rolling?: boolean }) {
  const pips = PIP_POSITIONS[value] ?? [];
  return (
    <svg
      viewBox="0 0 56 56"
      width={size}
      height={size}
      role="img"
      aria-label={value > 0 ? `Die showing ${value}` : "Die ready to roll"}
      className={rolling ? "animate-float-slow" : undefined}
      style={{ display: "block", flex: "none", filter: "drop-shadow(2px 2px 0 rgba(43,37,35,0.35))" }}
    >
      <rect x="3" y="3" width="50" height="50" rx="13" fill="#fffaf0" stroke="#2b2523" strokeWidth="3" />
      <rect x="8" y="8" width="40" height="40" rx="9" fill="none" stroke="#e3cfae" strokeWidth="2" />
      {value > 0 ? (
        pips.map(([cx, cy], index) => <circle key={index} cx={cx} cy={cy} r="4.6" fill="#2b2523" />)
      ) : (
        <text
          x="28"
          y="38"
          textAnchor="middle"
          fontFamily="Fraunces, Georgia, serif"
          fontWeight="900"
          fontSize="28"
          fill="#b9a78d"
        >
          ?
        </text>
      )}
    </svg>
  );
}

type ActionBannerProps = {
  view: PublicGameView;
  isAnimating: boolean;
  animatingSeat: number | null;
  onAction: (action: GameAction) => void;
  busy: boolean;
  onSellStocks?: () => void;
  onManageProperties?: () => void;
};

export function ActionBanner({
  view,
  isAnimating,
  animatingSeat,
  onAction,
  busy,
  onSellStocks,
  onManageProperties,
}: ActionBannerProps) {
  const active = view.players[view.activeSeat]!;
  const def = getSeatDefinition(active.seat);
  const character = characterForPlayer(active);
  const human = active.controller === "human";
  const movement = view.movement;
  const ownMovement = movement && movement.seat === active.seat ? movement : null;
  const showRoll = ownMovement && view.phase !== "awaitRoll" && view.phase !== "awaitDirection" ? ownMovement.roll : 0;
  const movingNow = isAnimating && animatingSeat === active.seat;
  const currentTile = findTile(view.board, active.position);
  const currentLabel = currentTile ? tileDisplayName(currentTile) : "current tile";
  const hasShares = Object.values(active.shares).some((count) => count > 0);
  const directionActions =
    view.phase === "awaitDirection" && human
      ? getLegalActions(view, active.seat).filter(
          (action): action is Extract<GameAction, { type: "chooseDirection" }> => action.type === "chooseDirection",
        )
      : [];
  const exitActions =
    view.phase === "awaitExit" && human
      ? getLegalActions(view, active.seat).filter(
          (action): action is Extract<GameAction, { type: "chooseExit" }> => action.type === "chooseExit",
        )
      : [];

  const bannerStyle: CSSProperties = {
    borderLeftColor: def.color,
    borderLeftWidth: "8px",
  };

  const winner = view.winnerSeat !== null ? view.players[view.winnerSeat] : null;

  let headline = "";
  let body: ReactNode = null;

  if (view.phase === "gameOver" && winner) {
    headline = `${winner.name} wins the game!`;
    body = <p className="text-sm font-semibold text-ink-soft">The final standings are ready.</p>;
  } else if (movingNow) {
    headline = `${active.name} is on the move`;
    body = (
      <p className="text-sm font-semibold text-ink-soft">
        Hopping tile by tile{movement && movement.seat === active.seat ? ` · rolled ${movement.roll}` : ""}…
      </p>
    );
  } else if (view.phase === "awaitDirection") {
    if (human) {
      headline = "Choose your direction";
      body = (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-ink-soft">
            Pick forward or backward before you roll. You can choose direction at the start, after landing on the Bank,
            after a warp, or from a turning-point card.
          </p>
          <div className="flex flex-wrap gap-2">
            {directionActions.map((action) => {
              const next = currentTile ? movementExits(view.board, currentTile.id, action.direction) : [];
              const names = next
                .slice(0, 2)
                .map((tileId) => describeTile(view, tileId))
                .join(" or ");
              return (
                <button
                  key={action.direction}
                  type="button"
                  className={`ink-button ${action.direction === "forward" ? "btn-harbor" : "btn-secondary"} text-left`}
                  onClick={() => onAction(action)}
                  disabled={busy || isAnimating}
                >
                  <span className="flex flex-col items-start gap-0.5">
                    <span className="text-[0.6rem] font-black uppercase tracking-wider opacity-80">
                      {action.direction === "forward" ? "Forward" : "Turn around"}
                    </span>
                    <span>{action.direction === "forward" ? "Go forward" : "Move backward"}</span>
                    {names ? <span className="text-[0.68rem] font-bold opacity-80">Next: {names}</span> : null}
                  </span>
                </button>
              );
            })}
            {onManageProperties ? (
              <button
                type="button"
                className="ink-button btn-secondary text-left"
                onClick={onManageProperties}
                disabled={busy || isAnimating}
              >
                <span className="flex flex-col items-start gap-0.5">
                  <span className="text-[0.6rem] font-black uppercase tracking-wider opacity-80">Before rolling</span>
                  <span>Manage properties</span>
                  <span className="text-[0.68rem] font-bold opacity-80">Renovate a plot or auction a shop</span>
                </span>
              </button>
            ) : null}
          </div>
        </div>
      );
    } else {
      headline = `${active.name} is choosing a direction`;
      body = (
        <p className="flex items-center gap-2 text-sm font-semibold text-ink-soft">
          Picking a heading
          <span className="thinking-dots inline-flex items-center text-ink" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
        </p>
      );
    }
  } else if (view.phase === "awaitRoll") {
    if (human) {
      headline = `${active.name}, it's your turn`;
      body = (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-ink-soft sm:text-sm">
            Roll, or sell stocks and manage properties first. Choose an exit at branches.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {onManageProperties ? (
              <button
                type="button"
                className="ink-button btn-secondary px-3.5 py-2 text-sm"
                onClick={onManageProperties}
                disabled={busy || isAnimating}
              >
                Manage properties
              </button>
            ) : null}
            {hasShares && onSellStocks ? (
              <button
                type="button"
                className="ink-button btn-secondary px-3.5 py-2 text-sm"
                onClick={onSellStocks}
                disabled={busy || isAnimating}
              >
                Sell stocks
              </button>
            ) : null}
            <button
              type="button"
              className="ink-button btn-primary min-w-[8.5rem] px-4 py-2 text-sm sm:px-5 sm:py-2.5 sm:text-base"
              onClick={() => onAction({ type: "roll", seat: active.seat })}
              disabled={busy || isAnimating}
            >
              <RollIcon /> Roll the die
            </button>
          </div>
        </div>
      );
    } else {
      headline = `${active.name} is thinking`;
      body = (
        <p className="flex items-center gap-2 text-sm font-semibold text-ink-soft">
          CPU turn ({active.difficulty ?? "normal"}) — rolling soon
          <span className="thinking-dots inline-flex items-center text-ink" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
        </p>
      );
    }
  } else if (view.phase === "awaitExit" && currentTile) {
    if (human) {
      headline = `Choose an exit from ${currentLabel}`;
      body = (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-ink-soft">
            {ownMovement ? `Rolled ${ownMovement.roll}. ` : ""}
            {ownMovement ? `${ownMovement.stepsRemaining} step${ownMovement.stepsRemaining === 1 ? "" : "s"} still to move after this choice. ` : ""}
            Pick a path:
          </p>
          <div className="flex flex-wrap gap-2">
            {exitActions.map((action, index) => (
              <button
                key={action.exit}
                type="button"
                className={`ink-button ${index === 0 ? "btn-harbor" : "btn-secondary"} text-left`}
                onClick={() => onAction(action)}
                disabled={busy || isAnimating}
              >
                <span className="flex flex-col items-start gap-0.5">
                  <span className="text-[0.6rem] font-black uppercase tracking-wider opacity-80">
                    Exit {index + 1} · Go to
                  </span>
                  <span>{describeTile(view, action.exit)}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      );
    } else {
      headline = `${active.name} is choosing a path`;
      body = (
        <p className="flex items-center gap-2 text-sm font-semibold text-ink-soft">
          Choose an exit from {currentLabel}
          <span className="thinking-dots inline-flex items-center text-ink" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
        </p>
      );
    }
  } else if (human) {
    headline = `${active.name} is making a choice`;
    body = <p className="text-sm font-semibold text-ink-soft">Finish the choice in the dialog below to continue the turn.</p>;
  } else {
    headline = `${active.name} ${phaseWaitingLabel(view.phase)}`;
    body = (
      <p className="flex items-center gap-2 text-sm font-semibold text-ink-soft">
        CPU turn ({active.difficulty ?? "normal"})
        <span className="thinking-dots inline-flex items-center text-ink" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
      </p>
    );
  }

  return (
    <section
      aria-label="Current turn and actions"
      className="paper-panel mb-2.5 overflow-hidden px-3 py-2.5 sm:px-4"
      style={bannerStyle}
    >
      <div className="flex flex-wrap items-center gap-3 sm:gap-4">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="relative shrink-0">
            <Avatar character={character} ringColor={def.color} className="h-10 w-10 sm:h-12 sm:w-12" />
            <SeatMark
              seat={active.seat}
              size={20}
              className="absolute -bottom-1 -right-1 rounded-full ring-2 ring-cream"
            />
          </div>
          <div className="min-w-0">
            <p className="eyebrow flex items-center gap-1.5">
              <span style={{ color: def.color }}>{def.glyph}</span>
              Round {view.round}
              <span className="hidden sm:inline">· Target {view.setup.targetNetWorth.toLocaleString("en-US")} G</span>
            </p>
            <h2 className="font-display text-lg font-black leading-tight sm:text-xl">{headline}</h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-bold text-ink-soft">
              <span className="inline-flex items-center gap-1">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full border border-ink"
                  style={{ backgroundColor: def.color }}
                  aria-hidden="true"
                />
                Seat {active.seat + 1} · {def.label} {def.glyph} · {controllerLabel(active.controller, active.difficulty)}
              </span>
              {active.resting ? <span className="text-[#8a5b14]">· Resting</span> : null}
              {active.level > 1 ? <span>· Level {active.level}</span> : null}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="hidden text-right text-[0.62rem] font-extrabold uppercase tracking-wider text-ink-soft sm:block">
            {showRoll > 0 ? `Rolled ${showRoll}` : human ? "Your roll" : "Die"}
          </div>
          <DieFace value={showRoll} size={46} rolling={view.phase === "awaitRoll" && human && !isAnimating} />
        </div>
      </div>
      <div className="mt-2 border-t border-dashed border-ink/20 pt-2">{body}</div>
    </section>
  );
}

function RollIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="#fffaf0" stroke="#2b2523" strokeWidth="2" />
      <circle cx="8.5" cy="8.5" r="1.6" fill="#2b2523" />
      <circle cx="15.5" cy="15.5" r="1.6" fill="#2b2523" />
      <circle cx="12" cy="12" r="1.6" fill="#2b2523" />
    </svg>
  );
}

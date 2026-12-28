import type { CSSProperties } from "react";
import {
  calculateNetWorth,
  type PlayerState,
  type PublicGameView,
} from "@fortune-avenue/engine";
import { SUIT_ORDER, SUIT_META, getSeatDefinition, type Suit } from "@fortune-avenue/shared";
import { Avatar } from "../art/Avatar";
import { DistrictEmblem, SuitIcon, hexToRgba, suitToneColor } from "../art/Glyphs";
import { SeatMark } from "../art/SeatMark";
import { characterForPlayer } from "../../lib/characters";
import { controllerLabel, formatGold, formatNumber } from "../../lib/format";

type PlayerPanelProps = {
  view: PublicGameView;
  player: PlayerState;
};

function SuitSlot({ suit, held }: { suit: Suit; held: boolean }) {
  const meta = SUIT_META[suit];
  return (
    <span
      title={`${meta.label}: ${held ? "collected" : "missing"}`}
      aria-label={`${meta.label} suit: ${held ? "collected" : "missing"}`}
      role="img"
      className={`inline-flex h-6 w-6 items-center justify-center rounded-lg border-2 transition ${
        held
          ? "border-ink bg-[#fff4df] shadow-[1.5px_1.5px_0_rgba(43,37,35,0.55)]"
          : "border-dashed border-ink/25 bg-cream/50 opacity-55"
      }`}
    >
      <SuitIcon
        suit={suit}
        color={held ? suitToneColor(suit) : "#8d8074"}
        className="h-4 w-4"
      />
    </span>
  );
}

export function PlayerPanel({ view, player }: PlayerPanelProps) {
  const seatDef = getSeatDefinition(player.seat);
  const character = characterForPlayer(player);
  const isActive = view.activeSeat === player.seat && view.phase !== "gameOver" && !player.bankrupt;
  const isWinner = view.phase === "gameOver" && view.winnerSeat === player.seat;
  const netWorth = calculateNetWorth(view, player.seat);
  const target = view.setup.targetNetWorth;
  const shopFeePercent = player.shopFeePercent ?? 0;
  const shopFeeFlat = player.shopFeeFlat ?? 0;
  const commissionPercent = player.commissionPercent ?? 0;
  const rawProgress = player.bankrupt ? 0 : (netWorth / target) * 100;
  const progress = Math.max(0, Math.min(100, rawProgress));
  const progressLabel = Math.floor(Math.max(0, rawProgress));
  const shopCount = view.board.tiles.filter(
    (tile) => tile.type === "shop" && view.shopStates[tile.id]?.owner === player.seat,
  ).length;
  const seatedPlayers = view.players.length;

  const cardStyle: CSSProperties | undefined = isActive
    ? {
        borderColor: seatDef.color,
        boxShadow: `0 0 0 3px ${hexToRgba(seatDef.color, 0.24)}, 4px 4px 0 0 rgba(43, 37, 35, 0.22)`,
      }
    : undefined;

  return (
    <article
      aria-label={`${player.name}, seat ${player.seat + 1}, ${controllerLabel(player.controller, player.difficulty)}`}
      className={`paper-panel relative p-2.5 transition ${player.bankrupt ? "opacity-70" : ""} ${
        isActive ? "bg-[#fffdf7]" : ""
      }`}
      style={cardStyle}
    >
      <div className="flex items-start gap-2.5">
        <div className="relative shrink-0">
          <Avatar character={character} ringColor={seatDef.color} className="h-11 w-11 sm:h-12 sm:w-12" />
          <span className="absolute -bottom-1 -right-1 rounded-full border-2 border-cream bg-cream p-0 shadow-ink-sm">
            <SeatMark seat={player.seat} size={18} />
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="truncate font-display text-base font-black leading-tight">{player.name}</h3>
            {isActive ? (
              <span
                className="inline-flex items-center gap-1 rounded-full border border-ink px-2 py-0.5 text-[0.65rem] font-black uppercase tracking-wide shadow-[1px_1px_0_#2b2523]"
                style={{ backgroundColor: seatDef.color, color: seatDef.ink }}
              >
                <SeatMark seat={player.seat} size={13} title="" />
                Turn
              </span>
            ) : null}
            {isWinner ? (
              <span className="rounded-full border border-ink bg-marigold px-2 py-0.5 text-[0.65rem] font-black uppercase tracking-wide text-ink shadow-[1px_1px_0_#2b2523]">
                Winner
              </span>
            ) : null}
            {player.bankrupt ? (
              <span className="rounded-full border border-brick bg-blush px-2 py-0.5 text-[0.65rem] font-black uppercase tracking-wide text-brick">
                Bankrupt
              </span>
            ) : null}
          </div>

          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[0.68rem] font-bold text-ink-soft">
            <span>
              Seat {player.seat + 1} of {seatedPlayers} · {seatDef.label} {seatDef.glyph} · {controllerLabel(player.controller, player.difficulty)}
            </span>
          </p>

          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            <div className="rounded-lg border border-ink/15 bg-cream/80 px-2 py-1">
              <div className="text-[0.58rem] font-extrabold uppercase tracking-wider text-ink-soft">Cash</div>
              <div className="tab-num text-sm font-black leading-tight">{formatGold(player.cash)}</div>
            </div>
            <div className="rounded-lg border border-ink/15 bg-cream/80 px-2 py-1">
              <div className="text-[0.58rem] font-extrabold uppercase tracking-wider text-ink-soft">Net worth</div>
              <div className="tab-num text-sm font-black leading-tight">{formatGold(netWorth)}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-2">
        <div className="mb-0.5 flex items-center justify-between gap-2 text-[0.64rem] font-extrabold text-ink-soft">
          <span>
            {player.bankrupt ? "Out of the game" : `${formatNumber(netWorth)} / ${formatNumber(target)} G toward target`}
          </span>
          <span className="tab-num" style={{ color: seatDef.color }}>
            {player.bankrupt ? "—" : `${progressLabel}%`}
          </span>
        </div>
        <div
          className="h-2 overflow-hidden rounded-full border-2 border-ink/70 bg-[#eadbc2]"
          role="progressbar"
          aria-label={`${player.name} progress toward the target net worth`}
          aria-valuemin={0}
          aria-valuemax={target}
          aria-valuenow={Math.min(netWorth, target)}
          aria-valuetext={`${formatGold(netWorth)} of ${formatGold(target)}`}
        >
          <div
            className="h-full rounded-full transition-[width] duration-500"
            style={{
              width: `${progress}%`,
              backgroundColor: seatDef.color,
              backgroundImage:
                "repeating-linear-gradient(135deg, rgba(255,255,255,0.22) 0 5px, transparent 5px 10px)",
            }}
          />
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <div className="flex items-center gap-2">
          <span className="rounded-lg border-2 border-ink/70 bg-[#f6d88f] px-1.5 py-0.5 text-[0.68rem] font-black shadow-[1.5px_1.5px_0_rgba(43,37,35,0.4)]">
            Level {player.level}
          </span>
          <span className="chip" title="Number of shops you own">
            <TileCountIcon />
            {shopCount} {shopCount === 1 ? "shop" : "shops"}
          </span>
        </div>
        <div className="flex items-center gap-1.5" aria-label="Suits">
          {SUIT_ORDER.map((suit) => (
            <SuitSlot key={suit} suit={suit} held={player.suits.includes(suit)} />
          ))}
          {(player.suitYourself ?? 0) > 0 ? (
            <span
              className="rounded-full border border-plum/50 bg-[#f0e7fa] px-1.5 py-0.5 text-[0.62rem] font-black text-plum"
              title="Suit Yourself cards: each card replaces one missing suit at the Bank (maximum 9)"
            >
              Wild ×{player.suitYourself}
            </span>
          ) : null}
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-1.5" aria-label="Stock shares">
        <span className="mr-0.5 text-[0.58rem] font-extrabold uppercase tracking-wider text-ink-soft">Shares</span>
        {view.board.districts.map((district) => {
          const count = player.shares[district.id] ?? 0;
          return (
            <span
              key={district.id}
              title={`${district.name}: ${count} share${count === 1 ? "" : "s"}`}
              aria-label={`${district.name}: ${count} share${count === 1 ? "" : "s"}`}
              className={`inline-flex items-center gap-1 rounded-full border border-ink/20 py-0.5 pl-0.5 pr-1.5 text-[0.68rem] font-extrabold tab-num ${
                count > 0 ? "bg-cream text-ink" : "bg-cream/40 text-ink-soft/60"
              }`}
            >
              <DistrictEmblem color={district.color} size={16} title="" />
              {count}
            </span>
          );
        })}
      </div>

      {player.directionChoice || shopFeePercent !== 0 || shopFeeFlat > 0 || commissionPercent > 0 ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {player.directionChoice ? (
            <span
              className="rounded-full border border-harbor/50 bg-sky/70 px-2 py-0.5 text-[0.62rem] font-extrabold text-[#21456b]"
              title="Pick forward or backward before rolling on your next turn"
            >
              Direction choice ready
            </span>
          ) : null}
          {shopFeeFlat > 0 ? (
            <span
              className="rounded-full border border-marigold/70 bg-[#fbe8bd] px-2 py-0.5 text-[0.62rem] font-extrabold text-[#6b450d]"
              title="Your shops charge this flat fee until your next turn"
            >
              Shop fees flat {formatGold(shopFeeFlat)} until your next turn
            </span>
          ) : shopFeePercent !== 0 ? (
            <span
              className="rounded-full border border-marigold/70 bg-[#fbe8bd] px-2 py-0.5 text-[0.62rem] font-extrabold text-[#6b450d]"
              title="Your shops charge this adjusted fee until your next turn"
            >
              Shop fees {shopFeePercent > 0 ? `+${shopFeePercent}%` : `−${Math.abs(shopFeePercent)}%`} until your next turn
            </span>
          ) : null}
          {commissionPercent > 0 ? (
            <span
              className="rounded-full border border-plum/50 bg-[#f0e7fa] px-2 py-0.5 text-[0.62rem] font-extrabold text-plum"
              title="The Bank pays you this percent of fees other players pay, until your next turn"
            >
              Commission {commissionPercent}% until your next turn
            </span>
          ) : null}
        </div>
      ) : null}

      {player.resting ? (
        <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-[#8a5b14] bg-[#fbe8bd] px-2 py-0.5 text-[0.64rem] font-extrabold text-[#6b450d]">
          <MoonIcon /> Resting · shops charge no fees and cannot be force-bought
        </div>
      ) : null}

      {isActive ? (
        <span className="pointer-events-none absolute inset-x-0 -bottom-px mx-auto h-1 w-1/2 rounded-full" style={{ backgroundColor: seatDef.color }} aria-hidden="true" />
      ) : null}
    </article>
  );
}

function TileCountIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
      <path d="M2.5 7 L4.5 2.5 H11.5 L13.5 7 Z" fill="#b23a3a" stroke="#2b2523" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M3.5 7 V13.5 H12.5 V7 Z" fill="#fffaf0" stroke="#2b2523" strokeWidth="1.2" strokeLinejoin="round" />
      <rect x="6.5" y="9.5" width="3" height="4" fill="#d99a2b" stroke="#2b2523" strokeWidth="1" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
      <path d="M10 2 A5.5 5.5 0 1 0 14 10.5 A4.5 4.5 0 0 1 10 2 Z" fill="#e9c46a" stroke="#2b2523" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

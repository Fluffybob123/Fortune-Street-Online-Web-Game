import { useId, type CSSProperties, type ReactNode } from "react";
import {
  calculateFeeAmount,
  countDistrictShops,
  calculatePlotFee,
  calculateShopFee,
  describeTile,
  findTile,
  movementExits,
  propertyDisplayName,
  propertyShop,
  propertyValue,
  shopLevel,
  tileDisplayName,
  type BoardTile,
  type PublicGameView,
} from "@fortune-avenue/engine";
import {
  PLOT_BUILDINGS,
  getSeatDefinition,
  getStarterCharacter,
  type BoardDistrict,
} from "@fortune-avenue/shared";
import { DistrictEmblem, TileTypeIcon, hexToRgba } from "../art/Glyphs";
import { SeatMark } from "../art/SeatMark";
import { Avatar } from "../art/Avatar";
import { formatNumber } from "../../lib/format";

type GameBoardProps = {
  view: PublicGameView;
  visualPositions: Record<number, string>;
  animatingSeat: number | null;
  hopTick: number;
  activeTileId: string | null;
  isAnimating: boolean;
  onChooseExit: (exit: string) => void;
};

const GRID_W = 16;
const GRID_H = 12;
const UNIT = 10; // SVG units per grid cell → viewBox 160 × 120

function centerOf(tile: BoardTile): { x: number; y: number } {
  return { x: tile.x * UNIT + UNIT / 2, y: tile.y * UNIT + UNIT / 2 };
}

function tileTitle(view: PublicGameView, tile: BoardTile, district: BoardDistrict | undefined): string {
  if (tile.type === "shop" && tile.shop) {
    const state = view.shopStates[tile.id];
    const level = shopLevel(tile.shop, state?.invested ?? 0);
    if (state?.owner === null || state?.owner === undefined) {
      const totalShops = tile.districtId ? countDistrictShops(view, tile.districtId) : 2;
      const rentNow = calculateFeeAmount(tile.shop, 0, totalShops, 1);
      return `${tile.shop.name} · ${district?.name ?? "Shop"} · Unowned · Buy for ${formatNumber(tile.shop.basePrice)} G · Base fee with one owned shop: ${formatNumber(rentNow)} G`;
    }
    const owner = getSeatDefinition(state.owner);
    const resting = view.players[state.owner]?.resting ?? false;
    const fee = calculateShopFee(view, tile.id);
    return `${tile.shop.name} · ${district?.name ?? "Shop"} · ${owner.label}${resting ? " (resting)" : ""} · Step ${level} · Fee ${formatNumber(fee)} G${resting ? " — no fee while resting" : ""}`;
  }
  if (tile.type === "plot") {
    const state = view.shopStates[tile.id];
    const districtName = district?.name ?? "Plot";
    if (!state?.building) {
      return `Vacant Plot · ${districtName} · Land value 200 G · Build up to 2 buildings from 200 G (3-Star Shop 1,000 G)`;
    }
    const meta = PLOT_BUILDINGS[state.building];
    const ownerText =
      state.owner === null || state.owner === undefined
        ? "Unowned"
        : `${getSeatDefinition(state.owner).label}${
            view.players[state.owner]?.resting ? " (resting)" : ""
          }`;
    const resting = state.owner !== null && state.owner !== undefined && (view.players[state.owner]?.resting ?? false);
    const fee = calculatePlotFee(view, tile.id, view.activeSeat);
    const value = propertyValue(tile, state);
    const ownerLevel = state.owner != null ? (view.players[state.owner]?.level ?? 1) : 1;
    const special =
      state.building === "threeStarShop"
        ? `Step ${shopLevel(propertyShop(tile, state) ?? { name: meta.name, basePrice: 1000, baseFee: 200 }, state.invested ?? 0)}`
        : state.building === "circus"
          ? `Expansion ${state.buildingLevel ?? 0}`
          : state.building === "checkpoint"
            ? `Toll ${state.toll ?? 10} G`
            : state.building === "home"
              ? `Owner level ${ownerLevel}`
              : state.building === "balloonport"
                ? "Salary fee"
                : state.building === "taxOffice"
                  ? "Net worth fee"
                  : "Rival rests";
    return `${meta.name} · ${districtName} · ${ownerText} · ${special} · Value ${formatNumber(value)} G · Fee ${formatNumber(fee)} G${
      resting ? " — no fee while resting" : ""
    } · ${meta.summary}`;
  }
  if (tile.type === "warp" && tile.warpTo) return `Warp to ${describeTile(view, tile.warpTo)}`;
  if (tile.type === "arcade") return "Arcade · random minigame: Round the Blocks, Memory Block, Dart of Gold, or Slurpodrome";
  return describeTile(view, tile.id);
}

export function GameBoard({
  view,
  visualPositions,
  animatingSeat,
  hopTick,
  activeTileId,
  isAnimating,
  onChooseExit,
}: GameBoardProps) {
  const dotPatternId = `tile-dots-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const player = view.players[view.activeSeat]!;
  const humanTurn = player.controller === "human";
  const activeTile = activeTileId ? findTile(view.board, activeTileId) : undefined;
  const branchTileId =
    view.phase === "awaitExit" && !isAnimating ? view.players[view.activeSeat]?.position : undefined;
  const branchTile = branchTileId ? findTile(view.board, branchTileId) : undefined;
  const exitChoices =
    branchTile && humanTurn
      ? movementExits(view.board, branchTile.id, view.movement?.direction ?? "forward")
      : [];

  const districtById = new Map(view.board.districts.map((district) => [district.id, district]));
  const tileById = new Map(view.board.tiles.map((tile) => [tile.id, tile]));

  // Group tokens by visual tile so players on the same tile stay readable.
  const groups = new Map<string, number[]>();
  for (const p of view.players) {
    if (p.bankrupt) continue;
    const tileId = visualPositions[p.seat] ?? p.position;
    const group = groups.get(tileId) ?? [];
    group.push(p.seat);
    groups.set(tileId, group);
  }

  const connectors: ReactNode[] = [];
  for (const tile of view.board.tiles) {
    const from = centerOf(tile);
    for (const exitId of tile.exits) {
      const target = tileById.get(exitId);
      if (!target) continue;
      const to = centerOf(target);
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const dist = Math.hypot(dx, dy);
      let d: string;
      if (dist > UNIT * 1.35) {
        // Curved chord for shortcuts and branches so they do not cross tiles.
        const mx = (from.x + to.x) / 2 - (dy / dist) * 5.5;
        const my = (from.y + to.y) / 2 + (dx / dist) * 5.5;
        d = `M ${from.x} ${from.y} Q ${mx} ${my} ${to.x} ${to.y}`;
      } else {
        d = `M ${from.x} ${from.y} L ${to.x} ${to.y}`;
      }
      connectors.push(
        <path
          key={`${tile.id}-${exitId}`}
          d={d}
          fill="none"
          stroke="#7c6a56"
          strokeWidth={dist > UNIT * 1.35 ? "1.15" : "0.95"}
          strokeDasharray="2.4 2.2"
          strokeLinecap="round"
          opacity={dist > UNIT * 1.35 ? "0.75" : "0.55"}
        />,
      );
    }
    if (tile.type === "warp" && tile.warpTo) {
      const target = tileById.get(tile.warpTo);
      if (target) {
        const to = centerOf(target);
        const mx = (from.x + to.x) / 2;
        const my = (from.y + to.y) / 2 - 6;
        connectors.push(
          <path
            key={`warp-${tile.id}`}
            d={`M ${from.x} ${from.y} Q ${mx} ${my} ${to.x} ${to.y}`}
            fill="none"
            stroke="#6d3fa0"
            strokeWidth="1"
            strokeDasharray="1.2 2.8"
            strokeLinecap="round"
            opacity="0.34"
          />,
        );
      }
    }
  }

  return (
    <div className="board-scroll overflow-x-auto pb-1 pt-3">
      <div className="min-w-[720px]">
        <div className="board-shell paper-panel relative p-1.5 sm:p-2">
          <div className="pointer-events-none absolute inset-x-8 top-0 z-10 flex -translate-y-1/2 justify-center" aria-hidden="true">
            <span className="rounded-full border-2 border-ink bg-marigold px-4 py-0.5 font-display text-[0.65rem] font-black uppercase tracking-[0.2em] text-ink shadow-ink-sm">
              {view.board.name}
            </span>
          </div>

          <div className="board-sheet">
            <svg className="board-connectors" viewBox={`0 0 ${GRID_W * UNIT} ${GRID_H * UNIT}`} aria-hidden="true" preserveAspectRatio="none">
              <defs>
                <pattern id={dotPatternId} width="4" height="4" patternUnits="userSpaceOnUse">
                  <circle cx="1" cy="1" r="0.28" fill="#2b2523" opacity="0.16" />
                </pattern>
              </defs>
              <rect x="0" y="0" width={GRID_W * UNIT} height={GRID_H * UNIT} fill={`url(#${dotPatternId})`} />
              {/* Faint compass rose in the centre */}
              <g transform="translate(80 60)" opacity="0.11" fill="none" stroke="#2b2523" strokeWidth="0.8">
                <circle r="20" />
                <circle r="13" />
                <path d="M0 -25 V25 M-25 0 H25 M-17 -17 L17 17 M17 -17 L-17 17" />
                <path d="M0 -21 L3 -3 L21 0 L3 3 L0 21 L-3 3 L-21 0 L-3 -3 Z" fill="#9a5b17" stroke="none" />
              </g>
              {connectors}
            </svg>

            {view.board.tiles.map((tile) => {
              const district = tile.districtId ? districtById.get(tile.districtId) : undefined;
              const shopState = view.shopStates[tile.id];
              const level = tile.shop ? shopLevel(tile.shop, shopState?.invested ?? 0) : 1;
              const owner = shopState?.owner ?? null;
              const ownerDef = owner !== null ? getSeatDefinition(owner) : null;
              const ownerResting = owner !== null && (view.players[owner]?.resting ?? false);
              const rentFee =
                owner !== null && !ownerResting
                  ? tile.type === "plot"
                    ? calculatePlotFee(view, tile.id, view.activeSeat)
                    : calculateShopFee(view, tile.id)
                  : 0;
              const buyPrice = tile.shop?.basePrice ?? 0;
              const label = tile.type === "plot" ? propertyDisplayName(tile, shopState) : tile.shop?.name ?? tileDisplayName(tile);
              const longestWord = label.split(/\s+/).reduce((max, word) => Math.max(max, word.length), 0);
              const longShopWord = (tile.type === "shop" || tile.type === "plot") && longestWord >= 9;
              const plotBuilding = tile.type === "plot" ? shopState?.building : undefined;
              const plotStarLevel =
                plotBuilding === "threeStarShop"
                  ? shopLevel(
                      propertyShop(tile, shopState) ?? { name: "3-Star Shop", basePrice: 1000, baseFee: 200 },
                      shopState?.invested ?? 0,
                    )
                  : 1;
              const plotValue = plotBuilding && shopState ? propertyValue(tile, shopState) : 0;
              const isClickable = exitChoices.includes(tile.id);
              const isExitChoice = isClickable;
              const isBranch = branchTileId === tile.id;
              const isActive = activeTile?.id === tile.id;
              const Tag = isClickable ? "button" : "div";

              const style: CSSProperties = {
                left: `${((tile.x + 0.5) / GRID_W) * 100}%`,
                top: `${((tile.y + 0.5) / GRID_H) * 100}%`,
                width: `${100 / GRID_W}%`,
                height: `${100 / GRID_H}%`,
                transform: "translate(-50%, -50%)",
                ...(isActive && player && !player.bankrupt
                  ? ({ "--seat-color": getSeatDefinition(view.activeSeat).color } as CSSProperties)
                  : {}),
              };

              const faceStyle: CSSProperties | undefined =
                (tile.type === "shop" || tile.type === "plot") && district
                  ? {
                      backgroundColor: hexToRgba(district.color, tile.type === "plot" ? 0.07 : 0.16),
                      backgroundImage: `linear-gradient(180deg, ${hexToRgba(district.color, tile.type === "plot" ? 0.03 : 0.05)} 0%, ${hexToRgba(district.color, tile.type === "plot" ? 0.16 : 0.22)} 100%)`,
                    }
                  : undefined;

              return (
                <Tag
                  key={tile.id}
                  {...(isClickable
                    ? {
                        type: "button" as const,
                        onClick: () => onChooseExit(tile.id),
                        "aria-label": `Take the exit to ${describeTile(view, tile.id)}`,
                      }
                    : {})}
                  title={tileTitle(view, tile, district)}
                  className={[
                    "board-tile",
                    isClickable ? "is-clickable" : "",
                    isExitChoice ? "is-exit-choice" : "",
                    isBranch ? "is-branch" : "",
                    isActive && !isExitChoice ? "is-active-turn" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={style}
                >
                  <div className={`tile-face tile-face-type-${tile.type}`} style={faceStyle}>
                    {(tile.type === "shop" || tile.type === "plot") && district ? (
                      <div className="tile-band" style={{ backgroundColor: district.color }}>
                        <DistrictEmblem
                          color={district.color}
                          variant="mono"
                          monoColor="#fffaf0"
                          className="tile-band-emblem"
                        />
                        <span
                          className={`tile-level ${ownerDef ? "is-owned" : ""}`}
                          style={ownerDef ? { backgroundColor: ownerDef.color, color: ownerDef.ink } : undefined}
                        >
                          {owner !== null ? <SeatMark seat={owner} size="100%" title="" className="tile-level-mark" /> : null}
                          {tile.type === "shop" ? `L${level}` : null}
                          {tile.type === "plot" && owner === null ? "LOT" : null}
                          {tile.type === "plot" && owner !== null && plotBuilding === "threeStarShop"
                            ? `★${plotStarLevel}`
                            : null}
                          {tile.type === "plot" && owner !== null && plotBuilding === "circus"
                            ? `C${shopState?.buildingLevel ?? 0}`
                            : null}
                          {tile.type === "plot" && owner !== null && plotBuilding === "checkpoint"
                            ? `T${shopState?.toll ?? 10}`
                            : null}
                        </span>
                      </div>
                    ) : null}
                    <div className="tile-center">
                      {tile.type !== "shop" ? (
                        <TileTypeIcon
                          tile={tile}
                          accent={district?.color ?? "#d99a2b"}
                          className={
                            tile.type === "suit"
                              ? "tile-icon tile-icon-suit"
                              : tile.type === "bank" || tile.type === "plot"
                                ? "tile-icon"
                                : "tile-icon tile-icon-big"
                          }
                        />
                      ) : null}
                      <span
                        className={`tile-label ${tile.type !== "shop" ? "tile-label-nonshop" : ""}${
                          longShopWord ? " tile-label-long" : ""
                        }`}
                      >
                        {label}
                      </span>
                      {tile.shop && district ? (
                        <span
                          className={`tile-deal ${owner === null ? "is-buy" : "is-rent"}${
                            owner !== null && ownerResting ? " is-resting" : ""
                          }`}
                        >
                          <span className="tile-deal-kind">{owner === null ? "Buy" : "Rent"}</span>
                          <span className="tile-deal-amount tab-num">
                            {formatNumber(owner === null ? buyPrice : rentFee)} G
                          </span>
                        </span>
                      ) : null}
                      {tile.type === "plot" && district ? (
                        <span
                          className={`tile-deal ${owner === null ? "is-buy" : "is-rent"}${
                            owner !== null && ownerResting ? " is-resting" : ""
                          }`}
                          title={plotBuilding ? `Property value ${formatNumber(plotValue)} G · fee ${formatNumber(rentFee)} G` : undefined}
                        >
                          <span className="tile-deal-kind">{owner === null ? "Build" : "Fee"}</span>
                          <span className="tile-deal-amount tab-num">
                            {formatNumber(owner === null ? 200 : rentFee)} G
                          </span>
                        </span>
                      ) : null}
                    </div>
                  </div>
                </Tag>
              );
            })}

            {view.players.map((p) => {
              if (p.bankrupt) return null;
              const tileId = visualPositions[p.seat] ?? p.position;
              const tile = tileById.get(tileId);
              if (!tile) return null;
              const group = groups.get(tileId) ?? [p.seat];
              const index = Math.max(0, group.indexOf(p.seat));
              const count = group.length;
              let offsetX = 0;
              let offsetY = 0;
              if (count === 2) {
                offsetX = index === 0 ? -0.82 : 0.82;
                offsetY = index === 0 ? -0.25 : 0.25;
              } else if (count === 3) {
                offsetX = index === 0 ? -1.3 : index === 1 ? 0 : 1.3;
                offsetY = index === 0 ? 0.4 : index === 1 ? -0.55 : 0.4;
              } else if (count >= 4) {
                offsetX = index % 2 === 0 ? -0.82 : 0.82;
                offsetY = index < 2 ? -0.82 : 0.82;
              }
              const def = getSeatDefinition(p.seat);
              const character = getStarterCharacter(p.characterId)?.character;
              const style: CSSProperties = {
                left: `${((tile.x + 0.5) / GRID_W) * 100}%`,
                top: `${((tile.y + 0.5) / GRID_H) * 100}%`,
                transform: `translate(calc(-50% + ${offsetX}cqw), calc(-50% + ${offsetY}cqw))`,
                ...({ "--seat-color": def.color } as CSSProperties),
              };
              return (
                <div
                  key={p.seat}
                  className={`board-token ${animatingSeat === p.seat ? "is-hopping" : ""}`}
                  style={style}
                  role="img"
                  aria-label={`${p.name} token, ${def.label} ${def.symbol}, on ${tileDisplayName(tile)}`}
                >
                  <div className="board-token-inner">
                    <div
                      key={animatingSeat === p.seat ? `hop-${hopTick}` : "still"}
                      className="board-token-avatar"
                    >
                      {character ? <Avatar character={character} decorative /> : null}
                    </div>
                    <SeatMark seat={p.seat} title="" className="board-token-seat" />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 text-[0.66rem] font-bold text-ink-soft">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block rounded-sm border border-harbor/40 bg-[#dbe8f6] px-1 text-[0.58rem] font-black uppercase tracking-wide text-[#1b4d86]">Buy</span>
              / Build = shop price or base plot building cost
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block rounded-sm border border-brick/40 bg-[#f7dfd7] px-1 text-[0.58rem] font-black uppercase tracking-wide text-[#8a3324]">Rent</span>
              / Fee = charge when landing there
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm border-2 border-ink bg-marigold" /> L# = shop step · ★ = 3-Star step
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block rounded-sm border border-ink/40 bg-[#efe2c8] px-1 text-[0.58rem] font-black uppercase tracking-wide">LOT</span>
              = vacant plot
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-[3px] w-5 rounded-full border-t-2 border-dashed border-plum" /> Plum = warp link
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

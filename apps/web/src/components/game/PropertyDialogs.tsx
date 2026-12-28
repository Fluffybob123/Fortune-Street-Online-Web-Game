import { useState, type ReactNode } from "react";
import {
  canBuildPlotBuilding,
  countPlotBuildings,
  estateBuyTargets,
  findDistrict,
  findTile,
  plotBuildingValue,
  previewShopInvest,
  propertyDisplayName,
  propertyShop,
  sharesMarketValueAll,
  shopLevel,
  shopValue,
  type BalloonTravelPending,
  type CircusOfferPending,
  type EstateOfferPending,
  type GameAction,
  type InvestTargetPending,
  type PlotBuildingId,
  type PlotOfferPending,
  type PlayerState,
  type PublicGameView,
} from "@fortune-avenue/engine";
import { GAME_RULES, PLOT_BUILDINGS, PLOT_BUILDING_IDS, getSeatDefinition } from "@fortune-avenue/shared";
import { Modal } from "../ui/Modal";
import { DistrictEmblem, TileTypeIcon, hexToRgba } from "../art/Glyphs";
import { SeatMark } from "../art/SeatMark";
import { formatGold } from "../../lib/format";

export type PropertyDialogProps = {
  view: PublicGameView;
  player: PlayerState;
  busy: boolean;
  onAction: (action: GameAction) => void;
};

export function PropertyDialogHeader({
  titleId,
  eyebrow,
  title,
  subtitle,
  player,
  icon,
}: {
  titleId: string;
  eyebrow: string;
  title: string;
  subtitle?: ReactNode;
  player: PlayerState;
  icon?: ReactNode;
}) {
  const def = getSeatDefinition(player.seat);
  return (
    <header
      className="flex items-start gap-2.5 border-b-2 border-ink/80 px-4 py-3"
      style={{ backgroundColor: hexToRgba(def.color, 0.09) }}
    >
      {icon}
      <div className="min-w-0 flex-1">
        <p className="eyebrow flex flex-wrap items-center gap-x-1.5">
          <span style={{ color: def.color }}>{def.glyph}</span>
          {eyebrow}
        </p>
        <h2 id={titleId} className="font-display text-xl font-black leading-tight sm:text-2xl">
          {title}
        </h2>
        {subtitle ? <div className="mt-0.5 text-xs font-bold text-ink-soft sm:text-sm">{subtitle}</div> : null}
      </div>
      <span className="hidden shrink-0 items-center gap-1.5 rounded-full border border-ink/25 bg-cream px-2.5 py-1 text-xs font-extrabold sm:inline-flex">
        <SeatMark seat={player.seat} size={14} title="" />
        {player.name.split(" ")[0]}
      </span>
    </header>
  );
}

export function PInfoRow({ label, value, strong = false }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-dashed border-ink/15 py-1 last:border-b-0">
      <span className="text-xs font-bold text-ink-soft">{label}</span>
      <span className={`tab-num text-right text-sm font-extrabold ${strong ? "text-base font-black" : ""}`}>{value}</span>
    </div>
  );
}

export function PGoldPill({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-lg border-2 border-ink bg-[#f6d88f] px-2 py-0.5 text-xs font-black shadow-[1.5px_1.5px_0_rgba(43,37,35,0.55)]">
      {children}
    </span>
  );
}

export function PAlertNote({ tone = "info", children }: { tone?: "info" | "warn"; children: ReactNode }) {
  return (
    <p
      className={`rounded-xl border-2 px-3 py-2 text-xs font-bold leading-relaxed ${
        tone === "warn" ? "border-[#a23c2a]/40 bg-[#fbe9dc] text-[#7a2b1c]" : "border-harbor/25 bg-sky/60 text-[#21456b]"
      }`}
    >
      {children}
    </p>
  );
}

function PropertyIcon({ tile, districtColor, seat }: { tile: NonNullable<ReturnType<typeof findTile>>; districtColor: string; seat?: number }) {
  return (
    <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-2 border-ink bg-cream shadow-ink-sm">
      <TileTypeIcon tile={tile} accent={districtColor} className="h-8 w-8" />
      {seat !== undefined ? (
        <SeatMark seat={seat} size={17} title="" className="absolute -bottom-1.5 -right-1.5 rounded-full ring-2 ring-cream" />
      ) : null}
    </span>
  );
}

/* ------------------------------------------------------------------ Vacant plot offer */

export function PlotOfferDialog({
  view,
  player,
  pending,
  busy,
  onAction,
}: PropertyDialogProps & { pending: PlotOfferPending }) {
  const tile = findTile(view.board, pending.tileId);
  const district = tile?.districtId ? findDistrict(view.board, tile.districtId) : undefined;
  const stockValue = sharesMarketValueAll(view, player.seat);
  const buyingPower = player.cash + stockValue;
  const usable = (building: PlotBuildingId) =>
    canBuildPlotBuilding(view, building, tile?.id ?? "") && buyingPower >= GAME_RULES.vacantPlot.buildCosts[building];
  const [selected, setSelected] = useState<PlotBuildingId>(
    () => PLOT_BUILDING_IDS.find((building) => usable(building)) ?? "checkpoint",
  );
  if (!tile || !district) return null;
  const titleId = "plot-offer-title";
  const chosenMeta = PLOT_BUILDINGS[selected];
  const cost = chosenMeta.cost;
  const canChoose = usable(selected);
  const autoSell = Math.max(0, cost - player.cash);
  const remaining = chosenMeta.limit - countPlotBuildings(view, selected, tile.id);
  const anyAffordable = PLOT_BUILDING_IDS.some((building) => usable(building));

  return (
    <Modal labelledBy={titleId} panelClassName="max-w-2xl overflow-hidden">
      <PropertyDialogHeader
        titleId={titleId}
        eyebrow="Vacant plot · build a property"
        title="Vacant Plot"
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <DistrictEmblem color={district.color} size={18} title="" />
            {district.name} · Land value {formatGold(GAME_RULES.vacantPlot.landValue)} · Price includes the land
          </span>
        }
        player={player}
        icon={<PropertyIcon tile={tile} districtColor={district.color} />}
      />
      <div className="thin-scroll max-h-[72vh] space-y-3 overflow-y-auto p-4">
        <p className="text-xs font-semibold leading-relaxed text-ink-soft">
          Buy this plot and build one building now. Each plot holds one building. Limit across the whole board: 2 each,
          except Tax Office and 3-Star Shop (1 each).
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {PLOT_BUILDING_IDS.map((building) => {
            const meta = PLOT_BUILDINGS[building];
            const counts = countPlotBuildings(view, building, tile.id);
            const limitReached = counts >= meta.limit;
            const affordable = buyingPower >= meta.cost;
            const enabled = !limitReached && affordable;
            const selectedNow = selected === building;
            return (
              <button
                key={building}
                type="button"
                className={`rounded-xl border-2 p-2.5 text-left transition ${
                  selectedNow ? "border-ink bg-[#fdf1d6] shadow-ink-sm" : "border-ink/20 bg-cream/70 hover:border-ink/50"
                } ${enabled ? "" : "opacity-60"}`}
                onClick={() => setSelected(building)}
                aria-pressed={selectedNow}
                disabled={busy}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-display text-base font-black leading-tight">{meta.name}</span>
                  <span className="tab-num shrink-0 text-sm font-black">{formatGold(meta.cost)}</span>
                </span>
                <span className="mt-0.5 block text-[0.66rem] font-bold text-ink-soft">
                  {limitReached ? "Limit reached" : `${counts} / ${meta.limit} built · ${meta.summary}`}
                </span>
                {!affordable ? (
                  <span className="mt-0.5 block text-[0.66rem] font-black text-brick">Not enough buying power</span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="rounded-2xl border-2 border-ink/20 bg-[#fffaf0] p-3.5">
          <p className="eyebrow">Selected building</p>
          <h3 className="font-display text-lg font-black leading-tight">{chosenMeta.name}</h3>
          <p className="mt-1 text-xs font-semibold leading-relaxed text-ink-soft">{chosenMeta.summary}</p>
          <p className="mt-1 text-xs font-bold text-ink">Owner: {chosenMeta.ownerEffect}</p>
          <p className="text-xs font-bold text-ink-soft">Visitor: {chosenMeta.visitorEffect}</p>
          <div className="mt-2">
            <PInfoRow label="Purchase price (includes land)" value={<PGoldPill>{formatGold(cost)}</PGoldPill>} />
            <PInfoRow label={`${chosenMeta.name} slots left on the board`} value={String(remaining)} />
            <PInfoRow label="Your cash" value={formatGold(player.cash)} />
            <PInfoRow label="Your stock value" value={formatGold(stockValue)} />
            <PInfoRow label="Your buying power" value={formatGold(buyingPower)} strong />
          </div>
        </div>

        {!anyAffordable ? (
          <PAlertNote tone="warn">
            You cannot afford any building here. You need more cash or stock value. You can still decline.
          </PAlertNote>
        ) : autoSell > 0 ? (
          <PAlertNote>
            Cash is short by {formatGold(autoSell)}. Stocks worth {formatGold(stockValue)} sell automatically after purchase
            until the shortfall is covered.
          </PAlertNote>
        ) : null}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="ink-button btn-secondary"
            onClick={() => onAction({ type: "declinePlot", seat: player.seat, tileId: tile.id })}
            disabled={busy}
            data-autofocus={!anyAffordable ? true : undefined}
          >
            Decline
          </button>
          <button
            type="button"
            className="ink-button btn-primary"
            onClick={() => onAction({ type: "buyPlot", seat: player.seat, tileId: tile.id, building: selected })}
            disabled={busy || !canChoose}
            data-autofocus={anyAffordable ? true : undefined}
          >
            Buy land + build {chosenMeta.name} · {formatGold(cost)}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Checkpoint / 3-Star invest target */

export function InvestTargetDialog({
  view,
  player,
  pending,
  busy,
  onAction,
}: PropertyDialogProps & { pending: InvestTargetPending }) {
  const titleId = "invest-target-title";
  const source = findTile(view.board, pending.sourceTileId);
  const sourceName = source ? propertyDisplayName(source, view.shopStates[source.id]) : "your property";
  const targets = view.board.tiles.filter((tile) => {
    const state = view.shopStates[tile.id];
    if (state?.owner !== player.seat) return false;
    const shop = propertyShop(tile, state);
    return shop !== null && (previewShopInvest(view, tile.id, 0)?.room ?? 0) > 0;
  });
  if (!source) return null;
  const sourceDistrict = source.districtId ? findDistrict(view.board, source.districtId) : undefined;

  return (
    <Modal labelledBy={titleId} panelClassName="max-w-xl overflow-hidden">
      <PropertyDialogHeader
        titleId={titleId}
        eyebrow="Choose an investment target"
        title={`Invest from ${sourceName}`}
        subtitle={
          <span className="inline-flex items-center gap-1.5">
            <DistrictEmblem color={sourceDistrict?.color ?? "#d99a2b"} size={18} title="" />
            Choose one owned shop or 3-Star Shop with capital room
          </span>
        }
        player={player}
        icon={<PropertyIcon tile={source} districtColor={sourceDistrict?.color ?? "#d99a2b"} />}
      />
      <div className="thin-scroll max-h-[68vh] space-y-3 overflow-y-auto p-4">
        <PAlertNote>
          You may invest in one shop you own, other than {sourceName}. Each candidate shows its value and remaining capital
          room.
        </PAlertNote>
        {targets.length === 0 ? (
          <p className="rounded-xl border border-dashed border-ink/25 bg-cream/50 px-3 py-2 text-xs font-bold text-ink-soft">
            None of your other shops can take an investment right now.
          </p>
        ) : (
          <ul className="space-y-2">
            {targets.map((tile) => {
              const state = view.shopStates[tile.id]!;
              const shop = propertyShop(tile, state)!;
              const district = tile.districtId ? findDistrict(view.board, tile.districtId) : undefined;
              const room = previewShopInvest(view, tile.id, 0)?.room ?? 0;
              return (
                <li key={tile.id}>
                  <button
                    type="button"
                    className="ink-button btn-secondary w-full justify-start text-left"
                    onClick={() =>
                      onAction({
                        type: "chooseInvestTarget",
                        seat: player.seat,
                        sourceTileId: pending.sourceTileId,
                        tileId: tile.id,
                      })
                    }
                    disabled={busy}
                  >
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-ink/20 bg-cream"
                      style={{ borderLeftColor: district?.color ?? "#9a5b17", borderLeftWidth: "5px" }}
                    >
                      <TileTypeIcon tile={tile} accent={district?.color ?? "#d99a2b"} className="h-6 w-6" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-black leading-tight">{propertyDisplayName(tile, state)}</span>
                      <span className="text-[0.68rem] font-bold text-ink-soft">
                        {district?.name ?? "District"} · Step {shopLevel(shop, state.invested)} · Value{" "}
                        {formatGold(shopValue(shop, state.invested, state.extraValue ?? 0))} · Room {formatGold(room)}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-[0.7rem] font-black leading-tight">Choose</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex justify-end">
          <button
            type="button"
            className="ink-button btn-secondary"
            onClick={() => onAction({ type: "skipInvestTarget", seat: player.seat, sourceTileId: pending.sourceTileId })}
            disabled={busy}
          >
            Skip investment
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Circus expansion */

export function CircusOfferDialog({
  view,
  player,
  pending,
  busy,
  onAction,
}: PropertyDialogProps & { pending: CircusOfferPending }) {
  const tile = findTile(view.board, pending.tileId);
  const state = view.shopStates[pending.tileId];
  const district = tile?.districtId ? findDistrict(view.board, tile.districtId) : undefined;
  if (!tile || !state || !district) return null;
  const titleId = "circus-offer-title";
  const meta = PLOT_BUILDINGS.circus;
  const fees = GAME_RULES.vacantPlot.circus.fees;
  const level = Math.max(0, Math.min(fees.length - 1, state.buildingLevel ?? 0));
  const maxed = level >= GAME_RULES.vacantPlot.circus.maxUpgrades;
  const cost = GAME_RULES.vacantPlot.circus.upgradeCost;
  const affordable = player.cash >= cost;
  return (
    <Modal labelledBy={titleId} panelClassName="max-w-xl overflow-hidden">
      <PropertyDialogHeader
        titleId={titleId}
        eyebrow="Your Circus · optional expansion"
        title="Expand the Circus"
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <DistrictEmblem color={district.color} size={18} title="" />
            {district.name} · Expansion {level} / {GAME_RULES.vacantPlot.circus.maxUpgrades} · Value{" "}
            {formatGold(plotBuildingValue(state))}
          </span>
        }
        player={player}
        icon={<PropertyIcon tile={tile} districtColor={district.color} seat={player.seat} />}
      />
      <div className="space-y-3 p-4">
        <PAlertNote>{meta.summary}</PAlertNote>
        <div className="rounded-2xl border-2 border-ink/20 bg-[#fffaf0] p-3.5">
          <PInfoRow label="Current visitor fee" value={<PGoldPill>{formatGold(fees[level] ?? 0)}</PGoldPill>} />
          <PInfoRow label="Visitor fee after expansion" value={maxed ? "Fully expanded" : formatGold(fees[level + 1] ?? 0)} strong />
          <PInfoRow label="Expansion cost" value={formatGold(cost)} />
          <PInfoRow label="Your cash" value={formatGold(player.cash)} />
          <PInfoRow label="Property value after expansion" value={formatGold(plotBuildingValue(state) + cost)} />
        </div>
        {!maxed && !affordable ? (
          <PAlertNote tone="warn">You need {formatGold(cost - player.cash)} more cash to expand.</PAlertNote>
        ) : null}
        {maxed ? <PAlertNote>The Circus is already fully expanded. It charges its highest fee.</PAlertNote> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="ink-button btn-secondary"
            onClick={() => onAction({ type: "skipCircus", seat: player.seat, tileId: tile.id })}
            disabled={busy}
            data-autofocus={!affordable || maxed ? true : undefined}
          >
            Keep current Circus
          </button>
          <button
            type="button"
            className="ink-button btn-primary"
            onClick={() => onAction({ type: "expandCircus", seat: player.seat, tileId: tile.id })}
            disabled={busy || maxed || !affordable}
            data-autofocus={!maxed && affordable ? true : undefined}
          >
            Expand · {formatGold(cost)}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Balloonport travel */

export function BalloonTravelDialog({
  view,
  player,
  pending,
  busy,
  onAction,
}: PropertyDialogProps & { pending: BalloonTravelPending }) {
  const tile = findTile(view.board, pending.tileId);
  const [destination, setDestination] = useState<string | null>(null);
  if (!tile) return null;
  const titleId = "balloon-travel-title";
  const district = tile.districtId ? findDistrict(view.board, tile.districtId) : undefined;
  const choices = view.board.tiles.filter((candidate) => candidate.id !== tile.id);
  const chosen = destination ? findTile(view.board, destination) : undefined;
  const chosenDistrict = chosen?.districtId ? findDistrict(view.board, chosen.districtId) : undefined;

  return (
    <Modal labelledBy={titleId} panelClassName="max-w-2xl overflow-hidden">
      <PropertyDialogHeader
        titleId={titleId}
        eyebrow="Your Balloonport · free flight"
        title="Fly to any tile"
        subtitle={
          <span className="inline-flex items-center gap-1.5">
            <DistrictEmblem color={district?.color ?? "#d99a2b"} size={18} title="" />
            Choose a destination. You land there and resolve that tile.
          </span>
        }
        player={player}
        icon={<PropertyIcon tile={tile} districtColor={district?.color ?? "#d99a2b"} seat={player.seat} />}
      />
      <div className="thin-scroll max-h-[72vh] space-y-3 overflow-y-auto p-4">
        <PAlertNote>Your flight is free. The chosen tile resolves as a normal landing, including fees, offers, or cards.</PAlertNote>
        <div className="grid max-h-[38vh] gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
          {choices.map((candidate) => {
            const state = view.shopStates[candidate.id];
            const d = candidate.districtId ? findDistrict(view.board, candidate.districtId) : undefined;
            const active = destination === candidate.id;
            return (
              <button
                key={candidate.id}
                type="button"
                className={`ink-button btn-secondary w-full justify-start px-2.5 py-1.5 text-left ${
                  active ? "ring-2 ring-ink ring-offset-1" : ""
                }`}
                onClick={() => setDestination(candidate.id)}
                disabled={busy}
                aria-pressed={active}
              >
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ink/20 bg-cream"
                  style={{ borderLeftColor: d?.color ?? "#9a5b17", borderLeftWidth: "4px" }}
                >
                  <TileTypeIcon tile={candidate} accent={d?.color ?? "#d99a2b"} className="h-5 w-5" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-xs font-black leading-tight">{propertyDisplayName(candidate, state)}</span>
                  <span className="text-[0.62rem] font-bold text-ink-soft">
                    {d ? `${d.name} · ` : ""}
                    {candidate.type === "plot" ? "Plot" : candidate.type}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        {chosen ? (
          <p className="rounded-xl border-2 border-ink/15 bg-cream/70 px-3 py-2 text-xs font-bold">
            Destination: {propertyDisplayName(chosen, view.shopStates[chosen.id])}
            {chosenDistrict ? ` · ${chosenDistrict.name}` : ""} · resolve as a landing.
          </p>
        ) : null}
        <div className="flex justify-end">
          <button
            type="button"
            className="ink-button btn-primary"
            onClick={() =>
              destination &&
              onAction({ type: "travelBalloon", seat: player.seat, tileId: tile.id, destination })
            }
            disabled={busy || !destination}
          >
            Fly{chosen ? ` to ${propertyDisplayName(chosen, view.shopStates[chosen.id])}` : ""}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Estate Agency */

export function EstateDialog({
  view,
  player,
  pending,
  busy,
  onAction,
}: PropertyDialogProps & { pending: EstateOfferPending }) {
  const tile = findTile(view.board, pending.tileId);
  if (!tile) return null;
  const titleId = "estate-offer-title";
  const district = tile.districtId ? findDistrict(view.board, tile.districtId) : undefined;
  const targets = estateBuyTargets(view, player.seat);
  const stockValue = sharesMarketValueAll(view, player.seat);
  const buyingPower = player.cash + stockValue;
  return (
    <Modal labelledBy={titleId} panelClassName="max-w-xl overflow-hidden">
      <PropertyDialogHeader
        titleId={titleId}
        eyebrow="Your Estate Agency · buy a shop"
        title="Buy an unowned shop"
        subtitle={
          <span className="inline-flex items-center gap-1.5">
            <DistrictEmblem color={district?.color ?? "#d99a2b"} size={18} title="" />
            Pay base price from cash and stocks · optional
          </span>
        }
        player={player}
        icon={<PropertyIcon tile={tile} districtColor={district?.color ?? "#d99a2b"} seat={player.seat} />}
      />
      <div className="thin-scroll max-h-[70vh] space-y-3 overflow-y-auto p-4">
        <div className="rounded-2xl border-2 border-ink/15 bg-cream/70 px-3.5 py-2">
          <PInfoRow label="Your cash" value={formatGold(player.cash)} />
          <PInfoRow label="Your stock value" value={formatGold(stockValue)} />
          <PInfoRow label="Your buying power" value={formatGold(buyingPower)} strong />
        </div>
        {targets.length === 0 ? (
          <p className="rounded-xl border border-dashed border-ink/25 bg-cream/50 px-3 py-2 text-xs font-bold text-ink-soft">
            No unowned shop is within your buying power.
          </p>
        ) : (
          <ul className="space-y-2">
            {targets.map((targetId) => {
              const target = findTile(view.board, targetId);
              const shop = target?.shop;
              const d = target?.districtId ? findDistrict(view.board, target.districtId) : undefined;
              if (!target || !shop) return null;
              const short = Math.max(0, shop.basePrice - player.cash);
              return (
                <li key={targetId}>
                  <button
                    type="button"
                    className="ink-button btn-secondary w-full justify-start text-left"
                    onClick={() =>
                      onAction({ type: "buyEstate", seat: player.seat, tileId: tile.id, targetTileId: targetId })
                    }
                    disabled={busy}
                  >
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-ink/20 bg-cream"
                      style={{ borderLeftColor: d?.color ?? "#9a5b17", borderLeftWidth: "5px" }}
                    >
                      <TileTypeIcon tile={target} accent={d?.color ?? "#d99a2b"} className="h-6 w-6" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-black leading-tight">{shop.name}</span>
                      <span className="text-[0.68rem] font-bold text-ink-soft">
                        {d?.name ?? "District"} · Unowned · Base value {formatGold(shop.basePrice)}
                        {short > 0 ? ` · stocks sell ${formatGold(short)}` : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-[0.7rem] font-black leading-tight">
                      Buy · {formatGold(shop.basePrice)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex justify-end">
          <button
            type="button"
            className="ink-button btn-secondary"
            onClick={() => onAction({ type: "skipEstate", seat: player.seat, tileId: tile.id })}
            disabled={busy}
          >
            Skip purchase
          </button>
        </div>
      </div>
    </Modal>
  );
}

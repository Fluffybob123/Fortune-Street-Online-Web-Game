import { useEffect, useState } from "react";
import {
  canBuildPlotBuilding,
  findDistrict,
  findTile,
  ownedPropertyTiles,
  plotBuildingValue,
  propertyDisplayName,
  propertyShop,
  propertyValue,
  sharesMarketValueAll,
  shopLevel,
  type AuctionPending,
  type PlotBuildingId,
} from "@fortune-avenue/engine";
import { GAME_RULES, PLOT_BUILDINGS, PLOT_BUILDING_IDS, getSeatDefinition } from "@fortune-avenue/shared";
import { Modal } from "../ui/Modal";
import { DistrictEmblem, TileTypeIcon, hexToRgba } from "../art/Glyphs";
import { SeatMark } from "../art/SeatMark";
import { formatGold } from "../../lib/format";
import { PAlertNote, PGoldPill, PInfoRow, PropertyDialogHeader, type PropertyDialogProps } from "./PropertyDialogs";

/* ------------------------------------------------------------------ Auction bidding */

export function AuctionDialog({
  view,
  player,
  pending,
  busy,
  onAction,
}: PropertyDialogProps & { pending: AuctionPending }) {
  const tile = findTile(view.board, pending.tileId);
  const state = view.shopStates[pending.tileId];
  const district = tile?.districtId ? findDistrict(view.board, tile.districtId) : undefined;
  if (!tile || !state || !district) return null;

  const titleId = "auction-title";
  const seller = view.players[pending.sellerSeat];
  const sellerDef = getSeatDefinition(pending.sellerSeat);
  const name = propertyDisplayName(tile, state);
  const value = propertyValue(tile, state);
  const stockValue = sharesMarketValueAll(view, player.seat);
  const buyingPower = player.cash + stockValue;
  const increment = GAME_RULES.auction.bidIncrement;
  const nextBid = pending.currentBid + increment;
  const canBid = buyingPower >= nextBid;
  const highBidder = pending.highBidderSeat !== null ? view.players[pending.highBidderSeat] : undefined;
  const kindEyebrow =
    pending.kind === "voluntary"
      ? "Voluntary auction · before rolling"
      : pending.kind === "card"
        ? `Venture card · ${pending.cardTitle ?? "Forced auction"}`
        : "Foreclosure auction · debt sale";
  const kindNote =
    pending.kind === "voluntary"
      ? `The seller chose to auction ${name}. Bidding starts at its current value of ${formatGold(pending.startingBid)}. The highest bidder pays the seller. If no one bids, the Bank pays the seller ${formatGold(pending.startingBid)} and the property resets to unowned.`
      : pending.kind === "card"
        ? `The card forces ${name} to auction. Bidding starts at 2 × value = ${formatGold(pending.startingBid)}. The winner keeps the property and pays you. If no one bids, the Bank pays you ${formatGold(pending.startingBid)} and the property resets to unowned.`
        : `Foreclosure sale of ${name}. You already received 75% of its value. Bidding starts at ${formatGold(pending.startingBid)}; the winning bid goes to the Bank. If no one bids, the property stays unowned at its base state.`;

  return (
    <Modal labelledBy={titleId} panelClassName="max-w-xl overflow-hidden">
      <PropertyDialogHeader
        titleId={titleId}
        eyebrow={kindEyebrow}
        title={`Auction: ${name}`}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <DistrictEmblem color={district.color} size={18} title="" />
            {district.name} · Seller: {seller?.name ?? "Player"} · Value {formatGold(value)}
          </span>
        }
        player={player}
        icon={
          <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-2 border-ink bg-cream shadow-ink-sm">
            <TileTypeIcon tile={tile} accent={district.color} className="h-8 w-8" />
            <SeatMark
              seat={pending.sellerSeat}
              size={17}
              title=""
              className="absolute -bottom-1.5 -right-1.5 rounded-full ring-2 ring-cream"
            />
          </span>
        }
      />
      <div className="thin-scroll max-h-[72vh] space-y-3 overflow-y-auto p-4">
        <PAlertNote>{kindNote}</PAlertNote>

        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-ink/15 px-3.5 py-2.5"
          style={{ backgroundColor: hexToRgba(sellerDef.color, 0.08) }}
        >
          <span className="inline-flex items-center gap-1.5 text-sm font-extrabold">
            <SeatMark seat={pending.sellerSeat} size={18} title="" />
            <span style={{ color: sellerDef.color }}>{sellerDef.glyph}</span>
            Seller: {seller?.name ?? "Player"}
          </span>
          <span className="text-xs font-bold text-ink-soft">
            Your cash: <strong className="tab-num text-ink">{formatGold(player.cash)}</strong>
          </span>
        </div>

        <div className="rounded-2xl border-2 border-ink/20 bg-[#fffaf0] p-3.5">
          <p className="eyebrow">Bidding</p>
          <PInfoRow label="Starting bid" value={formatGold(pending.startingBid)} />
          <PInfoRow
            label="Current bid"
            value={
              highBidder ? (
                <span className="inline-flex items-center gap-1.5">
                  <SeatMark seat={highBidder.seat} size={14} title="" />
                  {formatGold(pending.currentBid)} · {highBidder.name.split(" ")[0]}
                </span>
              ) : (
                "No bids yet"
              )
            }
            strong
          />
          <PInfoRow label={`Your next bid (step ${increment} G)`} value={<PGoldPill>{formatGold(nextBid)}</PGoldPill>} />
          <PInfoRow label="Your cash" value={formatGold(player.cash)} />
          <PInfoRow label="Your stock value" value={formatGold(stockValue)} />
          <PInfoRow label="Your buying power" value={formatGold(buyingPower)} strong />
          <PInfoRow
            label="Bidders left"
            value={
              <span className="inline-flex flex-wrap items-center justify-end gap-1">
                {pending.activeBidders.map((seat) => (
                  <span
                    key={seat}
                    className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[0.65rem] font-black ${
                      seat === pending.currentBidderSeat ? "border-ink bg-marigold" : "border-ink/25 bg-cream"
                    }`}
                  >
                    <SeatMark seat={seat} size={12} title="" />
                    {view.players[seat]?.name.split(" ")[0] ?? `Seat ${seat + 1}`}
                  </span>
                ))}
              </span>
            }
          />
        </div>

        {!canBid ? (
          <PAlertNote tone="warn">
            Your buying power of {formatGold(buyingPower)} does not cover the next bid of {formatGold(nextBid)}. You can
            only pass.
          </PAlertNote>
        ) : (
          <PAlertNote>
            The winner pays {formatGold(nextBid)} (or the final bid). If your cash is short, stocks sell automatically.
            Bid step is {increment} G.
          </PAlertNote>
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="ink-button btn-secondary"
            onClick={() => onAction({ type: "auctionPass", seat: player.seat })}
            disabled={busy}
            data-autofocus={!canBid ? true : undefined}
          >
            Pass
          </button>
          <button
            type="button"
            className="ink-button btn-primary"
            onClick={() => onAction({ type: "auctionBid", seat: player.seat })}
            disabled={busy || !canBid}
            data-autofocus={canBid ? true : undefined}
          >
            Bid {formatGold(nextBid)}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Pre-roll manage properties */

export function ManagePropertiesDialog({
  open,
  view,
  player,
  busy,
  onAction,
  onClose,
}: PropertyDialogProps & { open: boolean; onClose: () => void }) {
  const [choices, setChoices] = useState<Partial<Record<string, PlotBuildingId>>>({});
  const [confirmAuction, setConfirmAuction] = useState<string | null>(null);

  useEffect(() => {
    if (!open) setConfirmAuction(null);
  }, [open]);

  if (!open) return null;
  const titleId = "manage-properties-title";
  const owned = ownedPropertyTiles(view, player.seat);
  const salePercent = GAME_RULES.vacantPlot.renovationSalePercent;

  return (
    <Modal labelledBy={titleId} panelClassName="max-w-2xl overflow-hidden">
      <PropertyDialogHeader
        titleId={titleId}
        eyebrow="Before you roll"
        title="Manage properties"
        subtitle={`Renovate plot buildings or start an auction · ${owned.length} propert${owned.length === 1 ? "y" : "ies"} owned`}
        player={player}
        icon={
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-2 border-ink bg-[#f6d88f] font-display text-xl font-black shadow-ink-sm">
            ⚒
          </span>
        }
      />
      <div className="thin-scroll max-h-[72vh] space-y-3 overflow-y-auto p-4">
        <PAlertNote>
          Renovation: the old building sells to the Bank for {salePercent}% of its value. The new building costs full
          price and starts fresh. Voluntary auction: bidding starts at the current property value. The winner pays you; if
          no one bids, the Bank pays you and the property resets.
        </PAlertNote>

        {owned.length === 0 ? (
          <p className="rounded-xl border border-dashed border-ink/25 bg-cream/50 px-3 py-3 text-xs font-bold text-ink-soft">
            You do not own any shops or plot buildings yet.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {owned.map((tile) => {
              const state = view.shopStates[tile.id];
              const district = tile.districtId ? findDistrict(view.board, tile.districtId) : undefined;
              if (!state) return null;
              const name = propertyDisplayName(tile, state);
              const shop = propertyShop(tile, state);
              const plotMeta = tile.type === "plot" && state.building ? PLOT_BUILDINGS[state.building] : null;
              const value = propertyValue(tile, state);
              const refund = plotMeta ? Math.floor((plotBuildingValue(state) * salePercent) / 100) : 0;
              const options = plotMeta
                ? PLOT_BUILDING_IDS.filter(
                    (building) => building !== state.building && canBuildPlotBuilding(view, building, tile.id),
                  )
                : [];
              const chosen =
                (choices[tile.id] && options.includes(choices[tile.id] as PlotBuildingId) ? choices[tile.id] : null) ??
                options.find((building) => player.cash + refund >= PLOT_BUILDINGS[building].cost) ??
                options[0];
              const cost = chosen ? PLOT_BUILDINGS[chosen].cost : 0;
              const canRenovate = Boolean(chosen) && player.cash + refund >= cost;
              const detail = shop
                ? `${plotMeta?.name ?? "Shop"} · Step ${shopLevel(shop, state.invested)}`
                : plotMeta?.name ?? "";

              return (
                <li
                  key={tile.id}
                  className="rounded-xl border-2 border-ink/20 bg-[#fffaf0] p-3"
                  style={{ borderLeftColor: district?.color ?? "#9a5b17", borderLeftWidth: "6px" }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ink/20 bg-cream">
                        <TileTypeIcon tile={tile} accent={district?.color ?? "#d99a2b"} className="h-6 w-6" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-black leading-tight">{name}</p>
                        <p className="text-[0.68rem] font-bold text-ink-soft">
                          {district?.name ?? "District"} · {tile.type === "plot" ? detail : `Step ${shopLevel(shop!, state.invested)}`} ·
                          Value {formatGold(value)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="ink-button btn-secondary px-2.5 py-1.5 text-xs"
                      onClick={() => setConfirmAuction((current) => (current === tile.id ? null : tile.id))}
                      disabled={busy}
                    >
                      Auction
                    </button>
                  </div>

                  {confirmAuction === tile.id ? (
                    <div className="mt-2 rounded-lg border-2 border-ink/30 bg-[#fdf1d6] px-3 py-2">
                      <p className="text-xs font-bold">
                        Auction {name}? The opening bid is {formatGold(value)}. If no one bids, the Bank pays you{" "}
                        {formatGold(value)} and the property resets.
                      </p>
                      <div className="mt-2 flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          className="ink-button btn-secondary px-2.5 py-1.5 text-xs"
                          onClick={() => setConfirmAuction(null)}
                          disabled={busy}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="ink-button btn-primary px-2.5 py-1.5 text-xs"
                          onClick={() => {
                            setConfirmAuction(null);
                            onAction({ type: "auctionShop", seat: player.seat, tileId: tile.id });
                          }}
                          disabled={busy}
                        >
                          Confirm auction · start {formatGold(value)}
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {plotMeta ? (
                    <div className="mt-2 border-t border-dashed border-ink/20 pt-2">
                      <p className="text-[0.66rem] font-extrabold uppercase tracking-wider text-ink-soft">Renovate</p>
                      {options.length === 0 ? (
                        <p className="mt-1 text-xs font-bold text-ink-soft">
                          No other building type is available right now. Limits are full for the other buildings.
                        </p>
                      ) : (
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <label className="sr-only" htmlFor={`renovate-${tile.id}`}>
                            New building for {name}
                          </label>
                          <select
                            id={`renovate-${tile.id}`}
                            className="number-field h-9 max-w-[15rem] flex-1 px-2 py-1 text-xs font-bold"
                            value={chosen ?? ""}
                            onChange={(event) =>
                              setChoices((current) => ({
                                ...current,
                                [tile.id]: event.target.value as PlotBuildingId,
                              }))
                            }
                            disabled={busy}
                          >
                            {options.map((building) => {
                              const meta = PLOT_BUILDINGS[building];
                              const net = refund - meta.cost;
                              return (
                                <option key={building} value={building}>
                                  {meta.name} · {meta.cost} G · net {net >= 0 ? "+" : ""}
                                  {net} G
                                </option>
                              );
                            })}
                          </select>
                          <button
                            type="button"
                            className="ink-button btn-secondary px-2.5 py-1.5 text-xs"
                            onClick={() =>
                              chosen &&
                              onAction({
                                type: "renovatePlot",
                                seat: player.seat,
                                tileId: tile.id,
                                building: chosen,
                              })
                            }
                            disabled={busy || !canRenovate}
                          >
                            Renovate
                          </button>
                        </div>
                      )}
                      <p className="mt-1 text-[0.66rem] font-bold text-ink-soft">
                        Old building sold for {formatGold(refund)} ({salePercent}% of {formatGold(plotBuildingValue(state))}).
                        Cash {formatGold(player.cash)}
                        {chosen
                          ? ` · new building ${formatGold(cost)} → cash after ${formatGold(player.cash + refund - cost)}`
                          : ""}
                        {chosen && !canRenovate ? " · not enough cash for this choice" : ""}
                      </p>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex justify-end">
          <button type="button" className="ink-button btn-secondary" onClick={onClose} disabled={busy}>
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}

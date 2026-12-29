import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import {
  calculateFeeAmount,
  calculateFeeSettlement,
  calculateNetWorth,
  calculateStockPrice,
  calculateStockPriceWithPercent,
  countDistrictShops,
  describeTile,
  districtOwnership,
  feeMultiplierFor,
  findDistrict,
  findTile,
  getStandings,
  maxBuyableShares,
  ownedPropertyTiles,
  ownedShopTiles,
  plotBuildingValue,
  previewShopInvest,
  previewStockPriceAfterModifier,
  propertyDisplayName,
  propertyShop,
  propertyValue,
  remainingTurnInvestmentBudget,
  sharesMarketValueAll,
  shopLevel,
  shopValue,
  tileDisplayName,
  ventureBuyShopCost,
  ventureLineBonus,
  ventureSellShopPayout,
  type DebtPending,
  type GameAction,
  type OwnShopInvestPending,
  type PlayerState,
  type PublicGameView,
  type RivalBuyoutPending,
  type RivalShopPending,
  type ShopOfferPending,
  type StockTradingPending,
  type VenturePending,
  type VenturePickPending,
} from "@fortune-avenue/engine";
import { ARCADE_GAME_LABELS, GAME_RULES, PLOT_BUILDINGS, getSeatDefinition, getVentureCard } from "@fortune-avenue/shared";
import { Modal } from "../ui/Modal";
import { Avatar } from "../art/Avatar";
import { DistrictEmblem, TileTypeIcon, hexToRgba } from "../art/Glyphs";
import { SeatMark } from "../art/SeatMark";
import { characterForPlayer } from "../../lib/characters";
import { controllerLabel, formatGold, formatNumber } from "../../lib/format";
import {
  BalloonTravelDialog,
  CircusOfferDialog,
  EstateDialog,
  InvestTargetDialog,
  PlotOfferDialog,
} from "./PropertyDialogs";
import { AuctionDialog, ManagePropertiesDialog } from "./AuctionDialogs";
import { ArcadeDialog } from "./ArcadeDialogs";

export { ManagePropertiesDialog };

type DialogPlayerProps = {
  view: PublicGameView;
  player: PlayerState;
  busy: boolean;
  onAction: (action: GameAction) => void;
};

function DialogHeader({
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
  const character = characterForPlayer(player);
  return (
    <header
      className="flex items-start gap-2.5 border-b-2 border-ink/80 px-4 py-3"
      style={{ backgroundColor: hexToRgba(def.color, 0.09) }}
    >
      {icon ?? (
        <div className="relative shrink-0">
          <Avatar character={character} ringColor={def.color} className="h-10 w-10 sm:h-11 sm:w-11" />
          <SeatMark seat={player.seat} size={17} title="" className="absolute -bottom-1 -right-1 rounded-full ring-2 ring-cream" />
        </div>
      )}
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

function InfoRow({ label, value, strong = false }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-dashed border-ink/15 py-1 last:border-b-0">
      <span className="text-xs font-bold text-ink-soft">{label}</span>
      <span className={`tab-num text-right text-sm font-extrabold ${strong ? "text-base font-black" : ""}`}>{value}</span>
    </div>
  );
}

function GoldPill({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-lg border-2 border-ink bg-[#f6d88f] px-2 py-0.5 text-xs font-black shadow-[1.5px_1.5px_0_rgba(43,37,35,0.55)]">
      {children}
    </span>
  );
}

/** Compact whole-number stepper with a free-text number field and a Max shortcut. */
function QuantityStepper({
  id,
  value,
  min = 1,
  max,
  onChange,
  label,
  disabled = false,
  compact = false,
}: {
  id: string;
  value: number;
  min?: number;
  max: number;
  onChange: (value: number) => void;
  label: string;
  disabled?: boolean;
  compact?: boolean;
}) {
  const [text, setText] = useState(String(value));

  useEffect(() => {
    setText(String(value));
  }, [value]);

  const clamp = (raw: number) => Math.max(min, Math.min(max, raw));
  const step = (delta: number) => {
    const next = clamp(value + delta);
    setText(String(next));
    onChange(next);
  };
  const handleText = (raw: string) => {
    const digits = raw.replace(/[^0-9]/g, "").slice(0, 4);
    setText(digits);
    if (digits.length === 0) return;
    const next = clamp(Number.parseInt(digits, 10));
    if (next !== value) onChange(next);
  };
  const normalize = () => {
    const digits = text.replace(/[^0-9]/g, "");
    const next = digits.length === 0 ? value : clamp(Number.parseInt(digits, 10));
    setText(String(next));
    if (next !== value) onChange(next);
  };

  return (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      <button
        type="button"
        className="stepper-button"
        onClick={() => step(-1)}
        disabled={disabled || value <= min}
        aria-label={`Decrease ${label}`}
      >
        −
      </button>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        value={text}
        disabled={disabled}
        onChange={(event) => handleText(event.target.value)}
        onBlur={normalize}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            normalize();
            event.currentTarget.blur();
          }
        }}
        className={`number-field ${compact ? "h-8 w-12 px-1 py-1 text-center text-xs" : "h-9 w-14 px-2 py-1 text-center text-sm"}`}
      />
      <button
        type="button"
        className="stepper-button"
        onClick={() => step(1)}
        disabled={disabled || value >= max}
        aria-label={`Increase ${label}`}
      >
        +
      </button>
      <button
        type="button"
        className="rounded-lg border-2 border-ink/25 bg-cream px-2 py-1.5 text-[0.65rem] font-black uppercase tracking-wide text-ink transition hover:border-ink disabled:cursor-not-allowed disabled:opacity-40"
        onClick={() => {
          setText(String(max));
          onChange(max);
        }}
        disabled={disabled || value >= max}
        aria-label={`Set ${label} to maximum (${max})`}
      >
        Max
      </button>
    </div>
  );
}

function AlertNote({ tone = "info", children }: { tone?: "info" | "warn"; children: ReactNode }) {
  return (
    <div
      className={`rounded-xl border-2 px-3 py-2 text-xs font-bold leading-relaxed ${
        tone === "warn"
          ? "border-[#a23c2a]/50 bg-[#fbe9dc] text-[#7a2b1c]"
          : "border-harbor/25 bg-sky/60 text-[#21456b]"
      }`}
    >
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ Shop offer */

function ShopOfferDialog({
  view,
  player,
  pending,
  busy,
  onAction,
}: DialogPlayerProps & { pending: ShopOfferPending }) {
  const tile = findTile(view.board, pending.tileId);
  const shop = tile?.shop;
  const district = tile?.districtId ? findDistrict(view.board, tile.districtId) : undefined;
  if (!tile || !shop || !district) return null;

  const price = shop.basePrice;
  const stockValue = sharesMarketValueAll(view, player.seat);
  const buyingPower = player.cash + stockValue;
  const affordable = buyingPower >= price;
  const totalShops = countDistrictShops(view, district.id);
  const feeAtPurchase = calculateFeeAmount(shop, 0, totalShops, 1);
  const cashAfter = player.cash - price;
  const autoSell = cashAfter < 0 ? -cashAfter : 0;
  const titleId = "shop-offer-title";

  return (
    <Modal labelledBy={titleId} panelClassName="max-w-xl overflow-hidden">
      <DialogHeader
        titleId={titleId}
        eyebrow="Shop for sale"
        title={shop.name}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <DistrictEmblem color={district.color} size={18} title="" />
            {district.name} · Unowned · Base value
          </span>
        }
        player={player}
        icon={
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-ink bg-cream shadow-ink-sm">
            <TileTypeIcon tile={tile} accent={district.color} className="h-9 w-9" />
          </span>
        }
      />
      <div className="space-y-3 p-4">
        <div className="rounded-2xl border-2 border-ink/15 bg-cream/70 px-3.5 py-2">
          <InfoRow label="Purchase price" value={<GoldPill>{formatGold(price)}</GoldPill>} />
          <InfoRow label="Shop value after purchase" value={formatGold(price)} />
          <InfoRow
            label={`Fee with 1 owned shop in ${district.name} (${totalShops}-shop district)`}
            value={formatGold(feeAtPurchase)}
          />
          <InfoRow label="Your cash now" value={formatGold(player.cash)} />
          <InfoRow label="Your stock value" value={formatGold(stockValue)} />
          <InfoRow label="Your buying power" value={formatGold(buyingPower)} strong />
          <InfoRow label="Your cash after buying" value={formatGold(Math.max(0, cashAfter))} />
        </div>

        {affordable ? (
          <AlertNote>
            {autoSell > 0
              ? `Cash is short by ${formatGold(autoSell)}. Stocks worth ${formatGold(stockValue)} are sold automatically after purchase in district order until the shortfall is covered. `
              : ""}
            Buying gives you this shop at base value and ends your turn. Owning more shops in {district.name} raises the
            fee multiplier and maximum capital for every shop you own there.
          </AlertNote>
        ) : (
          <AlertNote tone="warn">
            You need {formatGold(price - buyingPower)} more. You have {formatGold(player.cash)} cash and{" "}
            {formatGold(stockValue)} in stocks, so you cannot buy this shop. It stays unowned.
          </AlertNote>
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="ink-button btn-secondary"
            onClick={() => onAction({ type: "declineShop", seat: player.seat, tileId: tile.id })}
            disabled={busy}
            data-autofocus={affordable ? undefined : true}
          >
            Decline
          </button>
          <button
            type="button"
            className="ink-button btn-primary"
            onClick={() => onAction({ type: "buyShop", seat: player.seat, tileId: tile.id })}
            disabled={busy || !affordable}
            data-autofocus={affordable ? true : undefined}
          >
            Buy for {formatGold(price)}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Own-shop investment */

function buildPresets(max: number): { label: string; value: number }[] {
  const candidates: { label: string; value: number }[] = [
    { label: "25%", value: Math.max(1, Math.floor(max * 0.25)) },
    { label: "50%", value: Math.max(1, Math.floor(max * 0.5)) },
    { label: "75%", value: Math.max(1, Math.floor(max * 0.75)) },
    { label: "Max", value: max },
  ];
  const seen = new Set<number>();
  const presets: { label: string; value: number }[] = [];
  for (const candidate of candidates) {
    if (candidate.value > max || candidate.value < 1 || seen.has(candidate.value)) continue;
    seen.add(candidate.value);
    presets.push(candidate);
  }
  if (!seen.has(max)) presets.push({ label: "Max", value: max });
  return presets;
}

function OwnShopInvestDialog({
  view,
  player,
  pending,
  busy,
  onAction,
}: DialogPlayerProps & { pending: OwnShopInvestPending }) {
  const tile = findTile(view.board, pending.tileId);
  const shopState = view.shopStates[pending.tileId];
  const shop = tile ? propertyShop(tile, shopState) : null;
  const district = tile?.districtId ? findDistrict(view.board, tile.districtId) : undefined;
  const max = Math.max(0, pending.maxInvestment);
  const fromCard = pending.origin === "card";
  const bankFunded = pending.bankFunded === true;
  const initial = Math.max(1, Math.min(max || 1, Math.floor((max || 1) / 2)));
  const [amount, setAmount] = useState(initial);
  const [text, setText] = useState(String(initial));

  if (!tile || !shop || !district || max <= 0) return null;
  const titleId = "invest-title";
  const title = propertyDisplayName(tile, shopState);
  const isPlotShop = tile.type === "plot";

  const parsed = /^\d+$/.test(text.trim()) ? Number.parseInt(text, 10) : NaN;
  const valid = Number.isInteger(parsed) && parsed >= 1 && parsed <= max;
  const preview = previewShopInvest(view, tile.id, amount);
  const presets = buildPresets(max);
  const budgetLeft = remainingTurnInvestmentBudget(view);
  const levelsGained = preview ? preview.levelAfter - preview.levelBefore : 0;

  const applyAmount = (next: number) => {
    const clamped = Math.max(1, Math.min(max, Math.round(next)));
    setAmount(clamped);
    setText(String(clamped));
  };

  const onTextChange = (raw: string) => {
    setText(raw);
    if (/^\d+$/.test(raw.trim())) {
      const value = Number.parseInt(raw, 10);
      if (value >= 1 && value <= max) setAmount(value);
    }
  };

  return (
    <Modal labelledBy={titleId} panelClassName="max-w-xl overflow-hidden">
      <DialogHeader
        titleId={titleId}
        eyebrow={
          fromCard
            ? `Venture card · ${pending.cardTitle ?? "Investment"}${bankFunded ? " · Bank funded" : ""}`
            : `Your ${isPlotShop ? "3-Star Shop" : "shop"} · optional investment`
        }
        title={`${bankFunded ? "Bank invests in" : "Invest in"} ${title}`}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <DistrictEmblem color={district.color} size={18} title="" />
            {district.name} · {isPlotShop ? "Star level" : "Level"} {preview?.levelBefore ?? 1} · Value{" "}
            {formatGold(preview?.valueBefore ?? shopValue(shop, 0, view.shopStates[tile.id]?.extraValue ?? 0))}
          </span>
        }
        player={player}
        icon={
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border-2 border-ink bg-cream shadow-ink-sm">
            <TileTypeIcon tile={tile} accent={district.color} className="h-7 w-7" />
          </span>
        }
      />
      <div className="space-y-3 p-4">
        <div className="rounded-2xl border-2 border-ink/15 bg-cream/70 px-3.5 py-2">
          <InfoRow label="Your cash" value={formatGold(player.cash)} />
          <InfoRow
            label={bankFunded ? "Maximum the Bank may invest now" : "Maximum you may invest now"}
            value={<GoldPill>{formatGold(max)}</GoldPill>}
          />
          {bankFunded ? (
            <InfoRow label="Cost to you" value="0 G · the Bank pays" strong />
          ) : (
            <>
              <InfoRow
                label="Per-turn investment budget"
                value={`${formatNumber(view.turnInvestmentUsed)} / ${formatNumber(GAME_RULES.investment.turnLimit)} G used`}
              />
              {budgetLeft < max ? <InfoRow label="Budget left this turn" value={formatGold(budgetLeft)} /> : null}
            </>
          )}
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <label htmlFor="invest-amount" className="field-label">
              Investment amount (G)
            </label>
            <span className="text-xs font-bold text-ink-soft">Whole numbers only</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id="invest-amount"
              type="number"
              inputMode="numeric"
              min={1}
              max={max}
              step={1}
              value={text}
              onChange={(event) => onTextChange(event.target.value)}
              onBlur={() => setText(String(amount))}
              aria-invalid={!valid}
              aria-describedby="invest-amount-help"
              className="number-field w-28"
            />
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Investment presets">
              {presets.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className={`rounded-full border-2 border-ink px-3 py-1.5 text-xs font-extrabold transition ${
                    valid && parsed === preset.value ? "bg-ink text-cream" : "bg-cream hover:bg-[#f6e8cf]"
                  }`}
                  onClick={() => applyAmount(preset.value)}
                  aria-pressed={valid && parsed === preset.value}
                  title={`${preset.label}: ${formatGold(preset.value)}`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          <input
            type="range"
            min={1}
            max={max}
            step={1}
            value={amount}
            onChange={(event) => applyAmount(Number(event.target.value))}
            className="story-range mt-3 w-full"
            style={{ "--range-progress": `${((amount - 1) / Math.max(1, max - 1)) * 100}%` } as CSSProperties}
            aria-label="Investment amount slider"
            aria-valuetext={`${formatNumber(amount)} gold, from 1 to ${formatNumber(max)}`}
          />
          <div className="mt-1 flex items-center justify-between text-[0.68rem] font-extrabold text-ink-soft">
            <span>1 G</span>
            <span>{formatGold(max)}</span>
          </div>
          <p id="invest-amount-help" className={`mt-1 text-xs font-bold ${valid ? "text-ink-soft" : "text-brick"}`}>
            {valid
              ? `Investing ${formatGold(parsed)}.`
              : `Enter a whole number from 1 to ${formatNumber(max)} G.`}
          </p>
        </div>

        <div className="rounded-2xl border-2 border-ink bg-[#fffaf0] px-3.5 py-2 shadow-ink-sm" aria-live="polite">
          <p className="eyebrow mb-1">Preview at {formatGold(amount)}</p>
          {preview ? (
            <>
              <InfoRow
                label={isPlotShop ? "Property value" : "Shop value"}
                value={
                  <>
                    {formatGold(preview.valueBefore)} → <strong>{formatGold(preview.valueAfter)}</strong>
                  </>
                }
              />
              <InfoRow
                label={isPlotShop ? "Star level" : "Shop level"}
                value={
                  <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
                    Level {preview.levelBefore} → Level {preview.levelAfter}
                    {levelsGained > 0 ? (
                      <span className="rounded-full border border-ink bg-marigold px-2 py-0.5 text-[0.65rem] font-black">
                        {levelsGained > 1 ? `+${levelsGained} levels!` : "Level up!"}
                      </span>
                    ) : null}
                  </span>
                }
              />
              <InfoRow
                label="Fee for visitors"
                value={
                  <>
                    {formatGold(preview.feeBefore)} → <strong>{formatGold(preview.feeAfter)}</strong>
                  </>
                }
              />
              <InfoRow
                label="Invested capital"
                value={`${formatGold(preview.invested + amount)} / ${formatGold(preview.maxCapital)}`}
              />
              <InfoRow label="Capital room left" value={formatGold(Math.max(0, preview.room - amount))} />
              <InfoRow
                label="Your cash after investing"
                value={formatGold(bankFunded ? player.cash : player.cash - amount)}
              />
            </>
          ) : (
            <p className="py-2 text-sm font-bold text-ink-soft">No preview is available.</p>
          )}
        </div>

        <p className="text-xs font-bold text-ink-soft">
          {fromCard
            ? `“${pending.cardTitle ?? "Venture card"}” lets you invest in ${title}. Investing is optional and ends your turn.`
            : isPlotShop
              ? "You landed on your own 3-Star Shop. You can invest only in the property you landed on. One visit invests at most 999 G. Investing ends your turn."
              : "You landed on your own shop. You can invest only in the shop you landed on. One visit invests at most 999 G. Investing ends your turn."}
        </p>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="ink-button btn-secondary"
            onClick={() => onAction({ type: "skipInvest", seat: player.seat, tileId: tile.id })}
            disabled={busy}
          >
            Skip investment
          </button>
          <button
            type="button"
            className="ink-button btn-primary"
            onClick={() => onAction({ type: "invest", seat: player.seat, tileId: tile.id, amount: parsed })}
            disabled={busy || !valid}
          >
            Confirm investment · {valid ? formatGold(parsed) : "—"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Rival shop: pay the fee first */

function RivalShopDialog({
  view,
  player,
  pending,
  busy,
  onAction,
}: DialogPlayerProps & { pending: RivalShopPending }) {
    const tile = findTile(view.board, pending.tileId);
  const shopState = view.shopStates[pending.tileId];
  const shop = tile ? propertyShop(tile, shopState) : null;
  const district = tile?.districtId ? findDistrict(view.board, tile.districtId) : undefined;
  const owner = view.players[pending.ownerSeat];
  if (!tile || !district || !owner || !shopState || (tile.type === "plot" && !shopState.building)) return null;
  const isPlot = tile.type === "plot";
  const buildingMeta = isPlot && shopState.building ? PLOT_BUILDINGS[shopState.building] : null;
  const propertyName = propertyDisplayName(tile, shopState);

  const titleId = "rival-shop-title";
  const level = shop ? shopLevel(shop, shopState.invested) : 1;
  const value = shop
    ? shopValue(shop, shopState.invested, shopState.extraValue ?? 0)
    : plotBuildingValue(shopState);
  const cost = pending.forceBuyCost;

  const fee = pending.fee;
  const holders = view.players
    .map((candidate) => ({ seat: candidate.seat, shares: candidate.shares[tile.districtId as string] ?? 0 }))
    .filter((holder) => holder.shares > 0);
  const settlement = shop ? calculateFeeSettlement(fee, holders, player.seat) : null;
  const payerNetCost = settlement?.payerNetCost ?? fee;
  const payerDividend = settlement?.payerDividend ?? 0;
  const dividendPercent = settlement?.dividendPercent ?? 0;
  const feeAffordable = player.cash >= payerNetCost;
  const shortForFee = Math.max(0, payerNetCost - player.cash);
  const canBuyoutAfterFee = feeAffordable && player.cash - payerNetCost >= cost;
  const split = settlement?.shares ?? [];
  const dividendPool = settlement?.dividendPool ?? 0;
  const ownerGets = fee;
  const ownerDef = getSeatDefinition(owner.seat);
  const ownership = shop ? districtOwnership(view, district.id, owner.seat) : null;
  const totalShops = shop ? countDistrictShops(view, district.id) : 0;
  const commissioners = view.players.filter(
    (candidate) =>
      candidate.seat !== player.seat && !candidate.bankrupt && (candidate.commissionPercent ?? 0) > 0,
  );

  return (
    <Modal labelledBy={titleId} panelClassName="max-w-xl overflow-hidden">
      <DialogHeader
        titleId={titleId}
        eyebrow={isPlot ? "Rival building · pay the fee first" : "Rival shop · pay the fee first"}
        title={propertyName}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <DistrictEmblem color={district.color} size={18} title="" />
            {district.name} · Owned by {owner.name} ·{" "}
            {shop ? `Step ${level}` : buildingMeta?.name} · Value {formatGold(value)}
          </span>
        }
        player={player}
        icon={
          <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-ink bg-cream shadow-ink-sm">
            <TileTypeIcon tile={tile} accent={district.color} className="h-9 w-9" />
            <SeatMark
              seat={owner.seat}
              size={18}
              title=""
              className="absolute -bottom-1.5 -right-1.5 rounded-full ring-2 ring-cream"
            />
          </span>
        }
      />
      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-ink/15 bg-cream/70 px-3.5 py-2.5">
          <span className="inline-flex items-center gap-1.5 text-sm font-extrabold">
            <SeatMark seat={owner.seat} size={18} title="" />
            <span style={{ color: ownerDef.color }}>{ownerDef.glyph}</span>
            {owner.name}
          </span>
          <span className="text-xs font-bold text-ink-soft">
            Your cash: <strong className="tab-num text-ink">{formatGold(player.cash)}</strong>
          </span>
        </div>

        <div className="grid gap-3">
          <div className="rounded-2xl border-2 border-ink/20 bg-[#fffaf0] p-3.5">
            <p className="eyebrow">Required step</p>
            <h3 className="font-display text-lg font-black leading-tight">Pay the fee first</h3>
            <p className="mt-1">
              <GoldPill>{formatGold(fee)}</GoldPill>
            </p>
            <p className="mt-2 text-xs font-semibold leading-relaxed text-ink-soft">
              {shop && ownership ? (
                <>
                  {owner.name} receives the full fee of {formatGold(ownerGets)} ({ownership.ownedShops} of {totalShops}{" "}
                  shops owned, fee multiplier ×{feeMultiplierFor(totalShops, ownership.ownedShops)}).{" "}
                  {dividendPool > 0
                    ? `The Bank pays a ${formatGold(dividendPool)} dividend (${dividendPercent}% of the fee) to ${district.name} shareholders. Your own dividend is ${formatGold(payerDividend)}, so your net cost is ${formatGold(payerNetCost)}.`
                    : "No dividend is paid."}
                </>
              ) : (
                <>
                  {owner.name} receives the full fee of {formatGold(ownerGets)} for {buildingMeta?.name ?? propertyName}. The
                  fee goes directly to the owner; no district dividend is paid. {buildingMeta?.visitorEffect}
                </>
              )}
            </p>
            {commissioners.length > 0 && fee > 0 ? (
              <p className="mt-2 rounded-lg border border-plum/30 bg-[#f0e7fa] px-2 py-1.5 text-[0.7rem] font-bold leading-snug text-plum">
                Commission from the Bank:{" "}
                {commissioners
                  .map(
                    (candidate) =>
                      `${candidate.name} ${candidate.commissionPercent}% (+${formatGold(Math.floor((fee * (candidate.commissionPercent ?? 0)) / 100))})`,
                  )
                  .join(" · ")}
                . The payer still pays the full fee.
              </p>
            ) : null}
            {split.length > 0 ? (
              <ul className="mt-2 space-y-1 border-t border-dashed border-ink/20 pt-2">
                {split.map((share) => {
                  const holder = view.players[share.seat];
                  return (
                    <li key={share.seat} className="flex items-center justify-between gap-2 text-[0.7rem] font-bold">
                      <span className="inline-flex items-center gap-1">
                        <SeatMark seat={share.seat} size={13} title="" />
                        {holder?.name.split(" ")[0] ?? `Seat ${share.seat + 1}`} ({share.shares} sh)
                      </span>
                      <span className="tab-num money-positive">{formatGold(share.amount)}</span>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {!feeAffordable ? (
              <p className="mt-2 rounded-lg border border-[#a23c2a]/40 bg-[#fbe9dc] px-2 py-1.5 text-[0.7rem] font-bold leading-snug text-[#7a2b1c]">
                You are {formatGold(shortForFee)} short of the net fee. After you choose this, you must sell stocks or shops
                to cover the debt.
              </p>
            ) : null}
            <button
              type="button"
              className="ink-button btn-primary mt-3 w-full"
              onClick={() => onAction({ type: "payFee", seat: player.seat, tileId: tile.id })}
              disabled={busy}
              data-autofocus
            >
              Pay fee first · {dividendPool > 0 ? `net ${formatGold(payerNetCost)}` : formatGold(fee)}
            </button>
          </div>

          <div className="rounded-2xl border-2 border-ink/20 bg-[#fffaf0] p-3.5">
            <p className="eyebrow">After the fee</p>
            <h3 className="font-display text-lg font-black leading-tight">Optional buyout</h3>
            <p className="mt-1">
              <GoldPill>{formatGold(cost)}</GoldPill>
            </p>
            <p className="mt-2 text-xs font-semibold leading-relaxed text-ink-soft">
              You always pay the fee first. After it is paid in full, you may buy out {propertyName} for{" "}
              {GAME_RULES.forceBuy.multiplier} × {formatGold(value)} value = {formatGold(cost)}, or decline.{" "}
              {owner.name} would receive {formatGold(Math.min(cost, value * GAME_RULES.forceBuy.sellerMultiplier))} and
              the Bank keeps {formatGold(cost - Math.min(cost, value * GAME_RULES.forceBuy.sellerMultiplier))}.{" "}
              {shop
                ? `The shop keeps its expansion step ${level} and current value.`
                : `The building stays ${buildingMeta?.name ?? "the same building"} and keeps its current value.`}{" "}
              A forced buyout pays {owner.name} 3 × value; the Bank keeps the other 2 × value.
            </p>
            <p
              className={`mt-2 rounded-lg border px-2 py-1.5 text-[0.7rem] font-bold leading-snug ${
                canBuyoutAfterFee
                  ? "border-harbor/25 bg-sky/60 text-[#21456b]"
                  : "border-[#a23c2a]/40 bg-[#fbe9dc] text-[#7a2b1c]"
              }`}
            >
              {canBuyoutAfterFee
                ? `Cash after the net fee: ${formatGold(player.cash - payerNetCost)}. That covers the ${formatGold(cost)} buyout.`
                : `Cash after the net fee: ${formatGold(Math.max(0, player.cash - payerNetCost))}. That does not cover the ${formatGold(cost)} buyout, so no buyout offer will open.`}
            </p>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Rival buyout (after the fee) */

function RivalBuyoutDialog({
  view,
  player,
  pending,
  busy,
  onAction,
}: DialogPlayerProps & { pending: RivalBuyoutPending }) {
  const tile = findTile(view.board, pending.tileId);
  const shopState = view.shopStates[pending.tileId];
  const shop = tile ? propertyShop(tile, shopState) : null;
  const district = tile?.districtId ? findDistrict(view.board, tile.districtId) : undefined;
  const owner = view.players[pending.ownerSeat];
  if (!tile || !district || !owner || !shopState || (tile.type === "plot" && !shopState.building)) return null;
  const isPlot = tile.type === "plot";
  const buildingMeta = isPlot && shopState.building ? PLOT_BUILDINGS[shopState.building] : null;
  const propertyName = propertyDisplayName(tile, shopState);

  const titleId = "rival-buyout-title";
  const level = shop ? shopLevel(shop, shopState.invested) : 1;
  const value = shop
    ? shopValue(shop, shopState.invested, shopState.extraValue ?? 0)
    : plotBuildingValue(shopState);
  const cost = pending.forceBuyCost;
  const affordable = player.cash >= cost;
  const sellerCut = Math.min(cost, value * GAME_RULES.forceBuy.sellerMultiplier);
  const bankCut = cost - sellerCut;
  const ownerDef = getSeatDefinition(owner.seat);

  return (
    <Modal labelledBy={titleId} panelClassName="max-w-xl overflow-hidden">
      <DialogHeader
        titleId={titleId}
        eyebrow="Fee paid · optional buyout"
        title={propertyName}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <DistrictEmblem color={district.color} size={18} title="" />
            {district.name} · Owned by {owner.name} ·{" "}
            {shop ? `Step ${level}` : buildingMeta?.name} · Value {formatGold(value)}
          </span>
        }
        player={player}
        icon={
          <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-ink bg-cream shadow-ink-sm">
            <TileTypeIcon tile={tile} accent={district.color} className="h-9 w-9" />
            <SeatMark
              seat={owner.seat}
              size={18}
              title=""
              className="absolute -bottom-1.5 -right-1.5 rounded-full ring-2 ring-cream"
            />
          </span>
        }
      />
      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-ink/15 bg-cream/70 px-3.5 py-2.5">
          <span className="inline-flex items-center gap-1.5 text-sm font-extrabold">
            <SeatMark seat={owner.seat} size={18} title="" />
            <span style={{ color: ownerDef.color }}>{ownerDef.glyph}</span>
            {owner.name}
          </span>
          <span className="text-xs font-bold text-ink-soft">
            Your cash: <strong className="tab-num text-ink">{formatGold(player.cash)}</strong>
          </span>
        </div>

        <AlertNote>
          The {formatGold(pending.feePaid)} fee is paid in full. You may now buy out this property for{" "}
          {GAME_RULES.forceBuy.multiplier} × {formatGold(value)} value = {formatGold(cost)}, or decline and keep your
          cash.
        </AlertNote>

        <div className="rounded-2xl border-2 border-ink/20 bg-[#fffaf0] p-3.5">
          <InfoRow label="Buyout price" value={<GoldPill>{formatGold(cost)}</GoldPill>} strong />
          <InfoRow label={`${owner.name} receives (${GAME_RULES.forceBuy.sellerMultiplier} × value)`} value={formatGold(sellerCut)} />
          <InfoRow label="The Bank keeps" value={formatGold(bankCut)} />
          <InfoRow
            label={shop ? "Shop expansion step after buyout" : "Building after buyout"}
            value={shop ? `Step ${level} (kept)` : `${buildingMeta?.name ?? "Same building"} (kept)`}
          />
          <InfoRow label="Your cash after buyout" value={formatGold(player.cash - cost)} />
        </div>

        <p
          className={`rounded-lg border px-3 py-2 text-xs font-bold leading-snug ${
            affordable
              ? "border-harbor/25 bg-sky/60 text-[#21456b]"
              : "border-[#a23c2a]/40 bg-[#fbe9dc] text-[#7a2b1c]"
          }`}
        >
          {affordable
            ? `You have enough cash for the buyout. The property keeps its current value and upgrades. Your turn ends after the choice.`
            : `You cannot afford the buyout. Decline to end your turn; the fee stays paid.`}
        </p>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="ink-button btn-secondary"
            onClick={() => onAction({ type: "declineBuyout", seat: player.seat, tileId: tile.id })}
            disabled={busy}
            data-autofocus
          >
            Decline · keep cash
          </button>
          <button
            type="button"
            className="ink-button btn-harbor"
            onClick={() => onAction({ type: "forceBuy", seat: player.seat, tileId: tile.id })}
            disabled={busy || !affordable}
          >
            Buy out · {formatGold(cost)}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Stock trading */

const STOCK_CONTEXT_META: Record<
  StockTradingPending["context"],
  { eyebrow: string; title: string; note: string }
> = {
  "bank-pass": {
    eyebrow: "Passing the Bank",
    title: "Buy stock",
    note: "Buying pauses your move. You may buy in one district per visit. Press Done to continue the remaining steps.",
  },
  "bank-land": {
    eyebrow: "Arrived at the Bank",
    title: "Buy stock",
    note: "You may buy in one district per visit. Press Done when you are finished; your turn then ends.",
  },
  broker: {
    eyebrow: "Stock Broker",
    title: "Buy stock",
    note: "You may buy in one district per visit. Press Done when you are finished; your turn then ends.",
  },
  "card-bank": {
    eyebrow: "Bank by venture card",
    title: "Buy stock",
    note: "You may buy in one district per visit. Press Done when you are finished; your turn then ends.",
  },
  "card-stock": {
    eyebrow: "Venture card stock offer",
    title: "Buy stock",
    note: "The card price applies to this purchase. One district per visit. Press Done when you are finished; your turn then ends.",
  },
  "card-stock-sell": {
    eyebrow: "Venture card stock sale",
    title: "Sell stock at a premium",
    note: "The card price applies to this sale. One district per card. Press Done when you are finished; your turn then ends.",
  },
};

function CardStockSellDialog({
  view,
  player,
  pending,
  busy,
  onAction,
}: DialogPlayerProps & { pending: StockTradingPending }) {
  const titleId = "card-stock-sell-title";
  const meta = STOCK_CONTEXT_META[pending.context];
  const soldDistrictId = pending.boughtDistrictId ?? null;
  const soldDistrict = soldDistrictId ? findDistrict(view.board, soldDistrictId) : undefined;
  const pricePercent = pending.pricePercent ?? 100;
  const heldDistricts = view.board.districts.filter((district) => (player.shares[district.id] ?? 0) > 0);
  const [selectedId, setSelectedId] = useState(() => soldDistrictId ?? heldDistricts[0]?.id ?? "");
  const [qty, setQty] = useState(1);
  const district = findDistrict(view.board, soldDistrictId ?? selectedId) ?? heldDistricts[0];
  if (!district) return null;
  const held = player.shares[district.id] ?? 0;
  const marketPrice = calculateStockPrice(view, district.id);
  const price = calculateStockPriceWithPercent(view, district.id, pricePercent);
  const clampedQty = Math.max(1, Math.min(qty, Math.max(1, held)));
  const total = clampedQty * price;
  const canSell = !soldDistrictId && held >= 1;

  return (
    <Modal labelledBy={titleId} panelClassName="max-w-xl overflow-hidden">
      <DialogHeader
        titleId={titleId}
        eyebrow={meta.eyebrow}
        title={meta.title}
        subtitle={`${player.name} · Cash ${formatGold(player.cash)} · Price ${pricePercent}% of market`}
        player={player}
      />
      <div className="thin-scroll max-h-[64vh] space-y-3 overflow-y-auto p-4">
        <p className="text-xs font-bold leading-snug text-ink-soft">
          The Bank pays {pricePercent}% of the current market price. Choose one district and sell 1 share or more. Press
          Done to decline or continue.
        </p>
        {heldDistricts.length === 0 ? (
          <p className="rounded-xl border border-dashed border-ink/25 bg-cream/50 px-3 py-2 text-xs font-bold text-ink-soft">
            You have no shares to sell.
          </p>
        ) : (
          <section aria-label="Choose one district to sell">
            <div className="grid grid-cols-2 gap-2">
              {heldDistricts.map((option) => {
                const optionPrice = calculateStockPriceWithPercent(view, option.id, pricePercent);
                const optionHeld = player.shares[option.id] ?? 0;
                const isSelected = option.id === district.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={isSelected}
                    disabled={Boolean(soldDistrictId) || busy}
                    onClick={() => {
                      setSelectedId(option.id);
                      setQty(1);
                    }}
                    className={`flex min-w-0 items-center gap-2 rounded-xl border-2 px-2.5 py-2 text-left transition ${
                      isSelected
                        ? "border-ink bg-[#fffaf0] shadow-[2px_2px_0_#2b2523]"
                        : "border-ink/15 bg-cream/70 hover:border-ink/50"
                    } disabled:cursor-not-allowed`}
                    style={{ borderLeftColor: option.color, borderLeftWidth: "5px" }}
                  >
                    <DistrictEmblem color={option.color} size={24} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-display text-sm font-black leading-tight">{option.name}</span>
                      <span className="tab-num block text-[0.66rem] font-bold text-ink-soft">
                        {formatGold(optionPrice)} each · hold {optionHeld}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
        <section
          aria-label={`Sell ${district.name} stock`}
          className="rounded-xl border-2 border-ink/20 bg-[#fffaf0] p-3"
          style={{ borderLeftColor: district.color, borderLeftWidth: "6px" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <DistrictEmblem color={district.color} size={28} />
              <div className="min-w-0">
                <h3 className="truncate font-display text-base font-black leading-tight">{district.name}</h3>
                <p className="text-[0.68rem] font-bold text-ink-soft">
                  Card price <strong className="tab-num text-ink">{formatGold(price)}</strong> · Market{" "}
                  {formatGold(marketPrice)} · You hold <strong className="tab-num text-ink">{held}</strong>
                </p>
              </div>
            </div>
            <span className="tab-num rounded-lg border border-ink/20 bg-cream px-2 py-1 text-[0.68rem] font-extrabold">
              {clampedQty} share{clampedQty === 1 ? "" : "s"} = {formatGold(total)}
            </span>
          </div>
          {soldDistrictId ? (
            <div role="status" className="mt-2.5 rounded-lg border-2 border-fern/50 bg-[#e4f0de] px-3 py-2 text-xs font-bold leading-snug text-[#1f4f32]">
              Sale in {soldDistrict?.name ?? district.name} is complete. Press Done to continue.
            </div>
          ) : (
            <>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <QuantityStepper
                  id={`card-sell-qty-${district.id}`}
                  value={clampedQty}
                  min={1}
                  max={Math.max(1, held)}
                  onChange={setQty}
                  label={`${district.name} shares to sell`}
                  disabled={busy || !canSell}
                />
                <button
                  type="button"
                  className="ink-button btn-harbor flex-1 px-3.5 py-2 text-xs sm:flex-none sm:text-sm"
                  onClick={() =>
                    onAction({ type: "sellStock", seat: player.seat, districtId: district.id, shares: clampedQty })
                  }
                  disabled={busy || !canSell}
                >
                  Sell {clampedQty} share{clampedQty === 1 ? "" : "s"} · +{formatGold(total)}
                </button>
              </div>
              <p className="mt-1.5 text-[0.68rem] font-bold text-ink-soft">
                One district per card. The premium sale does not move the market price.
              </p>
            </>
          )}
        </section>
      </div>
      <div className="flex flex-col gap-2 border-t-2 border-ink/80 bg-[#f6e8cf] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-md text-xs font-bold leading-snug text-ink-soft">{meta.note}</p>
        <button
          type="button"
          className="ink-button btn-primary shrink-0"
          onClick={() => onAction({ type: "endTrading", seat: player.seat })}
          disabled={busy}
          data-autofocus={soldDistrictId ? true : undefined}
        >
          Done
        </button>
      </div>
    </Modal>
  );
}

function StockTradingDialog(props: DialogPlayerProps & { pending: StockTradingPending }) {
  if (props.pending.mode === "sell") {
    return <CardStockSellDialog {...props} />;
  }
  return <BuyStockTradingDialog {...props} />;
}

function BuyStockTradingDialog({
  view,
  player,
  pending,
  busy,
  onAction,
}: DialogPlayerProps & { pending: StockTradingPending }) {
  const titleId = "stock-trading-title";
  const meta = STOCK_CONTEXT_META[pending.context];
  const boughtDistrictId = pending.boughtDistrictId ?? null;
  const boughtDistrict = boughtDistrictId ? findDistrict(view.board, boughtDistrictId) : undefined;
  const [selectedId, setSelectedId] = useState(() => boughtDistrictId ?? view.board.districts[0]?.id ?? "");
  const [qty, setQty] = useState(1);
  const [receipt, setReceipt] = useState<{ districtId: string; shares: number; total: number } | null>(null);

  const cash = player.cash;
  const stockValue = sharesMarketValueAll(view, player.seat);
  const netWorth = calculateNetWorth(view, player.seat);
  const target = view.setup.targetNetWorth;
  const progress = Math.max(0, Math.min(100, (netWorth / target) * 100));
  const maxPerPurchase = GAME_RULES.stocks.maxSharesPerPurchase;
  const district = findDistrict(view.board, boughtDistrictId ?? selectedId) ?? view.board.districts[0];
  if (!district) return null;

  const pricePercent = pending.pricePercent ?? 100;
  const marketPrice = calculateStockPrice(view, district.id);
  const price = calculateStockPriceWithPercent(view, district.id, pricePercent);
  const held = player.shares[district.id] ?? 0;
  const maxBuy = maxBuyableShares(view, player.seat, district.id, pricePercent);
  const clampedQty = Math.max(1, Math.min(qty, Math.max(1, maxBuy)));
  const total = clampedQty * price;
  const canBuy = !boughtDistrictId && maxBuy >= 1;

  const selectDistrict = (districtId: string) => {
    if (boughtDistrictId) return;
    setSelectedId(districtId);
    setQty(1);
  };
  const buy = () => {
    if (!canBuy || busy) return;
    setReceipt({ districtId: district.id, shares: clampedQty, total });
    onAction({ type: "buyStock", seat: player.seat, districtId: district.id, shares: clampedQty });
  };

  return (
    <Modal labelledBy={titleId} panelClassName="max-w-xl overflow-hidden">
      <DialogHeader
        titleId={titleId}
        eyebrow={meta.eyebrow}
        title={meta.title}
        subtitle={`${player.name} · Cash ${formatGold(cash)}`}
        player={player}
      />
      <div className="border-b border-ink/15 bg-cream/60 px-4 py-2.5">
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg border border-ink/15 bg-cream px-2 py-1">
            <div className="text-[0.55rem] font-extrabold uppercase tracking-wider text-ink-soft">Cash</div>
            <div className="tab-num text-xs font-black sm:text-sm">{formatGold(cash)}</div>
          </div>
          <div className="rounded-lg border border-ink/15 bg-cream px-2 py-1">
            <div className="text-[0.55rem] font-extrabold uppercase tracking-wider text-ink-soft">Stock value</div>
            <div className="tab-num text-xs font-black sm:text-sm">{formatGold(stockValue)}</div>
          </div>
          <div className="rounded-lg border border-ink/15 bg-cream px-2 py-1">
            <div className="text-[0.55rem] font-extrabold uppercase tracking-wider text-ink-soft">Net worth</div>
            <div className="tab-num text-xs font-black sm:text-sm">{formatGold(netWorth)}</div>
          </div>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <div className="h-2 flex-1 overflow-hidden rounded-full border-2 border-ink/60 bg-[#eadbc2]">
            <div
              className="h-full rounded-full bg-marigold"
              style={{ width: `${progress}%` }}
              role="progressbar"
              aria-label="Progress toward target net worth"
              aria-valuemin={0}
              aria-valuemax={target}
              aria-valuenow={Math.min(netWorth, target)}
            />
          </div>
          <span className="tab-num shrink-0 text-[0.65rem] font-extrabold text-ink-soft">
            {formatNumber(netWorth)} / {formatNumber(target)} G
          </span>
        </div>
      </div>

      <div className="thin-scroll max-h-[64vh] space-y-3 overflow-y-auto p-3 sm:p-4">
        <section aria-label="Choose one district">
          <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
            <h3 className="field-label mb-0">1. Choose one district</h3>
            <span className="text-[0.65rem] font-extrabold text-ink-soft">
              Buy 1–{maxPerPurchase} shares · one district per visit
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {view.board.districts.map((option) => {
              const optionPrice = calculateStockPriceWithPercent(view, option.id, pricePercent);
              const optionHeld = player.shares[option.id] ?? 0;
              const isSelected = option.id === district.id;
              const isBought = boughtDistrictId === option.id;
              const isLockedOut = Boolean(boughtDistrictId) && !isBought;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={isSelected}
                  disabled={Boolean(boughtDistrictId) || busy}
                  onClick={() => selectDistrict(option.id)}
                  className={`flex min-w-0 items-center gap-2 rounded-xl border-2 px-2.5 py-2 text-left transition ${
                    isSelected
                      ? "border-ink bg-[#fffaf0] shadow-[2px_2px_0_#2b2523]"
                      : "border-ink/15 bg-cream/70 hover:border-ink/50"
                  } disabled:cursor-not-allowed ${isLockedOut ? "opacity-40" : ""}`}
                  style={{ borderLeftColor: option.color, borderLeftWidth: "5px" }}
                >
                  <DistrictEmblem color={option.color} size={24} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-1">
                      <span className="truncate font-display text-sm font-black leading-tight">{option.name}</span>
                      {isBought ? (
                        <span className="shrink-0 rounded-full border border-fern/50 bg-[#e4f0de] px-1.5 py-0.5 text-[0.55rem] font-black uppercase tracking-wide text-[#1f6039]">
                          Bought
                        </span>
                      ) : null}
                    </span>
                    <span className="tab-num block text-[0.66rem] font-bold text-ink-soft">
                      {formatGold(optionPrice)} each · hold {optionHeld}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section
          aria-label={`Buy ${district.name} stock`}
          className="rounded-xl border-2 border-ink/20 bg-[#fffaf0] p-3"
          style={{ borderLeftColor: district.color, borderLeftWidth: "6px" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <div className="flex min-w-0 items-center gap-2">
              <DistrictEmblem color={district.color} size={28} />
              <div className="min-w-0">
                <h3 className="truncate font-display text-base font-black leading-tight">{district.name}</h3>
                <p className="text-[0.68rem] font-bold text-ink-soft">
                  Price <strong className="tab-num text-ink">{formatGold(price)}</strong> · You hold{" "}
                  <strong className="tab-num text-ink">{held}</strong>
                </p>
                {pricePercent !== 100 ? (
                  <p className="text-[0.64rem] font-extrabold text-[#7a4a12]">
                    Card price: {pricePercent}% of the {formatGold(marketPrice)} market price
                  </p>
                ) : null}
              </div>
            </div>
            <span className="tab-num rounded-lg border border-ink/20 bg-cream px-2 py-1 text-[0.68rem] font-extrabold">
              {clampedQty} share{clampedQty === 1 ? "" : "s"} = {formatGold(total)}
            </span>
          </div>

          {boughtDistrictId ? (
            <div
              role="status"
              className="mt-2.5 rounded-lg border-2 border-fern/50 bg-[#e4f0de] px-3 py-2 text-xs font-bold leading-snug text-[#1f4f32]"
            >
              {receipt && receipt.districtId === boughtDistrictId ? (
                <>
                  Bought {receipt.shares} share{receipt.shares === 1 ? "" : "s"} of{" "}
                  {boughtDistrict?.name ?? district.name} for {formatGold(receipt.total)}.{" "}
                </>
              ) : (
                <>You bought stock in {boughtDistrict?.name ?? district.name} this visit. </>
              )}
              One district per visit. Press Done to continue.
            </div>
          ) : (
            <>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <QuantityStepper
                  id={`stock-qty-${district.id}`}
                  value={clampedQty}
                  min={1}
                  max={Math.max(1, maxBuy)}
                  onChange={setQty}
                  label={`${district.name} shares to buy`}
                  disabled={busy || maxBuy < 1}
                />
                <button
                  type="button"
                  className="ink-button btn-harbor flex-1 px-3.5 py-2 text-xs sm:flex-none sm:text-sm"
                  onClick={buy}
                  disabled={busy || !canBuy}
                >
                  Buy {clampedQty} share{clampedQty === 1 ? "" : "s"} · {formatGold(total)}
                </button>
              </div>
              <p className={`mt-1.5 text-[0.68rem] font-bold ${canBuy ? "text-ink-soft" : "text-brick"}`}>
                {maxBuy === 0
                  ? `Not enough cash for one share (price ${formatGold(price)}).`
                  : `You can buy up to ${maxBuy} share${maxBuy === 1 ? "" : "s"} right now (cash ${formatGold(cash)}).`}
              </p>
            </>
          )}
        </section>

        <p className="px-1 text-[0.68rem] font-bold leading-snug text-ink-soft">
          Buy up to {maxPerPurchase} shares per visit. Sell stocks at the start of your turn, before you roll. Share
          prices track 4% of the average shop value in the district. Trades of 10 or more shares move the price by
          floor(price ÷ 16) + 1. Venture cards can also shift the price.
        </p>
      </div>

      <div className="flex flex-col gap-2 border-t-2 border-ink/80 bg-[#f6e8cf] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-md text-xs font-bold leading-snug text-ink-soft">{meta.note}</p>
        <button
          type="button"
          className="ink-button btn-primary shrink-0"
          onClick={() => onAction({ type: "endTrading", seat: player.seat })}
          disabled={busy}
          data-autofocus={boughtDistrictId ? true : undefined}
        >
          {pending.context === "bank-pass" ? "Done · continue move" : "Done"}
        </button>
      </div>
    </Modal>
  );
}

function StockSellRow({
  district,
  held,
  price,
  player,
  busy,
  onAction,
}: {
  district: PublicGameView["board"]["districts"][number];
  held: number;
  price: number;
  player: PlayerState;
  busy: boolean;
  onAction: (action: GameAction) => void;
}) {
  const [qty, setQty] = useState(1);
  const safeQty = Math.max(1, Math.min(held, qty));
  return (
    <li
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-ink/20 bg-[#fffaf0] px-3 py-2"
      style={{ borderLeftColor: district.color, borderLeftWidth: "6px" }}
    >
      <div className="flex min-w-0 items-center gap-2">
        <DistrictEmblem color={district.color} size={24} />
        <div className="min-w-0">
          <p className="truncate text-sm font-black leading-tight">{district.name}</p>
          <p className="tab-num text-[0.68rem] font-bold text-ink-soft">
            {held} share{held === 1 ? "" : "s"} · {formatGold(price)} each
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <QuantityStepper
          id={`pre-sell-${district.id}`}
          value={safeQty}
          min={1}
          max={held}
          onChange={setQty}
          label={`${district.name} shares to sell`}
          disabled={busy}
          compact
        />
        <button
          type="button"
          className="ink-button btn-secondary px-2.5 py-1.5 text-xs"
          onClick={() => onAction({ type: "sellStock", seat: player.seat, districtId: district.id, shares: safeQty })}
          disabled={busy}
        >
          Sell {safeQty} · +{formatGold(safeQty * price)}
        </button>
      </div>
    </li>
  );
}

/** Start-of-turn selling before the roll. Selling in any district is legal in the awaitRoll phase. */
export function StockSellDialog({
  view,
  player,
  open,
  busy,
  onAction,
  onClose,
}: {
  view: PublicGameView;
  player: PlayerState;
  open: boolean;
  busy: boolean;
  onAction: (action: GameAction) => void;
  onClose: () => void;
}) {
  if (!open) return null;
  const titleId = "stock-sell-title";
  const heldDistricts = view.board.districts.filter((district) => (player.shares[district.id] ?? 0) > 0);
  const stockValue = sharesMarketValueAll(view, player.seat);
  return (
    <Modal labelledBy={titleId} panelClassName="max-w-xl overflow-hidden" onEscape={busy ? undefined : onClose}>
      <DialogHeader
        titleId={titleId}
        eyebrow="Before you roll"
        title="Sell stocks"
        subtitle={`${player.name} · Cash ${formatGold(player.cash)} · Stocks ${formatGold(stockValue)}`}
        player={player}
      />
      <div className="thin-scroll max-h-[62vh] space-y-2.5 overflow-y-auto p-4">
        <p className="text-xs font-bold leading-snug text-ink-soft">
          Sell shares at the current price before you roll. Choose any district and number of shares. Selling does not
          use your roll; press Done when you are finished.
        </p>
        {heldDistricts.length === 0 ? (
          <p className="rounded-xl border border-dashed border-ink/25 bg-cream/50 px-3 py-2 text-xs font-bold text-ink-soft">
            You have no shares to sell.
          </p>
        ) : (
          <ul className="space-y-2">
            {heldDistricts.map((district) => (
              <StockSellRow
                key={district.id}
                district={district}
                held={player.shares[district.id] ?? 0}
                price={calculateStockPrice(view, district.id)}
                player={player}
                busy={busy}
                onAction={onAction}
              />
            ))}
          </ul>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 border-t-2 border-ink/80 bg-[#f6e8cf] px-4 py-3">
        <p className="max-w-md text-xs font-bold leading-snug text-ink-soft">
          A sale of 10 or more shares moves the price down by floor(price ÷ 16) + 1, never below the shop-value price.
        </p>
        <button type="button" className="ink-button btn-primary shrink-0" onClick={onClose} disabled={busy} data-autofocus>
          Done
        </button>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Venture card grid */

function VenturePickDialog({
  view,
  player,
  busy,
  onAction,
}: DialogPlayerProps & { pending: VenturePickPending }) {
  const titleId = "venture-pick-title";
  const marks = view.ventureMarks ?? [];
  const cols = GAME_RULES.venture.gridColumns;
  const rows = GAME_RULES.venture.gridRows;
  const [hovered, setHovered] = useState<number | null>(null);
  const pickedCount = marks.filter((mark) => mark !== null).length;
  const firstFaceDown = marks.findIndex((mark) => mark === null);
  const bonusPreview = hovered !== null && marks[hovered] === null ? ventureLineBonus(marks, hovered, player.seat) : 0;
  const legendSeats = view.players.filter((candidate) => !candidate.bankrupt);
  const lineTable = ([4, 5, 6, 7, 8] as const)
    .map((count) => `${count}: ${GAME_RULES.venture.lineBonus[count]} G`)
    .join(" · ");

  return (
    <Modal labelledBy={titleId} panelClassName="max-w-xl overflow-hidden">
      <DialogHeader
        titleId={titleId}
        eyebrow="Venture square · card grid"
        title="Pick a face-down panel"
        subtitle={`${pickedCount} of ${marks.length} panels picked · your colour marks pay line bonuses`}
        player={player}
        icon={
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border-2 border-ink bg-[#f6d88f] font-display text-2xl font-black text-ink shadow-ink-sm">
            ✦
          </span>
        }
      />
      <div className="thin-scroll max-h-[72vh] space-y-3 overflow-y-auto p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border-2 border-ink/15 bg-cream/70 px-3 py-2 text-[0.66rem] font-extrabold">
          <span className="uppercase tracking-wide text-ink-soft">Marks</span>
          {legendSeats.map((candidate) => (
            <span key={candidate.seat} className="inline-flex items-center gap-1">
              <SeatMark seat={candidate.seat} size={15} title="" />
              {candidate.name.split(" ")[0]}
            </span>
          ))}
          <span className="text-ink-soft">Lines: {lineTable}</span>
        </div>

        <div
          className="mx-auto grid w-full max-w-[420px] gap-1.5"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          role="grid"
          aria-label={`Venture card grid, ${cols} by ${rows}`}
        >
          {Array.from({ length: cols * rows }, (_, index) => {
            const mark = marks[index] ?? null;
            const pickedBy = mark !== null ? view.players[mark] : undefined;
            const isHovered = hovered === index;
            const lineBonus = hovered !== null && mark === null ? ventureLineBonus(marks, index, player.seat) : 0;
            const seatColor = pickedBy ? getSeatDefinition(pickedBy.seat).color : null;
            return (
              <button
                key={index}
                type="button"
                role="gridcell"
                className={`relative flex aspect-square min-h-8 items-center justify-center rounded-lg border-2 text-xs font-black transition sm:min-h-10 ${
                  mark === null
                    ? "border-ink/30 bg-[#fffaf0] text-ink-soft hover:border-ink hover:bg-[#f6e8cf]"
                    : "border-ink/40"
                } ${isHovered ? "ring-2 ring-marigold" : ""}`}
                style={seatColor ? { backgroundColor: hexToRgba(seatColor, 0.24) } : undefined}
                aria-label={
                  mark === null
                    ? `Panel ${index + 1}, face down${lineBonus > 0 ? `, line bonus ${lineBonus} G` : ""}`
                    : `Panel ${index + 1}, picked by ${pickedBy?.name ?? "a player"}`
                }
                title={
                  mark === null
                    ? `Panel ${index + 1} · line bonus +${ventureLineBonus(marks, index, player.seat)} G`
                    : `Picked by ${pickedBy?.name ?? "a player"}`
                }
                disabled={busy || mark !== null}
                onClick={() => onAction({ type: "pickVenture", seat: player.seat, panelIndex: index })}
                onMouseEnter={() => setHovered(index)}
                onMouseLeave={() => setHovered((current) => (current === index ? null : current))}
                onFocus={() => setHovered(index)}
                onBlur={() => setHovered((current) => (current === index ? null : current))}
                data-autofocus={index === firstFaceDown ? true : undefined}
              >
                {mark === null ? (
                  <span className="text-[0.6rem] font-extrabold text-ink-soft/70">{index + 1}</span>
                ) : (
                  <SeatMark seat={mark} size={22} title="" />
                )}
                {mark === null && isHovered && lineBonus > 0 ? (
                  <span className="pointer-events-none absolute left-1/2 top-0 z-10 -translate-x-1/2 -translate-y-[115%] whitespace-nowrap rounded-md border border-ink bg-marigold px-1.5 py-0.5 text-[0.58rem] font-black shadow-ink-sm">
                    +{lineBonus} G
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <p className="text-center text-xs font-bold text-ink-soft" aria-live="polite">
          {bonusPreview > 0
            ? `Panel ${(hovered ?? 0) + 1} would complete a line: +${formatGold(bonusPreview)} line bonus.`
            : "Pick any face-down panel. Same-colour lines of 4 or more pay extra gold. Picked panels open a card."}
        </p>
        <p className="text-center text-[0.66rem] font-bold text-ink-soft">
          Every panel is used once. When all {marks.length} panels are picked, a fresh grid is dealt.
        </p>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Venture card */

function VentureDialog({
  view,
  player,
  pending,
  busy,
  onAction,
}: DialogPlayerProps & { pending: VenturePending }) {
  const card = getVentureCard(pending.cardId);
  if (!card) return null;
  const titleId = "venture-title";
  const effect = card.effect;

  const resolve = (choice?: string) => {
    if (choice === undefined) {
      onAction({ type: "resolveVenture", seat: player.seat, cardId: card.id });
    } else {
      onAction({ type: "resolveVenture", seat: player.seat, cardId: card.id, choice });
    }
  };

  const firstTile =
    pending.choiceKind === "tile" && pending.options[0] ? findTile(view.board, pending.options[0]) : undefined;
  const firstDistrict =
    pending.choiceKind === "district" && pending.options[0]
      ? findDistrict(view.board, pending.options[0])
      : undefined;
  const firstShop =
    pending.choiceKind === "shop" && pending.options[0] ? findTile(view.board, pending.options[0]) : undefined;


  let emblem: ReactNode = (
    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-ink bg-[#f6d88f] font-display text-3xl font-black text-ink shadow-ink-sm">
      ✦
    </span>
  );
  if (firstDistrict) {
    emblem = <DistrictEmblem color={firstDistrict.color} size={54} />;
  } else if (firstShop || firstTile) {
    const tileForIcon = (firstShop ?? firstTile) as NonNullable<typeof firstTile>;
    const district = tileForIcon.districtId ? findDistrict(view.board, tileForIcon.districtId) : undefined;
    emblem = (
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-ink bg-cream shadow-ink-sm">
        <TileTypeIcon tile={tileForIcon} accent={district?.color ?? "#d99a2b"} className="h-10 w-10" />
      </span>
    );
  }

  const playerShops = ownedShopTiles(view, player.seat);
  const infoLines: ReactNode[] = [];
  switch (effect.type) {
    case "gain-per-shop":
      infoLines.push(
        <>
          You own {playerShops.length} shop{playerShops.length === 1 ? "" : "s"}: {playerShops.length} ×{" "}
          {formatGold(effect.amountPerShop)} = <strong>{formatGold(playerShops.length * effect.amountPerShop)}</strong>{" "}
          from the Bank.
        </>,
      );
      break;
    case "gain-roll-bank":
      infoLines.push(<>Roll the die and take {effect.perRoll} × the number rolled from the Bank.</>);
      break;
    case "gain-roll-level-bank":
      infoLines.push(
        <>Take {effect.perRollPerLevel} G × the number rolled × your level (level {player.level}) from the Bank.</>,
      );
      break;
    case "gain-half-salary":
      infoLines.push(<>Take half of your current salary from the Bank (rounded down).</>);
      break;
    case "sudden-promotion":
      infoLines.push(
        <>You promote to level {player.level + 1}, take your salary at once, and lose all suits. Win checks wait for the Bank.</>,
      );
      break;
    case "gain-suit":
      infoLines.push(
        player.suits.includes(effect.suit)
          ? `You already hold the ${effect.suit}. Take ${formatGold(effect.fallbackCash)} instead.`
          : `You take the ${effect.suit} suit.`,
      );
      break;
    case "roll-suits":
      infoLines.push("Roll 2–6 to take all four suits (100 G instead if you already hold all four). Roll 1 to lose all your suits.");
      break;
    case "gain-all-suits-or-wild":
      infoLines.push(
        player.suits.length === 4
          ? "You already hold all four suits, so you take a Suit Yourself card (100 G if you already hold 9)."
          : "You take the missing suits from all four suits. A Suit Yourself card is not awarded.",
      );
      break;
    case "buy-suit-yourself":
      infoLines.push(
        <>
          You have {formatGold(player.cash)} and {player.suitYourself ?? 0} / 9 Suit Yourself cards. Buy one for{" "}
          {formatGold(effect.cost)}. Each Suit Yourself card replaces one missing suit at the Bank.
        </>,
      );
      break;
    case "gain-suit-yourself": {
      const overflow = effect.fallbackCash
        ? ` Cards over the 9-card limit pay ${formatGold(effect.fallbackCash)} each.`
        : " Each player can hold at most 9.";
      infoLines.push(
        effect.halfRoll
          ? `Roll the die and take half the number rolled in Suit Yourself cards, rounded down.${overflow}`
          : effect.allPlayers
            ? `Every player takes a Suit Yourself card.${overflow}`
            : `Take a Suit Yourself card.${
                effect.fallbackCash
                  ? ` If you already hold 9, take ${formatGold(effect.fallbackCash)} instead.`
                  : " You can hold at most 9."
              }`,
      );
      break;
    }
    case "lose-percent-cash": {
      const loss = Math.floor((player.cash * effect.percent) / 100);
      infoLines.push(
        <>
          Lose {formatGold(loss)} ({effect.percent}% of {formatGold(player.cash)} ready cash, rounded down).
        </>,
      );
      break;
    }
    case "lose-per-stock": {
      const totalShares = view.board.districts.reduce(
        (sum, district) => sum + (player.shares[district.id] ?? 0),
        0,
      );
      const due = totalShares * effect.perShare;
      infoLines.push(
        <>
          You hold {totalShares} share{totalShares === 1 ? "" : "s"} × {effect.perShare} G ={" "}
          <strong>{formatGold(due)}</strong> due to the Bank.
        </>,
      );
      if (due > player.cash) {
        infoLines.push(
          <span className="text-[#7a2b1c]">
            You are {formatGold(due - player.cash)} short. After Continue, sell stocks or shops to cover the debt.
          </span>,
        );
      }
      break;
    }
    case "roll-gain-or-lose-per-shop": {
      const amount = playerShops.length * effect.perShop;
      infoLines.push(
        <>
          Odd roll: take {formatGold(amount)} from the Bank. Even roll: pay {formatGold(amount)} ({playerShops.length}{" "}
          shops × {effect.perShop} G).
        </>,
      );
      break;
    }
    case "expand-shops":
      infoLines.push(
        effect.scope === "yours"
          ? `All of your shops grow by ${effect.percent}%.`
          : effect.scope === "random-district"
            ? `Shops grow by ${effect.percent}% in one random district.`
            : `Shops grow by ${effect.percent}% in each of three random district picks. A district picked more than once grows again.`,
      );
      break;
    case "shrink-shops":
      infoLines.push(
        effect.scope === "yours"
          ? `All of your shops drop in value by ${effect.percent}%.`
          : `All shops drop in value by ${effect.percent}% in one random district.`,
      );
      break;
    case "roll-expand-shops":
      infoLines.push(
        <>
          Odd roll: your shops grow by {effect.oddOwnPercent}%. Even roll: all other shops grow by{" "}
          {effect.evenOthersPercent}%.
        </>,
      );
      break;
    case "roll-expand-own-die":
      infoLines.push(<>Your shops grow by {effect.perPip}% × the number rolled.</>);
      break;
    case "gain-stocks-random":
      infoLines.push(<>Receive {effect.shares} shares in one random district.</>);
      break;
    case "gain-stocks-all":
      infoLines.push(<>Receive {effect.shares} shares in every district.</>);
      break;
    case "gain-most-valuable-stocks":
      infoLines.push(<>Receive {effect.shares} shares of the most valuable district.</>);
      break;
    case "stock-dividend": {
      const market = sharesMarketValueAll(view, player.seat);
      const payout = Math.floor((market * effect.percent) / 100);
      infoLines.push(
        <>
          Take {effect.percent}% of your {formatGold(market)} share value = <strong>{formatGold(payout)}</strong>.
        </>,
      );
      break;
    }
    case "shift-stock-percent":
      if (effect.district === "random") {
        infoLines.push(
          <>
            One random district&apos;s share price {effect.percent > 0 ? "rises" : "falls"} by{" "}
            {Math.abs(effect.percent)}%.
          </>,
        );
      }
      break;
    case "open-stock-buy":
      infoLines.push(
        <>
          Then you may buy stock in one district at{" "}
          {effect.pricePercent === 100 ? "the market price" : `${effect.pricePercent}% of the market price`}.
        </>,
      );
      break;
    case "sell-stock-offer":
      infoLines.push(
        <>Sell stock in one district at {effect.pricePercent}% of the market price. Press Done to keep your shares.</>,
      );
      break;
    case "invest-capital":
      infoLines.push(
        effect.bankFunded
          ? `Choose one owned shop. The Bank invests up to ${formatGold(effect.cap ?? GAME_RULES.investment.turnLimit)} in it at no cost to you.`
          : effect.fee > 0
            ? `Pay ${formatGold(effect.fee)} to the Bank, then choose one owned shop and invest your own cash in it.`
            : "Choose one owned shop and invest your own cash in it.",
      );
      break;
    case "extra-move": {
      const base =
        effect.mode === "roll"
          ? "Roll the die and move again."
          : effect.mode === "same-roll"
            ? "Move again by the same number you rolled."
            : effect.mode === "7-or-8"
              ? "Roll a special die that shows only 7 or 8, then move again."
              : `Move forward ${"amount" in effect && typeof effect.amount === "number" ? effect.amount : 1} more square.`;
      const discount =
        effect.discount === "free"
          ? " You pay no fee if you land on an owned shop."
          : effect.discount === "half"
            ? " You pay half the fee if you land on an owned shop."
            : "";
      infoLines.push(base + discount);
      break;
    }
    case "warp":
      if (effect.target === "bank") {
        infoLines.push(
          `${(effect.fee ?? 0) > 0 ? `Pay ${formatGold(effect.fee ?? 0)} to zoom` : "Zoom"} to the Bank at once. Promotion, the win check, and one-district stock trading resolve there.`,
        );
      } else if ((effect.fee ?? 0) > 0) {
        infoLines.push(
          `Pay ${formatGold(effect.fee ?? 0)} to zoom to a chosen tile. If you cannot pay, the card does nothing.`,
        );
      }
      break;
    case "gain-roll-from-first":
      infoLines.push(
        `Roll the die. ${effect.perRoll} G × the roll is paid by each first-place player. If you are tied for first, only the other tied players pay; if you are alone in first, nothing happens.`,
      );
      break;
    case "gain-roll-from-all":
      infoLines.push(`Roll the die. Every other player pays ${effect.perRoll} G × the roll, up to their ready cash.`);
      break;
    case "give-gold-all": {
      const others = view.players.filter((candidate) => !candidate.bankrupt && candidate.seat !== player.seat).length;
      const total = others * effect.amount;
      infoLines.push(
        <>You give {formatGold(effect.amount)} to each of {others} other player{others === 1 ? "" : "s"} = <strong>{formatGold(total)}</strong> total.</>,
      );
      if (player.cash < total) {
        infoLines.push(
          <span className="text-[#7a2b1c]">
            You are {formatGold(total - player.cash)} short. After Continue, sell stocks or shops to cover the debt.
          </span>,
        );
      }
      break;
    }
    case "give-percent-to-last":
      infoLines.push(
        `Give ${effect.percent}% of your ready cash to the player in last place. If you are in last place, nothing happens.`,
      );
      break;
    case "roll-pay-last":
      infoLines.push(
        `Roll the die. Pay ${effect.perRoll} G × the roll to the player in last place. If you are in last place, nothing happens.`,
      );
      break;
    case "gain-percent-from-first":
      infoLines.push(
        `Each first-place player pays you ${effect.percent}% of their ready cash. If you are in first place, nothing happens.`,
      );
      break;
    case "take-gold-all":
      infoLines.push(
        effect.perLevel
          ? `Take ${formatGold(effect.amount)} × your level (level ${player.level} = ${formatGold(effect.amount * player.level)}) from every other player, up to their ready cash.`
          : `Take ${formatGold(effect.amount)} from every other player, up to their ready cash.`,
      );
      break;
    case "roll-warp":
      infoLines.push(
        "Roll the die. Odd: you warp to a random tile and resolve it. Even: every other player warps to a random tile without resolving it. Every warped player may choose direction next turn.",
      );
      break;
    case "warp-others-swap":
      infoLines.push(
        "All other players swap places in seat order. With three other players, their positions rotate. No landing effects resolve. Each moved player may choose direction next turn.",
      );
      break;
    case "warp-all-scramble":
      infoLines.push(
        "One random other player stays put. Every other player, including you, warps to that player's tile. No landing effects resolve. Each warped player may choose direction next turn.",
      );
      break;
    case "choose-direction":
      infoLines.push(
        effect.allPlayers
          ? "Every player may choose which direction to move on their next turn."
          : "You may choose which direction to move on your next turn.",
      );
      break;
    case "adjust-fees": {
      const change = effect.percent > 0 ? `${effect.percent}% more` : `${Math.abs(effect.percent)}% less`;
      infoLines.push(
        effect.scope === "all"
          ? `All shops charge ${change} until each owner's next turn.${effect.rollAgain ? " Roll the die and move again." : ""}`
          : `All of your shops charge ${change} until your next turn.`,
      );
      break;
    }
    case "flat-fees":
      infoLines.push(
        `Every shop charges a flat ${formatGold(effect.fee)} until each owner's next turn.${effect.rollAgain ? " Roll the die and move again." : ""}`,
      );
      break;
    case "close-all-shops":
      infoLines.push(
        `All shops close until each owner's next turn.${effect.rollAgain ? " Roll the die and move again." : ""}`,
      );
      break;
    case "gain-commission":
      infoLines.push(
        `You earn a ${effect.percent}% commission from the Bank on fees other players pay until your next turn.`,
      );
      break;
    case "close-shops-by-roll":
      infoLines.push("Odd roll: your own shops close. Even roll: all other shops close.");
      break;
    case "force-others-roll":
      infoLines.push(<>Every other player must roll {effect.value} on their next turn.</>);
      break;
    case "warp-others-here":
      infoLines.push(
        "Every other player moves to your tile. Their landing is not resolved. Each moved player may choose direction next turn.",
      );
      break;
    case "auction-shop": {
      const auctionProperties = ownedPropertyTiles(view, player.seat).filter(
        (tile) => tile.type === "shop" || (tile.type === "plot" && view.shopStates[tile.id]?.building),
      );
      infoLines.push(
        <>
          Choose one owned property to auction. You own {auctionProperties.length} auctionable propert
          {auctionProperties.length === 1 ? "y" : "ies"}. The opening bid is 2 × its current value. The highest bidder
          keeps the property and pays you. If no one bids, the Bank pays you 2 × value and the property resets to unowned.
        </>,
      );
      break;
    }
    case "arcade-dice-warp":
      infoLines.push(
        <>
          Roll the die (1–6). Odd (1, 3, or 5): warp to the first {effect.oddTarget === "rest" ? "Rest" : "Boon"} tile
          and resolve that landing. Even (2, 4, or 6): warp to the first Arcade tile, play a random arcade minigame, and
          choose your direction on your next turn. Later steps of this roll are cancelled.
        </>,
      );
      break;
    case "play-arcade":
      infoLines.push(
        <>
          Play {effect.games.map((game) => ARCADE_GAME_LABELS[game]).join(" then ")} without moving on the board. Each
          game finishes before the next one starts.
        </>,
      );
      break;
    default:
      break;
  }

  const skipLabel =
    effect.type === "expand-shop"
      ? "Keep shops unchanged"
      : effect.type === "sell-shop"
        ? "Keep all shops"
        : effect.type === "auction-shop"
          ? "Auction nothing"
          : effect.type === "invest-capital"
          ? "Do not invest"
          : effect.type === "buy-shop"
            ? "Buy nothing"
            : effect.type === "buy-suit-yourself"
              ? "Keep your cash"
              : effect.type === "warp"
                ? "Do not zoom"
                : "Skip this card";
  const noOptions = pending.options.length === 0;

  return (
    <Modal labelledBy={titleId} panelClassName="max-w-lg overflow-hidden">
      <div
        className="relative overflow-hidden px-5 pb-5 pt-4"
        style={{
          backgroundColor: "#fff6e4",
          backgroundImage:
            "radial-gradient(circle at 12% 18%, rgba(233,185,78,0.28) 0 2px, transparent 2.5px), radial-gradient(circle at 88% 70%, rgba(109,63,160,0.16) 0 2px, transparent 2.5px)",
          backgroundSize: "26px 26px, 34px 34px",
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <p className="eyebrow flex items-center gap-1.5">
            <SeatMark seat={player.seat} size={15} title="" />
            {player.name.split(" ")[0]} reveals a venture card
          </p>
          <span className="rounded-full border border-ink/30 bg-cream px-2.5 py-0.5 text-[0.62rem] font-black uppercase tracking-wider text-ink-soft">
            Venture{pending.panelIndex !== undefined ? ` · panel ${pending.panelIndex + 1}` : ""}
          </span>
        </div>

        <div className="mt-3 flex items-start gap-3">
          {emblem}
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="font-display text-3xl font-black leading-[1.05] tracking-tight">
              {card.title}
            </h2>
          </div>
        </div>

        <p className="mt-3 text-base font-bold leading-relaxed text-ink">{card.text}</p>
      </div>

      <div className="space-y-3 border-t-2 border-ink/80 bg-[#fffdf7] p-5">
        {infoLines.length > 0 ? (
          <div className="rounded-xl border-2 border-ink/15 bg-cream/70 px-3.5 py-2.5 text-sm font-semibold leading-relaxed">
            {infoLines.map((line, index) => (
              <p key={index}>{line}</p>
            ))}
          </div>
        ) : null}

        {pending.optional && !noOptions ? (
          <button
            type="button"
            className="ink-button btn-secondary w-full"
            onClick={() => resolve()}
            disabled={busy}
            data-autofocus
          >
            {skipLabel}
          </button>
        ) : null}

        {pending.choiceKind === "shop" && !noOptions ? (
          <div>
            <p className="field-label mb-2">
              {effect.type === "expand-shop"
                ? `Choose one owned shop to grow by ${effect.percent}%`
                : effect.type === "sell-shop"
                  ? "Choose one owned shop to sell to the Bank"
                  : effect.type === "invest-capital"
                    ? "Choose one owned shop to invest in"
                    : effect.type === "auction-shop"
                      ? "Choose one owned property to auction"
                      : "Choose one owned shop"}
            </p>
            <div className="thin-scroll max-h-[36vh] space-y-2 overflow-y-auto pr-1">
              {pending.options.map((option, index) => {
                const tile = findTile(view.board, option);
                const state = view.shopStates[option];
                const shop = tile ? propertyShop(tile, state) : null;
                const district = tile?.districtId ? findDistrict(view.board, tile.districtId) : undefined;
                if (!tile || !state || !district) return null;
                const propertyName = propertyDisplayName(tile, state);
                const buildingMeta = tile.type === "plot" && state.building ? PLOT_BUILDINGS[state.building] : null;
                const levelNow = shop ? shopLevel(shop, state.invested) : 0;
                const extra = state.extraValue ?? 0;
                const valueNow = shop ? shopValue(shop, state.invested, extra) : propertyValue(tile, state);
                let actionText = "Choose";
                let detail = shop
                  ? `${district.name} · Step ${levelNow} · Value ${formatGold(valueNow)}`
                  : `${district.name} · ${buildingMeta?.name ?? "Building"} · Value ${formatGold(valueNow)}`;
                if (shop && effect.type === "expand-shop") {
                  const after = Math.max(1, Math.round((valueNow * (100 + effect.percent)) / 100));
                  actionText = `Grow to ${formatGold(after)}`;
                  detail = `${district.name} · Step ${levelNow} · Value ${formatGold(valueNow)} → ${formatGold(after)}`;
                } else if (shop && effect.type === "sell-shop") {
                  const payout = ventureSellShopPayout(shop, state.invested, extra, effect.payout);
                  actionText = `Sell · ${formatGold(payout)}`;
                  detail = `${district.name} · Step ${levelNow} · Value ${formatGold(valueNow)} · Bank pays ${formatGold(payout)}`;
                } else if (shop && effect.type === "invest-capital") {
                  actionText = effect.bankFunded
                    ? `Bank invests up to ${formatGold(effect.cap ?? GAME_RULES.investment.turnLimit)}`
                    : effect.fee > 0
                      ? `Pay ${formatGold(effect.fee)} fee, then invest`
                      : "Invest your own cash";
                  detail = `${district.name} · Step ${levelNow} · Value ${formatGold(valueNow)} · Room ${formatGold(Math.max(0, previewShopInvest(view, option, 0)?.room ?? 0))}`;
                } else if (effect.type === "auction-shop") {
                  actionText = `Auction · start ${formatGold(valueNow * GAME_RULES.auction.cardStartingMultiplier)}`;
                  detail = `${district.name} · ${buildingMeta?.name ?? "Shop"} · Value ${formatGold(valueNow)} · No bids: Bank pays 2 × value`;
                }
                return (
                  <button
                    key={option}
                    type="button"
                    className="ink-button btn-secondary w-full justify-start text-left"
                    onClick={() => resolve(option)}
                    disabled={busy}
                    data-autofocus={!pending.optional && index === 0 ? true : undefined}
                  >
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-ink/20 bg-cream"
                      style={{ borderLeftColor: district.color, borderLeftWidth: "5px" }}
                    >
                      <DistrictEmblem color={district.color} size={22} title="" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-black leading-tight">{propertyName}</span>
                      <span className="text-[0.68rem] font-bold text-ink-soft">{detail}</span>
                    </span>
                    <span className="shrink-0 text-right text-[0.7rem] font-black leading-tight">{actionText}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {pending.choiceKind === "district" && !noOptions ? (
          <div>
            <p className="field-label mb-2">Choose a district</p>
            <div className="space-y-2">
              {pending.options.map((option, index) => {
                const district = findDistrict(view.board, option);
                if (!district) return null;
                const delta = effect.type === "shift-stock-percent" ? effect.percent : 0;
                const current = calculateStockPrice(view, option);
                const next = previewStockPriceAfterModifier(view, option, delta);
                return (
                  <button
                    key={option}
                    type="button"
                    className="ink-button btn-secondary w-full justify-start text-left"
                    onClick={() => resolve(option)}
                    disabled={busy}
                    data-autofocus={index === 0 ? true : undefined}
                  >
                    <DistrictEmblem color={district.color} size={28} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-black leading-tight">{district.name}</span>
                      <span className="text-[0.68rem] font-bold text-ink-soft">
                        {delta >= 0 ? "+" : ""}
                        {delta}% share price · {formatGold(current)} →{" "}
                        <strong className="text-ink">{formatGold(next)}</strong>
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[0.7rem] font-bold text-ink-soft">
              This shift stays for the rest of the game and changes stock prices for every player.
            </p>
          </div>
        ) : null}

        {pending.choiceKind === "tile" && !noOptions ? (
          <div>
            <p className="field-label mb-2">
              {effect.type === "buy-shop" ? "Choose a shop to buy" : "Choose a tile to zoom to"}
            </p>
            <div className="thin-scroll max-h-[38vh] space-y-2 overflow-y-auto pr-1">
              {pending.options.map((option, index) => {
                const tile = findTile(view.board, option);
                if (!tile) return null;
                const state = view.shopStates[option];
                const district = tile.districtId ? findDistrict(view.board, tile.districtId) : undefined;
                let detail = district?.name ?? describeTile(view, option);
                let actionText = "Zoom";
                if (effect.type === "buy-shop" && tile.shop && state) {
                  const extra = state.extraValue ?? 0;
                  const value = shopValue(tile.shop, state.invested, extra);
                  const cost = ventureBuyShopCost(tile.shop, state.invested, extra, effect.price);
                  const ownerText = state.owner === null ? "Unowned" : `Owned by ${view.players[state.owner]?.name ?? "rival"}`;
                  detail = `${ownerText} · Step ${shopLevel(tile.shop, state.invested)} · Value ${formatGold(value)}${
                    state.owner !== null ? ` · seller gets the full ${formatGold(cost)}` : ""
                  }`;
                  actionText = `Buy · ${formatGold(cost)}`;
                } else if (tile.shop && state) {
                  const value = shopValue(tile.shop, state.invested, state.extraValue ?? 0);
                  const ownerText =
                    state.owner === null
                      ? `Unowned shop · ${formatGold(tile.shop.basePrice)}`
                      : state.owner === player.seat
                        ? "Your shop"
                        : `Owned by ${view.players[state.owner]?.name ?? "rival"}`;
                  detail = `${ownerText} · Step ${shopLevel(tile.shop, state.invested)} · Value ${formatGold(value)}`;
                }
                if (effect.type === "warp" && (effect.fee ?? 0) > 0) {
                  actionText = `Zoom · ${formatGold(effect.fee ?? 0)}`;
                }
                return (
                  <button
                    key={option}
                    type="button"
                    className="ink-button btn-secondary w-full justify-start text-left"
                    onClick={() => resolve(option)}
                    disabled={busy}
                    data-autofocus={index === 0 ? true : undefined}
                  >
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-ink/20 bg-cream"
                      style={{
                        borderLeftColor: district?.color ?? "#9a5b17",
                        borderLeftWidth: district ? "5px" : undefined,
                      }}
                    >
                      <TileTypeIcon tile={tile} accent={district?.color ?? "#d99a2b"} className="h-6 w-6" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-black leading-tight">{tileDisplayName(tile)}</span>
                      <span className="text-[0.68rem] font-bold text-ink-soft">{detail}</span>
                    </span>
                    <span className="shrink-0 text-right text-[0.7rem] font-black leading-tight">{actionText}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {pending.choiceKind === "confirm" && !noOptions ? (
          <button
            type="button"
            className="ink-button btn-primary w-full"
            onClick={() => resolve(pending.options[0])}
            disabled={busy}
            data-autofocus
          >
            {effect.type === "buy-suit-yourself"
              ? `Buy Suit Yourself · ${formatGold(effect.cost)}`
              : effect.type === "warp"
                ? `Pay ${formatGold(effect.fee ?? 0)} and zoom`
                : "Accept"}
          </button>
        ) : noOptions ? (
          <button
            type="button"
            className="ink-button btn-primary w-full"
            onClick={() => resolve()}
            disabled={busy}
            data-autofocus
          >
            {pending.optional ? `${skipLabel} · continue` : "Continue"}
          </button>
        ) : !pending.optional ? (
          <p className="text-center text-[0.7rem] font-bold text-ink-soft">Choose one option to resolve this card.</p>
        ) : null}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Debt liquidation */

function DebtStockRow({
  district,
  held,
  price,
  shortfall,
  player,
  busy,
  onAction,
}: {
  district: PublicGameView["board"]["districts"][number];
  held: number;
  price: number;
  shortfall: number;
  player: PlayerState;
  busy: boolean;
  onAction: (action: GameAction) => void;
}) {
  // Start at the smallest sale that covers the shortfall; the player can pick any 1..held.
  const suggested = Math.max(1, Math.min(held, Math.ceil(shortfall / price)));
  const [qty, setQty] = useState(suggested);
  const safeQty = Math.max(1, Math.min(held, qty));
  return (
    <li
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-ink/20 bg-[#fffaf0] px-3 py-2"
      style={{ borderLeftColor: district.color, borderLeftWidth: "6px" }}
    >
      <div className="flex min-w-0 items-center gap-2">
        <DistrictEmblem color={district.color} size={24} />
        <div className="min-w-0">
          <p className="truncate text-sm font-black leading-tight">{district.name}</p>
          <p className="tab-num text-[0.68rem] font-bold text-ink-soft">
            {held} share{held === 1 ? "" : "s"} · {formatGold(price)} each
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <QuantityStepper
          id={`debt-sell-${district.id}`}
          value={safeQty}
          min={1}
          max={held}
          onChange={setQty}
          label={`${district.name} shares to sell`}
          disabled={busy}
          compact
        />
        <button
          type="button"
          className="ink-button btn-secondary px-2.5 py-1.5 text-xs"
          onClick={() => onAction({ type: "sellStock", seat: player.seat, districtId: district.id, shares: safeQty })}
          disabled={busy}
        >
          Sell {safeQty} · +{formatGold(safeQty * price)}
        </button>
      </div>
    </li>
  );
}

function DebtDialog({
  view,
  player,
  pending,
  busy,
  onAction,
}: DialogPlayerProps & { pending: DebtPending }) {
  const titleId = "debt-title";
  const creditor = pending.creditorSeat !== null ? view.players[pending.creditorSeat] : undefined;
  const tile = pending.tileId ? findTile(view.board, pending.tileId) : undefined;
  const shortfall = Math.max(0, pending.amountDue - player.cash);
  const progress = Math.min(100, (player.cash / pending.amountDue) * 100);
  const heldDistricts = view.board.districts.filter((district) => (player.shares[district.id] ?? 0) > 0);
  const shops = ownedPropertyTiles(view, player.seat).filter((candidate) => {
    const state = view.shopStates[candidate.id];
    return Boolean(state) && (candidate.type === "shop" ? Boolean(candidate.shop) : Boolean(state?.building));
  });
  const tileName = tile ? propertyDisplayName(tile, view.shopStates[tile.id]) : undefined;

  let title: string;
  if (pending.reason === "fee") {
    title = `Cover a ${formatGold(pending.amountDue)} ${tile?.type === "plot" ? "building" : "shop"} fee`;
  } else if (pending.reason === "buildingFee") {
    title = `Cover a ${formatGold(pending.amountDue)} building fee`;
  } else {
    title = pending.cardTitle ? `Cover “${pending.cardTitle}”` : "Cover a card loss";
  }

  return (
    <Modal labelledBy={titleId} panelClassName="max-w-xl overflow-hidden">
      <DialogHeader
        titleId={titleId}
        eyebrow="Debt · sell assets"
        title={title}
        subtitle={
          (pending.reason === "fee" || pending.reason === "buildingFee") && creditor
            ? `Owed to ${creditor.name}${tileName ? ` for ${tileName}` : ""}`
            : pending.reason === "buildingFee"
              ? `Building fee owed${tileName ? ` for ${tileName}` : ""}`
              : pending.reason === "fee"
                ? "Fee owed to the bank"
                : "Card loss owed to the bank"
        }
        player={player}
      />
      <div className="thin-scroll max-h-[70vh] space-y-3 overflow-y-auto p-4">
        <div className="rounded-2xl border-2 border-ink/15 bg-cream/70 px-3.5 py-2">
          <InfoRow label="Your cash" value={<strong>{formatGold(player.cash)}</strong>} />
          <InfoRow label="Amount due" value={formatGold(pending.amountDue)} />
          <InfoRow
            label="Still needed"
            value={<span className={shortfall > 0 ? "text-brick" : "money-positive"}>{formatGold(shortfall)}</span>}
            strong
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-[0.68rem] font-extrabold text-ink-soft">
            <span>Cash toward the debt</span>
            <span className="tab-num">
              {formatNumber(Math.min(player.cash, pending.amountDue))} / {formatNumber(pending.amountDue)} G
            </span>
          </div>
          <div className="h-3 overflow-hidden rounded-full border-2 border-ink/70 bg-[#eadbc2]">
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{
                width: `${progress}%`,
                backgroundColor: progress >= 100 ? "#2f7d4b" : "#c4862a",
                backgroundImage:
                  "repeating-linear-gradient(135deg, rgba(255,255,255,0.22) 0 5px, transparent 5px 10px)",
              }}
            />
          </div>
        </div>

        <AlertNote tone="warn">
          You must pay {formatGold(pending.amountDue)}. Sell stocks or properties until your cash covers the debt. A shop
          you sell is bought by the Bank for 75% of value now, then auctioned at base price; the winning bid goes to the
          Bank. A plot building you sell gives 75% of its value and becomes a vacant plot.
          {creditor
            ? ` If you cannot pay and go bankrupt, ${creditor.name} gets your remaining cash, your properties reset to unowned, and your stocks are lost.`
            : " If you cannot pay and go bankrupt, your remaining cash goes to the bank, your properties reset to unowned, and your stocks are lost."}
          {pending.reason === "fee" && creditor && tile?.type !== "plot"
            ? ` If the shop fee is paid in full, ${creditor.name} gets it and the Bank pays dividends to shareholders, including your own dividend as a discount.`
            : ""}
        </AlertNote>

        <section aria-label="Sell stocks">
          <h3 className="field-label mb-1.5 flex items-center justify-between">
            <span>Stocks</span>
            <span className="text-[0.65rem] font-bold normal-case tracking-normal text-ink-soft">
              Sell any amount · 10+ shares lowers the price after the sale
            </span>
          </h3>
          {heldDistricts.length === 0 ? (
            <p className="rounded-xl border border-dashed border-ink/25 bg-cream/50 px-3 py-2 text-xs font-bold text-ink-soft">
              You have no shares to sell.
            </p>
          ) : (
            <ul className="space-y-2">
              {heldDistricts.map((district) => {
                const held = player.shares[district.id] ?? 0;
                const price = calculateStockPrice(view, district.id);
                return (
                  <DebtStockRow
                    key={`${district.id}-${held}-${shortfall}`}
                    district={district}
                    held={held}
                    price={price}
                    shortfall={shortfall}
                    player={player}
                    busy={busy}
                    onAction={onAction}
                  />
                );
              })}
            </ul>
          )}
        </section>

        <section aria-label="Sell properties">
          <h3 className="field-label mb-1.5 flex items-center justify-between">
            <span>Properties</span>
            <span className="text-[0.65rem] font-bold normal-case tracking-normal text-ink-soft">
              Sell for 75% of value · shops auction, plots turn vacant
            </span>
          </h3>
          {shops.length === 0 ? (
            <p className="rounded-xl border border-dashed border-ink/25 bg-cream/50 px-3 py-2 text-xs font-bold text-ink-soft">
              You have no properties to sell.
            </p>
          ) : (
            <ul className="space-y-2">
              {shops.map((candidate) => {
                const state = view.shopStates[candidate.id];
                const district = candidate.districtId ? findDistrict(view.board, candidate.districtId) : undefined;
                if (!state) return null;
                const shop = propertyShop(candidate, state);
                const isPlot = candidate.type === "plot";
                const buildingMeta = isPlot && state.building ? PLOT_BUILDINGS[state.building] : null;
                const name = propertyDisplayName(candidate, state);
                const value = propertyValue(candidate, state);
                const sale = Math.floor((value * GAME_RULES.sale.numerator) / GAME_RULES.sale.denominator);
                const detail = shop
                  ? `Step ${shopLevel(shop, state.invested)}`
                  : buildingMeta?.name ?? "Building";
                return (
                  <li
                    key={candidate.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-ink/20 bg-[#fffaf0] px-3 py-2"
                    style={{ borderLeftColor: district?.color ?? "#9a5b17", borderLeftWidth: "6px" }}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ink/20 bg-cream">
                        <TileTypeIcon tile={candidate} accent={district?.color ?? "#d99a2b"} className="h-6 w-6" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-black leading-tight">{name}</p>
                        <p className="text-[0.68rem] font-bold text-ink-soft">
                          {district?.name ?? "District"} · {detail} · Value {formatGold(value)} ·{" "}
                          {isPlot ? "becomes vacant" : "auctioned after sale"}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="ink-button btn-secondary px-2.5 py-1.5 text-xs"
                      onClick={() => onAction({ type: "sellShop", seat: player.seat, tileId: candidate.id })}
                      disabled={busy}
                      aria-label={`Sell ${name} for ${sale} G`}
                    >
                      Sell · +{formatGold(sale)}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Game over */

export function GameOverDialog({
  view,
  onViewResults,
  onPlayAgain,
  onHome,
}: {
  view: PublicGameView;
  onViewResults: () => void;
  onPlayAgain: () => void;
  onHome: () => void;
}) {
  const titleId = "game-over-title";
  const winner = view.winnerSeat !== null ? view.players[view.winnerSeat] : null;
  if (!winner) return null;
  const standings = getStandings(view, (seat) => calculateNetWorth(view, seat));
  const winnerDef = getSeatDefinition(winner.seat);
  const character = characterForPlayer(winner);

  return (
    <Modal labelledBy={titleId} panelClassName="max-w-xl overflow-hidden">
      <div
        className="relative overflow-hidden border-b-2 border-ink/80 px-5 pb-5 pt-5 text-center"
        style={{
          backgroundColor: hexToRgba(winnerDef.color, 0.12),
          backgroundImage:
            "radial-gradient(circle at 15% 25%, rgba(233,185,78,0.35) 0 3px, transparent 3.5px), radial-gradient(circle at 82% 30%, rgba(43,37,35,0.12) 0 2px, transparent 2.5px)",
          backgroundSize: "34px 34px, 26px 26px",
        }}
      >
        <p className="eyebrow">Game over · {view.board.name}</p>
        <div className="mt-3 flex justify-center">
          <div className="relative">
            <Avatar character={character} ringColor={winnerDef.color} className="h-20 w-20 sm:h-24 sm:w-24" />
            <span className="absolute -bottom-1.5 -right-1.5 rounded-full border-2 border-cream bg-cream p-0 shadow-ink-sm">
              <SeatMark seat={winner.seat} size={26} />
            </span>
            <span className="absolute -left-3 -top-3 rotate-[-12deg] rounded-full border-2 border-ink bg-marigold px-2 py-0.5 text-[0.6rem] font-black uppercase tracking-wider shadow-ink-sm">
              Winner
            </span>
          </div>
        </div>
        <h2 id={titleId} className="mt-3 font-display text-3xl font-black leading-tight sm:text-4xl">
          {winner.name} wins!
        </h2>
        <p className="mt-1.5 text-sm font-bold text-ink-soft">
          {winner.name} reached {formatGold(calculateNetWorth(view, winner.seat))} net worth against a target of{" "}
          {formatGold(view.setup.targetNetWorth)} after {view.round} round{view.round === 1 ? "" : "s"}.
        </p>
      </div>

      <div className="space-y-3 p-4">
        <div>
          <p className="eyebrow mb-2">Final standings</p>
          <ol className="space-y-1.5">
            {standings.map((seat, index) => {
              const candidate = view.players[seat];
              if (!candidate) return null;
              const def = getSeatDefinition(candidate.seat);
              const worth = calculateNetWorth(view, candidate.seat);
              const isWinner = candidate.seat === winner.seat;
              return (
                <li
                  key={candidate.seat}
                  className={`flex items-center gap-2.5 rounded-xl border-2 px-3 py-2 ${
                    isWinner ? "border-ink bg-[#fff3d1] shadow-ink-sm" : "border-ink/15 bg-cream/70"
                  }`}
                >
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-ink font-display text-sm font-black"
                    style={{ backgroundColor: index === 0 ? "#f6d88f" : "#efe3cc" }}
                  >
                    {index + 1}
                  </span>
                  <SeatMark seat={candidate.seat} size={18} title="" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-black leading-tight">
                      {candidate.name}
                      <span className="ml-1.5 text-[0.68rem] font-bold text-ink-soft">
                        {def.label} · {controllerLabel(candidate.controller, candidate.difficulty)}
                      </span>
                    </p>
                    <p className="text-[0.68rem] font-bold text-ink-soft">
                      {candidate.bankrupt
                        ? "Bankrupt"
                        : `Cash ${formatGold(candidate.cash)} · Level ${candidate.level}`}
                    </p>
                  </div>
                  <span className={`tab-num text-sm font-black ${isWinner ? "" : ""}`}>{formatGold(worth)}</span>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="button" className="ink-button btn-primary flex-1" onClick={onViewResults} data-autofocus>
            View results
          </button>
          <button type="button" className="ink-button btn-secondary flex-1" onClick={onPlayAgain}>
            Play again
          </button>
          <button type="button" className="ink-button btn-dark flex-1" onClick={onHome}>
            Home
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Abandon confirm */

export function AbandonConfirmDialog({
  open,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!open) return null;
  const titleId = "abandon-title";
  return (
    <Modal labelledBy={titleId} onEscape={onCancel} role="alertdialog" panelClassName="max-w-md overflow-hidden">
      <div className="flex items-start gap-3 border-b-2 border-ink/80 bg-[#fbe9dc] px-5 py-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-2 border-ink bg-blush text-brick shadow-ink-sm">
          <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true">
            <path d="M12 3.5 L22 20 H2 Z" fill="#f6d88f" stroke="#2b2523" strokeWidth="2" strokeLinejoin="round" />
            <path d="M12 9.5 V14.5" stroke="#2b2523" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="12" cy="17.3" r="1.3" fill="#2b2523" />
          </svg>
        </span>
        <div>
          <p className="eyebrow text-brick">Confirm</p>
          <h2 id={titleId} className="font-display text-2xl font-black leading-tight">
            Abandon this game?
          </h2>
        </div>
      </div>
      <div className="space-y-3 p-4">
        <p className="text-sm font-semibold leading-relaxed text-ink-soft">
          This ends your current local game and deletes its save from this browser. This cannot be undone.
        </p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="ink-button btn-danger" onClick={onConfirm}>
            Abandon game
          </button>
          <button type="button" className="ink-button btn-primary" onClick={onCancel} data-autofocus>
            Keep playing
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ Router */

export function GameDialogs({ view, busy, onAction }: { view: PublicGameView; busy: boolean; onAction: (action: GameAction) => void }) {
  const player = view.players[view.activeSeat];
  const pending = view.pending;
  if (!player || player.controller !== "human" || view.phase === "gameOver" || !pending) return null;

  const common = { view, player, busy, onAction };
  switch (pending.type) {
    case "shopOffer":
      return <ShopOfferDialog key={`offer-${pending.tileId}-${view.moveSeq}-${player.seat}`} {...common} pending={pending} />;
    case "ownShopInvest":
      return (
        <OwnShopInvestDialog
          key={`invest-${pending.tileId}-${view.moveSeq}-${player.seat}-${pending.maxInvestment}`}
          {...common}
          pending={pending}
        />
      );
    case "rivalShop":
      return (
        <RivalShopDialog
          key={`rival-${pending.tileId}-${view.moveSeq}-${player.seat}`}
          {...common}
          pending={pending}
        />
      );
    case "rivalBuyout":
      return (
        <RivalBuyoutDialog
          key={`buyout-${pending.tileId}-${pending.feePaid}-${view.moveSeq}-${player.seat}`}
          {...common}
          pending={pending}
        />
      );
    case "stockTrading":
      return (
        <StockTradingDialog
          key={`stocks-${pending.context}-${view.moveSeq}-${player.seat}`}
          {...common}
          pending={pending}
        />
      );
    case "venturePick":
      return (
        <VenturePickDialog
          key={`pick-${view.moveSeq}-${player.seat}`}
          {...common}
          pending={pending}
        />
      );
    case "venture":
      return (
        <VentureDialog
          key={`venture-${pending.cardId}-${pending.panelIndex ?? 0}-${view.moveSeq}-${player.seat}`}
          {...common}
          pending={pending}
        />
      );
    case "plotOffer":
      return (
        <PlotOfferDialog
          key={`plot-${pending.tileId}-${view.moveSeq}-${player.seat}`}
          {...common}
          pending={pending}
        />
      );
    case "investTarget":
      return (
        <InvestTargetDialog
          key={`invest-target-${pending.sourceTileId}-${view.moveSeq}-${player.seat}`}
          {...common}
          pending={pending}
        />
      );
    case "circusOffer":
      return (
        <CircusOfferDialog
          key={`circus-${pending.tileId}-${view.moveSeq}-${player.seat}`}
          {...common}
          pending={pending}
        />
      );
    case "balloonTravel":
      return (
        <BalloonTravelDialog
          key={`balloon-${pending.tileId}-${view.moveSeq}-${player.seat}`}
          {...common}
          pending={pending}
        />
      );
    case "estateOffer":
      return (
        <EstateDialog
          key={`estate-${pending.tileId}-${view.moveSeq}-${player.seat}`}
          {...common}
          pending={pending}
        />
      );
    case "auction":
      return (
        <AuctionDialog
          key={`auction-${pending.tileId}-${pending.kind}-${pending.currentBidderSeat}-${pending.currentBid}-${view.moveSeq}-${player.seat}`}
          {...common}
          pending={pending}
        />
      );
    case "arcade":
      return (
        <ArcadeDialog
          key={`arcade-${pending.game}-${pending.stage}-${pending.turnSeat}-${pending.slimeChooserIndex ?? 0}-${pending.rows?.length ?? 0}-${pending.chosenBlock ?? "x"}-${pending.dartItem ?? "x"}-${pending.dartRecipient ?? "x"}-${view.moveSeq}-${player.seat}`}
          {...common}
          pending={pending}
        />
      );
    case "debt":
      return (
        <DebtDialog
          key={`debt-${pending.reason}-${pending.tileId ?? "none"}-${pending.cardTitle ?? "none"}-${view.moveSeq}-${player.seat}`}
          {...common}
          pending={pending}
        />
      );
    default:
      return null;
  }
}

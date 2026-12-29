import {
  GAME_RULES,
  PLOT_BUILDINGS,
  isPlotBuildingId,
  type BoardMap,
  type BoardShop,
  type BoardTile,
  type PlotBuildingId,
} from "@fortune-avenue/shared";
import type { GameState, PlayerState, PublicGameView, ShopState, TravelDirection } from "./types";

export type GameData = GameState | PublicGameView;
export type BoardLookup = Pick<GameData, "board" | "shopStates" | "districts" | "players">;

export function findTile(board: BoardMap, tileId: string): BoardTile | undefined {
  return board.tiles.find((tile) => tile.id === tileId);
}

export function requireTile(board: BoardMap, tileId: string): BoardTile {
  const tile = board.tiles.find((candidate) => candidate.id === tileId);
  if (!tile) throw new Error(`Tile "${tileId}" does not exist on board ${board.id}`);
  return tile;
}

export function findDistrict(board: BoardMap, districtId: string) {
  return board.districts.find((district) => district.id === districtId);
}

/** Exits from a tile for a travel direction. Forward uses tile exits; backward follows incoming exits. */
export function movementExits(board: BoardMap, tileId: string, direction: TravelDirection = "forward"): string[] {
  if (direction === "forward") return findTile(board, tileId)?.exits ?? [];
  const incoming: string[] = [];
  for (const tile of board.tiles) {
    if (tile.exits.includes(tileId)) incoming.push(tile.id);
  }
  return incoming;
}

export function getBankTile(board: BoardMap): BoardTile {
  const bank = board.tiles.find((tile) => tile.type === "bank");
  if (!bank) throw new Error(`Board ${board.id} has no Bank tile`);
  return bank;
}

export function getPlayer(data: Pick<GameData, "players">, seat: number): PlayerState {
  const player = data.players[seat];
  if (!player) throw new Error(`Seat ${seat} does not exist`);
  return player;
}

/** Adds gold without passing the Fortune Street maximum of 999,999 G. Returns the amount added. */
export function gainCash(player: PlayerState, amount: number): number {
  if (amount <= 0) return 0;
  const before = player.cash;
  player.cash = Math.min(GAME_RULES.maxGold, before + amount);
  return player.cash - before;
}

/** Shop price = base price + invested capital + permanent card value changes. */
export function shopValue(shop: BoardShop, invested: number, extraValue = 0): number {
  return Math.max(1, shop.basePrice + invested + extraValue);
}

export function isPropertyTile(tile: BoardTile): boolean {
  return tile.type === "shop" || tile.type === "plot";
}

/** A plot acts as a full shop only when it holds an owned 3-Star Shop. */
export function propertyShop(tile: BoardTile, state: ShopState | undefined): BoardShop | null {
  if (tile.type === "shop") return tile.shop ?? null;
  if (tile.type !== "plot" || state?.building !== "threeStarShop") return null;
  return {
    name: PLOT_BUILDINGS.threeStarShop.name,
    basePrice: GAME_RULES.vacantPlot.threeStarShop.basePrice,
    baseFee: GAME_RULES.vacantPlot.threeStarShop.baseFee,
  };
}

/** Value of the building on a plot, including circus upgrades and 3-Star capital. */
export function plotBuildingValue(state: ShopState | undefined): number {
  if (!state?.building || !isPlotBuildingId(state.building)) return GAME_RULES.vacantPlot.landValue;
  const { buildCosts, circus } = GAME_RULES.vacantPlot;
  const upgrades = state.building === "circus" ? (state.buildingLevel ?? 0) : 0;
  const capital = state.building === "threeStarShop" ? (state.invested ?? 0) : 0;
  return buildCosts[state.building] + upgrades * circus.upgradeCost + capital + (state.extraValue ?? 0);
}

/** Current value of any property tile: shop value, built plot value, or vacant land value. */
export function propertyValue(tile: BoardTile, state: ShopState | undefined): number {
  if (tile.type === "shop" && tile.shop) {
    return shopValue(tile.shop, state?.invested ?? 0, state?.extraValue ?? 0);
  }
  return plotBuildingValue(state);
}

export function propertyDisplayName(tile: BoardTile, state: ShopState | undefined): string {
  if (tile.type === "shop" && tile.shop) return tile.shop.name;
  if (tile.type === "plot" && state?.building && isPlotBuildingId(state.building)) {
    return PLOT_BUILDINGS[state.building].name;
  }
  if (tile.type === "plot") return "Vacant Plot";
  return tileDisplayName(tile);
}

/** Number of owned buildings of one type on the board, optionally excluding one tile. */
export function countPlotBuildings(
  data: Pick<GameData, "board" | "shopStates">,
  building: PlotBuildingId,
  excludeTileId?: string,
): number {
  let count = 0;
  for (const tile of data.board.tiles) {
    if (tile.type !== "plot" || tile.id === excludeTileId) continue;
    const state = data.shopStates[tile.id];
    if (state?.owner != null && state.building === building) count += 1;
  }
  return count;
}

export function canBuildPlotBuilding(
  data: Pick<GameData, "board" | "shopStates">,
  building: PlotBuildingId,
  excludeTileId?: string,
): boolean {
  return countPlotBuildings(data, building, excludeTileId) < GAME_RULES.vacantPlot.buildingLimits[building];
}

/** Visual expansion step. It is not part of any fee or capital formula. */
export function shopLevel(shop: BoardShop, invested: number): number {
  return 1 + Math.floor(invested / shop.basePrice);
}

function tableValue(
  table: Record<number, readonly number[]>,
  totalShops: number,
  ownedShops: number,
): number {
  const keys = Object.keys(table).map(Number);
  const minKey = Math.min(...keys);
  const maxKey = Math.max(...keys);
  const total = Math.min(maxKey, Math.max(minKey, totalShops));
  const row = table[total] ?? table[minKey]!;
  const index = Math.min(row.length, Math.max(1, ownedShops)) - 1;
  return row[Math.max(0, index)] ?? 1;
}

/** Fee multiplier for the district's shop count and the owner's shop count in it. */
export function feeMultiplierFor(totalShops: number, ownedShops: number): number {
  return tableValue(GAME_RULES.fee.multipliers as unknown as Record<number, readonly number[]>, totalShops, ownedShops);
}

/** Maximum total invested capital multiplier for the district's shop count and owned shops. */
export function capitalMultiplierFor(totalShops: number, ownedShops: number): number {
  return tableValue(
    GAME_RULES.investment.capitalMultipliers as unknown as Record<number, readonly number[]>,
    totalShops,
    ownedShops,
  );
}

/** Property slots in a district: normal shops plus vacant plots (built or not). */
export function countDistrictShops(data: Pick<GameData, "board">, districtId: string): number {
  return data.board.tiles.filter(
    (tile) => isPropertyTile(tile) && tile.districtId === districtId,
  ).length;
}

export function districtOwnership(
  data: Pick<GameData, "board" | "shopStates">,
  districtId: string,
  seat: number,
): { totalShops: number; ownedShops: number } {
  let totalShops = 0;
  let ownedShops = 0;
  for (const tile of data.board.tiles) {
    if (!isPropertyTile(tile) || tile.districtId !== districtId) continue;
    totalShops += 1;
    if (data.shopStates[tile.id]?.owner === seat) ownedShops += 1;
  }
  return { totalShops, ownedShops };
}

/** Maximum total capital that can be invested in one shop, before card value changes. */
export function maxShopInvestment(
  data: Pick<GameData, "board" | "shopStates">,
  tileId: string,
  ownerSeat: number,
): number {
  const tile = findTile(data.board, tileId);
  const state = data.shopStates[tileId];
  const shop = tile ? propertyShop(tile, state) : null;
  if (!tile || !shop || !tile.districtId || !state || state.owner !== ownerSeat) return 0;
  const { totalShops, ownedShops } = districtOwnership(data, tile.districtId, ownerSeat);
  return Math.floor(shop.basePrice * capitalMultiplierFor(totalShops, ownedShops));
}

/** Remaining capital room in an owned shop. Card value changes count toward the ceiling. */
export function shopInvestmentRoom(
  data: Pick<GameData, "board" | "shopStates">,
  tileId: string,
  ownerSeat: number,
): number {
  const tile = findTile(data.board, tileId);
  const state = data.shopStates[tileId];
  if (!tile || !propertyShop(tile, state) || !state || state.owner !== ownerSeat) return 0;
  return Math.max(0, maxShopInvestment(data, tileId, ownerSeat) - state.invested - (state.extraValue ?? 0));
}

/** Bank sale during debt pays 75% of the current shop value. */
export function shopSaleValue(shop: BoardShop, invested: number, extraValue = 0): number {
  const { numerator, denominator } = GAME_RULES.sale;
  return Math.floor((shopValue(shop, invested, extraValue) * numerator) / denominator);
}

export function forceBuyCost(shop: BoardShop, invested: number, extraValue = 0): number {
  return shopValue(shop, invested, extraValue) * GAME_RULES.forceBuy.multiplier;
}

export type VentureBuyPrice = "base" | "x2" | "x3" | "x4" | "x5" | "plus200";
export type VentureSellPayout = "x2" | "x3" | "x4" | "plus200" | "plus500";

/** Cost to buy a shop through a venture card. */
export function ventureBuyShopCost(
  shop: BoardShop,
  invested: number,
  extraValue: number,
  price: VentureBuyPrice,
): number {
  const value = shopValue(shop, invested, extraValue);
  switch (price) {
    case "base":
      return shop.basePrice;
    case "x2":
      return value * 2;
    case "x3":
      return value * 3;
    case "x4":
      return value * 4;
    case "x5":
      return value * 5;
    case "plus200":
      return value + 200;
  }
}

/** Gold the Bank pays for a shop sold through a venture card. */
export function ventureSellShopPayout(
  shop: BoardShop,
  invested: number,
  extraValue: number,
  payout: VentureSellPayout,
): number {
  const value = shopValue(shop, invested, extraValue);
  switch (payout) {
    case "x2":
      return value * 2;
    case "x3":
      return value * 3;
    case "x4":
      return value * 4;
    case "plus200":
      return value + 200;
    case "plus500":
      return value + 500;
  }
}

/** Applies a multiplier in percent to a gold price (110 = +10%, 90 = −10%). Minimum price is 1 G. */
export function applyPricePercent(price: number, percent: number): number {
  return Math.max(1, Math.round((price * percent) / 100));
}

/**
 * Fortune Street fee formula:
 *   floor(baseFee × ownershipMultiplier × (basePrice + 2 × invested) ÷ basePrice)
 * This matches the Wii table formula floor(baseFee × multiplier × (2 × value − baseValue) ÷ baseValue)
 * because a shop's base price is also its starting value. Investing half of the base price adds
 * one full base fee. Ownership multiplies the fee. Card value changes (extraValue) change shop
 * value and stock price, not the fee formula.
 */
export function calculateFeeAmount(
  shop: BoardShop,
  invested: number,
  totalShops = 2,
  ownedShops = 1,
): number {
  const multiplier = feeMultiplierFor(totalShops, ownedShops);
  const multiplierQuarters = Math.round(multiplier * 4);
  const numerator = shop.baseFee * multiplierQuarters * (shop.basePrice + 2 * invested);
  const denominator = 4 * shop.basePrice;
  return Math.floor(numerator / denominator);
}

/**
 * Fee of a shop at its current owner and investment. Returns 0 for unowned shops.
 * Temporary owner modifiers apply after the normal formula: a flat fee replaces it,
 * otherwise the percent change is applied and rounded down (Wii integer truncation).
 */
export function calculateShopFee(
  data: Pick<GameData, "board" | "shopStates" | "players">,
  tileId: string,
): number {
  const tile = findTile(data.board, tileId);
  const state = data.shopStates[tileId];
  const shop = tile ? propertyShop(tile, state) : null;
  if (!tile || !shop || !tile.districtId || !state || state.owner === null) return 0;
  const { totalShops, ownedShops } = districtOwnership(data, tile.districtId, state.owner);
  const baseFee = calculateFeeAmount(shop, state.invested, totalShops, ownedShops);
  const owner = data.players[state.owner];
  if (!owner) return baseFee;
  const flat = owner.shopFeeFlat ?? 0;
  if (flat > 0) return flat;
  const percent = owner.shopFeePercent ?? 0;
  if (percent === 0) return baseFee;
  return Math.max(0, Math.floor((baseFee * (100 + percent)) / 100));
}

export function districtShopValueTotal(
  data: Pick<GameData, "board" | "shopStates">,
  districtId: string,
): number {
  let total = 0;
  for (const tile of data.board.tiles) {
    if (!isPropertyTile(tile) || tile.districtId !== districtId) continue;
    total += propertyValue(tile, data.shopStates[tile.id]);
  }
  return total;
}

export function districtAverageShopValue(
  data: Pick<GameData, "board" | "shopStates">,
  districtId: string,
): number {
  const count = countDistrictShops(data, districtId);
  return count > 0 ? districtShopValueTotal(data, districtId) / count : 0;
}

/** Share price baseline from shop values: 4% of the average shop value in the district. */
export function stockValueBasePrice(
  data: Pick<GameData, "board" | "shopStates">,
  districtId: string,
): number {
  const average = districtAverageShopValue(data, districtId);
  const raw = Math.round((average * GAME_RULES.stocks.valuePercent) / GAME_RULES.stocks.valuePercentDenominator);
  return Math.max(GAME_RULES.stocks.minPrice, raw);
}

/** Share price after district value and card modifiers, plus additive trade pressure. */
export function calculateStockPriceFromParts(
  valueBasePrice: number,
  stockOffset = 0,
  stockModifier = 0,
): number {
  const adjustedBase = valueBasePrice === 1 ? 1 : Math.round((valueBasePrice * (100 + stockModifier)) / 100);
  return Math.max(1, adjustedBase + stockOffset);
}

/**
 * Share price = card-adjusted value baseline + trade offset.
 * The value baseline is 4% of the average shop value in the district.
 */
export function calculateStockPrice(
  data: Pick<GameData, "board" | "shopStates" | "districts">,
  districtId: string,
): number {
  const district = findDistrict(data.board, districtId);
  if (!district) throw new Error(`District "${districtId}" does not exist`);
  const districtState = data.districts[districtId];
  return calculateStockPriceFromParts(
    stockValueBasePrice(data, districtId),
    districtState?.stockOffset ?? 0,
    districtState?.stockModifier ?? 0,
  );
}

/** Current share price with an extra card multiplier in percent (110 = +10%, 90 = −10%). */
export function calculateStockPriceWithPercent(
  data: Pick<GameData, "board" | "shopStates" | "districts">,
  districtId: string,
  pricePercent = 100,
): number {
  const base = calculateStockPrice(data, districtId);
  return pricePercent === 100 ? base : applyPricePercent(base, pricePercent);
}

/** Price preview after a venture card shifts a district's card modifier by extra percent. */
export function previewStockPriceAfterModifier(
  data: Pick<GameData, "board" | "shopStates" | "districts">,
  districtId: string,
  extraModifierPercent: number,
): number {
  const district = findDistrict(data.board, districtId);
  if (!district) throw new Error(`District "${districtId}" does not exist`);
  const districtState = data.districts[districtId];
  return calculateStockPriceFromParts(
    stockValueBasePrice(data, districtId),
    districtState?.stockOffset ?? 0,
    (districtState?.stockModifier ?? 0) + extraModifierPercent,
  );
}

/** Immediate share-price move caused by buying or selling at least 10 shares. */
export function stockTradeImpact(price: number): number {
  return (
    Math.floor(price / GAME_RULES.stocks.tradeImpactDivisor) + GAME_RULES.stocks.minTradeImpact
  );
}

/** Highest price the value baseline plus card modifier supports; used as the trade-down floor. */
export function stockTradeFloor(
  data: Pick<GameData, "board" | "shopStates" | "districts">,
  districtId: string,
): number {
  const districtState = data.districts[districtId];
  return calculateStockPriceFromParts(
    stockValueBasePrice(data, districtId),
    0,
    districtState?.stockModifier ?? 0,
  );
}

export function sharesMarketValue(data: BoardLookup, seat: number, districtId: string): number {
  const player = getPlayer(data, seat);
  return (player.shares[districtId] ?? 0) * calculateStockPrice(data, districtId);
}

export function sharesMarketValueAll(data: BoardLookup, seat: number): number {
  const player = getPlayer(data, seat);
  let total = 0;
  for (const district of data.board.districts) {
    total += (player.shares[district.id] ?? 0) * calculateStockPrice(data, district.id);
  }
  return total;
}

export function ownedPropertyTiles(data: BoardLookup, seat: number): BoardTile[] {
  return data.board.tiles.filter(
    (tile) => isPropertyTile(tile) && data.shopStates[tile.id]?.owner === seat,
  );
}

/** Owned shop-like properties: normal shops and 3-Star Shops on plots. */
export function ownedShopTiles(data: BoardLookup, seat: number): BoardTile[] {
  return data.board.tiles.filter((tile) => {
    const state = data.shopStates[tile.id];
    return state?.owner === seat && (tile.type === "shop" || (tile.type === "plot" && state.building === "threeStarShop"));
  });
}

/** Net-worth value of every owned property tile (shops and plot buildings). */
export function totalShopValue(data: BoardLookup, seat: number): number {
  let total = 0;
  for (const tile of data.board.tiles) {
    if (!isPropertyTile(tile)) continue;
    const state = data.shopStates[tile.id];
    if (state?.owner === seat) total += propertyValue(tile, state);
  }
  return total;
}

/**
 * Fee charged by a built plot on a visitor. The owner must exist. Checkpoint, Circus,
 * Home, Balloonport, and Tax Office charge their own rules; a 3-Star Shop uses the normal
 * shop fee formula. Estate Agency charges no fee.
 */
export function calculatePlotFee(
  data: Pick<GameData, "board" | "shopStates" | "players" | "districts">,
  tileId: string,
  visitorSeat: number,
): number {
  const tile = findTile(data.board, tileId);
  const state = data.shopStates[tileId];
  if (!tile || tile.type !== "plot" || !state || state.owner === null || !state.building) return 0;
  const owner = data.players[state.owner];
  if (!owner) return 0;
  switch (state.building) {
    case "checkpoint":
      return state.toll ?? GAME_RULES.vacantPlot.checkpoint.startToll;
    case "circus": {
      const fees = GAME_RULES.vacantPlot.circus.fees;
      const level = Math.min(fees.length - 1, Math.max(0, state.buildingLevel ?? 0));
      return fees[level] ?? fees[0] ?? 0;
    }
    case "home":
      return GAME_RULES.vacantPlot.home.perOwnerLevel * owner.level;
    case "balloonport": {
      const salary = calculateSalary(owner.level, totalShopValue(data, owner.seat));
      return Math.floor((salary * GAME_RULES.vacantPlot.balloonport.percentOfSalary) / 100);
    }
    case "taxOffice":
      return Math.floor((calculateNetWorth(data, visitorSeat) * GAME_RULES.vacantPlot.taxOffice.visitorNetWorthPercent) / 100);
    case "threeStarShop":
      return calculateShopFee(data, tileId);
    case "estateAgency":
      return 0;
  }
}

/** Net worth = cash + value of owned shops + current market value of all shares. */
export function calculateNetWorth(data: BoardLookup, seat: number): number {
  const player = getPlayer(data, seat);
  if (player.bankrupt) return 0;
  return player.cash + totalShopValue(data, seat) + sharesMarketValueAll(data, seat);
}

/** Remaining per-turn investment room for a seat, before cash is considered. */
export function remainingTurnInvestmentBudget(data: Pick<GameData, "turnInvestmentUsed">): number {
  return Math.max(0, GAME_RULES.investment.turnLimit - data.turnInvestmentUsed);
}

/** Maximum legal investment in one action for an owned shop from a landing. */
export function calculateMaxInvestment(
  data: Pick<GameData, "board" | "shopStates" | "players" | "turnInvestmentUsed">,
  seat: number,
  tileId: string,
): number {
  const tile = findTile(data.board, tileId);
  const state = data.shopStates[tileId];
  const player = getPlayer(data, seat);
  if (!tile || !propertyShop(tile, state) || !state || state.owner !== seat) return 0;
  return Math.max(
    0,
    Math.min(
      GAME_RULES.investment.turnLimit,
      player.cash,
      shopInvestmentRoom(data, tileId, seat),
      remainingTurnInvestmentBudget(data),
    ),
  );
}

export type DividendHolder = { seat: number; shares: number };
export type DividendShare = { seat: number; shares: number; amount: number };

/** Total dividend percent of a fee for a district's total shares: 4% per share, capped at 20%. */
export function dividendPercentFor(totalShares: number): number {
  if (totalShares <= 0) return 0;
  return Math.min(GAME_RULES.fee.maxDividendPercent, totalShares * GAME_RULES.fee.dividendPerSharePercent);
}

export function calculateDividendPool(fee: number, totalShares: number): number {
  return Math.floor((fee * dividendPercentFor(totalShares)) / GAME_RULES.fee.percentDenominator);
}

/**
 * Splits a dividend pool by shares. Each share is rounded down. Leftover gold goes to the
 * largest fractional remainders, with ties going to the lowest seat number.
 */
export function splitDividendPool(pool: number, holders: readonly DividendHolder[]): DividendShare[] {
  const eligible = holders.filter((holder) => holder.shares > 0);
  const totalShares = eligible.reduce((sum, holder) => sum + holder.shares, 0);
  if (pool <= 0 || totalShares <= 0) {
    return eligible.map((holder) => ({ seat: holder.seat, shares: holder.shares, amount: 0 }));
  }
  const rows = eligible.map((holder) => {
    const numerator = pool * holder.shares;
    return {
      seat: holder.seat,
      shares: holder.shares,
      amount: Math.floor(numerator / totalShares),
      remainder: numerator % totalShares,
    };
  });
  let leftover = pool - rows.reduce((sum, row) => sum + row.amount, 0);
  const order = [...rows].sort((a, b) => b.remainder - a.remainder || a.seat - b.seat);
  for (const row of order) {
    if (leftover <= 0) break;
    row.amount += 1;
    leftover -= 1;
  }
  return rows
    .sort((a, b) => a.seat - b.seat)
    .map((row) => ({ seat: row.seat, shares: row.shares, amount: row.amount }));
}

export type FeeSettlement = {
  fee: number;
  totalShares: number;
  dividendPercent: number;
  dividendPool: number;
  payerDividend: number;
  /** Net cash the payer loses after receiving their own dividend from the Bank. */
  payerNetCost: number;
  ownerReceives: number;
  shares: DividendShare[];
};

/** Full fee settlement: Bank pays dividends to shareholders; owner gets the full fee. */
export function calculateFeeSettlement(
  fee: number,
  holders: readonly DividendHolder[],
  payerSeat: number,
): FeeSettlement {
  const activeHolders = holders.filter((holder) => holder.shares > 0);
  const totalShares = activeHolders.reduce((sum, holder) => sum + holder.shares, 0);
  const dividendPercent = dividendPercentFor(totalShares);
  const dividendPool = calculateDividendPool(fee, totalShares);
  const shares = dividendPool > 0 ? splitDividendPool(dividendPool, activeHolders) : [];
  const payerDividend = shares.find((share) => share.seat === payerSeat)?.amount ?? 0;
  return {
    fee,
    totalShares,
    dividendPercent,
    dividendPool,
    payerDividend,
    payerNetCost: fee - payerDividend,
    ownerReceives: fee,
    shares,
  };
}

/** Salary = 250 + 150 × level before promotion + floor(total shop value ÷ 10). */
export function calculateSalary(levelBeforePromotion: number, totalShopsValue: number): number {
  const { baseSalary, perLevel, shopValueDivisor } = GAME_RULES.promotion;
  return baseSalary + perLevel * levelBeforePromotion + Math.floor(totalShopsValue / shopValueDivisor);
}

export function maxBuyableShares(
  data: BoardLookup,
  seat: number,
  districtId: string,
  pricePercent = 100,
): number {
  const player = getPlayer(data, seat);
  const price = calculateStockPriceWithPercent(data, districtId, pricePercent);
  const affordable = Math.floor(player.cash / price);
  return Math.max(0, Math.min(GAME_RULES.stocks.maxSharesPerPurchase, affordable));
}

/**
 * Gold bonus for a new mark on the 8 × 8 venture card grid. Counts same-seat runs through
 * the newly marked panel in all four line directions and pays the table value per line.
 */
export function ventureLineBonus(
  marks: readonly (number | null | undefined)[],
  index: number,
  seat: number,
): number {
  const cols = GAME_RULES.venture.gridColumns;
  const rows = GAME_RULES.venture.gridRows;
  if (!Number.isInteger(index) || index < 0 || index >= cols * rows) return 0;
  const row = Math.floor(index / cols);
  const col = index % cols;
  const filled = (r: number, c: number): boolean => {
    if (r < 0 || r >= rows || c < 0 || c >= cols) return false;
    const cell = r * cols + c;
    return cell === index || marks[cell] === seat;
  };
  let bonus = 0;
  for (const [dr, dc] of [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ] as const) {
    let run = 1;
    for (const sign of [-1, 1] as const) {
      let r = row + dr * sign;
      let c = col + dc * sign;
      while (filled(r, c)) {
        run += 1;
        r += dr * sign;
        c += dc * sign;
      }
    }
    if (run >= GAME_RULES.venture.lineMin) {
      bonus += GAME_RULES.venture.lineBonus[run as 4 | 5 | 6 | 7 | 8] ?? 0;
    }
  }
  return bonus;
}

export function sellableStockDistricts(data: BoardLookup, seat: number): string[] {
  const player = getPlayer(data, seat);
  return data.board.districts.filter((d) => (player.shares[d.id] ?? 0) > 0).map((d) => d.id);
}

export type ShopPreview = {
  tileId: string;
  invested: number;
  amount: number;
  valueBefore: number;
  valueAfter: number;
  levelBefore: number;
  levelAfter: number;
  feeBefore: number;
  feeAfter: number;
  maxCapital: number;
  room: number;
};

/** Used by the invest dialog to show exact numbers before the player confirms. */
export function previewShopInvest(
  data: GameData | PublicGameView,
  tileId: string,
  amount: number,
): ShopPreview | null {
  const tile = findTile(data.board, tileId);
  const state = data.shopStates[tileId];
  const shop = tile ? propertyShop(tile, state) : null;
  if (!tile || !shop || !state || state.owner === null || !tile.districtId) return null;
  const ownedSeat = state.owner;
  const { totalShops, ownedShops } = districtOwnership(data, tile.districtId, ownedSeat);
  const extraValue = state.extraValue ?? 0;
  const after = state.invested + amount;
  const maxCapital = maxShopInvestment(data, tileId, ownedSeat);
  return {
    tileId,
    invested: state.invested,
    amount,
    valueBefore: shopValue(shop, state.invested, extraValue),
    valueAfter: shopValue(shop, after, extraValue),
    levelBefore: shopLevel(shop, state.invested),
    levelAfter: shopLevel(shop, after),
    feeBefore: calculateFeeAmount(shop, state.invested, totalShops, ownedShops),
    feeAfter: calculateFeeAmount(shop, after, totalShops, ownedShops),
    maxCapital,
    room: shopInvestmentRoom(data, tileId, ownedSeat),
  };
}

export function tileDisplayName(tile: BoardTile, state?: ShopState): string {
  if (tile.type === "shop" && tile.shop) return tile.shop.name;
  if (tile.type === "plot") return propertyDisplayName(tile, state);
  switch (tile.type) {
    case "bank":
      return "Bank";
    case "suit":
      return tile.suit ? `${tile.suit[0]?.toUpperCase()}${tile.suit.slice(1)}` : "Suit";
    case "venture":
      return "Venture";
    case "broker":
      return "Broker";
    case "rest":
      return "Rest";
    case "boon":
      return "Boon";
    case "boom":
      return "Boom";
    case "warp":
      return "Warp";
    case "arcade":
      return "Arcade";
    default:
      return "Tile";
  }
}

export function describeTile(
  data: Pick<GameData, "board"> & Partial<Pick<GameData, "shopStates">>,
  tileId: string,
): string {
  const tile = findTile(data.board, tileId);
  if (!tile) return tileId;
  const state = data.shopStates?.[tile.id];
  const name = tileDisplayName(tile, state);
  if (isPropertyTile(tile) && tile.districtId) {
    const district = findDistrict(data.board, tile.districtId);
    return `${name} (${district?.name ?? "District"})`;
  }
  if (tile.type === "warp" && tile.warpTo) {
    const target = findTile(data.board, tile.warpTo);
    return `Warp to ${target ? tileDisplayName(target, data.shopStates?.[target.id]) : tile.warpTo}`;
  }
  return name;
}

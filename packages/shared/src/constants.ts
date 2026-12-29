/**
 * All rule numbers live here so the engine, the UI, and the tests share one source.
 */
export const GAME_RULES = {
  seats: { min: 2, max: 4 },
  dice: { sides: 6 },
  startingCash: { min: 1_000, max: 10_000, step: 500, default: 2_000 },
  targetNetWorth: { min: 5_000, max: 50_000, step: 1_000, default: 12_000 },
  board: {
    schemaVersion: 1,
    nameMax: 40,
    descriptionMax: 280,
    themeMax: 40,
  },
  tiles: {
    min: 16,
    max: 64,
    gridWidth: 16,
    gridHeight: 12,
    minExits: 1,
    maxExits: 2,
    minVentures: 2,
    minBrokers: 1,
  },
  districts: {
    min: 2,
    max: 6,
    minShops: 2,
    maxShops: 8,
    baseStockPrice: { min: 50, max: 500, step: 10 },
  },
  shop: {
    basePrice: { min: 100, max: 2_000, step: 10 },
    baseFee: { min: 20, max: 500, step: 10 },
  },
  investment: {
    turnLimit: 999,
    maxLevel: 5,
    /**
     * Uninvested capital room as a multiple of the shop's base value, by district size
     * and shops owned. Vanilla Wii value: total value ceiling − 1 (same for 4–8 shops).
     * The 2-shop row follows the CSMM tiny-district patch; vanilla has no valid 2-shop data.
     */
    capitalMultipliers: {
      2: [0.5, 2],
      3: [1, 2, 5],
      4: [0.5, 1, 3, 9],
      5: [0.5, 1, 3, 9, 11],
      6: [0.5, 1, 3, 9, 11, 13],
      7: [0.5, 1, 3, 9, 11, 13, 15],
      8: [0.5, 1, 3, 9, 11, 13, 15, 18],
    },
  },
  forceBuy: { multiplier: 5, sellerMultiplier: 3, bankMultiplier: 2 },
  sale: { numerator: 3, denominator: 4 },
  maxGold: 999_999,
  venture: {
    gridColumns: 8,
    gridRows: 8,
    cardsInGrid: 64,
    lineMin: 4,
    lineBonus: { 4: 40, 5: 50, 6: 60, 7: 70, 8: 200 },
  },
  fee: {
    dividendPerSharePercent: 4,
    maxDividendShares: 5,
    maxDividendPercent: 20,
    percentDenominator: 100,
    /**
     * Fee multiplier from the vanilla Wii table, by district size and shops owned.
     * The 2-shop row follows the CSMM tiny-district patch; vanilla has no valid 2-shop data.
     */
    multipliers: {
      2: [1, 2],
      3: [1, 2, 3.75],
      4: [1, 1.25, 2.5, 5],
      5: [1, 1.25, 2, 3.25, 6],
      6: [1, 1.25, 2, 2.75, 4.25, 6.75],
      7: [1, 1.25, 1.75, 2.75, 3.75, 5.25, 7.5],
      8: [1, 1.25, 1.75, 2.5, 3.5, 4.5, 6, 8],
    },
  },
  vacantPlot: {
    landValue: 200,
    buildCosts: {
      checkpoint: 200,
      circus: 200,
      home: 200,
      balloonport: 200,
      taxOffice: 200,
      estateAgency: 200,
      threeStarShop: 1_000,
    },
    buildingLimits: {
      checkpoint: 2,
      circus: 2,
      home: 2,
      balloonport: 2,
      taxOffice: 1,
      estateAgency: 2,
      threeStarShop: 1,
    },
    renovationSalePercent: 75,
    checkpoint: { startToll: 10, tollStep: 10 },
    circus: { fees: [100, 500, 1_000, 2_000], upgradeCost: 100, maxUpgrades: 3 },
    balloonport: { percentOfSalary: 10 },
    taxOffice: { visitorNetWorthPercent: 10, ownerNetWorthPercent: 5 },
    home: { perOwnerLevel: 30 },
    threeStarShop: { basePrice: 1_000, baseFee: 200 },
  },
  auction: {
    bidIncrement: 10,
    cardStartingMultiplier: 2,
    forcedSalePercent: 75,
  },
  arcade: {
    minPerBoard: 1,
    maxPerBoard: 2,
    roundTheBlocks: {
      rows: 3,
      columns: 3,
      lanternGoldPerLevel: 50,
      sevenGoldPerLevel: 500,
      stockSharesPerLevel: 5,
      suitYourselfPerLine: 1,
    },
    memoryBlock: {
      blockCount: 6,
      coinGoldPerLevel: 50,
      mostValuableShares: 10,
      growPercent: 10,
      shrinkPercent: 5,
    },
    dartOfGold: {
      singleCoinPerLevel: 10,
      tripleCoinPerLevel: 30,
      chestGoldPerLevel: 100,
      stockShares: 10,
      growPercent: 5,
      shrinkPercent: 5,
    },
    slurpodrome: {
      slimeCount: 5,
      chestGold: 20,
      winnerGoldPerLevel: 100,
      minChests: 1,
      maxChests: 3,
      trackLength: 12,
      rockbombDenominator: 12,
    },
  },
  promotion: { baseSalary: 250, perLevel: 150, shopValueDivisor: 10 },
  stocks: {
    maxSharesPerPurchase: 99,
    /** Share price baseline = 4% of the average shop value in the district. */
    valuePercent: 4,
    valuePercentDenominator: 100,
    minPrice: 10,
    tradeImpactShares: 10,
    tradeImpactDivisor: 16,
    minTradeImpact: 1,
  },
  character: { nameMin: 1, nameMax: 14 },
} as const;

export type GameRules = typeof GAME_RULES;

export const SUIT_ORDER = ["spade", "heart", "diamond", "club"] as const;
export type Suit = (typeof SUIT_ORDER)[number];

export const SUIT_META: Record<Suit, { label: string; plural: string; glyph: string; tone: "ink" | "red" }> = {
  spade: { label: "Spade", plural: "Spades", glyph: "♠", tone: "ink" },
  heart: { label: "Heart", plural: "Hearts", glyph: "♥", tone: "red" },
  diamond: { label: "Diamond", plural: "Diamonds", glyph: "♦", tone: "red" },
  club: { label: "Club", plural: "Clubs", glyph: "♣", tone: "ink" },
};

export const TILE_TYPES = ["bank", "shop", "plot", "suit", "venture", "broker", "rest", "boon", "boom", "warp", "arcade"] as const;
export type TileType = (typeof TILE_TYPES)[number];

export const TILE_TYPE_LABELS: Record<TileType, string> = {
  bank: "Bank",
  shop: "Shop",
  plot: "Vacant Plot",
  suit: "Suit",
  venture: "Venture",
  broker: "Broker",
  rest: "Rest",
  boon: "Boon",
  boom: "Boom",
  warp: "Warp",
  arcade: "Arcade",
};

export const ARCADE_GAMES = ["roundTheBlocks", "memoryBlock", "dartOfGold", "slurpodrome"] as const;
export type ArcadeGameId = (typeof ARCADE_GAMES)[number];

export const ARCADE_GAME_LABELS: Record<ArcadeGameId, string> = {
  roundTheBlocks: "Round the Blocks",
  memoryBlock: "Memory Block",
  dartOfGold: "Dart of Gold",
  slurpodrome: "Slurpodrome",
};

export const ROUND_BLOCK_SYMBOLS = ["lantern", "seven", "suit", "stock", "warp"] as const;
export type RoundBlockSymbol = (typeof ROUND_BLOCK_SYMBOLS)[number];

export const ROUND_BLOCK_SYMBOL_META: Record<RoundBlockSymbol, { name: string; short: string; rule: string }> = {
  lantern: { name: "Lantern", short: "L", rule: "Three Lanterns pay 50 G × your level." },
  seven: { name: "Lucky 7", short: "7", rule: "Three 7s pay 500 G × your level." },
  suit: { name: "Suit Yourself", short: "S", rule: "Three Suit Yourself cards give 1 Suit Yourself card." },
  stock: { name: "Stock", short: "$", rule: "Three Stock symbols give 5 × your level shares of the most valuable stock." },
  warp: { name: "Warp", short: "W", rule: "Three Warp symbols let you warp to any tile." },
};

export const MEMORY_BLOCK_PRIZES = ["growth", "coin", "suit", "stocks", "crash"] as const;
export type MemoryBlockPrize = (typeof MEMORY_BLOCK_PRIZES)[number];
/** Six blocks: one each of the five documented prizes, plus a second Coin block. */
export const MEMORY_BLOCK_POOL: readonly MemoryBlockPrize[] = ["growth", "coin", "suit", "stocks", "crash", "coin"];

export const MEMORY_BLOCK_PRIZE_META: Record<MemoryBlockPrize, { name: string; rule: string }> = {
  growth: { name: "Shop Boost", rule: "All of your shops grow by 10%." },
  coin: { name: "Coin", rule: "Take 50 G × your level from the Bank." },
  suit: { name: "Suit Yourself", rule: "Take 1 Suit Yourself card (maximum 9)." },
  stocks: { name: "Blue Chips", rule: "Take 10 shares of the most valuable district." },
  crash: { name: "Market Dip", rule: "All of your shops lose 5% of their value." },
};

export const DART_OF_GOLD_ITEMS = ["coin", "coins3", "chest", "stocks", "growth", "crash"] as const;
export type DartOfGoldItem = (typeof DART_OF_GOLD_ITEMS)[number];

export const DART_OF_GOLD_ITEM_META: Record<DartOfGoldItem, { name: string; rule: string }> = {
  coin: { name: "Coin", rule: "10 G × the recipient's level." },
  coins3: { name: "Three Coins", rule: "30 G × the recipient's level." },
  chest: { name: "Treasure Chest", rule: "100 G × the recipient's level." },
  stocks: { name: "Stock Cards", rule: "10 shares in a random district." },
  growth: { name: "Shop Boost", rule: "The recipient's shops grow by 5%." },
  crash: { name: "Market Dip", rule: "The recipient's shops lose 5% of their value." },
};

export const SLIME_LANES = [
  { id: "marigold", name: "Marigold", color: "#d99a2b", glyph: "●" },
  { id: "brick", name: "Brick", color: "#b23a3a", glyph: "▲" },
  { id: "fern", name: "Fern", color: "#2f7d4b", glyph: "◆" },
  { id: "harbor", name: "Harbor", color: "#1f5aa6", glyph: "■" },
  { id: "plum", name: "Plum", color: "#6d3fa0", glyph: "★" },
] as const;

export const PLOT_BUILDING_IDS = [
  "checkpoint",
  "circus",
  "home",
  "balloonport",
  "taxOffice",
  "estateAgency",
  "threeStarShop",
] as const;
export type PlotBuildingId = (typeof PLOT_BUILDING_IDS)[number];

export type PlotBuildingMeta = {
  id: PlotBuildingId;
  name: string;
  cost: number;
  limit: number;
  summary: string;
  ownerEffect: string;
  visitorEffect: string;
};

export const PLOT_BUILDINGS: Record<PlotBuildingId, PlotBuildingMeta> = {
  checkpoint: {
    id: "checkpoint",
    name: "Checkpoint",
    cost: GAME_RULES.vacantPlot.buildCosts.checkpoint,
    limit: GAME_RULES.vacantPlot.buildingLimits.checkpoint,
    summary: "A toll gate on the road. It charges rivals every time they pass or land, and the toll rises by 10 G each time.",
    ownerEffect: "Invest in any other shop you own.",
    visitorEffect: "Pay the current toll. The toll then rises by 10 G.",
  },
  circus: {
    id: "circus",
    name: "Circus",
    cost: GAME_RULES.vacantPlot.buildCosts.circus,
    limit: GAME_RULES.vacantPlot.buildingLimits.circus,
    summary: "A tent that charges a landing fee. The owner can pay 100 G to expand it up to three times.",
    ownerEffect: "Pay 100 G to expand it: fees rise 100 → 500 → 1,000 → 2,000 G.",
    visitorEffect: "Pay the current circus fee.",
  },
  home: {
    id: "home",
    name: "Home",
    cost: GAME_RULES.vacantPlot.buildCosts.home,
    limit: GAME_RULES.vacantPlot.buildingLimits.home,
    summary: "A cosy house. Rivals who visit pay a gift based on your level. You can call everyone to your tile.",
    ownerEffect: "Every other player moves to this tile. No landing effects resolve.",
    visitorEffect: "Pay 30 G × the owner's level.",
  },
  balloonport: {
    id: "balloonport",
    name: "Balloonport",
    cost: GAME_RULES.vacantPlot.buildCosts.balloonport,
    limit: GAME_RULES.vacantPlot.buildingLimits.balloonport,
    summary: "A balloon dock. Rivals pay a share of your salary; you can fly to any other tile for free.",
    ownerEffect: "Travel to any tile at no charge. Resolve that tile as a landing.",
    visitorEffect: "Pay 10% of the owner's current salary, rounded down.",
  },
  taxOffice: {
    id: "taxOffice",
    name: "Tax Office",
    cost: GAME_RULES.vacantPlot.buildCosts.taxOffice,
    limit: GAME_RULES.vacantPlot.buildingLimits.taxOffice,
    summary: "A tax building that charges rivals 10% of their net worth. You gain 5% of your net worth when you land here.",
    ownerEffect: "Take 5% of your net worth from the Bank, rounded down.",
    visitorEffect: "Pay 10% of your net worth to the owner, rounded down.",
  },
  estateAgency: {
    id: "estateAgency",
    name: "Estate Agency",
    cost: GAME_RULES.vacantPlot.buildCosts.estateAgency,
    limit: GAME_RULES.vacantPlot.buildingLimits.estateAgency,
    summary: "An estate agent. Rivals take a rest here; you can buy any unowned shop.",
    ownerEffect: "Buy any unowned normal shop at its base price, or skip.",
    visitorEffect: "Rest here: your shops close until your next turn. No fee is charged.",
  },
  threeStarShop: {
    id: "threeStarShop",
    name: "3-Star Shop",
    cost: GAME_RULES.vacantPlot.buildCosts.threeStarShop,
    limit: GAME_RULES.vacantPlot.buildingLimits.threeStarShop,
    summary: "A full shop with 1,000 G base value and 200 G base fee. It works like any other shop and can be invested in.",
    ownerEffect: "Invest in any shop you own, including this one.",
    visitorEffect: "Pay the normal shop fee, then you may buy it out for 5 × value.",
  },
};

export function isPlotBuildingId(value: string): value is PlotBuildingId {
  return (PLOT_BUILDING_IDS as readonly string[]).includes(value);
}

/** Accessible district palette. Every colour is dark enough for white text. */
export const ACCESSIBLE_DISTRICT_PALETTE = [
  { color: "#1f5aa6", label: "Harbor Blue" },
  { color: "#b23a3a", label: "Brick Red" },
  { color: "#2f7d4b", label: "Garden Green" },
  { color: "#6d3fa0", label: "Plum Purple" },
  { color: "#9a5b17", label: "Copper Amber" },
  { color: "#0f766e", label: "Lagoon Teal" },
] as const;

export type DistrictPaletteColor = (typeof ACCESSIBLE_DISTRICT_PALETTE)[number]["color"];
export const DISTRICT_PALETTE_HEX = ACCESSIBLE_DISTRICT_PALETTE.map((entry) => entry.color) as readonly string[];

export const SEAT_DEFINITIONS = [
  { index: 0, id: "blue", label: "Blue", color: "#1f5aa6", ink: "#ffffff", symbol: "circle", glyph: "●" },
  { index: 1, id: "red", label: "Red", color: "#b23a3a", ink: "#ffffff", symbol: "triangle", glyph: "▲" },
  { index: 2, id: "green", label: "Green", color: "#2a7347", ink: "#ffffff", symbol: "diamond", glyph: "◆" },
  { index: 3, id: "gold", label: "Gold", color: "#b57a00", ink: "#241700", symbol: "star", glyph: "★" },
] as const;

export type SeatSymbol = (typeof SEAT_DEFINITIONS)[number]["symbol"];

export function getSeatDefinition(seat: number) {
  return SEAT_DEFINITIONS[seat] ?? SEAT_DEFINITIONS[0];
}

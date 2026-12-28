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

export const TILE_TYPES = ["bank", "shop", "suit", "venture", "broker", "rest", "warp"] as const;
export type TileType = (typeof TILE_TYPES)[number];

export const TILE_TYPE_LABELS: Record<TileType, string> = {
  bank: "Bank",
  shop: "Shop",
  suit: "Suit",
  venture: "Venture",
  broker: "Broker",
  rest: "Rest",
  warp: "Warp",
};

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

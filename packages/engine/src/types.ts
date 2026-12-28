import type {
  BoardMap,
  BoardShop,
  BoardTile,
  CpuDifficulty,
  GameConfig,
  SeatController,
  Suit,
} from "@fortune-avenue/shared";

export type TravelDirection = "forward" | "backward";

export type GamePhase =
  | "awaitDirection"
  | "awaitRoll"
  | "moving"
  | "awaitExit"
  | "shopOffer"
  | "ownShopInvest"
  | "rivalShop"
  | "rivalBuyout"
  | "stockTrading"
  | "venturePick"
  | "ventureCard"
  | "debt"
  | "gameOver";

export type ShopState = {
  owner: number | null;
  invested: number;
  /** Permanent value change from venture cards. Missing on old saves, which counts as 0. */
  extraValue?: number;
};

export type DistrictState = {
  /** Legacy index shift from older saves. Kept for compatibility; not used by the stock formula. */
  eventModifier?: number;
  /** Additive share-price percent change from venture cards. Missing on old saves, which counts as 0. */
  stockModifier?: number;
  /** Additive share-price change from buying or selling 10+ shares. Missing on old saves, which counts as 0. */
  stockOffset?: number;
};

export type PlayerState = {
  seat: number;
  characterId: string;
  name: string;
  controller: SeatController;
  difficulty: CpuDifficulty | null;
  cash: number;
  position: string;
  level: number;
  suits: Suit[];
  shares: Record<string, number>;
  resting: boolean;
  bankrupt: boolean;
  /** Forced die result for the player's next roll (venture card effect). */
  forcedRoll?: number | null;
  /** Suit Yourself cards. Each one replaces one missing suit at the Bank. Missing counts as 0. */
  suitYourself?: number;
  /** Direction used on the next roll. Missing on old saves, which counts as forward. */
  heading?: TravelDirection;
  /** True when the player may pick a direction before their next roll. Missing counts as false. */
  directionChoice?: boolean;
  /** Temporary shop-fee percent change for this owner's shops (-50 = half price). Missing counts as 0. */
  shopFeePercent?: number;
  /** Temporary flat fee for this owner's shops. Positive values replace shopFeePercent. Missing counts as 0. */
  shopFeeFlat?: number;
  /** Percent commission this player earns from the Bank on fees other players pay. Missing counts as 0. */
  commissionPercent?: number;
};

export type ResolvedSeat = {
  seat: number;
  characterId: string;
  name: string;
  controller: SeatController;
  difficulty: CpuDifficulty | null;
};

export type GameSetup = {
  boardId: string;
  boardName: string;
  startingCash: number;
  targetNetWorth: number;
  firstSeat: number;
  seats: ResolvedSeat[];
};

export type MoneyChange = {
  seat: number | null;
  label: string;
  amount: number;
};

export type LogKind =
  | "system"
  | "turn"
  | "move"
  | "bank"
  | "shop"
  | "stock"
  | "fee"
  | "salary"
  | "venture"
  | "debt"
  | "bankrupt"
  | "win";

export type LogEntry = {
  id: number;
  round: number;
  kind: LogKind;
  text: string;
  lines: string[];
  changes: MoneyChange[];
};

export type MovementState = {
  seq: number;
  seat: number;
  roll: number;
  stepsTotal: number;
  stepsRemaining: number;
  /** Starting tile, every entered tile, and warp / card destinations in order. */
  path: string[];
  /** Travel direction for this move. Missing on old saves, which counts as forward. */
  direction?: TravelDirection;
  /** Discount on the next owned-shop landing during this move (cards 55 and 56). */
  landingDiscount?: "free" | "half" | null;
};

export type ShopOfferPending = {
  type: "shopOffer";
  tileId: string;
};

export type OwnShopInvestPending = {
  type: "ownShopInvest";
  tileId: string;
  maxInvestment: number;
  /** Where the investment chance came from. Missing on old saves, which counts as a landing. */
  origin?: "landing" | "card";
  cardTitle?: string | null;
  /** True when a venture card invests the Bank's money instead of the player's cash. */
  bankFunded?: boolean;
};

/** Fee step on a rival shop. The fee is always paid first. */
export type RivalShopPending = {
  type: "rivalShop";
  tileId: string;
  ownerSeat: number;
  fee: number;
  forceBuyCost: number;
};

/** Optional buyout offered after the rival shop fee has been paid in full. */
export type RivalBuyoutPending = {
  type: "rivalBuyout";
  tileId: string;
  ownerSeat: number;
  feePaid: number;
  forceBuyCost: number;
};

export type StockContext = "bank-pass" | "bank-land" | "broker" | "card-bank" | "card-stock" | "card-stock-sell";

export type StockTradingPending = {
  type: "stockTrading";
  context: StockContext;
  /** District bought during this visit. Missing on old saves, which counts as null (not used yet). */
  boughtDistrictId?: string | null;
  /** Card price multiplier in percent (110 = 10% above market, 90 = 10% below). Missing means 100. */
  pricePercent?: number;
  /** Selling mode for cards 35 and 69. Missing means normal buying mode. */
  mode?: "buy" | "sell";
};

export type VentureChoiceKind = "none" | "confirm" | "tile" | "shop" | "district";

export type VenturePickPending = {
  type: "venturePick";
};

export type VenturePending = {
  type: "venture";
  cardId: string;
  /** Panel chosen on the 8 × 8 card grid (0–63). Missing on migrated old saves. */
  panelIndex?: number;
  choiceKind: VentureChoiceKind;
  options: string[];
  /** True when the player may decline the card's optional effect. */
  optional?: boolean;
};

export type DebtReason = "fee" | "loss";

export type DebtPending = {
  type: "debt";
  reason: DebtReason;
  amountDue: number;
  creditorSeat: number | null;
  tileId: string | null;
  cardTitle: string | null;
};

export type PendingState =
  | ShopOfferPending
  | OwnShopInvestPending
  | RivalShopPending
  | RivalBuyoutPending
  | StockTradingPending
  | VenturePickPending
  | VenturePending
  | DebtPending;

export type SecretState = {
  seed: number;
  rngState: number;
  /** Card ids for the 64 face-down panels of the 8 × 8 venture card grid. */
  cardGrid: string[];
};

export type GameState = {
  schemaVersion: 1;
  setup: GameSetup;
  board: BoardMap;
  players: PlayerState[];
  shopStates: Record<string, ShopState>;
  districts: Record<string, DistrictState>;
  /** Owner seat for each picked panel on the 8 × 8 venture card grid; null means face down. */
  ventureMarks: (number | null)[];
  activeSeat: number;
  round: number;
  phase: GamePhase;
  pending: PendingState | null;
  movement: MovementState | null;
  turnInvestmentUsed: number;
  moveSeq: number;
  log: LogEntry[];
  nextLogId: number;
  winnerSeat: number | null;
  secret: SecretState;
};

export type PublicGameView = Omit<GameState, "secret">;

export type GameErrorCode =
  | "INVALID_ACTION"
  | "UNKNOWN_ACTION"
  | "NOT_ACTIVE_SEAT"
  | "GAME_OVER"
  | "WRONG_PHASE"
  | "INVALID_EXIT"
  | "UNKNOWN_TILE"
  | "UNKNOWN_DISTRICT"
  | "SHOP_NOT_FOUND"
  | "SHOP_STATE_MISMATCH"
  | "INSUFFICIENT_CASH"
  | "INVALID_SHARES"
  | "SHARE_LIMIT"
  | "STOCK_VISIT_USED"
  | "INSUFFICIENT_SHARES"
  | "INVALID_AMOUNT"
  | "INVEST_LIMIT"
  | "FORCE_BUY_UNAVAILABLE"
  | "INVALID_CHOICE"
  | "INVALID_PANEL"
  | "NO_DEBT";

export type GameError = {
  code: GameErrorCode;
  message: string;
};

export type ActionResult = { ok: true; state: GameState } | { ok: false; error: GameError };

export type GameAction =
  | { type: "chooseDirection"; seat: number; direction: TravelDirection }
  | { type: "roll"; seat: number }
  | { type: "chooseExit"; seat: number; exit: string }
  | { type: "buyShop"; seat: number; tileId: string }
  | { type: "declineShop"; seat: number; tileId: string }
  | { type: "invest"; seat: number; tileId: string; amount: number }
  | { type: "skipInvest"; seat: number; tileId: string }
  | { type: "payFee"; seat: number; tileId: string }
  | { type: "forceBuy"; seat: number; tileId: string }
  | { type: "declineBuyout"; seat: number; tileId: string }
  | { type: "buyStock"; seat: number; districtId: string; shares: number }
  | { type: "sellStock"; seat: number; districtId: string; shares: number }
  | { type: "endTrading"; seat: number }
  | { type: "pickVenture"; seat: number; panelIndex: number }
  | { type: "resolveVenture"; seat: number; cardId: string; choice?: string }
  | { type: "sellShop"; seat: number; tileId: string };

export type { GameConfig, BoardMap, BoardTile, BoardShop, CpuDifficulty, Suit };
export type { GameConfig as CreateGameConfig };

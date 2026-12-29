import { z } from "zod";
import { ARCADE_GAMES, SUIT_ORDER, TILE_TYPES } from "./constants";

export const SuitSchema = z.enum(SUIT_ORDER);
export const TileTypeSchema = z.enum(TILE_TYPES);

export const BoardShopSchema = z
  .object({
    name: z.string(),
    basePrice: z.number(),
    baseFee: z.number(),
  })
  .strict();

export const BoardDistrictSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    color: z.string(),
    baseStockPrice: z.number(),
  })
  .strict();

export const BoardTileSchema = z
  .object({
    id: z.string(),
    type: TileTypeSchema,
    x: z.number().int(),
    y: z.number().int(),
    exits: z.array(z.string()),
    districtId: z.string().optional(),
    shop: BoardShopSchema.optional(),
    suit: SuitSchema.optional(),
    warpTo: z.string().optional(),
  })
  .strict();

export const BoardMapSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string(),
    name: z.string(),
    description: z.string(),
    theme: z.string(),
    startingCash: z.number().int(),
    targetNetWorth: z.number().int(),
    districts: z.array(BoardDistrictSchema),
    tiles: z.array(BoardTileSchema),
  })
  .strict();

export type BoardShop = z.infer<typeof BoardShopSchema>;
export type BoardDistrict = z.infer<typeof BoardDistrictSchema>;
export type BoardTile = z.infer<typeof BoardTileSchema>;
export type BoardMap = z.infer<typeof BoardMapSchema>;

export const CharacterLookSchema = z
  .object({
    skinTone: z.string(),
    hairStyle: z.string(),
    hairColor: z.string(),
    eyeColor: z.string(),
    outfit: z.string(),
    outfitPrimary: z.string(),
    outfitSecondary: z.string(),
    accessory: z.string(),
    emblem: z.string(),
  })
  .strict();

export const CharacterSchema = z
  .object({
    name: z.string(),
    look: CharacterLookSchema,
  })
  .strict();

export type CharacterLook = z.infer<typeof CharacterLookSchema>;
export type Character = z.infer<typeof CharacterSchema>;

export const StarterCharacterSchema = z
  .object({
    id: z.string(),
    character: CharacterSchema,
  })
  .strict();

export type StarterCharacter = z.infer<typeof StarterCharacterSchema>;

const int = z.number().int();
const positiveInt = int.positive();
const percentInt = int.min(1).max(100);

const GainPerShopEffectSchema = z.object({ type: z.literal("gain-per-shop"), amountPerShop: positiveInt }).strict();
const GainRollBankEffectSchema = z.object({ type: z.literal("gain-roll-bank"), perRoll: positiveInt }).strict();
const GainRollLevelBankEffectSchema = z
  .object({ type: z.literal("gain-roll-level-bank"), perRollPerLevel: positiveInt })
  .strict();
const GainHalfSalaryEffectSchema = z.object({ type: z.literal("gain-half-salary") }).strict();
const SuddenPromotionEffectSchema = z.object({ type: z.literal("sudden-promotion") }).strict();
const GainSuitEffectSchema = z
  .object({ type: z.literal("gain-suit"), suit: SuitSchema, fallbackCash: int.min(0) })
  .strict();
const GainAllSuitsOrWildEffectSchema = z.object({ type: z.literal("gain-all-suits-or-wild") }).strict();
const RollSuitsEffectSchema = z.object({ type: z.literal("roll-suits") }).strict();
const BuySuitYourselfEffectSchema = z.object({ type: z.literal("buy-suit-yourself"), cost: positiveInt }).strict();
const GainSuitYourselfEffectSchema = z
  .object({
    type: z.literal("gain-suit-yourself"),
    count: positiveInt.optional(),
    halfRoll: z.boolean().optional(),
    allPlayers: z.boolean().optional(),
    fallbackCash: int.min(0).optional(),
  })
  .strict();
const LosePercentCashEffectSchema = z
  .object({ type: z.literal("lose-percent-cash"), percent: percentInt })
  .strict();
const LosePerStockEffectSchema = z.object({ type: z.literal("lose-per-stock"), perShare: positiveInt }).strict();
const RollGainOrLosePerShopEffectSchema = z
  .object({ type: z.literal("roll-gain-or-lose-per-shop"), perShop: positiveInt })
  .strict();
const ExpandShopsEffectSchema = z
  .object({
    type: z.literal("expand-shops"),
    scope: z.enum(["yours", "random-district", "random-three-districts"]),
    percent: percentInt,
  })
  .strict();
const ShrinkShopsEffectSchema = z
  .object({
    type: z.literal("shrink-shops"),
    scope: z.enum(["yours", "random-district"]),
    percent: percentInt,
  })
  .strict();
const ExpandShopEffectSchema = z.object({ type: z.literal("expand-shop"), percent: percentInt }).strict();
const RollExpandShopsEffectSchema = z
  .object({
    type: z.literal("roll-expand-shops"),
    oddOwnPercent: percentInt,
    evenOthersPercent: percentInt,
  })
  .strict();
const RollExpandOwnDieEffectSchema = z
  .object({ type: z.literal("roll-expand-own-die"), perPip: percentInt })
  .strict();
const SellShopEffectSchema = z
  .object({
    type: z.literal("sell-shop"),
    payout: z.enum(["x2", "x3", "x4", "plus200", "plus500"]),
    forced: z.boolean(),
  })
  .strict();
const BuyShopEffectSchema = z
  .object({
    type: z.literal("buy-shop"),
    target: z.enum(["unowned", "any"]),
    price: z.enum(["base", "x2", "x3", "x4", "x5", "plus200"]),
  })
  .strict();
const AuctionShopEffectSchema = z.object({ type: z.literal("auction-shop") }).strict();
const InvestCapitalEffectSchema = z
  .object({
    type: z.literal("invest-capital"),
    fee: int.min(0),
    /** True for cards that invest the Bank's money instead of the player's cash. */
    bankFunded: z.boolean().optional(),
    /** Maximum Bank-funded investment from the card. */
    cap: positiveInt.optional(),
  })
  .strict();
const GainStocksRandomEffectSchema = z
  .object({ type: z.literal("gain-stocks-random"), shares: positiveInt })
  .strict();
const GainStocksAllEffectSchema = z.object({ type: z.literal("gain-stocks-all"), shares: positiveInt }).strict();
const GainMostValuableStocksEffectSchema = z
  .object({ type: z.literal("gain-most-valuable-stocks"), shares: positiveInt })
  .strict();
const StockDividendEffectSchema = z.object({ type: z.literal("stock-dividend"), percent: percentInt }).strict();
const ShiftStockPercentEffectSchema = z
  .object({
    type: z.literal("shift-stock-percent"),
    percent: int.refine((value) => value !== 0 && Math.abs(value) <= 100, "percent must be non-zero and within 100"),
    district: z.enum(["random", "choice"]),
  })
  .strict();
const OpenStockBuyEffectSchema = z
  .object({ type: z.literal("open-stock-buy"), pricePercent: int.min(50).max(200) })
  .strict();
const SellStockOfferEffectSchema = z
  .object({ type: z.literal("sell-stock-offer"), pricePercent: int.min(50).max(200) })
  .strict();
const ExtraMoveEffectSchema = z
  .object({
    type: z.literal("extra-move"),
    mode: z.enum(["roll", "same-roll", "fixed", "7-or-8"]),
    amount: z.union([z.literal(1), z.literal(2)]).optional(),
    /** Optional discount on the next owned-shop landing during this extra move. */
    discount: z.enum(["free", "half"]).optional(),
  })
  .strict();
const WarpEffectSchema = z
  .object({
    type: z.literal("warp"),
    target: z.enum(["bank", "non-venture-non-suit", "shop", "venture-or-suit", "any"]),
    fee: int.min(0).optional(),
  })
  .strict();
const ChooseDirectionEffectSchema = z
  .object({ type: z.literal("choose-direction"), allPlayers: z.boolean().optional() })
  .strict();
const AdjustFeesEffectSchema = z
  .object({
    type: z.literal("adjust-fees"),
    scope: z.enum(["yours", "all"]),
    percent: int.refine((value) => value !== 0 && value >= -99 && value <= 100, "percent must be non-zero and within 100"),
    rollAgain: z.boolean().optional(),
  })
  .strict();
const FlatFeesEffectSchema = z
  .object({ type: z.literal("flat-fees"), fee: positiveInt, rollAgain: z.boolean().optional() })
  .strict();
const CloseAllShopsEffectSchema = z
  .object({ type: z.literal("close-all-shops"), rollAgain: z.boolean().optional() })
  .strict();
const GainCommissionEffectSchema = z.object({ type: z.literal("gain-commission"), percent: percentInt }).strict();
const CloseShopsByRollEffectSchema = z.object({ type: z.literal("close-shops-by-roll") }).strict();
const ForceOthersRollEffectSchema = z
  .object({ type: z.literal("force-others-roll"), value: z.union([z.literal(1), z.literal(7)]) })
  .strict();
const WarpOthersHereEffectSchema = z.object({ type: z.literal("warp-others-here") }).strict();
const GainRollFromFirstEffectSchema = z
  .object({ type: z.literal("gain-roll-from-first"), perRoll: positiveInt })
  .strict();
const GainRollFromAllEffectSchema = z
  .object({ type: z.literal("gain-roll-from-all"), perRoll: positiveInt })
  .strict();
const GiveGoldAllEffectSchema = z.object({ type: z.literal("give-gold-all"), amount: positiveInt }).strict();
const GivePercentToLastEffectSchema = z
  .object({ type: z.literal("give-percent-to-last"), percent: percentInt })
  .strict();
const RollPayLastEffectSchema = z.object({ type: z.literal("roll-pay-last"), perRoll: positiveInt }).strict();
const GainPercentFromFirstEffectSchema = z
  .object({ type: z.literal("gain-percent-from-first"), percent: percentInt })
  .strict();
const TakeGoldAllEffectSchema = z
  .object({ type: z.literal("take-gold-all"), amount: positiveInt, perLevel: z.boolean().optional() })
  .strict();
const RollWarpEffectSchema = z.object({ type: z.literal("roll-warp") }).strict();
const WarpOthersSwapEffectSchema = z.object({ type: z.literal("warp-others-swap") }).strict();
const WarpAllScrambleEffectSchema = z.object({ type: z.literal("warp-all-scramble") }).strict();
const ArcadeGameSchema = z.enum(ARCADE_GAMES);
const ArcadeDiceWarpEffectSchema = z
  .object({
    type: z.literal("arcade-dice-warp"),
    oddTarget: z.enum(["rest", "boon"]),
    evenTarget: z.literal("arcade"),
  })
  .strict();
const PlayArcadeEffectSchema = z
  .object({
    type: z.literal("play-arcade"),
    games: z.array(ArcadeGameSchema).min(1).max(4),
  })
  .strict();

export const VentureEffectSchema = z.discriminatedUnion("type", [
  GainPerShopEffectSchema,
  GainRollBankEffectSchema,
  GainRollLevelBankEffectSchema,
  GainHalfSalaryEffectSchema,
  SuddenPromotionEffectSchema,
  GainSuitEffectSchema,
  GainAllSuitsOrWildEffectSchema,
  RollSuitsEffectSchema,
  BuySuitYourselfEffectSchema,
  GainSuitYourselfEffectSchema,
  LosePercentCashEffectSchema,
  LosePerStockEffectSchema,
  RollGainOrLosePerShopEffectSchema,
  ExpandShopsEffectSchema,
  ShrinkShopsEffectSchema,
  ExpandShopEffectSchema,
  RollExpandShopsEffectSchema,
  RollExpandOwnDieEffectSchema,
  SellShopEffectSchema,
  BuyShopEffectSchema,
  AuctionShopEffectSchema,
  InvestCapitalEffectSchema,
  GainStocksRandomEffectSchema,
  GainStocksAllEffectSchema,
  GainMostValuableStocksEffectSchema,
  StockDividendEffectSchema,
  ShiftStockPercentEffectSchema,
  OpenStockBuyEffectSchema,
  SellStockOfferEffectSchema,
  ExtraMoveEffectSchema,
  WarpEffectSchema,
  ChooseDirectionEffectSchema,
  AdjustFeesEffectSchema,
  FlatFeesEffectSchema,
  CloseAllShopsEffectSchema,
  GainCommissionEffectSchema,
  CloseShopsByRollEffectSchema,
  ForceOthersRollEffectSchema,
  WarpOthersHereEffectSchema,
  GainRollFromFirstEffectSchema,
  GainRollFromAllEffectSchema,
  GiveGoldAllEffectSchema,
  GivePercentToLastEffectSchema,
  RollPayLastEffectSchema,
  GainPercentFromFirstEffectSchema,
  TakeGoldAllEffectSchema,
  RollWarpEffectSchema,
  WarpOthersSwapEffectSchema,
  WarpAllScrambleEffectSchema,
  ArcadeDiceWarpEffectSchema,
  PlayArcadeEffectSchema,
]);

export const VentureCardSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    text: z.string(),
    effect: VentureEffectSchema,
  })
  .strict();

export type VentureEffect = z.infer<typeof VentureEffectSchema>;
export type VentureCard = z.infer<typeof VentureCardSchema>;

export const SeatControllerSchema = z.enum(["human", "cpu"]);
export const CpuDifficultySchema = z.enum(["easy", "normal", "hard"]);
export type SeatController = z.infer<typeof SeatControllerSchema>;
export type CpuDifficulty = z.infer<typeof CpuDifficultySchema>;

export const SeatConfigSchema = z
  .object({
    characterId: z.string(),
    controller: SeatControllerSchema,
    difficulty: CpuDifficultySchema.nullable(),
  })
  .strict();

export const GameConfigSchema = z
  .object({
    boardId: z.string(),
    startingCash: z.number().int(),
    targetNetWorth: z.number().int(),
    seed: z.number().int(),
    seats: z.array(SeatConfigSchema),
  })
  .strict();

export type SeatConfig = z.infer<typeof SeatConfigSchema>;
export type GameConfig = z.infer<typeof GameConfigSchema>;

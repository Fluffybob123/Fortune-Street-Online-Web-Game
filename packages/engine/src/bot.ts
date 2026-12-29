import { GAME_RULES, SUIT_ORDER, getVentureCard, type BoardTile, type Suit } from "@fortune-avenue/shared";
import { getDefaultAction, getLegalActions } from "./actions";
import {
  calculateMaxInvestment,
  calculateNetWorth,
  calculatePlotFee,
  calculateSalary,
  calculateShopFee,
  calculateStockPrice,
  calculateStockPriceWithPercent,
  findTile,
  getBankTile,
  getPlayer,
  movementExits,
  ownedPropertyTiles,
  propertyValue,
  requireTile,
  shopInvestmentRoom,
  shopSaleValue,
  shopValue,
  totalShopValue,
  ventureBuyShopCost,
  ventureLineBonus,
  ventureSellShopPayout,
} from "./selectors";
import type { CpuDifficulty, GameAction, GameState, PlayerState, PublicGameView } from "./types";
import { getPublicView } from "./engine";

type SimContext = {
  cashDelta: number;
  levelDelta: number;
  suits: Suit[];
  win: boolean;
};

/** CPU seats use only public state and the same action list as human seats. */
export function getBotAction(state: GameState, seat: number, difficulty: CpuDifficulty): GameAction | null {
  // Strip the secret state first. Nothing below this line can read RNG values or future cards.
  const view = getPublicView(state);
  const legal = getLegalActions(view, seat);
  if (legal.length === 0) return null;

  let chosen: GameAction | null = null;
  try {
    chosen = chooseAction(view, seat, difficulty, legal);
  } catch {
    chosen = null;
  }
  if (chosen && legal.some((candidate) => actionKey(candidate) === actionKey(chosen))) return chosen;
  const fallback = getDefaultAction(view, seat);
  if (fallback && legal.some((candidate) => actionKey(candidate) === actionKey(fallback))) return fallback;
  return legal[legal.length - 1] ?? null;
}

function actionKey(action: GameAction): string {
  const record = action as unknown as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return JSON.stringify(keys.map((key) => [key, record[key]]));
}

function chooseAction(
  view: PublicGameView,
  seat: number,
  difficulty: CpuDifficulty,
  legal: GameAction[],
): GameAction | null {
  switch (view.phase) {
    case "awaitDirection":
      return (
        legal.find((action) => action.type === "chooseDirection" && action.direction === "forward") ??
        legal[0] ??
        null
      );
    case "awaitRoll":
      return legal.find((action) => action.type === "roll") ?? null;
    case "awaitExit":
      return chooseExit(view, seat, difficulty, legal);
    case "shopOffer":
      return chooseShopOffer(view, seat, difficulty, legal);
    case "ownShopInvest":
      return chooseInvestment(view, seat, difficulty, legal);
    case "rivalShop":
      return chooseRivalShop(view, seat, difficulty, legal);
    case "rivalBuyout":
      return chooseRivalBuyout(view, seat, difficulty, legal);
    case "stockTrading":
      return chooseStockTrade(view, seat, difficulty, legal);
    case "venturePick":
      return chooseVenturePick(view, seat, difficulty, legal);
    case "ventureCard":
      return chooseVenture(view, seat, difficulty, legal);
    case "debt":
      return chooseDebtSale(view, seat, legal);
    case "plotOffer":
      return choosePlotOffer(view, seat, difficulty, legal);
    case "investTarget":
      return chooseInvestTarget(view, seat, difficulty, legal);
    case "circusOffer":
      return chooseCircusOffer(view, seat, difficulty, legal);
    case "balloonTravel":
      return chooseBalloonTravel(view, legal);
    case "estateOffer":
      return chooseEstateOffer(view, seat, difficulty, legal);
    case "auction":
      return chooseAuction(view, seat, difficulty, legal);
    case "arcade":
      return legal[0] ?? null;
    default:
      return legal[0] ?? null;
  }
}

// ---------------------------------------------------------------------------
// Path choices
// ---------------------------------------------------------------------------

type PathOutcome = {
  finalTileId: string;
  context: SimContext;
};

function chooseExit(
  view: PublicGameView,
  seat: number,
  difficulty: CpuDifficulty,
  legal: GameAction[],
): GameAction | null {
  const exitActions = legal.filter((action): action is Extract<GameAction, { type: "chooseExit" }> => action.type === "chooseExit");
  if (exitActions.length === 0) return null;
  if (difficulty === "easy" || exitActions.length === 1) return exitActions[0] ?? null;

  const movement = view.movement;
  if (!movement) return exitActions[0] ?? null;
  const stepsRemaining = movement.stepsRemaining;
  const direction = movement.direction ?? "forward";
  const policy: "all" | "first" = difficulty === "hard" ? "all" : "first";

  let bestAction = exitActions[0] as GameAction;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const action of exitActions) {
    const outcomes = outcomesAfterExit(view, seat, action.exit, stepsRemaining, policy, direction);
    if (outcomes.length === 0) continue;
    const score =
      difficulty === "hard"
        ? Math.max(...outcomes.map((outcome) => scoreOutcome(view, seat, outcome)))
        : scoreOutcome(view, seat, outcomes[0] as PathOutcome);
    if (score > bestScore) {
      bestScore = score;
      bestAction = action;
    }
  }
  return bestAction;
}

function initialContext(player: PlayerState): SimContext {
  return { cashDelta: 0, levelDelta: 0, suits: [...player.suits], win: false };
}

function outcomesAfterExit(
  view: PublicGameView,
  seat: number,
  exitId: string,
  stepsRemaining: number,
  policy: "all" | "first",
  direction: "forward" | "backward",
): PathOutcome[] {
  const player = getPlayer(view, seat);
  const ctx = initialContext(player);
  const remainingAfter = stepsRemaining - 1;
  const exitTile = requireTile(view.board, exitId);
  if (remainingAfter <= 0) {
    return [{ finalTileId: landingTileId(view, exitId), context: ctx }];
  }
  const passed = applyPassingEffect(view, seat, ctx, exitTile);
  return exploreFrom(view, seat, exitId, remainingAfter, passed, policy, direction);
}

function exploreFrom(
  view: PublicGameView,
  seat: number,
  atTileId: string,
  stepsLeft: number,
  ctx: SimContext,
  policy: "all" | "first",
  direction: "forward" | "backward",
): PathOutcome[] {
  const available = movementExits(view.board, atTileId, direction);
  const exits = policy === "all" ? available : available.slice(0, 1);
  const outcomes: PathOutcome[] = [];
  for (const exitId of exits) {
    const nextLeft = stepsLeft - 1;
    const nextTile = requireTile(view.board, exitId);
    if (nextLeft <= 0) {
      outcomes.push({ finalTileId: landingTileId(view, exitId), context: ctx });
    } else {
      const nextCtx = applyPassingEffect(view, seat, ctx, nextTile);
      outcomes.push(...exploreFrom(view, seat, exitId, nextLeft, nextCtx, policy, direction));
    }
  }
  return outcomes;
}

/** Warp tiles resolve as a landing on their destination. Targets are never warps. */
function landingTileId(view: PublicGameView, tileId: string): string {
  const tile = requireTile(view.board, tileId);
  if (tile.type === "warp" && tile.warpTo) return tile.warpTo;
  return tile.id;
}

function applyPassingEffect(view: PublicGameView, seat: number, ctx: SimContext, tile: BoardTile): SimContext {
  const next: SimContext = { ...ctx, suits: [...ctx.suits] };
  if (tile.type === "suit" && tile.suit && !next.suits.includes(tile.suit)) {
    next.suits.push(tile.suit);
  } else if (tile.type === "bank" && next.suits.length === SUIT_ORDER.length) {
    const player = getPlayer(view, seat);
    const levelBeforePromotion = player.level + next.levelDelta;
    next.levelDelta += 1;
    const salary = calculateSalary(levelBeforePromotion, totalShopValue(view, seat));
    next.cashDelta += salary;
    next.suits = [];
    if (calculateNetWorth(view, seat) + next.cashDelta >= view.setup.targetNetWorth) {
      next.win = true;
    }
  }
  return next;
}

function scoreOutcome(view: PublicGameView, seat: number, outcome: PathOutcome): number {
  if (outcome.context.win) return 100_000;
  const player = getPlayer(view, seat);
  const tile = requireTile(view.board, outcome.finalTileId);
  const ctx = outcome.context;
  const baseWorth = calculateNetWorth(view, seat);
  const worth = baseWorth + ctx.cashDelta;
  const cash = Math.max(0, player.cash + ctx.cashDelta);
  const target = view.setup.targetNetWorth;

  let score = worth / 100;
  switch (tile.type) {
    case "bank": {
      let salary = 0;
      let promoted = false;
      if (ctx.suits.length === SUIT_ORDER.length) {
        promoted = true;
        salary = calculateSalary(player.level + ctx.levelDelta, totalShopValue(view, seat));
      }
      if (worth + salary >= target) return 100_000;
      score += promoted ? 220 + salary / 8 : 65;
      return score;
    }
    case "shop": {
      if (!tile.shop || !tile.districtId) return score;
      const state = view.shopStates[tile.id];
      if (!state) return score;
      if (state.owner === null) {
        if (cash >= tile.shop.basePrice) {
          const ratio = tile.shop.baseFee / tile.shop.basePrice;
          score += 26 + ratio * 90 + Math.min(tile.shop.basePrice, 900) / 45;
        } else {
          score -= 6;
        }
      } else if (state.owner === seat) {
        const maxInvest = Math.min(
          GAME_RULES.investment.turnLimit,
          cash,
          shopInvestmentRoom(view, tile.id, seat),
        );
        score += maxInvest >= 1 ? 34 + Math.min(maxInvest, 300) / 25 : 8;
      } else {
        const owner = getPlayer(view, state.owner);
        if (owner.resting) {
          score += 12;
        } else {
          const fee = calculateShopFee(view, tile.id);
          if (cash >= fee + 600) {
            score -= 5 + fee / 12; // The fee is paid first; a buyout is optional after it.
          } else if (cash >= fee) {
            score -= 8 + fee / 10;
          } else {
            score -= 45 + (fee - cash) / 15;
          }
          const ownerWorth = calculateNetWorth(view, owner.seat);
          if (ownerWorth >= target - 1500) score += 10; // Avoid landing on a leader's expensive shop.
        }
      }
      return score;
    }
    case "plot": {
      const state = view.shopStates[tile.id];
      if (!state) return score;
      if (state.owner === null || !state.building) {
        score += cash >= GAME_RULES.vacantPlot.landValue ? 14 : -4;
      } else if (state.owner === seat) {
        score += tile.districtId && cash > 300 ? 20 : 10;
      } else {
        const owner = getPlayer(view, state.owner);
        if (owner.resting) {
          score += 10;
        } else {
          const fee = calculatePlotFee(view, tile.id, seat);
          score -= Math.min(38, 4 + fee / 12);
        }
      }
      return score;
    }
    case "suit": {
      const suit = tile.suit;
      if (suit && !ctx.suits.includes(suit)) {
        score += 42 + (ctx.suits.length === 3 ? 70 : 0) + 16;
      } else {
        score += 14; // Duplicate suit only draws a venture card.
      }
      return score;
    }
    case "venture":
      return score + 24;
    case "broker":
      return score + (cash >= 80 ? 24 : 8);
    case "rest":
      return score + 4;
    default:
      return score;
  }
}

// ---------------------------------------------------------------------------
// Shops
// ---------------------------------------------------------------------------

function chooseShopOffer(
  view: PublicGameView,
  seat: number,
  difficulty: CpuDifficulty,
  legal: GameAction[],
): GameAction | null {
  const pending = view.pending;
  if (!pending || pending.type !== "shopOffer") return legal[0] ?? null;
  const tile = requireTile(view.board, pending.tileId);
  const player = getPlayer(view, seat);
  const buy = legal.find((action) => action.type === "buyShop");
  const decline = legal.find((action) => action.type === "declineShop") ?? null;
  if (!buy || !tile.shop) return decline;
  const price = tile.shop.basePrice;
  const cashAfter = player.cash - price;
  const reserve = difficulty === "easy" ? 50 : difficulty === "normal" ? 200 : 120;
  const feeRatio = tile.shop.baseFee / price;
  const minRatio = difficulty === "hard" ? 0.1 : 0;
  if (cashAfter >= reserve && feeRatio >= minRatio) return buy;
  return decline;
}

function chooseInvestment(
  view: PublicGameView,
  seat: number,
  difficulty: CpuDifficulty,
  legal: GameAction[],
): GameAction | null {
  const pending = view.pending;
  if (!pending || pending.type !== "ownShopInvest") return legal[0] ?? null;
  const player = getPlayer(view, seat);
  const max = calculateMaxInvestment(view, seat, pending.tileId);
  const skip = legal.find((action) => action.type === "skipInvest") ?? null;
  if (max < 1) return skip;
  let amount: number;
  if (difficulty === "easy") {
    amount = Math.min(max, 80);
  } else if (difficulty === "normal") {
    amount = Math.min(max, Math.max(0, player.cash - 300));
  } else {
    amount = Math.min(max, Math.max(0, player.cash - 180));
    // Hard looks at the next level threshold; keep a coin buffer when the full amount is marginal.
    const tile = requireTile(view.board, pending.tileId);
    const state = view.shopStates[pending.tileId];
    if (tile.shop && state && amount > 0) {
      const neededForLevel = tile.shop.basePrice - (state.invested % tile.shop.basePrice);
      const cashAfter = player.cash - amount;
      if (amount < neededForLevel && cashAfter < 250) amount = 0;
    }
  }
  if (amount < 1) return skip;
  return (
    legal.find((action) => action.type === "invest" && action.tileId === pending.tileId && action.amount === amount) ??
    skip ??
    legal[0] ??
    null
  );
}

function districtShopCounts(view: PublicGameView, districtId: string, ownerSeat: number): number {
  return view.board.tiles.filter(
    (tile) =>
      (tile.type === "shop" || tile.type === "plot") &&
      tile.districtId === districtId &&
      view.shopStates[tile.id]?.owner === ownerSeat,
  ).length;
}

function chooseRivalShop(
  view: PublicGameView,
  _seat: number,
  _difficulty: CpuDifficulty,
  legal: GameAction[],
): GameAction | null {
  const pending = view.pending;
  if (!pending || pending.type !== "rivalShop") return legal[0] ?? null;
  // The fee is always paid first. The buyout chance comes after the fee.
  return legal.find((action) => action.type === "payFee") ?? legal[0] ?? null;
}

function chooseRivalBuyout(
  view: PublicGameView,
  seat: number,
  difficulty: CpuDifficulty,
  legal: GameAction[],
): GameAction | null {
  const pending = view.pending;
  if (!pending || pending.type !== "rivalBuyout") return legal[0] ?? null;
  const decline = legal.find((action) => action.type === "declineBuyout") ?? null;
  const forceBuy = legal.find((action) => action.type === "forceBuy") ?? null;
  if (!decline || !forceBuy || difficulty === "easy") return decline ?? legal[0] ?? null;

  const player = getPlayer(view, seat);
  const tile = requireTile(view.board, pending.tileId);
  const owner = getPlayer(view, pending.ownerSeat);
  const shopState = view.shopStates[tile.id];
  if ((tile.type !== "shop" && tile.type !== "plot") || !tile.districtId || !shopState) return decline;
  if (tile.type === "plot" && !shopState.building) return decline;
  const districtId = tile.districtId;
  const value = propertyValue(tile, shopState);
  const cashAfter = player.cash - pending.forceBuyCost;
  const ownCount = districtShopCounts(view, districtId, seat);
  const rivalCounts = view.players
    .filter((p) => p.seat !== seat)
    .map((p) => districtShopCounts(view, districtId, p.seat));
  const maxRival = Math.max(0, ...rivalCounts);
  const becomesDistrictLeader = ownCount + 1 >= 2 && ownCount + 1 > maxRival;
  const ownerWorth = calculateNetWorth(view, owner.seat);
  const ownerIsNotNearWin = ownerWorth < view.setup.targetNetWorth - 2_000;

  if (difficulty === "normal") {
    if (cashAfter >= 600 && value >= 450 && becomesDistrictLeader && ownerIsNotNearWin) return forceBuy;
    return decline;
  }
  // Hard: one-step lookahead on district control and cash safety.
  if (cashAfter >= 350 && becomesDistrictLeader && ownerIsNotNearWin && value >= 360) return forceBuy;
  return decline;
}

// ---------------------------------------------------------------------------
// Stocks
// ---------------------------------------------------------------------------

function districtActivity(view: PublicGameView, districtId: string): number {
  let activity = 0;
  for (const tile of view.board.tiles) {
    if (tile.type !== "shop" || tile.districtId !== districtId || !tile.shop) continue;
    const state = view.shopStates[tile.id];
    if (!state) continue;
    if (state.owner === null) {
      activity += tile.shop.baseFee;
    } else {
      const fee = calculateShopFee(view, tile.id);
      const restingOwner = getPlayer(view, state.owner).resting;
      activity += restingOwner ? tile.shop.baseFee : fee;
    }
  }
  return activity;
}

function rankDistrictsByYield(view: PublicGameView): { districtId: string; price: number; score: number }[] {
  return view.board.districts
    .map((district) => {
      const price = calculateStockPrice(view, district.id);
      return { districtId: district.id, price, score: districtActivity(view, district.id) / price };
    })
    .sort((a, b) => b.score - a.score);
}

function chooseStockTrade(
  view: PublicGameView,
  seat: number,
  difficulty: CpuDifficulty,
  legal: GameAction[],
): GameAction | null {
  const player = getPlayer(view, seat);
  const end = legal.find((action) => action.type === "endTrading") ?? null;
  if (!end) return legal[0] ?? null;
  // One district per visit: after the purchase, only Done is legal.
  const pending = view.pending;
  if (pending?.type === "stockTrading" && pending.boughtDistrictId) return end;
  const pricePercent = pending?.type === "stockTrading" ? (pending.pricePercent ?? 100) : 100;

  if (pending?.type === "stockTrading" && pending.mode === "sell") {
    // Card sale premium: sell every share in the district with the largest holding.
    let bestId: string | null = null;
    let bestHeld = 0;
    for (const district of view.board.districts) {
      const held = player.shares[district.id] ?? 0;
      if (held > bestHeld) {
        bestHeld = held;
        bestId = district.id;
      }
    }
    if (bestId) {
      const action = legal.find(
        (candidate) => candidate.type === "sellStock" && candidate.districtId === bestId && candidate.shares === bestHeld,
      );
      if (action) return action;
    }
    return end;
  }

  if (difficulty === "easy") {
    // Loose play: buy one share of the first district with cash to spare.
    for (const district of view.board.districts) {
      const price = calculateStockPriceWithPercent(view, district.id, pricePercent);
      const held = player.shares[district.id] ?? 0;
      if (held >= 3) continue;
      if (player.cash - price >= 600) {
        const action = legal.find(
          (candidate) =>
            candidate.type === "buyStock" && candidate.districtId === district.id && candidate.shares === 1,
        );
        if (action) return action;
      }
    }
    return end;
  }

  const ranked = rankDistrictsByYield(view);
  const best = ranked[0];
  if (!best) return end;

  const reserve = difficulty === "hard" ? 180 : 350;
  const bestPrice = calculateStockPriceWithPercent(view, best.districtId, pricePercent);
  const affordable = Math.floor(Math.max(0, player.cash - reserve) / bestPrice);
  const shares = Math.min(GAME_RULES.stocks.maxSharesPerPurchase, affordable);
  if (shares >= 1) {
    const action = legal.find(
      (candidate) =>
        candidate.type === "buyStock" && candidate.districtId === best.districtId && candidate.shares === shares,
    );
    if (action) return action;
  }
  return end;
}

// ---------------------------------------------------------------------------
// Venture cards and debt
// ---------------------------------------------------------------------------

function chooseVenturePick(
  view: PublicGameView,
  seat: number,
  difficulty: CpuDifficulty,
  legal: GameAction[],
): GameAction | null {
  const picks = legal.filter(
    (action): action is Extract<GameAction, { type: "pickVenture" }> => action.type === "pickVenture",
  );
  if (picks.length === 0) return legal[0] ?? null;
  if (difficulty !== "hard") return picks[0] ?? null;
  // Hidden card faces are secret. Only public marks on the 8 × 8 grid guide the pick.
  const marks = view.ventureMarks ?? [];
  const cols = GAME_RULES.venture.gridColumns;
  const rows = GAME_RULES.venture.gridRows;
  let best = picks[0] as GameAction;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const action of picks) {
    const bonus = ventureLineBonus(marks, action.panelIndex, seat);
    const row = Math.floor(action.panelIndex / cols);
    const col = action.panelIndex % cols;
    let potential = 0;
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
        while (r >= 0 && r < rows && c >= 0 && c < cols && marks[r * cols + c] === seat) {
          run += 1;
          r += dr * sign;
          c += dc * sign;
        }
      }
      potential += run >= 3 ? run * run : run;
    }
    const centerBonus = Math.min(row, rows - 1 - row) + Math.min(col, cols - 1 - col);
    const score = bonus * 1000 + potential * 5 + centerBonus;
    if (score > bestScore) {
      bestScore = score;
      best = action;
    }
  }
  return best;
}

function chooseVenture(
  view: PublicGameView,
  seat: number,
  difficulty: CpuDifficulty,
  legal: GameAction[],
): GameAction | null {
  const pending = view.pending;
  const resolveActions = legal.filter(
    (action): action is Extract<GameAction, { type: "resolveVenture" }> => action.type === "resolveVenture",
  );
  if (!pending || pending.type !== "venture") return resolveActions[0] ?? null;
  const skipAction = pending.optional
    ? (resolveActions.find((action) => action.choice === undefined) ?? null)
    : null;
  if (pending.options.length === 0) return skipAction ?? resolveActions[0] ?? null;
  if (difficulty !== "hard") {
    // Easy and normal players decline optional cards. Required cards take the first target.
    return pending.optional ? (skipAction ?? resolveActions[0] ?? null) : (resolveActions[0] ?? null);
  }

  const player = getPlayer(view, seat);
  const card = getVentureCard(pending.cardId);
  if (!card) return skipAction ?? resolveActions[0] ?? null;
  const effect = card.effect;
  const valueOfShop = (tileId: string): number => {
    const tile = findTile(view.board, tileId);
    const state = view.shopStates[tileId];
    if (!tile?.shop || !state) return 0;
    return shopValue(tile.shop, state.invested, state.extraValue ?? 0);
  };

  let bestChoice: string | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const option of pending.options) {
    let score = 0;
    if (pending.choiceKind === "shop") {
      const value = valueOfShop(option);
      if (effect.type === "expand-shop") {
        score = Math.round((value * effect.percent) / 100);
      } else if (effect.type === "sell-shop") {
        const tile = findTile(view.board, option);
        const state = view.shopStates[option];
        if (tile?.shop && state) {
          const payout = ventureSellShopPayout(tile.shop, state.invested, state.extraValue ?? 0, effect.payout);
          score = payout - value;
        }
      } else if (effect.type === "invest-capital") {
        score = 12 + (player.cash - effect.fee > 300 ? 6 : 0);
      } else {
        score = value;
      }
    } else if (pending.choiceKind === "district") {
      if (effect.type === "shift-stock-percent") {
        const shares = player.shares[option] ?? 0;
        const ownShops = districtShopCounts(view, option, seat);
        score = effect.percent > 0 ? shares * 10 + ownShops : -(shares * 10) - ownShops;
      }
    } else if (pending.choiceKind === "confirm") {
      if (effect.type === "buy-suit-yourself") {
        score = 65 - effect.cost;
      } else if (effect.type === "warp") {
        score = 45 - (effect.fee ?? 0) * 0.1;
      } else {
        score = 20;
      }
    } else if (pending.choiceKind === "tile") {
      const tile = findTile(view.board, option);
      if (!tile) continue;
      if (effect.type === "buy-shop") {
        const state = view.shopStates[option];
        if (!tile.shop || !state) continue;
        const value = shopValue(tile.shop, state.invested, state.extraValue ?? 0);
        const cost = ventureBuyShopCost(tile.shop, state.invested, state.extraValue ?? 0, effect.price);
        const cashAfter = player.cash - cost;
        const ownDistrict = tile.districtId ? districtShopCounts(view, tile.districtId, seat) : 0;
        const strategic = state.owner === null ? value * 0.25 : 0;
        const penalty = cashAfter < 250 ? (250 - cashAfter) * 2 : 0;
        score = value - cost + strategic + ownDistrict * 45 - penalty;
      } else if (effect.type === "warp") {
        if (tile.type === "bank") {
          score = 70;
        } else if (tile.type === "venture" || tile.type === "suit") {
          score = 34;
        } else if (tile.type === "shop") {
          const state = view.shopStates[option];
          if (!state) score = 10;
          else if (state.owner === null) score = player.cash >= (tile.shop?.basePrice ?? Number.POSITIVE_INFINITY) ? 28 : 4;
          else if (state.owner === seat) score = 22;
          else score = -10;
        } else if (tile.type === "broker") {
          score = 16;
        } else if (tile.type === "rest") {
          score = 6;
        }
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestChoice = option;
    }
  }
  if (skipAction && (bestChoice === null || bestScore <= 0)) return skipAction;
  return resolveActions.find((action) => action.choice === bestChoice) ?? skipAction ?? resolveActions[0] ?? null;
}

function choosePlotOffer(
  view: PublicGameView,
  seat: number,
  difficulty: CpuDifficulty,
  legal: GameAction[],
): GameAction | null {
  const pending = view.pending;
  if (!pending || pending.type !== "plotOffer") return legal[0] ?? null;
  const decline = legal.find((action) => action.type === "declinePlot") ?? null;
  const buys = legal.filter(
    (action): action is Extract<GameAction, { type: "buyPlot" }> => action.type === "buyPlot",
  );
  if (buys.length === 0) return decline;
  const player = getPlayer(view, seat);
  const reserve = difficulty === "easy" ? 80 : difficulty === "normal" ? 250 : 150;
  const affordable = buys.filter(
    (action) => player.cash - GAME_RULES.vacantPlot.buildCosts[action.building] >= reserve,
  );
  if (affordable.length === 0) return decline;
  const priority =
    difficulty === "easy"
      ? ["checkpoint", "circus", "home", "balloonport"]
      : ["threeStarShop", "estateAgency", "taxOffice", "circus", "checkpoint", "home", "balloonport"];
  for (const building of priority) {
    const action = affordable.find((candidate) => candidate.building === building);
    if (action) return action;
  }
  return affordable[0] ?? decline;
}

function chooseInvestTarget(
  view: PublicGameView,
  seat: number,
  difficulty: CpuDifficulty,
  legal: GameAction[],
): GameAction | null {
  const skip = legal.find((action) => action.type === "skipInvestTarget") ?? null;
  const target = legal.find((action) => action.type === "chooseInvestTarget");
  if (!target || !view.pending || view.pending.type !== "investTarget") return skip ?? legal[0] ?? null;
  const player = getPlayer(view, seat);
  const reserve = difficulty === "easy" ? 80 : difficulty === "normal" ? 250 : 150;
  return player.cash <= reserve ? skip : target;
}

function chooseCircusOffer(
  view: PublicGameView,
  seat: number,
  difficulty: CpuDifficulty,
  legal: GameAction[],
): GameAction | null {
  const skip = legal.find((action) => action.type === "skipCircus") ?? null;
  const expand = legal.find((action) => action.type === "expandCircus") ?? null;
  if (!expand) return skip ?? legal[0] ?? null;
  const player = getPlayer(view, seat);
  const reserve = difficulty === "easy" ? 450 : difficulty === "normal" ? 350 : 200;
  return player.cash - GAME_RULES.vacantPlot.circus.upgradeCost >= reserve ? expand : skip;
}

function chooseBalloonTravel(view: PublicGameView, legal: GameAction[]): GameAction | null {
  const flights = legal.filter(
    (action): action is Extract<GameAction, { type: "travelBalloon" }> => action.type === "travelBalloon",
  );
  if (flights.length === 0) return legal[0] ?? null;
  const bank = getBankTile(view.board);
  return flights.find((action) => action.destination === bank.id) ?? flights[0] ?? null;
}

function chooseEstateOffer(
  view: PublicGameView,
  seat: number,
  difficulty: CpuDifficulty,
  legal: GameAction[],
): GameAction | null {
  const skip = legal.find((action) => action.type === "skipEstate") ?? null;
  const buys = legal.filter(
    (action): action is Extract<GameAction, { type: "buyEstate" }> => action.type === "buyEstate",
  );
  if (buys.length === 0) return skip ?? legal[0] ?? null;
  const player = getPlayer(view, seat);
  const reserve = difficulty === "easy" ? 100 : difficulty === "normal" ? 300 : 180;
  const affordable = buys
    .filter((action) => {
      const tile = findTile(view.board, action.targetTileId);
      return tile?.shop && player.cash - tile.shop.basePrice >= reserve;
    })
    .sort((a, b) => {
      const priceA = findTile(view.board, a.targetTileId)?.shop?.basePrice ?? 0;
      const priceB = findTile(view.board, b.targetTileId)?.shop?.basePrice ?? 0;
      return priceA - priceB;
    });
  return affordable[0] ?? skip;
}

function chooseAuction(
  view: PublicGameView,
  _seat: number,
  difficulty: CpuDifficulty,
  legal: GameAction[],
): GameAction | null {
  const pending = view.pending;
  if (!pending || pending.type !== "auction") return legal[0] ?? null;
  const pass = legal.find((action) => action.type === "auctionPass") ?? null;
  const bid = legal.find((action) => action.type === "auctionBid") ?? null;
  if (!bid || !pass || difficulty === "easy") return pass ?? bid;
  const tile = findTile(view.board, pending.tileId);
  if (!tile) return pass;
  const state = view.shopStates[pending.tileId];
  const value = propertyValue(tile, state);
  const nextBid = pending.currentBid + GAME_RULES.auction.bidIncrement;
  const limit = difficulty === "hard" ? value + 40 : Math.floor(value * 0.8);
  return nextBid <= limit ? bid : pass;
}

function chooseDebtSale(view: PublicGameView, seat: number, legal: GameAction[]): GameAction | null {
  const pending = view.pending;
  if (!pending || pending.type !== "debt") return legal[0] ?? null;
  const player = getPlayer(view, seat);
  const shortfall = Math.max(1, pending.amountDue - player.cash);

  // Stocks first: lowest current price, ties by district ID. Sell only what is needed.
  const held = view.board.districts
    .filter((district) => (player.shares[district.id] ?? 0) > 0)
    .map((district) => ({ district, price: calculateStockPrice(view, district.id) }))
    .sort((a, b) => a.price - b.price || compareIds(a.district.id, b.district.id));
  const stock = held[0];
  if (stock) {
    const maxShares = player.shares[stock.district.id] ?? 0;
    const shares = Math.min(maxShares, Math.max(1, Math.ceil(shortfall / stock.price)));
    const action = legal.find(
      (candidate) =>
        candidate.type === "sellStock" && candidate.districtId === stock.district.id && candidate.shares === shares,
    );
    if (action) return action;
  }
  // Then properties: lowest sale value, ties by tile ID.
  const properties = ownedPropertyTiles(view, seat)
    .map((tile) => {
      const state = view.shopStates[tile.id];
      const sale =
        tile.type === "shop" && tile.shop
          ? shopSaleValue(tile.shop, state?.invested ?? 0, state?.extraValue ?? 0)
          : Math.floor((propertyValue(tile, state) * GAME_RULES.sale.numerator) / GAME_RULES.sale.denominator);
      return { tile, sale };
    })
    .sort((a, b) => a.sale - b.sale || compareIds(a.tile.id, b.tile.id));
  const property = properties[0];
  if (!property) return legal[0] ?? null;
  return legal.find((candidate) => candidate.type === "sellShop" && candidate.tileId === property.tile.id) ?? legal[0] ?? null;
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

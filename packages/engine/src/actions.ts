import {
  GAME_RULES,
  PLOT_BUILDINGS,
  PLOT_BUILDING_IDS,
  getVentureCard,
  isPlotBuildingId,
} from "@fortune-avenue/shared";
import {
  afterBuildingFeePaid,
  buildPlotOnTile,
  chooseArcadeOption,
  continueArcade,
  enterDebt,
  estateBuyTargets,
  finishTurn,
  forecloseShopForDebt,
  liquidateShop,
  liquidateStock,
  logEntry,
  moveStockPrice,
  offerRivalBuyout,
  passAuction,
  payWithAutoStocks,
  pickVentureCard,
  placeAuctionBid,
  renovatePlotProperty,
  resolveLanding,
  resolveVentureCard,
  rollDie,
  runMovement,
  settleBuildingFee,
  settleFeePayment,
  startAuction,
  startMoveWithRoll,
  stopArcadeRound,
  throwArcadeDart,
  warpFromArcade,
} from "./flow";
import {
  calculateFeeSettlement,
  calculateMaxInvestment,
  calculateShopFee,
  calculateStockPrice,
  calculateStockPriceWithPercent,
  canBuildPlotBuilding,
  countDistrictShops,
  describeTile,
  findDistrict,
  findTile,
  gainCash,
  getPlayer,
  maxBuyableShares,
  maxShopInvestment,
  movementExits,
  ownedPropertyTiles,
  ownedShopTiles,
  plotBuildingValue,
  propertyDisplayName,
  propertyShop,
  propertyValue,
  requireTile,
  sharesMarketValueAll,
  shopLevel,
  shopSaleValue,
  shopValue,
} from "./selectors";
import type {
  ActionResult,
  GameAction,
  GameErrorCode,
  GameState,
  PendingState,
  PublicGameView,
} from "./types";

export function fail(code: GameErrorCode, message: string): ActionResult {
  return { ok: false, error: { code, message } };
}

function preRollPlotActions(state: GameState | PublicGameView, seat: number): GameAction[] {
  const actions: GameAction[] = [];
  const player = getPlayer(state, seat);
  for (const tile of ownedPropertyTiles(state, seat)) {
    actions.push({ type: "auctionShop", seat, tileId: tile.id });
    const property = state.shopStates[tile.id];
    if (tile.type !== "plot" || !property?.building) continue;
    const refund = Math.floor(
      (plotBuildingValue(property) * GAME_RULES.vacantPlot.renovationSalePercent) / 100,
    );
    for (const building of PLOT_BUILDING_IDS) {
      if (building === property.building) continue;
      const cost = GAME_RULES.vacantPlot.buildCosts[building];
      if (player.cash + refund < cost) continue;
      if (!canBuildPlotBuilding(state, building, tile.id)) continue;
      actions.push({ type: "renovatePlot", seat, tileId: tile.id, building });
    }
  }
  return actions;
}

export function getLegalActions(state: GameState | PublicGameView, seat: number): GameAction[] {
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.players.length) return [];
  if (state.phase === "gameOver" || state.activeSeat !== seat) return [];
  const pending = state.pending;
  const player = state.players[seat];
  if (!player || player.bankrupt) return [];

  switch (state.phase) {
    case "awaitDirection": {
      const actions: GameAction[] = [];
      if (movementExits(state.board, player.position, "forward").length > 0) {
        actions.push({ type: "chooseDirection", seat, direction: "forward" });
      }
      if (movementExits(state.board, player.position, "backward").length > 0) {
        actions.push({ type: "chooseDirection", seat, direction: "backward" });
      }
      actions.push(...preRollPlotActions(state, seat));
      return actions;
    }
    case "awaitRoll": {
      const actions: GameAction[] = [{ type: "roll", seat }];
      for (const district of state.board.districts) {
        const held = player.shares[district.id] ?? 0;
        for (let shares = 1; shares <= held; shares += 1) {
          actions.push({ type: "sellStock", seat, districtId: district.id, shares });
        }
      }
      actions.push(...preRollPlotActions(state, seat));
      return actions;
    }
    case "awaitExit": {
      const tile = findTile(state.board, player.position);
      if (!tile) return [];
      const direction = state.movement?.direction ?? "forward";
      return movementExits(state.board, tile.id, direction).map((exit) => ({
        type: "chooseExit",
        seat,
        exit,
      }));
    }
    case "shopOffer": {
      if (!pending || pending.type !== "shopOffer") return [];
      const tile = findTile(state.board, pending.tileId);
      if (!tile?.shop) return [];
      const actions: GameAction[] = [];
      const buyingPower = player.cash + sharesMarketValueAll(state, seat);
      if (buyingPower >= tile.shop.basePrice) actions.push({ type: "buyShop", seat, tileId: tile.id });
      actions.push({ type: "declineShop", seat, tileId: tile.id });
      return actions;
    }
    case "ownShopInvest": {
      if (!pending || pending.type !== "ownShopInvest") return [];
      const max = pending.bankFunded
        ? pending.maxInvestment
        : calculateMaxInvestment(state, seat, pending.tileId);
      const actions: GameAction[] = [];
      for (let amount = 1; amount <= max; amount += 1) {
        actions.push({ type: "invest", seat, tileId: pending.tileId, amount });
      }
      actions.push({ type: "skipInvest", seat, tileId: pending.tileId });
      return actions;
    }
    case "rivalShop": {
      if (!pending || pending.type !== "rivalShop") return [];
      // The fee always comes first. The buyout chance opens after the fee is paid.
      return [{ type: "payFee", seat, tileId: pending.tileId }];
    }
    case "rivalBuyout": {
      if (!pending || pending.type !== "rivalBuyout") return [];
      const actions: GameAction[] = [];
      if (player.cash >= pending.forceBuyCost) actions.push({ type: "forceBuy", seat, tileId: pending.tileId });
      actions.push({ type: "declineBuyout", seat, tileId: pending.tileId });
      return actions;
    }
    case "stockTrading": {
      const actions: GameAction[] = [];
      const boughtDistrictId = pending?.type === "stockTrading" ? (pending.boughtDistrictId ?? null) : null;
      const pricePercent = pending?.type === "stockTrading" ? (pending.pricePercent ?? 100) : 100;
      const selling = pending?.type === "stockTrading" && pending.mode === "sell";
      if (!boughtDistrictId) {
        for (const district of state.board.districts) {
          if (selling) {
            const held = player.shares[district.id] ?? 0;
            for (let shares = 1; shares <= held; shares += 1) {
              actions.push({ type: "sellStock", seat, districtId: district.id, shares });
            }
          } else {
            const maxBuy = maxBuyableShares(state, seat, district.id, pricePercent);
            for (let shares = 1; shares <= maxBuy; shares += 1) {
              actions.push({ type: "buyStock", seat, districtId: district.id, shares });
            }
          }
        }
      }
      actions.push({ type: "endTrading", seat });
      return actions;
    }
    case "venturePick": {
      if (!pending || pending.type !== "venturePick") return [];
      const marks = state.ventureMarks ?? [];
      const actions: GameAction[] = [];
      for (let panelIndex = 0; panelIndex < GAME_RULES.venture.cardsInGrid; panelIndex += 1) {
        if (marks[panelIndex] === null) actions.push({ type: "pickVenture", seat, panelIndex });
      }
      return actions;
    }
    case "ventureCard": {
      if (!pending || pending.type !== "venture") return [];
      const actions: GameAction[] = [];
      if (pending.options.length === 0) {
        actions.push({ type: "resolveVenture", seat, cardId: pending.cardId });
      } else {
        if (pending.optional) actions.push({ type: "resolveVenture", seat, cardId: pending.cardId });
        for (const choice of pending.options) {
          actions.push({ type: "resolveVenture", seat, cardId: pending.cardId, choice });
        }
      }
      return actions;
    }
    case "debt": {
      const actions: GameAction[] = [];
      for (const district of state.board.districts) {
        const held = player.shares[district.id] ?? 0;
        for (let shares = 1; shares <= held; shares += 1) {
          actions.push({ type: "sellStock", seat, districtId: district.id, shares });
        }
      }
      for (const tile of ownedPropertyTiles(state, seat)) {
        actions.push({ type: "sellShop", seat, tileId: tile.id });
      }
      return actions;
    }
    case "plotOffer": {
      if (!pending || pending.type !== "plotOffer") return [];
      const tile = findTile(state.board, pending.tileId);
      if (!tile || tile.type !== "plot") return [];
      const buyingPower = player.cash + sharesMarketValueAll(state, seat);
      const actions: GameAction[] = [];
      for (const building of PLOT_BUILDING_IDS) {
        if (!canBuildPlotBuilding(state, building, tile.id)) continue;
        if (buyingPower < GAME_RULES.vacantPlot.buildCosts[building]) continue;
        actions.push({ type: "buyPlot", seat, tileId: tile.id, building });
      }
      actions.push({ type: "declinePlot", seat, tileId: tile.id });
      return actions;
    }
    case "investTarget": {
      if (!pending || pending.type !== "investTarget") return [];
      return ownedShopTiles(state, seat)
        .filter((tile) => calculateMaxInvestment(state, seat, tile.id) > 0)
        .map((tile) => ({ type: "chooseInvestTarget", seat, sourceTileId: pending.sourceTileId, tileId: tile.id }));
    }
    case "circusOffer": {
      if (!pending || pending.type !== "circusOffer") return [];
      const stateOfPlot = state.shopStates[pending.tileId];
      const actions: GameAction[] = [];
      if (
        stateOfPlot?.building === "circus" &&
        (stateOfPlot.buildingLevel ?? 0) < GAME_RULES.vacantPlot.circus.maxUpgrades &&
        player.cash >= GAME_RULES.vacantPlot.circus.upgradeCost
      ) {
        actions.push({ type: "expandCircus", seat, tileId: pending.tileId });
      }
      actions.push({ type: "skipCircus", seat, tileId: pending.tileId });
      return actions;
    }
    case "balloonTravel": {
      if (!pending || pending.type !== "balloonTravel") return [];
      return state.board.tiles
        .filter((tile) => tile.id !== pending.tileId)
        .map((tile) => ({ type: "travelBalloon", seat, tileId: pending.tileId, destination: tile.id }));
    }
    case "estateOffer": {
      if (!pending || pending.type !== "estateOffer") return [];
      const actions: GameAction[] = estateBuyTargets(state, seat).map((targetTileId) => ({
        type: "buyEstate" as const,
        seat,
        tileId: pending.tileId,
        targetTileId,
      }));
      actions.push({ type: "skipEstate", seat, tileId: pending.tileId });
      return actions;
    }
    case "auction": {
      if (!pending || pending.type !== "auction" || pending.currentBidderSeat !== seat) return [];
      const actions: GameAction[] = [];
      const nextBid = pending.currentBid + GAME_RULES.auction.bidIncrement;
      if (player.cash + sharesMarketValueAll(state, seat) >= nextBid) {
        actions.push({ type: "auctionBid", seat });
      }
      actions.push({ type: "auctionPass", seat });
      return actions;
    }
    case "arcade": {
      if (!pending || pending.type !== "arcade") return [];
      switch (pending.stage) {
        case "spin":
          return [{ type: "arcadeStop", seat }];
        case "choose":
          return Array.from({ length: GAME_RULES.arcade.memoryBlock.blockCount }, (_, choice) => ({
            type: "arcadeChoose" as const,
            seat,
            choice,
          }));
        case "pick-slime": {
          const picks = pending.slimePicks ?? [];
          const actions: GameAction[] = [];
          for (let choice = 0; choice < GAME_RULES.arcade.slurpodrome.slimeCount; choice += 1) {
            if (!picks.includes(choice)) actions.push({ type: "arcadeChoose", seat, choice });
          }
          return actions;
        }
        case "dart-item":
        case "dart-player":
          return [{ type: "arcadeThrow", seat }];
        case "warp":
          return state.board.tiles.map((tile) => ({ type: "arcadeWarp" as const, seat, destination: tile.id }));
        case "result":
          return [{ type: "arcadeContinue", seat }];
        default:
          return [];
      }
    }
    default:
      return [];
  }
}

/**
 * Deterministic default action for every choice. The UI and the Stage 4 turn timer can use this
 * exact rule.
 */
export function getDefaultAction(state: GameState | PublicGameView, seat: number): GameAction | null {
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.players.length) return null;
  if (state.phase === "gameOver" || state.activeSeat !== seat) return null;
  const pending = state.pending;
  const player = state.players[seat];
  if (!player || player.bankrupt) return null;

  switch (state.phase) {
    case "awaitDirection": {
      const forward = movementExits(state.board, player.position, "forward");
      if (forward.length > 0) return { type: "chooseDirection", seat, direction: "forward" };
      const backward = movementExits(state.board, player.position, "backward");
      return backward.length > 0 ? { type: "chooseDirection", seat, direction: "backward" } : null;
    }
    case "awaitRoll":
      return { type: "roll", seat };
    case "awaitExit": {
      const tile = findTile(state.board, player.position);
      if (!tile) return null;
      const direction = state.movement?.direction ?? "forward";
      const firstExit = movementExits(state.board, tile.id, direction)[0];
      return firstExit ? { type: "chooseExit", seat, exit: firstExit } : null;
    }
    case "shopOffer":
      return pending?.type === "shopOffer" ? { type: "declineShop", seat, tileId: pending.tileId } : null;
    case "ownShopInvest":
      return pending?.type === "ownShopInvest" ? { type: "skipInvest", seat, tileId: pending.tileId } : null;
    case "rivalShop":
      return pending?.type === "rivalShop" ? { type: "payFee", seat, tileId: pending.tileId } : null;
    case "rivalBuyout":
      return pending?.type === "rivalBuyout" ? { type: "declineBuyout", seat, tileId: pending.tileId } : null;
    case "stockTrading":
      return pending?.type === "stockTrading" ? { type: "endTrading", seat } : null;
    case "venturePick": {
      if (!pending || pending.type !== "venturePick") return null;
      const marks = state.ventureMarks ?? [];
      for (let panelIndex = 0; panelIndex < GAME_RULES.venture.cardsInGrid; panelIndex += 1) {
        if (marks[panelIndex] === null) return { type: "pickVenture", seat, panelIndex };
      }
      return null;
    }
    case "ventureCard": {
      if (!pending || pending.type !== "venture") return null;
      const first = pending.options[0];
      return pending.optional
        ? { type: "resolveVenture", seat, cardId: pending.cardId }
        : first
          ? { type: "resolveVenture", seat, cardId: pending.cardId, choice: first }
          : { type: "resolveVenture", seat, cardId: pending.cardId };
    }
    case "debt": {
      // Stocks first: lowest current price, ties by district ID. One share at a time.
      const heldDistricts = state.board.districts
        .filter((district) => (player.shares[district.id] ?? 0) > 0)
        .map((district) => ({ district, price: calculateStockPrice(state, district.id) }))
        .sort((a, b) => a.price - b.price || (a.district.id < b.district.id ? -1 : a.district.id > b.district.id ? 1 : 0));
      const firstStock = heldDistricts[0];
      if (firstStock) {
        return { type: "sellStock", seat, districtId: firstStock.district.id, shares: 1 };
      }
      // Then shops: lowest sale value, ties by tile ID.
      const shops = ownedShopTiles(state, seat)
        .filter((tile) => tile.shop)
        .map((tile) => ({
          tile,
          sale: shopSaleValue(
            tile.shop!,
            state.shopStates[tile.id]?.invested ?? 0,
            state.shopStates[tile.id]?.extraValue ?? 0,
          ),
        }))
        .sort((a, b) => a.sale - b.sale || (a.tile.id < b.tile.id ? -1 : a.tile.id > b.tile.id ? 1 : 0));
      const firstShop = shops[0];
      return firstShop ? { type: "sellShop", seat, tileId: firstShop.tile.id } : null;
    }
    case "plotOffer":
      return pending?.type === "plotOffer" ? { type: "declinePlot", seat, tileId: pending.tileId } : null;
    case "investTarget":
      return pending?.type === "investTarget"
        ? { type: "skipInvestTarget", seat, sourceTileId: pending.sourceTileId }
        : null;
    case "circusOffer":
      return pending?.type === "circusOffer" ? { type: "skipCircus", seat, tileId: pending.tileId } : null;
    case "balloonTravel": {
      if (!pending || pending.type !== "balloonTravel") return null;
      const destination = state.board.tiles.find((tile) => tile.id !== pending.tileId);
      return destination
        ? { type: "travelBalloon", seat, tileId: pending.tileId, destination: destination.id }
        : null;
    }
    case "estateOffer":
      return pending?.type === "estateOffer" ? { type: "skipEstate", seat, tileId: pending.tileId } : null;
    case "auction":
      return pending?.type === "auction" ? { type: "auctionPass", seat } : null;
    case "arcade": {
      if (!pending || pending.type !== "arcade") return null;
      switch (pending.stage) {
        case "spin":
          return { type: "arcadeStop", seat };
        case "choose":
          return { type: "arcadeChoose", seat, choice: 0 };
        case "pick-slime": {
          const picks = pending.slimePicks ?? [];
          for (let choice = 0; choice < GAME_RULES.arcade.slurpodrome.slimeCount; choice += 1) {
            if (!picks.includes(choice)) return { type: "arcadeChoose", seat, choice };
          }
          return null;
        }
        case "dart-item":
        case "dart-player":
          return { type: "arcadeThrow", seat };
        case "warp": {
          const tile = state.board.tiles[0];
          return tile ? { type: "arcadeWarp", seat, destination: tile.id } : null;
        }
        case "result":
          return { type: "arcadeContinue", seat };
        default:
          return null;
      }
    }
    default:
      return null;
  }
}

function cloneState(state: GameState): GameState {
  return JSON.parse(JSON.stringify(state)) as GameState;
}

function validateBase(state: GameState, action: unknown): { ok: true; action: GameAction } | { ok: false; result: ActionResult } {
  if (!action || typeof action !== "object") {
    return { ok: false, result: fail("INVALID_ACTION", "Action must be an object.") };
  }
  const raw = action as { type?: unknown; seat?: unknown };
  if (typeof raw.type !== "string") {
    return { ok: false, result: fail("INVALID_ACTION", "Action needs a string type.") };
  }
  if (typeof raw.seat !== "number" || !Number.isInteger(raw.seat)) {
    return { ok: false, result: fail("INVALID_ACTION", "Action needs an integer seat.") };
  }
  if (raw.seat !== state.activeSeat) {
    return {
      ok: false,
      result: fail(
        "NOT_ACTIVE_SEAT",
        `Seat ${raw.seat} cannot act; it is seat ${state.activeSeat}'s turn.`,
      ),
    };
  }
  if (state.phase === "gameOver") {
    return { ok: false, result: fail("GAME_OVER", "The game has ended.") };
  }
  return { ok: true, action: action as GameAction };
}

function wrongPhase(state: GameState, action: GameAction): ActionResult {
  return fail("WRONG_PHASE", `Action "${action.type}" is not allowed during phase "${state.phase}".`);
}

function pendingOfType<T extends PendingState["type"]>(
  state: GameState,
  type: T,
): Extract<PendingState, { type: T }> | null {
  return state.pending && state.pending.type === type
    ? (state.pending as Extract<PendingState, { type: T }>)
    : null;
}

function isInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

export function applyAction(state: GameState, action: GameAction): ActionResult {
  const base = validateBase(state, action);
  if (!base.ok) return base.result;
  const validAction = base.action;

  // Validate against the input state first, then apply to a private clone.
  const check = validateActionShape(state, validAction);
  if (!check.ok) return check;

  const draft = cloneState(state);
  const result = applyValidatedAction(draft, validAction);
  if (!result.ok) return result;
  return { ok: true, state: draft };
}

function validateActionShape(state: GameState, action: GameAction): ActionResult | { ok: true } {
  const player = getPlayer(state, state.activeSeat);

  switch (action.type) {
    case "chooseDirection": {
      if (state.phase !== "awaitDirection") return wrongPhase(state, action);
      if (action.direction !== "forward" && action.direction !== "backward") {
        return fail("INVALID_CHOICE", "Direction must be forward or backward.");
      }
      if (movementExits(state.board, player.position, action.direction).length === 0) {
        return fail("INVALID_CHOICE", `There is no path ${action.direction} from this tile.`);
      }
      return { ok: true };
    }
    case "roll":
      return state.phase === "awaitRoll" ? { ok: true } : wrongPhase(state, action);
    case "chooseExit": {
      if (state.phase !== "awaitExit") return wrongPhase(state, action);
      const tile = findTile(state.board, player.position);
      if (!tile) return fail("UNKNOWN_TILE", "Active player is not on a valid tile.");
      const direction = state.movement?.direction ?? "forward";
      if (typeof action.exit !== "string" || !movementExits(state.board, tile.id, direction).includes(action.exit)) {
        return fail("INVALID_EXIT", `"${String(action.exit)}" is not an exit of the current tile.`);
      }
      return { ok: true };
    }
    case "buyShop": {
      if (state.phase !== "shopOffer") return wrongPhase(state, action);
      const pending = pendingOfType(state, "shopOffer");
      if (!pending || pending.tileId !== action.tileId) return fail("SHOP_STATE_MISMATCH", "That shop is not on offer.");
      const tile = findTile(state.board, action.tileId);
      if (!tile?.shop) return fail("SHOP_NOT_FOUND", "Shop tile not found.");
      if (state.shopStates[action.tileId]?.owner !== null) return fail("SHOP_STATE_MISMATCH", "Shop is already owned.");
      if (player.cash + sharesMarketValueAll(state, state.activeSeat) < tile.shop.basePrice) {
        return fail("INSUFFICIENT_CASH", "Cash plus stock value is not enough to buy this shop.");
      }
      return { ok: true };
    }
    case "declineShop": {
      if (state.phase !== "shopOffer") return wrongPhase(state, action);
      const pending = pendingOfType(state, "shopOffer");
      if (!pending || pending.tileId !== action.tileId) return fail("SHOP_STATE_MISMATCH", "That shop is not on offer.");
      return { ok: true };
    }
    case "invest": {
      if (state.phase !== "ownShopInvest") return wrongPhase(state, action);
      const pending = pendingOfType(state, "ownShopInvest");
      const tile = findTile(state.board, action.tileId);
      const shopState = state.shopStates[action.tileId];
      if (!pending || pending.tileId !== action.tileId || !tile || !propertyShop(tile, shopState) || shopState?.owner !== action.seat) {
        return fail("SHOP_STATE_MISMATCH", "You can only invest in your own shop or 3-Star Shop.");
      }
      if (!isInteger(action.amount) || action.amount < 1) return fail("INVALID_AMOUNT", "Investment must be a whole number of at least 1 G.");
      const max = pending.bankFunded
        ? pending.maxInvestment
        : calculateMaxInvestment(state, action.seat, action.tileId);
      if (action.amount > max) return fail("INVEST_LIMIT", `Investment cannot be more than ${max} G.`);
      return { ok: true };
    }
    case "skipInvest": {
      if (state.phase !== "ownShopInvest") return wrongPhase(state, action);
      const pending = pendingOfType(state, "ownShopInvest");
      if (!pending || pending.tileId !== action.tileId) return fail("SHOP_STATE_MISMATCH", "That shop is not open for investment.");
      return { ok: true };
    }
    case "payFee": {
      if (state.phase !== "rivalShop") return wrongPhase(state, action);
      const pending = pendingOfType(state, "rivalShop");
      if (!pending || pending.tileId !== action.tileId) return fail("SHOP_STATE_MISMATCH", "That shop is not collecting a fee.");
      return { ok: true };
    }
    case "forceBuy": {
      if (state.phase !== "rivalBuyout") return wrongPhase(state, action);
      const pending = pendingOfType(state, "rivalBuyout");
      if (!pending || pending.tileId !== action.tileId) {
        return fail("SHOP_STATE_MISMATCH", "That shop is not offering a buyout.");
      }
      const shopState = state.shopStates[action.tileId];
      if (!shopState || shopState.owner !== pending.ownerSeat || shopState.owner === state.activeSeat) {
        return fail("SHOP_STATE_MISMATCH", "That shop is no longer owned by the rival.");
      }
      if (player.cash < pending.forceBuyCost) return fail("FORCE_BUY_UNAVAILABLE", "Not enough cash to buy out this shop.");
      return { ok: true };
    }
    case "declineBuyout": {
      if (state.phase !== "rivalBuyout") return wrongPhase(state, action);
      const pending = pendingOfType(state, "rivalBuyout");
      if (!pending || pending.tileId !== action.tileId) {
        return fail("SHOP_STATE_MISMATCH", "That shop is not offering a buyout.");
      }
      return { ok: true };
    }
    case "buyStock": {
      if (state.phase !== "stockTrading") return wrongPhase(state, action);
      const pending = pendingOfType(state, "stockTrading");
      if (!pending) return wrongPhase(state, action);
      if (pending.boughtDistrictId) {
        return fail("STOCK_VISIT_USED", "You may buy stock in only one district per visit.");
      }
      if (!findDistrict(state.board, action.districtId)) return fail("UNKNOWN_DISTRICT", "District not found.");
      if (!isInteger(action.shares) || action.shares < 1) return fail("INVALID_SHARES", "Shares must be a whole number of at least 1.");
      if (action.shares > GAME_RULES.stocks.maxSharesPerPurchase) {
        return fail("SHARE_LIMIT", `You may buy at most ${GAME_RULES.stocks.maxSharesPerPurchase} shares at a time.`);
      }
      const price = calculateStockPriceWithPercent(state, action.districtId, pending.pricePercent ?? 100);
      if (action.shares * price > player.cash) {
        return fail("INSUFFICIENT_CASH", "Not enough cash for that stock purchase.");
      }
      return { ok: true };
    }
    case "sellStock": {
      const sellPending = pendingOfType(state, "stockTrading");
      const cardSell = state.phase === "stockTrading" && sellPending?.mode === "sell";
      if (state.phase !== "debt" && state.phase !== "awaitRoll" && !cardSell) return wrongPhase(state, action);
      if (cardSell && sellPending?.boughtDistrictId) {
        return fail("STOCK_VISIT_USED", "This card allows a sale in only one district.");
      }
      if (!findDistrict(state.board, action.districtId)) return fail("UNKNOWN_DISTRICT", "District not found.");
      if (!isInteger(action.shares) || action.shares < 1) return fail("INVALID_SHARES", "Shares must be a whole number of at least 1.");
      const held = player.shares[action.districtId] ?? 0;
      if (action.shares > held) return fail("INSUFFICIENT_SHARES", "Not enough shares to sell.");
      return { ok: true };
    }
    case "endTrading": {
      if (state.phase !== "stockTrading") return wrongPhase(state, action);
      return { ok: true };
    }
    case "pickVenture": {
      if (state.phase !== "venturePick") return wrongPhase(state, action);
      const pending = pendingOfType(state, "venturePick");
      if (!pending) return fail("WRONG_PHASE", "No venture card pick is open.");
      const index = action.panelIndex;
      if (!isInteger(index) || index < 0 || index >= GAME_RULES.venture.cardsInGrid) {
        return fail("INVALID_PANEL", "Pick a panel between 1 and 64 on the card grid.");
      }
      const marks = state.ventureMarks ?? [];
      if (marks[index] !== null) return fail("INVALID_PANEL", "That panel is already face up. Pick a face-down panel.");
      return { ok: true };
    }
    case "resolveVenture": {
      if (state.phase !== "ventureCard") return wrongPhase(state, action);
      const pending = pendingOfType(state, "venture");
      if (!pending || pending.cardId !== action.cardId) return fail("INVALID_CHOICE", "That venture card is not pending.");
      if (action.choice === undefined) {
        if (pending.options.length > 0 && !pending.optional) {
          return fail("INVALID_CHOICE", "Choose one of the listed card targets.");
        }
        return { ok: true };
      }
      if (typeof action.choice !== "string" || !pending.options.includes(action.choice)) {
        return fail("INVALID_CHOICE", "Choose one of the listed card targets.");
      }
      return { ok: true };
    }
    case "sellShop": {
      if (state.phase !== "debt") return wrongPhase(state, action);
      const stateOfShop = state.shopStates[action.tileId];
      const tile = findTile(state.board, action.tileId);
      if (!tile || (tile.type !== "shop" && tile.type !== "plot")) {
        return fail("SHOP_NOT_FOUND", "Property tile not found.");
      }
      if (tile.type === "plot" && !stateOfShop?.building) return fail("SHOP_NOT_FOUND", "That plot has no building to sell.");
      if (!stateOfShop) return fail("SHOP_NOT_FOUND", "Property tile not found.");
      if (stateOfShop.owner !== state.activeSeat) return fail("SHOP_STATE_MISMATCH", "You can only sell your own properties.");
      return { ok: true };
    }
    case "buyPlot": {
      if (state.phase !== "plotOffer") return wrongPhase(state, action);
      const pending = pendingOfType(state, "plotOffer");
      if (!pending || pending.tileId !== action.tileId) return fail("PLOT_NOT_FOUND", "That plot is not on offer.");
      const tile = findTile(state.board, action.tileId);
      if (!tile || tile.type !== "plot") return fail("PLOT_NOT_FOUND", "Plot tile not found.");
      if (!isPlotBuildingId(action.building)) return fail("INVALID_BUILDING", "Unknown building type.");
      if (state.shopStates[action.tileId]?.owner !== null || state.shopStates[action.tileId]?.building) {
        return fail("PLOT_NOT_FOUND", "That plot is already owned or built on.");
      }
      if (!canBuildPlotBuilding(state, action.building, tile.id)) {
        return fail("BUILDING_LIMIT", `No more ${PLOT_BUILDINGS[action.building].name} buildings can be built.`);
      }
      const cost = GAME_RULES.vacantPlot.buildCosts[action.building];
      if (player.cash + sharesMarketValueAll(state, state.activeSeat) < cost) {
        return fail("INSUFFICIENT_CASH", "Cash plus stock value is not enough to build this building.");
      }
      return { ok: true };
    }
    case "declinePlot": {
      if (state.phase !== "plotOffer") return wrongPhase(state, action);
      const pending = pendingOfType(state, "plotOffer");
      if (!pending || pending.tileId !== action.tileId) return fail("PLOT_NOT_FOUND", "That plot is not on offer.");
      return { ok: true };
    }
    case "chooseInvestTarget": {
      if (state.phase !== "investTarget") return wrongPhase(state, action);
      const pending = pendingOfType(state, "investTarget");
      if (!pending || pending.sourceTileId !== action.sourceTileId) return fail("SHOP_STATE_MISMATCH", "That investment chance is not open.");
      const tile = findTile(state.board, action.tileId);
      const shopState = state.shopStates[action.tileId];
      if (!tile || !propertyShop(tile, shopState) || shopState?.owner !== state.activeSeat) {
        return fail("SHOP_STATE_MISMATCH", "Choose a shop or 3-Star Shop you own.");
      }
      if (calculateMaxInvestment(state, state.activeSeat, action.tileId) <= 0) {
        return fail("INVEST_LIMIT", "That shop cannot take an investment right now.");
      }
      return { ok: true };
    }
    case "skipInvestTarget": {
      if (state.phase !== "investTarget") return wrongPhase(state, action);
      const pending = pendingOfType(state, "investTarget");
      if (!pending || pending.sourceTileId !== action.sourceTileId) return fail("SHOP_STATE_MISMATCH", "That investment chance is not open.");
      return { ok: true };
    }
    case "expandCircus": {
      if (state.phase !== "circusOffer") return wrongPhase(state, action);
      const pending = pendingOfType(state, "circusOffer");
      const plotState = state.shopStates[action.tileId];
      if (!pending || pending.tileId !== action.tileId || plotState?.owner !== state.activeSeat || plotState.building !== "circus") {
        return fail("PLOT_NOT_FOUND", "That Circus is not open for expansion.");
      }
      if ((plotState.buildingLevel ?? 0) >= GAME_RULES.vacantPlot.circus.maxUpgrades) {
        return fail("BUILDING_LIMIT", "The Circus is already fully expanded.");
      }
      if (player.cash < GAME_RULES.vacantPlot.circus.upgradeCost) return fail("INSUFFICIENT_CASH", "Not enough cash to expand the Circus.");
      return { ok: true };
    }
    case "skipCircus": {
      if (state.phase !== "circusOffer") return wrongPhase(state, action);
      const pending = pendingOfType(state, "circusOffer");
      if (!pending || pending.tileId !== action.tileId) return fail("PLOT_NOT_FOUND", "That Circus is not open for expansion.");
      return { ok: true };
    }
    case "travelBalloon": {
      if (state.phase !== "balloonTravel") return wrongPhase(state, action);
      const pending = pendingOfType(state, "balloonTravel");
      if (!pending || pending.tileId !== action.tileId) return fail("PLOT_NOT_FOUND", "That Balloonport is not open for travel.");
      if (typeof action.destination !== "string" || action.destination === action.tileId) {
        return fail("UNKNOWN_TILE", "Choose any other tile as the destination.");
      }
      if (!findTile(state.board, action.destination)) return fail("UNKNOWN_TILE", "Destination tile not found.");
      return { ok: true };
    }
    case "buyEstate": {
      if (state.phase !== "estateOffer") return wrongPhase(state, action);
      const pending = pendingOfType(state, "estateOffer");
      if (!pending || pending.tileId !== action.tileId) return fail("PLOT_NOT_FOUND", "That Estate Agency is not open.");
      if (!estateBuyTargets(state, state.activeSeat).includes(action.targetTileId)) {
        return fail("INVALID_CHOICE", "Choose an unowned shop you can afford at base price.");
      }
      return { ok: true };
    }
    case "skipEstate": {
      if (state.phase !== "estateOffer") return wrongPhase(state, action);
      const pending = pendingOfType(state, "estateOffer");
      if (!pending || pending.tileId !== action.tileId) return fail("PLOT_NOT_FOUND", "That Estate Agency is not open.");
      return { ok: true };
    }
    case "renovatePlot": {
      if (state.phase !== "awaitDirection" && state.phase !== "awaitRoll") return wrongPhase(state, action);
      const tile = findTile(state.board, action.tileId);
      const plotState = state.shopStates[action.tileId];
      if (!tile || tile.type !== "plot" || !plotState || plotState.owner !== state.activeSeat || !plotState.building) {
        return fail("PLOT_NOT_FOUND", "You can only renovate a plot building you own before rolling.");
      }
      if (!isPlotBuildingId(action.building)) return fail("INVALID_BUILDING", "Unknown building type.");
      if (action.building === plotState.building) return fail("INVALID_BUILDING", "Choose a different building for the renovation.");
      if (!canBuildPlotBuilding(state, action.building, tile.id)) {
        return fail("BUILDING_LIMIT", `No more ${PLOT_BUILDINGS[action.building].name} buildings can be built.`);
      }
      const refund = Math.floor(
        (plotBuildingValue(plotState) * GAME_RULES.vacantPlot.renovationSalePercent) / 100,
      );
      if (player.cash + refund < GAME_RULES.vacantPlot.buildCosts[action.building]) {
        return fail("INSUFFICIENT_CASH", "Cash plus the old building's sale value is not enough for this renovation.");
      }
      return { ok: true };
    }
    case "auctionShop": {
      if (state.phase !== "awaitDirection" && state.phase !== "awaitRoll") return wrongPhase(state, action);
      const tile = findTile(state.board, action.tileId);
      const property = state.shopStates[action.tileId];
      if (!tile || (tile.type !== "shop" && tile.type !== "plot") || !property || property.owner !== state.activeSeat) {
        return fail("AUCTION_UNAVAILABLE", "You can only auction a property you own before rolling.");
      }
      if (tile.type === "plot" && !property.building) return fail("AUCTION_UNAVAILABLE", "A vacant plot cannot be auctioned.");
      return { ok: true };
    }
    case "auctionBid": {
      if (state.phase !== "auction") return wrongPhase(state, action);
      const pending = pendingOfType(state, "auction");
      if (!pending || pending.currentBidderSeat !== action.seat) return fail("AUCTION_UNAVAILABLE", "It is not your turn to bid.");
      const nextBid = pending.currentBid + GAME_RULES.auction.bidIncrement;
      if (player.cash + sharesMarketValueAll(state, action.seat) < nextBid) {
        return fail("AUCTION_BID_TOO_LOW", `Cash plus stock value is not enough to bid ${nextBid} G.`);
      }
      return { ok: true };
    }
    case "auctionPass": {
      if (state.phase !== "auction") return wrongPhase(state, action);
      const pending = pendingOfType(state, "auction");
      if (!pending || pending.currentBidderSeat !== action.seat) return fail("AUCTION_UNAVAILABLE", "It is not your turn to bid.");
      return { ok: true };
    }
    case "arcadeStop": {
      if (state.phase !== "arcade") return wrongPhase(state, action);
      const pending = pendingOfType(state, "arcade");
      if (!pending || pending.game !== "roundTheBlocks" || pending.stage !== "spin") {
        return fail("INVALID_CHOICE", "No Round the Blocks row is waiting to be stopped.");
      }
      return { ok: true };
    }
    case "arcadeChoose": {
      if (state.phase !== "arcade") return wrongPhase(state, action);
      const pending = pendingOfType(state, "arcade");
      if (!pending) return fail("INVALID_CHOICE", "No arcade choice is open.");
      if (pending.game === "memoryBlock" && pending.stage === "choose") {
        if (!isInteger(action.choice) || action.choice < 0 || action.choice >= GAME_RULES.arcade.memoryBlock.blockCount) {
          return fail("INVALID_CHOICE", `Choose a Memory Block from 1 to ${GAME_RULES.arcade.memoryBlock.blockCount}.`);
        }
        return { ok: true };
      }
      if (pending.game === "slurpodrome" && pending.stage === "pick-slime") {
        const chooser = pending.slimeChoosers?.[pending.slimeChooserIndex ?? 0];
        if (chooser !== action.seat) return fail("INVALID_CHOICE", "It is not your turn to choose a slime.");
        if (!isInteger(action.choice) || action.choice < 0 || action.choice >= GAME_RULES.arcade.slurpodrome.slimeCount) {
          return fail("INVALID_CHOICE", `Choose a slime lane from 1 to ${GAME_RULES.arcade.slurpodrome.slimeCount}.`);
        }
        if ((pending.slimePicks ?? []).includes(action.choice)) return fail("INVALID_CHOICE", "That slime lane is already taken.");
        return { ok: true };
      }
      return fail("INVALID_CHOICE", "No arcade choice is open.");
    }
    case "arcadeThrow": {
      if (state.phase !== "arcade") return wrongPhase(state, action);
      const pending = pendingOfType(state, "arcade");
      if (!pending || pending.game !== "dartOfGold" || (pending.stage !== "dart-item" && pending.stage !== "dart-player")) {
        return fail("INVALID_CHOICE", "No Dart of Gold throw is waiting.");
      }
      return { ok: true };
    }
    case "arcadeContinue": {
      if (state.phase !== "arcade") return wrongPhase(state, action);
      const pending = pendingOfType(state, "arcade");
      if (!pending || pending.stage !== "result") return fail("INVALID_CHOICE", "No arcade result is waiting to be closed.");
      return { ok: true };
    }
    case "arcadeWarp": {
      if (state.phase !== "arcade") return wrongPhase(state, action);
      const pending = pendingOfType(state, "arcade");
      if (!pending || pending.game !== "roundTheBlocks" || pending.stage !== "warp") {
        return fail("INVALID_CHOICE", "No Round the Blocks Warp prize is waiting.");
      }
      if (typeof action.destination !== "string" || !findTile(state.board, action.destination)) {
        return fail("UNKNOWN_TILE", "Choose a tile to warp to.");
      }
      return { ok: true };
    }
    default:
      return fail("UNKNOWN_ACTION", "Unknown action type.");
  }
}

function applyValidatedAction(draft: GameState, action: GameAction): ActionResult | { ok: true } {
  const seat = draft.activeSeat;
  const player = getPlayer(draft, seat);

  switch (action.type) {
    case "chooseDirection": {
      player.heading = action.direction;
      player.directionChoice = false;
      draft.phase = "awaitRoll";
      logEntry(
        draft,
        "turn",
        action.direction === "backward"
          ? `${player.name} chooses to turn around and move backward this turn.`
          : `${player.name} chooses to move forward this turn.`,
      );
      return { ok: true };
    }
    case "roll": {
      const forced = player.forcedRoll;
      let roll: number;
      if (typeof forced === "number" && forced >= 1) {
        roll = forced;
        player.forcedRoll = null;
        draft.turnInvestmentUsed = 0;
        startMoveWithRoll(draft, roll, `${player.name} must roll ${roll} and rolls a ${roll}.`);
      } else {
        roll = rollDie(draft);
        draft.turnInvestmentUsed = 0;
        startMoveWithRoll(draft, roll);
      }
      return { ok: true };
    }
    case "chooseExit": {
      runMovement(draft, action.exit);
      return { ok: true };
    }
    case "buyShop": {
      const pending = pendingOfType(draft, "shopOffer");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No shop is on offer." } };
      const tile = requireTile(draft.board, pending.tileId);
      if (!tile.shop || !tile.districtId) return { ok: false, error: { code: "SHOP_NOT_FOUND", message: "Shop not found." } };
      const district = findDistrict(draft.board, tile.districtId);
      const price = tile.shop.basePrice;
      const shortfall = Math.max(0, price - player.cash);
      const autoSales: { districtId: string; shares: number; price: number; proceeds: number }[] = [];
      if (shortfall > 0) {
        let remaining = shortfall;
        for (const saleDistrict of draft.board.districts) {
          if (remaining <= 0) break;
          const held = player.shares[saleDistrict.id] ?? 0;
          if (held <= 0) continue;
          const sharePrice = calculateStockPrice(draft, saleDistrict.id);
          const shares = Math.min(held, Math.ceil(remaining / Math.max(1, sharePrice)));
          if (shares <= 0) continue;
          const proceeds = shares * sharePrice;
          autoSales.push({ districtId: saleDistrict.id, shares, price: sharePrice, proceeds });
          remaining -= proceeds;
        }
      }
      player.cash -= price;
      const autoChanges: { seat: number; label: string; amount: number }[] = [];
      for (const sale of autoSales) {
        player.shares[sale.districtId] = (player.shares[sale.districtId] ?? 0) - sale.shares;
        const gained = gainCash(player, sale.proceeds);
        autoChanges.push({
          seat,
          label: `Auto-sold ${sale.shares} ${findDistrict(draft.board, sale.districtId)?.name ?? sale.districtId} share${sale.shares === 1 ? "" : "s"}`,
          amount: gained,
        });
      }
      draft.shopStates[pending.tileId] = { owner: seat, invested: 0 };
      draft.pending = null;
      if (autoSales.length > 0) {
        const saleLines = autoSales.map((sale) => {
          const name = findDistrict(draft.board, sale.districtId)?.name ?? sale.districtId;
          return `${name}: sold ${sale.shares} share${sale.shares === 1 ? "" : "s"} at ${sale.price} G each for ${sale.proceeds} G.`;
        });
        const moveLines: string[] = [];
        for (const sale of autoSales) {
          if (sale.shares >= GAME_RULES.stocks.tradeImpactShares) {
            const move = moveStockPrice(draft, sale.districtId, sale.shares, "sell");
            if (move) {
              const name = findDistrict(draft.board, sale.districtId)?.name ?? sale.districtId;
              moveLines.push(`${name} share price falls from ${move.before} G to ${move.after} G after the 10+ share sale.`);
            }
          }
        }
        const totalProceeds = autoSales.reduce((sum, sale) => sum + sale.proceeds, 0);
        logEntry(
          draft,
          "stock",
          `${player.name} automatically sells stocks worth ${totalProceeds} G to cover the ${price} G shop purchase.`,
          { lines: [...saleLines, ...moveLines], changes: autoChanges },
        );
      }
      logEntry(
        draft,
        "shop",
        `${player.name} buys ${tile.shop.name} in ${district?.name ?? "District"} for ${price} G.`,
        {
          lines: [
            `New shop: expansion step 1, value ${shopValue(tile.shop, 0)} G.`,
            `Owned properties in ${district?.name ?? "District"}: ${ownedShopsAfterPurchase(draft, tile.districtId, seat)} / ${countDistrictShops(draft, tile.districtId)}. Fee and capital multipliers update immediately.`,
            ...(tile.districtId
              ? [`${district?.name ?? "District"} share price is now ${calculateStockPrice(draft, tile.districtId)} G.`]
              : []),
          ],
          changes: [{ seat, label: `Bought ${tile.shop.name}`, amount: -price }],
        },
      );
      finishTurn(draft);
      return { ok: true };
    }
    case "declineShop": {
      const pending = pendingOfType(draft, "shopOffer");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No shop is on offer." } };
      const tile = requireTile(draft.board, pending.tileId);
      draft.pending = null;
      logEntry(draft, "shop", `${player.name} declines to buy ${tile.shop?.name ?? "the shop"}.`);
      finishTurn(draft);
      return { ok: true };
    }
    case "invest": {
      const pending = pendingOfType(draft, "ownShopInvest");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No shop is open for investment." } };
      const tile = requireTile(draft.board, pending.tileId);
      const shopState = draft.shopStates[pending.tileId];
      const shop = propertyShop(tile, shopState);
      if (!shop || !shopState) return { ok: false, error: { code: "SHOP_NOT_FOUND", message: "Shop not found." } };
      const targetName = propertyDisplayName(tile, shopState);
      const bankFunded = pending.bankFunded === true;
      if (!bankFunded) {
        player.cash -= action.amount;
        draft.turnInvestmentUsed += action.amount;
      }
      shopState.invested += action.amount;
      draft.pending = null;
      const newLevel = shopLevel(shop, shopState.invested);
      const extraValue = shopState.extraValue ?? 0;
      const newValue = shopValue(shop, shopState.invested, extraValue);
      const fee = calculateShopFee(draft, pending.tileId);
      const maxCapital = maxShopInvestment(draft, pending.tileId, seat);
      const newPrice = tile.districtId ? calculateStockPrice(draft, tile.districtId) : null;
      logEntry(
        draft,
        "shop",
        bankFunded
          ? `“${pending.cardTitle ?? "Venture card"}”: the Bank invests ${action.amount} G in ${targetName}.`
          : `${player.name} invests ${action.amount} G in ${targetName}.`,
        {
          lines: [
            `Property value is now ${newValue} G and level is now ${newLevel}. Current fee: ${fee} G.`,
            `Invested capital: ${shopState.invested} / ${maxCapital} G.`,
            ...(newPrice !== null && tile.districtId
              ? [`${findDistrict(draft.board, tile.districtId)?.name ?? "District"} share price is now ${newPrice} G.`]
              : []),
            bankFunded
              ? "Bank-funded investment: no cash was paid."
              : `Investment budget used this turn: ${draft.turnInvestmentUsed} / ${GAME_RULES.investment.turnLimit} G.`,
          ],
          changes: bankFunded ? [] : [{ seat, label: `Invested in ${targetName}`, amount: -action.amount }],
        },
      );
      finishTurn(draft);
      return { ok: true };
    }
    case "skipInvest": {
      const pending = pendingOfType(draft, "ownShopInvest");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No shop is open for investment." } };
      const tile = requireTile(draft.board, pending.tileId);
      draft.pending = null;
      logEntry(draft, "shop", `${player.name} does not invest in ${propertyDisplayName(tile, draft.shopStates[pending.tileId])} this turn.`);
      finishTurn(draft);
      return { ok: true };
    }
    case "payFee": {
      const pending = pendingOfType(draft, "rivalShop");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No fee is due." } };
      draft.pending = null;
      const tile = requireTile(draft.board, pending.tileId);
      const property = draft.shopStates[pending.tileId];
      const shopLike = propertyShop(tile, property) !== null && (tile.type === "shop" || property?.building === "threeStarShop");
      if (shopLike) {
        const feeDistrictId = tile.districtId as string;
        const feeHolders = draft.players.map((holder) => ({
          seat: holder.seat,
          shares: holder.shares[feeDistrictId] ?? 0,
        }));
        const feeSettlement = calculateFeeSettlement(pending.fee, feeHolders, seat);
        if (player.cash >= feeSettlement.payerNetCost) {
          settleFeePayment(draft, seat, pending.ownerSeat, pending.tileId, pending.fee);
          offerRivalBuyout(draft, seat, pending.tileId, pending.fee);
        } else {
          enterDebt(draft, seat, {
            reason: "fee",
            amountDue: pending.fee,
            creditorSeat: pending.ownerSeat,
            tileId: pending.tileId,
            cardTitle: null,
          });
        }
        return { ok: true };
      }
      if (player.cash >= pending.fee) {
        settleBuildingFee(draft, seat, pending.ownerSeat, pending.tileId, pending.fee);
        afterBuildingFeePaid(draft, seat, pending.ownerSeat, pending.tileId, pending.fee);
      } else {
        enterDebt(draft, seat, {
          reason: "buildingFee",
          amountDue: pending.fee,
          creditorSeat: pending.ownerSeat,
          tileId: pending.tileId,
          cardTitle: null,
        });
      }
      return { ok: true };
    }
    case "forceBuy": {
      const pending = pendingOfType(draft, "rivalBuyout");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No property buyout is open." } };
      const tile = requireTile(draft.board, pending.tileId);
      const shopState = draft.shopStates[pending.tileId];
      const owner = getPlayer(draft, pending.ownerSeat);
      if (!shopState) return { ok: false, error: { code: "SHOP_NOT_FOUND", message: "Property not found." } };
      const name = propertyDisplayName(tile, shopState);
      const cost = pending.forceBuyCost;
      const value = propertyValue(tile, shopState);
      const sellerCut = Math.min(cost, value * GAME_RULES.forceBuy.sellerMultiplier);
      const bankCut = cost - sellerCut;
      player.cash -= cost;
      gainCash(owner, sellerCut);
      shopState.owner = seat;
      draft.pending = null;
      const shop = propertyShop(tile, shopState);
      logEntry(
        draft,
        "shop",
        `${player.name} buys out ${name} from ${owner.name} for ${cost} G (${GAME_RULES.forceBuy.multiplier} × ${value} G value).`,
        {
          lines: [
            `Fee ${pending.feePaid} G was paid first. ${owner.name} receives ${sellerCut} G (${GAME_RULES.forceBuy.sellerMultiplier} × value); the Bank keeps ${bankCut} G.`,
            shop
              ? `The property keeps its level ${shopLevel(shop, shopState.invested)} and ${value} G value.`
              : `The building keeps its ${value} G value and upgrades.`,
          ],
          changes: [
            { seat, label: `Bought out ${name}`, amount: -cost },
            { seat: owner.seat, label: `Sold ${name} to ${player.name}`, amount: sellerCut },
          ],
        },
      );
      finishTurn(draft);
      return { ok: true };
    }
    case "declineBuyout": {
      const pending = pendingOfType(draft, "rivalBuyout");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No property buyout is open." } };
      const tile = requireTile(draft.board, pending.tileId);
      const name = propertyDisplayName(tile, draft.shopStates[pending.tileId]);
      draft.pending = null;
      logEntry(draft, "shop", `${player.name} declines to buy out ${name} and keeps their cash.`);
      finishTurn(draft);
      return { ok: true };
    }
    case "buyStock": {
      const pending = pendingOfType(draft, "stockTrading");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No stock trading is open." } };
      const pricePercent = pending.pricePercent ?? 100;
      const price = calculateStockPriceWithPercent(draft, action.districtId, pricePercent);
      const cost = price * action.shares;
      const district = findDistrict(draft.board, action.districtId);
      player.cash -= cost;
      player.shares[action.districtId] = (player.shares[action.districtId] ?? 0) + action.shares;
      pending.boughtDistrictId = action.districtId;
      const tradeMove = moveStockPrice(draft, action.districtId, action.shares, "buy", price);
      logEntry(
        draft,
        "stock",
        `${player.name} buys ${action.shares} share${action.shares === 1 ? "" : "s"} of ${district?.name ?? action.districtId} at ${price} G each for ${cost} G.`,
        {
          lines: [
            `Holdings: ${player.shares[action.districtId]} shares.`,
            ...(pricePercent !== 100
              ? [`Venture card price: ${pricePercent}% of the ${price} G market price.`]
              : []),
            ...(tradeMove
              ? [`A purchase of ${GAME_RULES.stocks.tradeImpactShares}+ shares moves the price from ${tradeMove.before} G to ${tradeMove.after} G.`]
              : []),
            `This visit's one-district purchase is complete. Press Done to continue.`,
          ],
          changes: [{ seat, label: `Bought ${action.shares} ${district?.name ?? action.districtId} share${action.shares === 1 ? "" : "s"}`, amount: -cost }],
        },
      );
      return { ok: true };
    }
    case "sellStock": {
      if (draft.phase === "debt") {
        liquidateStock(draft, seat, action.districtId, action.shares);
        return { ok: true };
      }
      const district = findDistrict(draft.board, action.districtId);
      const tradingPending = pendingOfType(draft, "stockTrading");
      if (draft.phase === "stockTrading" && tradingPending?.mode === "sell") {
        const cardPercent = tradingPending.pricePercent ?? 100;
        const marketPrice = calculateStockPrice(draft, action.districtId);
        const price = calculateStockPriceWithPercent(draft, action.districtId, cardPercent);
        const proceeds = price * action.shares;
        player.shares[action.districtId] = (player.shares[action.districtId] ?? 0) - action.shares;
        const gained = gainCash(player, proceeds);
        tradingPending.boughtDistrictId = action.districtId;
        logEntry(
          draft,
          "stock",
          `${player.name} sells ${action.shares} share${action.shares === 1 ? "" : "s"} of ${district?.name ?? action.districtId} at ${price} G each for ${proceeds} G (${cardPercent}% of the ${marketPrice} G market price).`,
          {
            lines: [
              `Holdings: ${player.shares[action.districtId] ?? 0} shares.`,
              `This card allows a sale in one district. Press Done to continue.`,
            ],
            changes: gained > 0 ? [{ seat, label: `Sold ${action.shares} ${district?.name ?? action.districtId} share${action.shares === 1 ? "" : "s"}`, amount: gained }] : [],
          },
        );
        return { ok: true };
      }
      const price = calculateStockPrice(draft, action.districtId);
      const proceeds = price * action.shares;
      player.shares[action.districtId] = (player.shares[action.districtId] ?? 0) - action.shares;
      const gained = gainCash(player, proceeds);
      const tradeMove = moveStockPrice(draft, action.districtId, action.shares, "sell", price);
      logEntry(
        draft,
        "stock",
        `${player.name} sells ${action.shares} share${action.shares === 1 ? "" : "s"} of ${district?.name ?? action.districtId}${draft.phase === "awaitRoll" ? " before rolling" : ""} at ${price} G each for ${proceeds} G.`,
        {
          lines: [
            `Holdings: ${player.shares[action.districtId]} shares.`,
            ...(tradeMove
              ? [`The 10+ share sale moves the price from ${tradeMove.before} G to ${tradeMove.after} G. The value-based price floor is always respected.`]
              : []),
          ],
          changes: gained > 0 ? [{ seat, label: `Sold ${action.shares} ${district?.name ?? action.districtId} share${action.shares === 1 ? "" : "s"}`, amount: gained }] : [],
        },
      );
      return { ok: true };
    }
    case "endTrading": {
      const pending = pendingOfType(draft, "stockTrading");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No stock trading is open." } };
      draft.pending = null;
      logEntry(draft, "stock", `${player.name} ends the stock purchase.`);
      if (pending.context === "bank-pass" && draft.movement && draft.movement.stepsRemaining > 0) {
        runMovement(draft);
      } else {
        finishTurn(draft);
      }
      return { ok: true };
    }
    case "pickVenture": {
      const pending = pendingOfType(draft, "venturePick");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No venture card pick is open." } };
      pickVentureCard(draft, seat, action.panelIndex);
      return { ok: true };
    }
    case "resolveVenture": {
      const pending = pendingOfType(draft, "venture");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No venture card is pending." } };
      const card = getVentureCard(pending.cardId);
      if (!card) return { ok: false, error: { code: "INVALID_CHOICE", message: "Unknown venture card." } };
      resolveVentureCard(draft, card, action.choice);
      return { ok: true };
    }
    case "sellShop": {
      const tile = requireTile(draft.board, action.tileId);
      if (tile.type === "plot") {
        liquidateShop(draft, seat, action.tileId);
      } else {
        forecloseShopForDebt(draft, seat, action.tileId);
      }
      return { ok: true };
    }
    case "buyPlot": {
      const pending = pendingOfType(draft, "plotOffer");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No plot is on offer." } };
      const tile = requireTile(draft.board, pending.tileId);
      const building = action.building;
      const cost = GAME_RULES.vacantPlot.buildCosts[building];
      draft.pending = null;
      const payment = payWithAutoStocks(draft, player, cost, propertyDisplayName(tile, draft.shopStates[pending.tileId]));
      if (payment.lines.length > 0) {
        logEntry(draft, "stock", `${player.name} sells stocks to help pay for a new building.`, {
          lines: payment.lines,
          changes: payment.changes,
        });
      }
      buildPlotOnTile(draft, pending.tileId, seat, building);
      const state = draft.shopStates[pending.tileId];
      const name = propertyDisplayName(tile, state);
      const district = tile.districtId ? findDistrict(draft.board, tile.districtId) : undefined;
      logEntry(draft, "shop", `${player.name} buys the vacant plot and builds a ${name} for ${cost} G.`, {
        lines: [
          `Cost includes the ${GAME_RULES.vacantPlot.landValue} G plot and the building. Property value: ${propertyValue(tile, state)} G.`,
          PLOT_BUILDINGS[building].summary,
          ...(tile.districtId
            ? [`${district?.name ?? "District"} share price is now ${calculateStockPrice(draft, tile.districtId)} G.`]
            : []),
        ],
        changes: [{ seat, label: `Built ${name}`, amount: -cost }],
      });
      finishTurn(draft);
      return { ok: true };
    }
    case "declinePlot": {
      const pending = pendingOfType(draft, "plotOffer");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No plot is on offer." } };
      draft.pending = null;
      logEntry(draft, "shop", `${player.name} declines to buy the vacant plot.`);
      finishTurn(draft);
      return { ok: true };
    }
    case "chooseInvestTarget": {
      const pending = pendingOfType(draft, "investTarget");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No investment target choice is open." } };
      const target = requireTile(draft.board, action.tileId);
      const maxInvestment = calculateMaxInvestment(draft, seat, action.tileId);
      draft.pending = { type: "ownShopInvest", tileId: action.tileId, maxInvestment, origin: "landing" };
      draft.phase = "ownShopInvest";
      logEntry(
        draft,
        "shop",
        `${player.name} chooses ${propertyDisplayName(target, draft.shopStates[action.tileId])} and may invest up to ${maxInvestment} G.`,
      );
      return { ok: true };
    }
    case "skipInvestTarget": {
      const pending = pendingOfType(draft, "investTarget");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No investment target choice is open." } };
      const source = requireTile(draft.board, pending.sourceTileId);
      draft.pending = null;
      logEntry(
        draft,
        "shop",
        `${player.name} visits ${propertyDisplayName(source, draft.shopStates[pending.sourceTileId])} and does not invest.`,
      );
      finishTurn(draft);
      return { ok: true };
    }
    case "expandCircus": {
      const pending = pendingOfType(draft, "circusOffer");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No Circus expansion is open." } };
      const tile = requireTile(draft.board, pending.tileId);
      const plotState = draft.shopStates[pending.tileId];
      if (!plotState) return { ok: false, error: { code: "PLOT_NOT_FOUND", message: "Circus not found." } };
      const { upgradeCost, fees } = GAME_RULES.vacantPlot.circus;
      player.cash -= upgradeCost;
      plotState.buildingLevel = (plotState.buildingLevel ?? 0) + 1;
      draft.pending = null;
      logEntry(draft, "shop", `${player.name} pays ${upgradeCost} G to expand the Circus to level ${plotState.buildingLevel}.`, {
        lines: [
          `New landing fee: ${fees[plotState.buildingLevel]} G.`,
          `Property value is now ${propertyValue(tile, plotState)} G.`,
        ],
        changes: [{ seat, label: `Expanded Circus`, amount: -upgradeCost }],
      });
      finishTurn(draft);
      return { ok: true };
    }
    case "skipCircus": {
      const pending = pendingOfType(draft, "circusOffer");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No Circus expansion is open." } };
      const tile = requireTile(draft.board, pending.tileId);
      draft.pending = null;
      logEntry(
        draft,
        "shop",
        `${player.name} visits ${propertyDisplayName(tile, draft.shopStates[pending.tileId])} and does not expand it.`,
      );
      finishTurn(draft);
      return { ok: true };
    }
    case "travelBalloon": {
      const pending = pendingOfType(draft, "balloonTravel");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No Balloonport travel is open." } };
      const target = requireTile(draft.board, action.destination);
      draft.pending = null;
      player.position = target.id;
      if (draft.movement) draft.movement.path.push(target.id);
      player.directionChoice = true;
      logEntry(draft, "move", `${player.name} flies by Balloonport to ${describeTile(draft, target.id)}.`, {
        lines: [`${player.name} may choose direction on their next turn.`],
      });
      draft.phase = "moving";
      resolveLanding(draft, target);
      return { ok: true };
    }
    case "buyEstate": {
      const pending = pendingOfType(draft, "estateOffer");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No Estate Agency purchase is open." } };
      const target = requireTile(draft.board, action.targetTileId);
      if (target.type !== "shop" || !target.shop) return { ok: false, error: { code: "SHOP_NOT_FOUND", message: "Shop not found." } };
      const shopState = draft.shopStates[target.id];
      if (!shopState) return { ok: false, error: { code: "SHOP_NOT_FOUND", message: "Shop not found." } };
      const cost = target.shop.basePrice;
      const name = target.shop.name;
      draft.pending = null;
      const payment = payWithAutoStocks(draft, player, cost, name);
      if (payment.lines.length > 0) {
        logEntry(draft, "stock", `${player.name} sells stocks to help pay the Estate Agency price for ${name}.`, {
          lines: payment.lines,
          changes: payment.changes,
        });
      }
      shopState.owner = seat;
      const district = target.districtId ? findDistrict(draft.board, target.districtId) : undefined;
      logEntry(draft, "shop", `${player.name} buys ${name} through the Estate Agency for its base price of ${cost} G.`, {
        lines: [
          `Owned by ${player.name}; existing investment and value stay unchanged.`,
          ...(target.districtId
            ? [`${district?.name ?? "District"} share price is now ${calculateStockPrice(draft, target.districtId)} G.`]
            : []),
        ],
        changes: [{ seat, label: `Bought ${name}`, amount: -cost }],
      });
      finishTurn(draft);
      return { ok: true };
    }
    case "skipEstate": {
      const pending = pendingOfType(draft, "estateOffer");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No Estate Agency purchase is open." } };
      draft.pending = null;
      logEntry(draft, "shop", `${player.name} visits the Estate Agency and buys no shop.`);
      finishTurn(draft);
      return { ok: true };
    }
    case "renovatePlot": {
      renovatePlotProperty(draft, seat, action.tileId, action.building);
      return { ok: true };
    }
    case "auctionShop": {
      const tile = requireTile(draft.board, action.tileId);
      const property = draft.shopStates[action.tileId];
      const resumePhase = draft.phase === "awaitDirection" ? "awaitDirection" : "awaitRoll";
      startAuction(draft, {
        kind: "voluntary",
        tileId: action.tileId,
        sellerSeat: seat,
        startingBid: propertyValue(tile, property),
        resumePhase,
      });
      return { ok: true };
    }
    case "auctionBid": {
      placeAuctionBid(draft, seat);
      return { ok: true };
    }
    case "auctionPass": {
      passAuction(draft, seat);
      return { ok: true };
    }
    case "arcadeStop": {
      stopArcadeRound(draft);
      return { ok: true };
    }
    case "arcadeChoose": {
      chooseArcadeOption(draft, action.choice);
      return { ok: true };
    }
    case "arcadeThrow": {
      throwArcadeDart(draft);
      return { ok: true };
    }
    case "arcadeContinue": {
      continueArcade(draft);
      return { ok: true };
    }
    case "arcadeWarp": {
      warpFromArcade(draft, action.destination);
      return { ok: true };
    }
    default:
      return { ok: false, error: { code: "UNKNOWN_ACTION", message: "Unknown action type." } };
  }
}

function ownedShopsAfterPurchase(draft: GameState, districtId: string, seat: number): number {
  let count = 0;
  for (const tile of draft.board.tiles) {
    if ((tile.type !== "shop" && tile.type !== "plot") || tile.districtId !== districtId) continue;
    if (draft.shopStates[tile.id]?.owner === seat) count += 1;
  }
  return count;
}

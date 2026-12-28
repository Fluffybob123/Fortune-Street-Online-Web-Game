import { GAME_RULES, getVentureCard } from "@fortune-avenue/shared";
import {
  enterDebt,
  finishTurn,
  liquidateShop,
  liquidateStock,
  logEntry,
  moveStockPrice,
  offerRivalBuyout,
  pickVentureCard,
  resolveVentureCard,
  rollDie,
  runMovement,
  settleFeePayment,
  startMoveWithRoll,
} from "./flow";
import {
  calculateFeeSettlement,
  calculateMaxInvestment,
  calculateShopFee,
  calculateStockPrice,
  calculateStockPriceWithPercent,
  findDistrict,
  findTile,
  gainCash,
  getPlayer,
  maxBuyableShares,
  maxShopInvestment,
  movementExits,
  ownedShopTiles,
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
      for (const tile of ownedShopTiles(state, seat)) {
        actions.push({ type: "sellShop", seat, tileId: tile.id });
      }
      return actions;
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
      if (!pending || pending.tileId !== action.tileId || !tile?.shop || shopState?.owner !== action.seat) {
        return fail("SHOP_STATE_MISMATCH", "You can only invest in your own shop when you land on it.");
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
      if (!tile?.shop || !stateOfShop) return fail("SHOP_NOT_FOUND", "Shop tile not found.");
      if (stateOfShop.owner !== state.activeSeat) return fail("SHOP_STATE_MISMATCH", "You can only sell your own shops.");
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
            `Owned shops in ${district?.name ?? "District"}: ${ownedShopsAfterPurchase(draft, tile.districtId, seat)} / ${draft.board.tiles.filter((candidate) => candidate.type === "shop" && candidate.districtId === tile.districtId).length}. Fee and capital multipliers update immediately.`,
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
      if (!tile.shop || !shopState) return { ok: false, error: { code: "SHOP_NOT_FOUND", message: "Shop not found." } };
      const bankFunded = pending.bankFunded === true;
      if (!bankFunded) {
        player.cash -= action.amount;
        draft.turnInvestmentUsed += action.amount;
      }
      shopState.invested += action.amount;
      draft.pending = null;
      const newLevel = shopLevel(tile.shop, shopState.invested);
      const extraValue = shopState.extraValue ?? 0;
      const newValue = shopValue(tile.shop, shopState.invested, extraValue);
      const fee = calculateShopFee(draft, pending.tileId);
      const maxCapital = maxShopInvestment(draft, pending.tileId, seat);
      const newPrice = tile.districtId ? calculateStockPrice(draft, tile.districtId) : null;
      logEntry(
        draft,
        "shop",
        bankFunded
          ? `“${pending.cardTitle ?? "Venture card"}”: the Bank invests ${action.amount} G in ${tile.shop.name}.`
          : `${player.name} invests ${action.amount} G in ${tile.shop.name}.`,
        {
          lines: [
            `Shop value is now ${newValue} G and level is now ${newLevel}. Current fee: ${fee} G.`,
            `Invested capital: ${shopState.invested} / ${maxCapital} G.`,
            ...(newPrice !== null && tile.districtId
              ? [`${findDistrict(draft.board, tile.districtId)?.name ?? "District"} share price is now ${newPrice} G.`]
              : []),
            bankFunded
              ? "Bank-funded investment: no cash was paid."
              : `Investment budget used this turn: ${draft.turnInvestmentUsed} / ${GAME_RULES.investment.turnLimit} G.`,
          ],
          changes: bankFunded ? [] : [{ seat, label: `Invested in ${tile.shop.name}`, amount: -action.amount }],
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
      logEntry(draft, "shop", `${player.name} does not invest in ${tile.shop?.name ?? "the shop"} this turn.`);
      finishTurn(draft);
      return { ok: true };
    }
    case "payFee": {
      const pending = pendingOfType(draft, "rivalShop");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No fee is due." } };
      draft.pending = null;
      const feeDistrictId = requireTile(draft.board, pending.tileId).districtId as string;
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
    case "forceBuy": {
      const pending = pendingOfType(draft, "rivalBuyout");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No shop buyout is open." } };
      const tile = requireTile(draft.board, pending.tileId);
      const shopState = draft.shopStates[pending.tileId];
      const owner = getPlayer(draft, pending.ownerSeat);
      if (!tile.shop || !shopState) return { ok: false, error: { code: "SHOP_NOT_FOUND", message: "Shop not found." } };
      const cost = pending.forceBuyCost;
      const value = shopValue(tile.shop, shopState.invested, shopState.extraValue ?? 0);
      const sellerCut = Math.min(cost, value * GAME_RULES.forceBuy.sellerMultiplier);
      const bankCut = cost - sellerCut;
      player.cash -= cost;
      gainCash(owner, sellerCut);
      shopState.owner = seat;
      draft.pending = null;
      logEntry(
        draft,
        "shop",
        `${player.name} buys out ${tile.shop.name} from ${owner.name} for ${cost} G (${GAME_RULES.forceBuy.multiplier} × ${value} G value).`,
        {
          lines: [
            `Fee ${pending.feePaid} G was paid first. ${owner.name} receives ${sellerCut} G (${GAME_RULES.forceBuy.sellerMultiplier} × value); the Bank keeps ${bankCut} G.`,
            `The shop keeps its level ${shopLevel(tile.shop, shopState.invested)} and ${value} G value.`,
          ],
          changes: [
            { seat, label: `Bought out ${tile.shop.name}`, amount: -cost },
            { seat: owner.seat, label: `Sold ${tile.shop.name} to ${player.name}`, amount: sellerCut },
          ],
        },
      );
      finishTurn(draft);
      return { ok: true };
    }
    case "declineBuyout": {
      const pending = pendingOfType(draft, "rivalBuyout");
      if (!pending) return { ok: false, error: { code: "WRONG_PHASE", message: "No shop buyout is open." } };
      const tile = requireTile(draft.board, pending.tileId);
      draft.pending = null;
      logEntry(draft, "shop", `${player.name} declines to buy out ${tile.shop?.name ?? "the shop"} and keeps their cash.`);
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
      liquidateShop(draft, seat, action.tileId);
      return { ok: true };
    }
    default:
      return { ok: false, error: { code: "UNKNOWN_ACTION", message: "Unknown action type." } };
  }
}

function ownedShopsAfterPurchase(draft: GameState, districtId: string, seat: number): number {
  let count = 0;
  for (const tile of draft.board.tiles) {
    if (tile.type !== "shop" || tile.districtId !== districtId) continue;
    if (draft.shopStates[tile.id]?.owner === seat) count += 1;
  }
  return count;
}

import {
  GAME_RULES,
  SUIT_ORDER,
  VENTURE_CARD_IDS,
  getVentureCard,
  type BoardTile,
  type Suit,
  type VentureCard,
} from "@fortune-avenue/shared";
import { randomInt, shuffled, type RngHolder } from "./rng";
import {
  calculateFeeAmount,
  calculateFeeSettlement,
  calculateMaxInvestment,
  calculateNetWorth,
  calculateSalary,
  calculateShopFee,
  calculateStockPrice,
  countDistrictShops,
  describeTile,
  districtOwnership,
  findDistrict,
  forceBuyCost as forceBuyCostOf,
  gainCash,
  getBankTile,
  getPlayer,
  maxShopInvestment,
  movementExits,
  ownedShopTiles,
  requireTile,
  shopInvestmentRoom,
  shopLevel,
  shopSaleValue,
  shopValue,
  sharesMarketValueAll,
  stockTradeFloor,
  stockTradeImpact,
  tileDisplayName,
  totalShopValue,
  ventureBuyShopCost,
  ventureLineBonus,
  ventureSellShopPayout,
} from "./selectors";
import type {
  DebtPending,
  DebtReason,
  GameState,
  LogKind,
  MoneyChange,
  PlayerState,
  VentureChoiceKind,
  VenturePending,
} from "./types";

export type DebtOrigin = {
  reason: DebtReason;
  amountDue: number;
  creditorSeat: number | null;
  tileId: string | null;
  cardTitle: string | null;
};

export function logEntry(
  draft: GameState,
  kind: LogKind,
  text: string,
  options: { lines?: string[]; changes?: MoneyChange[] } = {},
): void {
  draft.log.push({
    id: draft.nextLogId,
    round: draft.round,
    kind,
    text,
    lines: options.lines ?? [],
    changes: options.changes ?? [],
  });
  draft.nextLogId += 1;
}

export function solventSeats(state: GameState): number[] {
  return state.players.filter((player) => !player.bankrupt).map((player) => player.seat);
}

function findRoundAnchor(state: GameState): number {
  const count = state.players.length;
  for (let offset = 0; offset < count; offset += 1) {
    const seat = (state.setup.firstSeat + offset) % count;
    if (!state.players[seat]?.bankrupt) return seat;
  }
  return state.setup.firstSeat;
}

function nextSolventSeat(state: GameState, fromSeat: number): number {
  const count = state.players.length;
  for (let offset = 1; offset <= count; offset += 1) {
    const seat = (fromSeat + offset) % count;
    if (!state.players[seat]?.bankrupt) return seat;
  }
  return fromSeat;
}

export function markGameOver(draft: GameState, winnerSeat: number, text: string, lines: string[] = []): void {
  draft.winnerSeat = winnerSeat;
  draft.activeSeat = winnerSeat;
  draft.phase = "gameOver";
  draft.pending = null;
  logEntry(draft, "win", text, { lines });
}

export function logTurnStart(draft: GameState): void {
  const active = getPlayer(draft, draft.activeSeat);
  logEntry(draft, "turn", `Round ${draft.round} · ${active.name}'s turn.`);
}

/** Ends the active player's turn and advances to the next solvent seat in seat order. */
export function finishTurn(draft: GameState): void {
  if (draft.phase === "gameOver") return;
  const solvent = solventSeats(draft);
  if (solvent.length === 0) return;
  if (solvent.length === 1) {
    const winnerSeat = solvent[0] as number;
    const winner = getPlayer(draft, winnerSeat);
    markGameOver(draft, winnerSeat, `${winner.name} is the last solvent player and wins the game!`);
    return;
  }
  const anchor = findRoundAnchor(draft);
  const next = nextSolventSeat(draft, draft.activeSeat);
  if (next === anchor) draft.round += 1;
  draft.activeSeat = next;
  draft.pending = null;
  draft.turnInvestmentUsed = 0;
  const nextPlayer = getPlayer(draft, next);
  // Resting and temporary card modifiers last until the owner's next turn starts.
  nextPlayer.resting = false;
  nextPlayer.shopFeePercent = 0;
  nextPlayer.shopFeeFlat = 0;
  nextPlayer.commissionPercent = 0;
  draft.phase = nextPlayer.directionChoice ? "awaitDirection" : "awaitRoll";
  logTurnStart(draft);
}

/** Pays a full fee to the owner and distributes Bank-paid dividends to district shareholders. */
export function settleFeePayment(
  draft: GameState,
  payerSeat: number,
  ownerSeat: number,
  tileId: string,
  fee: number,
): void {
  const payer = getPlayer(draft, payerSeat);
  const owner = getPlayer(draft, ownerSeat);
  const tile = requireTile(draft.board, tileId);
  if (!tile.shop || !tile.districtId) throw new Error(`Tile ${tileId} is not a shop`);
  const district = findDistrict(draft.board, tile.districtId);
  const shopName = tile.shop.name;
  const districtName = district?.name ?? "District";

  const holders = draft.players.map((player) => ({
    seat: player.seat,
    shares: player.shares[tile.districtId as string] ?? 0,
  }));
  const settlement = calculateFeeSettlement(fee, holders, payerSeat);

  payer.cash -= fee;
  const changes: MoneyChange[] = [];
  const lines: string[] = [];
  if (fee > 0) {
    changes.push({ seat: payerSeat, label: `Fee for ${shopName}`, amount: -fee });
    const ownerGain = gainCash(owner, fee);
    if (ownerGain > 0) {
      changes.push({ seat: ownerSeat, label: `Fee for ${shopName}`, amount: ownerGain });
    }
    // Commission cards: the Bank pays a percent of the fee to each other player who holds one.
    for (const receiver of draft.players) {
      if (receiver.seat === payerSeat || receiver.bankrupt) continue;
      const percent = receiver.commissionPercent ?? 0;
      if (percent <= 0) continue;
      const commission = Math.floor((fee * percent) / 100);
      if (commission <= 0) continue;
      const commissionGain = gainCash(receiver, commission);
      if (commissionGain > 0) {
        changes.push({ seat: receiver.seat, label: `Commission (${percent}%) · ${shopName}`, amount: commissionGain });
      }
      lines.push(
        `${receiver.name} receives a ${percent}% commission of ${commission} G from the Bank (fees other players pay).`,
      );
    }
  }

  if (settlement.dividendPool > 0) {
    const splitLines: string[] = [];
    for (const share of settlement.shares) {
      const holder = getPlayer(draft, share.seat);
      if (share.amount > 0) {
        const holderGain = gainCash(holder, share.amount);
        if (holderGain > 0) {
          changes.push({
            seat: share.seat,
            label: `Dividend · ${districtName} (${share.shares} shares)`,
            amount: holderGain,
          });
        }
      }
      splitLines.push(`${holder.name} (${share.shares} shares): +${share.amount} G`);
    }
    lines.push(
      `${owner.name} receives the full ${fee} G fee. The Bank pays a ${settlement.dividendPool} G dividend (${settlement.dividendPercent}% of the fee) to ${districtName} shareholders.`,
      `Shareholders → ${splitLines.join("; ")}. Payer net cost after own dividend: ${settlement.payerNetCost} G.`,
    );
  } else if (fee > 0) {
    lines.push(
      settlement.totalShares > 0
        ? `No dividend is paid. ${owner.name} receives the full ${fee} G fee.`
        : `No one holds ${districtName} shares, so ${owner.name} receives the full ${fee} G fee. No dividend is paid.`,
    );
  }

  logEntry(
    draft,
    "fee",
    fee > 0
      ? `${payer.name} pays a ${fee} G fee for ${shopName} to ${owner.name}.`
      : `${payer.name} pays no fee for ${shopName} (card discount).`,
    { lines, changes },
  );
}

function hasAnyLiquidAsset(state: GameState, seat: number): boolean {
  const player = getPlayer(state, seat);
  if (ownedShopTiles(state, seat).length > 0) return true;
  return Object.values(player.shares).some((shares) => shares > 0);
}

/**
 * Puts a player who cannot pay into the debt step. If they have no assets at all, they go bankrupt.
 */
export function enterDebt(draft: GameState, seat: number, origin: DebtOrigin): void {
  const player = getPlayer(draft, seat);
  if (player.cash >= origin.amountDue) {
    // Callers only enter debt when cash is short. This guard keeps the helper safe.
    throw new Error("enterDebt called without a shortfall");
  }
  draft.pending = null;
  if (!hasAnyLiquidAsset(draft, seat)) {
    logEntry(
      draft,
      "debt",
      `${player.name} owes ${origin.amountDue} G but has only ${player.cash} G and no assets to sell.`,
    );
    bankruptPlayer(draft, seat, origin);
    return;
  }
  draft.phase = "debt";
  draft.pending = {
    type: "debt",
    reason: origin.reason,
    amountDue: origin.amountDue,
    creditorSeat: origin.creditorSeat,
    tileId: origin.tileId,
    cardTitle: origin.cardTitle,
  };
  const reasonText =
    origin.reason === "fee"
      ? "to cover the shop fee"
      : `to cover ${origin.cardTitle ? `“${origin.cardTitle}”` : "the card loss"}`;
  logEntry(
    draft,
    "debt",
    `${player.name} needs ${origin.amountDue} G but has ${player.cash} G. Sell stocks or shops ${reasonText}.`,
    {
      lines: [
        "Sell stocks at the current price or shops for 75% of their value.",
        "If every asset is sold and cash is still short, the player goes bankrupt.",
      ],
    },
  );
}

function settleDebt(draft: GameState, seat: number, debt: DebtPending): void {
  const player = getPlayer(draft, seat);
  draft.pending = null;
  if (debt.reason === "fee") {
    if (debt.creditorSeat === null || debt.tileId === null) {
      throw new Error("Fee debt is missing its creditor or shop");
    }
    settleFeePayment(draft, seat, debt.creditorSeat, debt.tileId, debt.amountDue);
    offerRivalBuyout(draft, seat, debt.tileId, debt.amountDue);
    return;
  }
  player.cash -= debt.amountDue;
  logEntry(
    draft,
    "venture",
    `“${debt.cardTitle ?? "Loss"}”: ${player.name} pays ${debt.amountDue} G.`,
    {
      lines: ["The loss is paid in full after selling assets."],
      changes: [{ seat, label: debt.cardTitle ? `Card loss · ${debt.cardTitle}` : "Card loss", amount: -debt.amountDue }],
    },
  );
  finishTurn(draft);
}

/**
 * Opens the optional buyout step after a rival shop fee has been paid in full. If the player
 * cannot afford 5 × value after the fee, the turn ends.
 */
export function offerRivalBuyout(draft: GameState, seat: number, tileId: string, feePaid: number): void {
  const tile = requireTile(draft.board, tileId);
  const shopState = draft.shopStates[tileId];
  const player = getPlayer(draft, seat);
  if (!tile.shop || !shopState || shopState.owner === null || shopState.owner === seat) {
    finishTurn(draft);
    return;
  }
  const extra = shopState.extraValue ?? 0;
  const value = shopValue(tile.shop, shopState.invested, extra);
  const cost = forceBuyCostOf(tile.shop, shopState.invested, extra);
  if (player.cash < cost) {
    finishTurn(draft);
    return;
  }
  const owner = getPlayer(draft, shopState.owner);
  const sellerCut = Math.min(cost, value * GAME_RULES.forceBuy.sellerMultiplier);
  const bankCut = cost - sellerCut;
  draft.phase = "rivalBuyout";
  draft.pending = {
    type: "rivalBuyout",
    tileId,
    ownerSeat: shopState.owner,
    feePaid,
    forceBuyCost: cost,
  };
  logEntry(
    draft,
    "shop",
    `The fee is paid. ${player.name} may now buy out ${tile.shop.name} from ${owner.name} for ${cost} G, or decline.`,
    {
      lines: [
        `Shop value ${value} G · level ${shopLevel(tile.shop, shopState.invested)}. Buyout = ${GAME_RULES.forceBuy.multiplier} × value = ${cost} G.`,
        `${owner.name} receives ${sellerCut} G (${GAME_RULES.forceBuy.sellerMultiplier} × value); the Bank keeps ${bankCut} G.`,
        `Cash after the fee: ${player.cash} G.`,
      ],
    },
  );
}

function checkDebtStatus(draft: GameState, seat: number): void {
  if (draft.phase !== "debt" || !draft.pending || draft.pending.type !== "debt") return;
  const debt = draft.pending;
  const player = getPlayer(draft, seat);
  if (player.cash >= debt.amountDue) {
    settleDebt(draft, seat, debt);
    return;
  }
  if (!hasAnyLiquidAsset(draft, seat)) {
    bankruptPlayer(draft, seat, {
      reason: debt.reason,
      amountDue: debt.amountDue,
      creditorSeat: debt.creditorSeat,
      tileId: debt.tileId,
      cardTitle: debt.cardTitle,
    });
  }
}

/**
 * Applies the share-price move for a trade of 10 or more shares.
 * Buys add floor(price ÷ 16) + 1. Sells subtract that amount but never go below the
 * card-adjusted price floor from shop values.
 */
export function moveStockPrice(
  draft: GameState,
  districtId: string,
  shares: number,
  direction: "buy" | "sell",
  priceBefore?: number,
): { before: number; after: number; impact: number } | null {
  if (shares < GAME_RULES.stocks.tradeImpactShares) return null;
  const state = draft.districts[districtId];
  if (!state) return null;
  const before = priceBefore ?? calculateStockPrice(draft, districtId);
  const impact = stockTradeImpact(before);
  let target: number;
  if (direction === "buy") {
    target = before + impact;
  } else {
    const floor = stockTradeFloor(draft, districtId);
    target = Math.max(floor, before - impact);
  }
  state.stockOffset = (state.stockOffset ?? 0) + (target - before);
  const after = calculateStockPrice(draft, districtId);
  return { before, after, impact };
}

/** Sells stocks while in debt. Caller has validated the amount. */
export function liquidateStock(draft: GameState, seat: number, districtId: string, shares: number): void {
  const player = getPlayer(draft, seat);
  const district = findDistrict(draft.board, districtId);
  if (!district) throw new Error(`District ${districtId} not found`);
  const price = calculateStockPrice(draft, districtId);
  const proceeds = price * shares;
  player.shares[districtId] = (player.shares[districtId] ?? 0) - shares;
  gainCash(player, proceeds);
  const priceMove = moveStockPrice(draft, districtId, shares, "sell", price);
  logEntry(
    draft,
    "stock",
    `${player.name} sells ${shares} share${shares === 1 ? "" : "s"} of ${district.name} for ${proceeds} G (${price} G each) to settle a debt.`,
    {
      lines: priceMove
        ? [`A sale of ${GAME_RULES.stocks.tradeImpactShares}+ shares moves the price from ${priceMove.before} G to ${priceMove.after} G.`]
        : [],
      changes: [{ seat, label: `Sold ${shares} ${district.name} share${shares === 1 ? "" : "s"}`, amount: proceeds }],
    },
  );
  checkDebtStatus(draft, seat);
}

/** Sells a shop back to the bank while in debt. Caller has validated ownership. */
export function liquidateShop(draft: GameState, seat: number, tileId: string): void {
  const player = getPlayer(draft, seat);
  const tile = requireTile(draft.board, tileId);
  const state = draft.shopStates[tileId];
  const district = tile.districtId ? findDistrict(draft.board, tile.districtId) : undefined;
  if (!tile.shop || !state || state.owner !== seat) throw new Error(`Shop ${tileId} is not owned by seat ${seat}`);
  const extraValue = state.extraValue ?? 0;
  const value = shopValue(tile.shop, state.invested, extraValue);
  const sale = shopSaleValue(tile.shop, state.invested, extraValue);
  const levelBefore = shopLevel(tile.shop, state.invested);
  draft.shopStates[tileId] = { owner: null, invested: 0 };
  gainCash(player, sale);
  const districtName = district?.name ?? "District";
  logEntry(
    draft,
    "shop",
    `${player.name} sells ${tile.shop.name} back to the bank for ${sale} G (75% of its ${value} G value).`,
    {
      lines: [
        `${tile.shop.name} becomes unowned at its base value. ${districtName} loses ${levelBefore - 1} expansion step${levelBefore - 1 === 1 ? "" : "s"} and ownership multipliers update.`,
      ],
      changes: [{ seat, label: `Sold ${tile.shop.name} to the bank`, amount: sale }],
    },
  );
  checkDebtStatus(draft, seat);
}

/** Removes a player who cannot cover a debt. All assets must already be liquidated. */
export function bankruptPlayer(draft: GameState, seat: number, origin: DebtOrigin): void {
  const player = getPlayer(draft, seat);
  const remaining = player.cash;
  const lines: string[] = [];
  const changes: MoneyChange[] = [];

  player.cash = 0;
  player.bankrupt = true;
  player.resting = false;
  player.suits = [];
  player.suitYourself = 0;
  player.forcedRoll = null;
  player.directionChoice = false;
  player.shopFeePercent = 0;
  player.shopFeeFlat = 0;
  player.commissionPercent = 0;

  let shopsCleared = 0;
  for (const tile of draft.board.tiles) {
    if (tile.type !== "shop") continue;
    const state = draft.shopStates[tile.id];
    if (state?.owner === seat) {
      draft.shopStates[tile.id] = { owner: null, invested: 0 };
      shopsCleared += 1;
    }
  }
  let sharesCleared = 0;
  for (const districtId of Object.keys(player.shares)) {
    sharesCleared += player.shares[districtId] ?? 0;
    player.shares[districtId] = 0;
  }

  if (origin.reason === "fee" && origin.creditorSeat !== null) {
    const owner = getPlayer(draft, origin.creditorSeat);
    if (remaining > 0) {
      owner.cash = Math.min(GAME_RULES.maxGold, owner.cash + remaining);
      changes.push({ seat, label: "Forfeited remaining cash", amount: -remaining });
      changes.push({ seat: owner.seat, label: `Bankrupt player's remaining cash (${player.name})`, amount: remaining });
    }
    lines.push(
      remaining > 0
        ? `${remaining} G remaining cash goes to ${owner.name} toward the unpaid fee.`
        : `No cash remains for ${owner.name}.`,
    );
  } else {
    if (remaining > 0) {
      changes.push({ seat, label: "Remaining cash paid to the bank", amount: -remaining });
    }
    lines.push(
      remaining > 0
        ? `${remaining} G remaining cash goes to the bank.`
        : "No cash remains for the bank.",
    );
  }
  lines.push(
    `Shops reset to unowned and stocks are lost (${shopsCleared} shop${shopsCleared === 1 ? "" : "s"}, ${sharesCleared} share${sharesCleared === 1 ? "" : "s"} cleared).`,
  );
  draft.pending = null;
  logEntry(draft, "bankrupt", `${player.name} is bankrupt and leaves the game.`, { lines, changes });
  finishTurn(draft);
}

function addSuit(player: PlayerState, suit: Suit): boolean {
  if (player.suits.includes(suit)) return false;
  player.suits.push(suit);
  return true;
}

function suitLabel(suit: Suit): string {
  return `${suit.charAt(0).toUpperCase()}${suit.slice(1)}`;
}

/** Bank resolution: promote first, then check for a win, then open stock trading. */
export function resolveBankArrival(draft: GameState, seat: number, via: "pass" | "land" | "card"): void {
  const player = getPlayer(draft, seat);
  // Landing on the Bank or arriving by warp lets the player pick a direction next turn. Passing does not.
  if (via === "land" || via === "card") player.directionChoice = true;

  const wildBefore = player.suitYourself ?? 0;
  const missingSuits = Math.max(0, SUIT_ORDER.length - player.suits.length);
  if (missingSuits === 0 || wildBefore >= missingSuits) {
    const wildUsed = missingSuits;
    player.suitYourself = wildBefore - wildUsed;
    const oldLevel = player.level;
    const shopTotal = totalShopValue(draft, seat);
    const salary = calculateSalary(oldLevel, shopTotal);
    gainCash(player, salary);
    player.level = oldLevel + 1;
    player.suits = [];
    const { baseSalary, perLevel, shopValueDivisor } = GAME_RULES.promotion;
    logEntry(
      draft,
      "salary",
      `${player.name} returns all four suits and promotes to level ${player.level}. Salary: ${salary} G.`,
      {
        lines: [
          wildUsed > 0
            ? `${wildUsed} Suit Yourself card${wildUsed === 1 ? "" : "s"} filled the missing suit${wildUsed === 1 ? "" : "s"}.`
            : "All four suits were held.",
          `Salary = ${baseSalary} + ${perLevel} × level before promotion (${oldLevel}) + floor(${shopTotal} / ${shopValueDivisor}) = ${salary} G.`,
        ],
        changes: [{ seat, label: `Promotion to level ${player.level}`, amount: salary }],
      },
    );
  }

  const worth = calculateNetWorth(draft, seat);
  if (worth >= draft.setup.targetNetWorth) {
    markGameOver(
      draft,
      seat,
      `${player.name} reaches ${worth} G net worth at the Bank and wins! Target: ${draft.setup.targetNetWorth} G.`,
      [`Cash ${player.cash} G + shops ${totalShopValue(draft, seat)} G + shares market value = ${worth} G net worth.`],
    );
    return;
  }

  draft.phase = "stockTrading";
  draft.pending = {
    type: "stockTrading",
    context: via === "pass" ? "bank-pass" : via === "card" ? "card-bank" : "bank-land",
    boughtDistrictId: null,
  };
  logEntry(
    draft,
    "bank",
    via === "pass"
      ? `${player.name} passes the Bank. You may buy stock in one district before the rest of the move.`
      : via === "card"
        ? `${player.name} arrives at the Bank by card. You may buy stock in one district.`
        : `${player.name} arrives at the Bank. You may buy stock in one district.`,
    {
      lines: [
        `Current net worth: ${worth} G. Target: ${draft.setup.targetNetWorth} G.`,
        `Choose one district and buy 1–${GAME_RULES.stocks.maxSharesPerPurchase} shares, or press Done.`,
        ...(via !== "pass" ? [`${player.name} may choose direction on their next turn.`] : []),
      ],
    },
  );
}

type WarpEffect = Extract<VentureCard["effect"], { type: "warp" }>;
type BuyShopEffect = Extract<VentureCard["effect"], { type: "buy-shop" }>;

function ensureVentureGrid(draft: GameState): void {
  const size = GAME_RULES.venture.cardsInGrid;
  if (VENTURE_CARD_IDS.length < size) {
    throw new Error("The venture card deck needs at least 64 cards.");
  }
  if (!Array.isArray(draft.ventureMarks) || draft.ventureMarks.length !== size) {
    draft.ventureMarks = Array.from({ length: size }, () => null);
  }
  if (!Array.isArray(draft.secret.cardGrid) || draft.secret.cardGrid.length !== size) {
    dealFreshCardGrid(draft);
  }
}

function dealFreshCardGrid(draft: GameState): void {
  const size = GAME_RULES.venture.cardsInGrid;
  draft.secret.cardGrid = shuffled(VENTURE_CARD_IDS, draft.secret as RngHolder).slice(0, size);
  draft.ventureMarks = Array.from({ length: size }, () => null);
}

/** Opens the 8 × 8 venture card grid. A full grid is replaced with a fresh deal first. */
function drawVentureCard(draft: GameState, _seat: number): void {
  ensureVentureGrid(draft);
  if (!draft.ventureMarks.some((mark) => mark === null)) {
    dealFreshCardGrid(draft);
    logEntry(draft, "venture", "All 64 venture panels were picked. A fresh 8 × 8 card grid is dealt.");
  }
  draft.phase = "venturePick";
  draft.pending = { type: "venturePick" };
}

/** Marks a face-down panel for the active seat, pays line bonuses, and reveals the card. */
export function pickVentureCard(draft: GameState, seat: number, panelIndex: number): void {
  ensureVentureGrid(draft);
  const size = GAME_RULES.venture.cardsInGrid;
  if (
    !Number.isInteger(panelIndex) ||
    panelIndex < 0 ||
    panelIndex >= size ||
    draft.ventureMarks[panelIndex] !== null
  ) {
    throw new Error("That venture panel is not available.");
  }
  const cardId = draft.secret.cardGrid[panelIndex];
  const card = cardId ? getVentureCard(cardId) : undefined;
  if (!card) throw new Error(`Unknown venture card id "${cardId ?? ""}"`);
  const player = getPlayer(draft, seat);
  draft.ventureMarks[panelIndex] = seat;
  const pending = buildVenturePending(draft, seat, card, panelIndex);
  draft.pending = pending;
  draft.phase = "ventureCard";
  logEntry(draft, "venture", `${player.name} picks a panel on the venture grid and reveals “${card.title}”.`, {
    lines: [card.text],
  });
  const bonus = ventureLineBonus(draft.ventureMarks, panelIndex, seat);
  if (bonus > 0) {
    const bonusGain = gainCash(player, bonus);
    logEntry(draft, "venture", `${player.name} completes a card line and earns a ${bonusGain} G line bonus.`, {
      lines: [
        `Line bonus: 4 = ${GAME_RULES.venture.lineBonus[4]} G, 5 = ${GAME_RULES.venture.lineBonus[5]} G, 6 = ${GAME_RULES.venture.lineBonus[6]} G, 7 = ${GAME_RULES.venture.lineBonus[7]} G, 8 = ${GAME_RULES.venture.lineBonus[8]} G.`,
      ],
      changes: bonusGain > 0 ? [{ seat, label: "Venture card line bonus", amount: bonusGain }] : [],
    });
  }
}

function warpTargetsFor(draft: GameState, target: WarpEffect["target"]): string[] {
  return draft.board.tiles
    .filter((tile) => {
      switch (target) {
        case "bank":
          return tile.type === "bank";
        case "non-venture-non-suit":
          return tile.type !== "venture" && tile.type !== "suit";
        case "shop":
          return tile.type === "shop";
        case "venture-or-suit":
          return tile.type === "venture" || tile.type === "suit";
        case "any":
          return true;
      }
    })
    .map((tile) => tile.id);
}

function buyShopTargetsFor(draft: GameState, seat: number, effect: BuyShopEffect): string[] {
  const player = getPlayer(draft, seat);
  return draft.board.tiles
    .filter((tile) => {
      if (tile.type !== "shop" || !tile.shop) return false;
      const state = draft.shopStates[tile.id];
      if (!state) return false;
      if (effect.target === "unowned") {
        if (state.owner !== null) return false;
      } else if (state.owner === seat) {
        return false;
      }
      const cost = ventureBuyShopCost(tile.shop, state.invested, state.extraValue ?? 0, effect.price);
      return player.cash >= cost;
    })
    .map((tile) => tile.id);
}

function buildVenturePending(
  draft: GameState,
  seat: number,
  card: VentureCard,
  panelIndex: number,
): VenturePending {
  const player = getPlayer(draft, seat);
  const owned = ownedShopTiles(draft, seat);
  const effect = card.effect;
  let choiceKind: VentureChoiceKind = "none";
  let options: string[] = [];
  let optional = false;

  switch (effect.type) {
    case "warp": {
      const fee = effect.fee ?? 0;
      if (effect.target === "bank") {
        if (fee > 0) {
          optional = true;
          choiceKind = "confirm";
          options = player.cash >= fee ? ["pay"] : [];
        }
      } else {
        choiceKind = "tile";
        options = fee > 0 && player.cash < fee ? [] : warpTargetsFor(draft, effect.target);
        if (fee > 0) optional = true;
      }
      break;
    }
    case "buy-suit-yourself": {
      optional = true;
      choiceKind = "confirm";
      options =
        player.cash >= effect.cost && (player.suitYourself ?? 0) < 9 ? ["buy"] : [];
      break;
    }
    case "buy-shop": {
      optional = true;
      choiceKind = "tile";
      options = buyShopTargetsFor(draft, seat, effect);
      break;
    }
    case "expand-shop": {
      optional = true;
      choiceKind = "shop";
      options = owned.map((tile) => tile.id);
      break;
    }
    case "sell-shop": {
      optional = !effect.forced;
      choiceKind = "shop";
      options = owned.map((tile) => tile.id);
      break;
    }
    case "invest-capital": {
      optional = true;
      choiceKind = "shop";
      options = owned
        .filter((tile) => {
          if (!tile.shop) return false;
          const state = draft.shopStates[tile.id];
          if (!state) return false;
          const room = shopInvestmentRoom(draft, tile.id, seat);
          if (room < 1) return false;
          if (effect.bankFunded) return true;
          return player.cash - effect.fee >= 1;
        })
        .map((tile) => tile.id);
      break;
    }
    case "shift-stock-percent": {
      if (effect.district === "choice") {
        choiceKind = "district";
        options = draft.board.districts.map((district) => district.id);
      }
      break;
    }
    default:
      break;
  }

  return { type: "venture", cardId: card.id, panelIndex, choiceKind, options, optional };
}

type ShopValueChange = { tileId: string; name: string; before: number; after: number };

function growShop(draft: GameState, tileId: string, percent: number): ShopValueChange | null {
  const tile = requireTile(draft.board, tileId);
  const state = draft.shopStates[tileId];
  const shop = tile.shop;
  if (!shop || !state) return null;
  const extra = state.extraValue ?? 0;
  const before = shopValue(shop, state.invested, extra);
  const after = Math.max(1, Math.round((before * (100 + percent)) / 100));
  state.extraValue = extra + (after - before);
  return { tileId, name: shop.name, before, after };
}

function shrinkShop(draft: GameState, tileId: string, percent: number): ShopValueChange | null {
  const tile = requireTile(draft.board, tileId);
  const state = draft.shopStates[tileId];
  const shop = tile.shop;
  if (!shop || !state) return null;
  const extra = state.extraValue ?? 0;
  const before = shopValue(shop, state.invested, extra);
  const after = Math.max(1, Math.round((before * (100 - percent)) / 100));
  state.extraValue = extra + (after - before);
  return { tileId, name: shop.name, before, after };
}

/** Changes the value of every owned shop in the list. Unowned shops are skipped. */
function changeShops(
  draft: GameState,
  tiles: BoardTile[],
  percent: number,
  direction: "grow" | "shrink",
): ShopValueChange[] {
  const changes: ShopValueChange[] = [];
  for (const tile of tiles) {
    if (!tile.shop) continue;
    const state = draft.shopStates[tile.id];
    if (!state || state.owner === null) continue;
    const change = direction === "grow" ? growShop(draft, tile.id, percent) : shrinkShop(draft, tile.id, percent);
    if (change) changes.push(change);
  }
  return changes;
}

function changeDetailLines(changes: ShopValueChange[]): string[] {
  return changes.map((change) => {
    const delta = change.after - change.before;
    return `${change.name}: ${change.before} G → ${change.after} G (${delta >= 0 ? "+" : ""}${delta} G).`;
  });
}

function netValueChange(changes: ShopValueChange[]): number {
  return changes.reduce((sum, change) => sum + (change.after - change.before), 0);
}

function randomDistrictId(draft: GameState): string {
  const districts = draft.board.districts;
  const picked = districts[randomInt(draft.secret as RngHolder, districts.length)];
  if (!picked) throw new Error("The board has no districts");
  return picked.id;
}

function sharesMarketValue(draft: GameState, seat: number): number {
  const player = getPlayer(draft, seat);
  let total = 0;
  for (const district of draft.board.districts) {
    total += (player.shares[district.id] ?? 0) * calculateStockPrice(draft, district.id);
  }
  return total;
}

function addShares(player: PlayerState, districtId: string, shares: number): void {
  player.shares[districtId] = (player.shares[districtId] ?? 0) + shares;
}

function buyPriceWords(price: BuyShopEffect["price"], value: number): string {
  switch (price) {
    case "base":
      return `base price ${value} G`;
    case "x2":
      return `2 × ${value} G value`;
    case "x3":
      return `3 × ${value} G value`;
    case "x4":
      return `4 × ${value} G value`;
    case "x5":
      return `5 × ${value} G value`;
    case "plus200":
      return `${value} G value + 200 G`;
  }
}

function sellPayoutWords(payout: Extract<VentureCard["effect"], { type: "sell-shop" }>["payout"], value: number): string {
  switch (payout) {
    case "x2":
      return `2 × ${value} G value`;
    case "x3":
      return `3 × ${value} G value`;
    case "x4":
      return `4 × ${value} G value`;
    case "plus200":
      return `${value} G value + 200 G`;
    case "plus500":
      return `${value} G value + 500 G`;
  }
}

function stockBuyPriceText(percent: number): string {
  if (percent > 100) return `${percent - 100}% above the market price`;
  if (percent < 100) return `${100 - percent}% below the market price`;
  return "the market price";
}

/** Applies a revealed venture card. The caller has validated the pending card and choice. */
export function resolveVentureCard(draft: GameState, card: VentureCard, choice: string | undefined): void {
  const seat = draft.activeSeat;
  const player = getPlayer(draft, seat);
  const effect = card.effect;
  draft.pending = null;

  switch (effect.type) {
    case "gain-per-shop": {
      const count = ownedShopTiles(draft, seat).length;
      const total = count * effect.amountPerShop;
      const gained = gainCash(player, total);
      logEntry(draft, "venture", `“${card.title}”: ${player.name} takes ${gained} G from the Bank (${count} shops × ${effect.amountPerShop} G).`, {
        lines: [`Shops owned: ${count}.`],
        changes: gained > 0 ? [{ seat, label: `Venture card · ${card.title}`, amount: gained }] : [],
      });
      finishTurn(draft);
      return;
    }
    case "gain-roll-bank": {
      const roll = rollDie(draft);
      const total = roll * effect.perRoll;
      const gained = gainCash(player, total);
      logEntry(draft, "venture", `“${card.title}”: ${player.name} rolls a ${roll} and takes ${gained} G from the Bank.`, {
        lines: [`${roll} × ${effect.perRoll} G = ${total} G.`],
        changes: gained > 0 ? [{ seat, label: `Venture card · ${card.title}`, amount: gained }] : [],
      });
      finishTurn(draft);
      return;
    }
    case "gain-roll-level-bank": {
      const roll = rollDie(draft);
      const total = roll * player.level * effect.perRollPerLevel;
      const gained = gainCash(player, total);
      logEntry(draft, "venture", `“${card.title}”: ${player.name} rolls a ${roll} and takes ${gained} G from the Bank.`, {
        lines: [`${roll} × level ${player.level} × ${effect.perRollPerLevel} G = ${total} G.`],
        changes: gained > 0 ? [{ seat, label: `Venture card · ${card.title}`, amount: gained }] : [],
      });
      finishTurn(draft);
      return;
    }
    case "gain-half-salary": {
      const salary = calculateSalary(player.level, totalShopValue(draft, seat));
      const half = Math.floor(salary / 2);
      const gained = gainCash(player, half);
      logEntry(draft, "venture", `“${card.title}”: ${player.name} takes half of their salary, ${gained} G, from the Bank.`, {
        lines: [
          `Salary at level ${player.level} = ${salary} G; ${salary} G ÷ 2 = ${half} G (rounded down).`,
        ],
        changes: gained > 0 ? [{ seat, label: `Venture card · ${card.title}`, amount: gained }] : [],
      });
      finishTurn(draft);
      return;
    }
    case "sudden-promotion": {
      const oldLevel = player.level;
      const shopTotal = totalShopValue(draft, seat);
      const salary = calculateSalary(oldLevel, shopTotal);
      gainCash(player, salary);
      player.level = oldLevel + 1;
      const lostSuits = player.suits.length;
      player.suits = [];
      const { baseSalary, perLevel, shopValueDivisor } = GAME_RULES.promotion;
      logEntry(draft, "salary", `“${card.title}”: ${player.name} promotes to level ${player.level} and receives ${salary} G.`, {
        lines: [
          `Salary = ${baseSalary} + ${perLevel} × level before promotion (${oldLevel}) + floor(${shopTotal} / ${shopValueDivisor}) = ${salary} G.`,
          lostSuits > 0
            ? `${lostSuits} suit${lostSuits === 1 ? "" : "s"} returned to the Bank.`
            : "No suits were held.",
        ],
        changes: [{ seat, label: `Promotion to level ${player.level}`, amount: salary }],
      });
      finishTurn(draft);
      return;
    }
    case "gain-suit": {
      if (player.suits.includes(effect.suit)) {
        const gained = gainCash(player, effect.fallbackCash);
        logEntry(
          draft,
          "venture",
          `“${card.title}”: ${player.name} already holds the ${suitLabel(effect.suit)} suit, so takes ${gained} G instead.`,
          { changes: gained > 0 ? [{ seat, label: `Venture card · ${card.title}`, amount: gained }] : [] },
        );
      } else {
        addSuit(player, effect.suit);
        logEntry(draft, "venture", `“${card.title}”: ${player.name} takes the ${suitLabel(effect.suit)} suit.`);
      }
      finishTurn(draft);
      return;
    }
    case "roll-suits": {
      const roll = rollDie(draft);
      if (roll === 1) {
        player.suits = [];
        logEntry(draft, "venture", `“${card.title}”: ${player.name} rolls a 1 and loses all suits.`, {
          lines: ["Roll 2–6 takes all four suits; roll 1 loses all suits."],
        });
      } else if (player.suits.length === SUIT_ORDER.length) {
        const gained = gainCash(player, 100);
        logEntry(
          draft,
          "venture",
          `“${card.title}”: ${player.name} rolls a ${roll}, already holds all four suits, and takes ${gained} G instead.`,
          { changes: gained > 0 ? [{ seat, label: `Venture card · ${card.title}`, amount: gained }] : [] },
        );
      } else {
        player.suits = [...SUIT_ORDER];
        logEntry(draft, "venture", `“${card.title}”: ${player.name} rolls a ${roll} and takes all four suits.`, {
          lines: ["Roll 2–6 takes all four suits (100 G if all four are held); roll 1 loses all suits."],
        });
      }
      finishTurn(draft);
      return;
    }
    case "gain-all-suits-or-wild": {
      const missing = SUIT_ORDER.filter((suit) => !player.suits.includes(suit));
      if (missing.length > 0) {
        for (const suit of missing) addSuit(player, suit);
        logEntry(draft, "venture", `“${card.title}”: ${player.name} takes all four suits (${missing.map(suitLabel).join(", ")}).`, {
          lines: ["A Suit Yourself card is not awarded because suits were missing."],
        });
      } else {
        const wildBefore = player.suitYourself ?? 0;
        if (wildBefore < 9) {
          player.suitYourself = wildBefore + 1;
          logEntry(draft, "venture", `“${card.title}”: ${player.name} already holds all four suits and takes a Suit Yourself card.`, {
            lines: [`Suit Yourself cards: ${player.suitYourself}.`],
          });
        } else {
          const gained = gainCash(player, 100);
          logEntry(draft, "venture", `“${card.title}”: ${player.name} already holds all four suits and 9 Suit Yourself cards, so takes ${gained} G.`, {
            changes: gained > 0 ? [{ seat, label: `Venture card · ${card.title}`, amount: gained }] : [],
          });
        }
      }
      finishTurn(draft);
      return;
    }
    case "buy-suit-yourself": {
      const wildBefore = player.suitYourself ?? 0;
      if (choice !== "buy") {
        logEntry(draft, "venture", `“${card.title}”: ${player.name} declines to buy a Suit Yourself card.`);
        finishTurn(draft);
        return;
      }
      if (player.cash < effect.cost || wildBefore >= 9) {
        throw new Error("This Suit Yourself offer cannot be accepted.");
      }
      player.cash -= effect.cost;
      player.suitYourself = wildBefore + 1;
      logEntry(draft, "venture", `“${card.title}”: ${player.name} pays ${effect.cost} G for a Suit Yourself card.`, {
        lines: [`Suit Yourself cards: ${player.suitYourself}.`],
        changes: [{ seat, label: `Bought a Suit Yourself card`, amount: -effect.cost }],
      });
      finishTurn(draft);
      return;
    }
    case "gain-suit-yourself": {
      let count: number;
      let roll = 0;
      if (effect.halfRoll) {
        roll = rollDie(draft);
        count = Math.floor(roll / 2);
      } else {
        count = effect.count ?? 1;
      }
      const targets = effect.allPlayers ? draft.players.filter((target) => !target.bankrupt) : [player];
      const lines: string[] = [];
      const changes: MoneyChange[] = [];
      const fallbackCash = effect.fallbackCash ?? 0;
      for (const target of targets) {
        let added = 0;
        let capped = 0;
        let fallback = 0;
        for (let index = 0; index < count; index += 1) {
          const held = target.suitYourself ?? 0;
          if (held < 9) {
            target.suitYourself = held + 1;
            added += 1;
          } else if (fallbackCash > 0) {
            const gained = gainCash(target, fallbackCash);
            fallback += gained;
            if (gained > 0) {
              changes.push({
                seat: target.seat,
                label: `Suit Yourself overflow · ${card.title}`,
                amount: gained,
              });
            }
          } else {
            capped += 1;
          }
        }
        const overflowText =
          fallback > 0
            ? `; +${fallback} G for cards over 9`
            : capped > 0
              ? `; ${capped} card${capped === 1 ? "" : "s"} not received (limit 9)`
              : "";
        lines.push(
          `${target.name}: +${added} Suit Yourself card${added === 1 ? "" : "s"}${overflowText} (now ${target.suitYourself ?? 0}).`,
        );
      }
      const title = effect.halfRoll
        ? `“${card.title}”: ${player.name} rolls a ${roll} and takes ${count} Suit Yourself card${count === 1 ? "" : "s"} each (half, rounded down).`
        : `“${card.title}”: ${effect.allPlayers ? "all players take" : `${player.name} takes`} ${count} Suit Yourself card${count === 1 ? "" : "s"}.`;
      logEntry(draft, "venture", title, { lines, changes });
      finishTurn(draft);
      return;
    }
    case "lose-percent-cash": {
      const cashBefore = player.cash;
      const amount = Math.floor((cashBefore * effect.percent) / 100);
      player.cash -= amount;
      logEntry(draft, "venture", `“${card.title}”: ${player.name} loses ${amount} G (${effect.percent}% of ${cashBefore} G ready cash).`, {
        lines: [`${effect.percent}% of ${cashBefore} G = ${amount} G (rounded down).`],
        changes: amount > 0 ? [{ seat, label: `Venture card · ${card.title}`, amount: -amount }] : [],
      });
      finishTurn(draft);
      return;
    }
    case "lose-per-stock": {
      const totalShares = draft.board.districts.reduce(
        (sum, district) => sum + (player.shares[district.id] ?? 0),
        0,
      );
      const amount = totalShares * effect.perShare;
      if (amount === 0) {
        logEntry(draft, "venture", `“${card.title}”: ${player.name} holds no shares and pays nothing.`);
        finishTurn(draft);
        return;
      }
      if (player.cash >= amount) {
        player.cash -= amount;
        logEntry(draft, "venture", `“${card.title}”: ${player.name} pays ${amount} G to the Bank (${totalShares} shares × ${effect.perShare} G).`, {
          changes: [{ seat, label: `Venture card · ${card.title}`, amount: -amount }],
        });
        finishTurn(draft);
        return;
      }
      logEntry(
        draft,
        "venture",
        `“${card.title}”: ${player.name} must pay ${amount} G (${totalShares} shares × ${effect.perShare} G) but has only ${player.cash} G.`,
      );
      enterDebt(draft, seat, {
        reason: "loss",
        amountDue: amount,
        creditorSeat: null,
        tileId: null,
        cardTitle: card.title,
      });
      return;
    }
    case "roll-gain-or-lose-per-shop": {
      const roll = rollDie(draft);
      const count = ownedShopTiles(draft, seat).length;
      const amount = count * effect.perShop;
      if (roll % 2 === 1) {
        const gained = gainCash(player, amount);
        logEntry(draft, "venture", `“${card.title}”: ${player.name} rolls a ${roll} (odd) and takes ${gained} G from the Bank (${count} shops × ${effect.perShop} G).`, {
          changes: gained > 0 ? [{ seat, label: `Venture card · ${card.title}`, amount: gained }] : [],
        });
        finishTurn(draft);
        return;
      }
      if (amount === 0) {
        logEntry(draft, "venture", `“${card.title}”: ${player.name} rolls a ${roll} (even) but owns no shops, so pays nothing.`);
        finishTurn(draft);
        return;
      }
      if (player.cash >= amount) {
        player.cash -= amount;
        logEntry(draft, "venture", `“${card.title}”: ${player.name} rolls a ${roll} (even) and pays ${amount} G to the Bank (${count} shops × ${effect.perShop} G).`, {
          changes: [{ seat, label: `Venture card · ${card.title}`, amount: -amount }],
        });
        finishTurn(draft);
        return;
      }
      logEntry(
        draft,
        "venture",
        `“${card.title}”: ${player.name} rolls a ${roll} (even) and must pay ${amount} G but has only ${player.cash} G.`,
      );
      enterDebt(draft, seat, {
        reason: "loss",
        amountDue: amount,
        creditorSeat: null,
        tileId: null,
        cardTitle: card.title,
      });
      return;
    }
    case "expand-shops": {
      if (effect.scope === "yours") {
        const changes = changeShops(draft, ownedShopTiles(draft, seat), effect.percent, "grow");
        logEntry(draft, "venture", `“${card.title}”: all of ${player.name}'s shops grow by ${effect.percent}%.`, {
          lines:
            changes.length > 0
              ? [`Total value change: +${netValueChange(changes)} G.`, ...changeDetailLines(changes)]
              : ["No owned shops are affected."],
        });
      } else if (effect.scope === "random-district") {
        const districtId = randomDistrictId(draft);
        const district = findDistrict(draft.board, districtId);
        const tiles = draft.board.tiles.filter((tile) => tile.districtId === districtId);
        const changes = changeShops(draft, tiles, effect.percent, "grow");
        logEntry(draft, "venture", `“${card.title}”: shops grow by ${effect.percent}% in ${district?.name ?? "a random district"}.`, {
          lines:
            changes.length > 0
              ? [`Total value change: +${netValueChange(changes)} G.`, ...changeDetailLines(changes)]
              : ["No owned shops are in that district."],
        });
      } else {
        // Card 16: three independent random district picks. The same district can be picked again.
        const picks = [randomDistrictId(draft), randomDistrictId(draft), randomDistrictId(draft)];
        const counts = new Map<string, number>();
        for (const districtId of picks) counts.set(districtId, (counts.get(districtId) ?? 0) + 1);
        const names: string[] = [];
        const groupedLines: string[] = [];
        let totalDelta = 0;
        for (const [districtId, times] of counts) {
          const district = findDistrict(draft.board, districtId);
          const tiles = draft.board.tiles.filter((tile) => tile.districtId === districtId);
          const starts = new Map<string, { name: string; before: number }>();
          for (const tile of tiles) {
            const state = draft.shopStates[tile.id];
            if (!tile.shop || !state || state.owner === null) continue;
            starts.set(tile.id, {
              name: tile.shop.name,
              before: shopValue(tile.shop, state.invested, state.extraValue ?? 0),
            });
          }
          for (let pick = 0; pick < times; pick += 1) {
            changeShops(draft, tiles, effect.percent, "grow");
          }
          const changes: ShopValueChange[] = [];
          for (const tile of tiles) {
            const start = starts.get(tile.id);
            const state = draft.shopStates[tile.id];
            if (!start || !tile.shop || !state) continue;
            const after = shopValue(tile.shop, state.invested, state.extraValue ?? 0);
            changes.push({ tileId: tile.id, name: start.name, before: start.before, after });
            totalDelta += after - start.before;
          }
          const label = `${district?.name ?? districtId}${times > 1 ? ` (×${times})` : ""}`;
          names.push(label);
          if (changes.length > 0) {
            groupedLines.push(
              `${label}: ${changeDetailLines(changes).join(" ")}${times > 1 ? ` — ${times} picks of +${effect.percent}%` : ""}`,
            );
          }
        }
        logEntry(
          draft,
          "venture",
          `“${card.title}”: shops grow by ${effect.percent}% in each of three random district picks: ${names.join(", ")}.`,
          {
            lines:
              groupedLines.length > 0
                ? [`Total value change: +${totalDelta} G.`, ...groupedLines]
                : ["No owned shops are in those districts."],
          },
        );
      }
      finishTurn(draft);
      return;
    }
    case "shrink-shops": {
      if (effect.scope === "yours") {
        const changes = changeShops(draft, ownedShopTiles(draft, seat), effect.percent, "shrink");
        logEntry(draft, "venture", `“${card.title}”: the value of all of ${player.name}'s shops drops by ${effect.percent}%.`, {
          lines:
            changes.length > 0
              ? [`Total value change: ${netValueChange(changes)} G.`, ...changeDetailLines(changes)]
              : ["No owned shops are affected."],
        });
      } else {
        const districtId = randomDistrictId(draft);
        const district = findDistrict(draft.board, districtId);
        const tiles = draft.board.tiles.filter((tile) => tile.districtId === districtId);
        const changes = changeShops(draft, tiles, effect.percent, "shrink");
        logEntry(
          draft,
          "venture",
          `“${card.title}”: all shops fall in value by ${effect.percent}% in ${district?.name ?? "a random district"}.`,
          {
            lines:
              changes.length > 0
                ? [`Total value change: ${netValueChange(changes)} G.`, ...changeDetailLines(changes)]
                : ["No owned shops are in that district."],
          },
        );
      }
      finishTurn(draft);
      return;
    }
    case "expand-shop": {
      if (!choice) {
        logEntry(draft, "venture", `“${card.title}”: ${player.name} declines the shop growth.`);
        finishTurn(draft);
        return;
      }
      const tile = requireTile(draft.board, choice);
      const state = draft.shopStates[choice];
      if (!tile.shop || !state || state.owner !== seat) {
        throw new Error("The chosen shop cannot grow with this card.");
      }
      const change = growShop(draft, choice, effect.percent);
      if (!change) throw new Error(`Shop ${choice} not found`);
      logEntry(draft, "venture", `“${card.title}”: ${change.name} grows by ${effect.percent}% (${change.before} G → ${change.after} G).`, {
        lines: [`New shop value: ${shopValue(tile.shop, state.invested, state.extraValue ?? 0)} G.`],
      });
      finishTurn(draft);
      return;
    }
    case "roll-expand-shops": {
      const roll = rollDie(draft);
      if (roll % 2 === 1) {
        const changes = changeShops(draft, ownedShopTiles(draft, seat), effect.oddOwnPercent, "grow");
        logEntry(
          draft,
          "venture",
          `“${card.title}”: ${player.name} rolls a ${roll} (odd), so their shops grow by ${effect.oddOwnPercent}%.`,
          {
            lines:
              changes.length > 0
                ? [`Total value change: +${netValueChange(changes)} G.`, ...changeDetailLines(changes)]
                : ["No owned shops are affected."],
          },
        );
      } else {
        const tiles = draft.board.tiles.filter((tile) => {
          if (tile.type !== "shop" || !tile.shop) return false;
          const owner = draft.shopStates[tile.id]?.owner;
          return owner !== null && owner !== undefined && owner !== seat;
        });
        const changes = changeShops(draft, tiles, effect.evenOthersPercent, "grow");
        logEntry(
          draft,
          "venture",
          `“${card.title}”: ${player.name} rolls a ${roll} (even), so all other shops grow by ${effect.evenOthersPercent}%.`,
          {
            lines:
              changes.length > 0
                ? [`Total value change: +${netValueChange(changes)} G.`, ...changeDetailLines(changes)]
                : ["No other shops are affected."],
          },
        );
      }
      finishTurn(draft);
      return;
    }
    case "roll-expand-own-die": {
      const roll = rollDie(draft);
      const percent = roll * effect.perPip;
      const changes = changeShops(draft, ownedShopTiles(draft, seat), percent, "grow");
      logEntry(
        draft,
        "venture",
        `“${card.title}”: ${player.name} rolls a ${roll}, so all of their shops grow by ${percent}% (${effect.perPip}% × ${roll}).`,
        {
          lines:
            changes.length > 0
              ? [`Total value change: +${netValueChange(changes)} G.`, ...changeDetailLines(changes)]
              : ["No owned shops are affected."],
        },
      );
      finishTurn(draft);
      return;
    }
    case "sell-shop": {
      if (!choice) {
        if (effect.forced) throw new Error("A shop choice is required for this card.");
        logEntry(draft, "venture", `“${card.title}”: ${player.name} keeps all shops and sells nothing.`);
        finishTurn(draft);
        return;
      }
      const tile = requireTile(draft.board, choice);
      const state = draft.shopStates[choice];
      if (!tile.shop || !state || state.owner !== seat) {
        throw new Error("The chosen shop cannot be sold with this card.");
      }
      const extra = state.extraValue ?? 0;
      const value = shopValue(tile.shop, state.invested, extra);
      const payout = ventureSellShopPayout(tile.shop, state.invested, extra, effect.payout);
      draft.shopStates[choice] = { owner: null, invested: 0 };
      const gained = gainCash(player, payout);
      const lines = [
        `Shop value ${value} G; payout ${payout} G (${sellPayoutWords(effect.payout, value)}).`,
        `${tile.shop.name} becomes unowned at its base value.`,
      ];
      if (tile.districtId) {
        const district = findDistrict(draft.board, tile.districtId);
        lines.push(`${district?.name ?? "District"} stock price is now ${calculateStockPrice(draft, tile.districtId)} G.`);
      }
      logEntry(draft, "shop", `“${card.title}”: ${player.name} sells ${tile.shop.name} to the Bank for ${payout} G.`, {
        lines,
        changes: gained > 0 ? [{ seat, label: `Venture card · ${card.title}`, amount: gained }] : [],
      });
      finishTurn(draft);
      return;
    }
    case "buy-shop": {
      if (!choice) {
        logEntry(draft, "venture", `“${card.title}”: ${player.name} keeps their cash and buys no shop.`);
        finishTurn(draft);
        return;
      }
      if (!buyShopTargetsFor(draft, seat, effect).includes(choice)) {
        throw new Error("The chosen shop cannot be bought with this card.");
      }
      const tile = requireTile(draft.board, choice);
      const state = draft.shopStates[choice];
      if (!tile.shop || !state) throw new Error(`Shop ${choice} not found`);
      const extra = state.extraValue ?? 0;
      const value = shopValue(tile.shop, state.invested, extra);
      const cost = ventureBuyShopCost(tile.shop, state.invested, extra, effect.price);
      const previousOwner = state.owner;
      player.cash -= cost;
      const changes: MoneyChange[] = [{ seat, label: `Venture card · ${card.title}`, amount: -cost }];
      let ownershipLine: string;
      if (previousOwner !== null) {
        const seller = getPlayer(draft, previousOwner);
        const sellerGain = gainCash(seller, cost);
        changes.push({ seat: previousOwner, label: `Sold ${tile.shop.name} to ${player.name}`, amount: sellerGain });
        ownershipLine = `Bought from ${seller.name}, who receives the full ${cost} G price. The Bank takes no cut from a card purchase. Shop expansion step stays ${shopLevel(tile.shop, state.invested)}.`;
      } else {
        ownershipLine = `The shop was unowned. It is now owned by ${player.name} at level ${shopLevel(tile.shop, state.invested)}.`;
      }
      state.owner = seat;
      logEntry(draft, "shop", `“${card.title}”: ${player.name} buys ${tile.shop.name} for ${cost} G (${buyPriceWords(effect.price, value)}).`, {
        lines: [
          `Shop value ${value} G. ${ownershipLine}`,
          ...(tile.districtId
            ? [`${findDistrict(draft.board, tile.districtId)?.name ?? "District"} stock price is now ${calculateStockPrice(draft, tile.districtId)} G.`]
            : []),
        ],
        changes,
      });
      finishTurn(draft);
      return;
    }
    case "invest-capital": {
      if (!choice) {
        logEntry(draft, "venture", `“${card.title}”: ${player.name} declines to invest and keeps their cash.`);
        finishTurn(draft);
        return;
      }
      const tile = requireTile(draft.board, choice);
      const state = draft.shopStates[choice];
      if (!tile.shop || !state || state.owner !== seat) {
        throw new Error("The chosen shop cannot receive this investment.");
      }
      if (effect.fee > 0) {
        player.cash -= effect.fee;
        logEntry(draft, "venture", `“${card.title}”: ${player.name} pays ${effect.fee} G to the Bank for the chance to invest.`, {
          changes: [{ seat, label: `Venture card fee · ${card.title}`, amount: -effect.fee }],
        });
      }
      const bankFunded = effect.bankFunded === true;
      const maxInvestment = bankFunded
        ? Math.min(effect.cap ?? GAME_RULES.investment.turnLimit, shopInvestmentRoom(draft, choice, seat))
        : calculateMaxInvestment(draft, seat, choice);
      if (maxInvestment <= 0) {
        logEntry(draft, "venture", `“${card.title}”: ${tile.shop.name} has no room for more capital, so the investment cannot be made.`);
        finishTurn(draft);
        return;
      }
      draft.phase = "ownShopInvest";
      draft.pending = {
        type: "ownShopInvest",
        tileId: choice,
        maxInvestment,
        origin: "card",
        cardTitle: card.title,
        bankFunded,
      };
      logEntry(draft, "shop", `“${card.title}”: ${bankFunded ? "the Bank may invest" : `${player.name} may invest`} up to ${maxInvestment} G in ${tile.shop.name}.`, {
        lines: [
          bankFunded
            ? `Bank-funded investment: your cash is not reduced. Cap from the card: ${effect.cap ?? GAME_RULES.investment.turnLimit} G.`
            : `Cash after the card fee: ${player.cash} G.`,
          `Shop value ${shopValue(tile.shop, state.invested, state.extraValue ?? 0)} G · level ${shopLevel(tile.shop, state.invested)}.`,
        ],
      });
      return;
    }
    case "gain-stocks-random": {
      const districtId = randomDistrictId(draft);
      const district = findDistrict(draft.board, districtId);
      addShares(player, districtId, effect.shares);
      logEntry(
        draft,
        "venture",
        `“${card.title}”: ${player.name} receives ${effect.shares} shares of ${district?.name ?? districtId} (${calculateStockPrice(draft, districtId)} G each).`,
        { lines: [`Shares now held in ${district?.name ?? districtId}: ${player.shares[districtId] ?? 0}.`] },
      );
      finishTurn(draft);
      return;
    }
    case "gain-stocks-all": {
      const details: string[] = [];
      for (const district of draft.board.districts) {
        addShares(player, district.id, effect.shares);
        details.push(`${district.name}: ${effect.shares} shares at ${calculateStockPrice(draft, district.id)} G`);
      }
      logEntry(draft, "venture", `“${card.title}”: ${player.name} receives ${effect.shares} shares in every district.`, {
        lines: details,
      });
      finishTurn(draft);
      return;
    }
    case "gain-most-valuable-stocks": {
      const districts = draft.board.districts;
      const first = districts[0];
      if (!first) throw new Error("The board has no districts");
      let best = first;
      for (const district of districts) {
        if (calculateStockPrice(draft, district.id) > calculateStockPrice(draft, best.id)) best = district;
      }
      const price = calculateStockPrice(draft, best.id);
      addShares(player, best.id, effect.shares);
      logEntry(
        draft,
        "venture",
        `“${card.title}”: ${player.name} receives ${effect.shares} shares of ${best.name}, the most valuable district at ${price} G each.`,
        { lines: [`Shares now held in ${best.name}: ${player.shares[best.id] ?? 0}.`] },
      );
      finishTurn(draft);
      return;
    }
    case "stock-dividend": {
      const marketValue = sharesMarketValue(draft, seat);
      const amount = Math.floor((marketValue * effect.percent) / 100);
      const gained = gainCash(player, amount);
      logEntry(
        draft,
        "venture",
        `“${card.title}”: ${player.name} takes ${gained} G from the Bank (${effect.percent}% of ${marketValue} G share value).`,
        {
          lines: [
            marketValue > 0
              ? `${effect.percent}% of ${marketValue} G = ${amount} G (rounded down).`
              : "No shares are held, so the payout is 0 G.",
          ],
          changes: gained > 0 ? [{ seat, label: `Venture card · ${card.title}`, amount: gained }] : [],
        },
      );
      finishTurn(draft);
      return;
    }
    case "shift-stock-percent": {
      let districtId: string;
      if (effect.district === "random") {
        districtId = randomDistrictId(draft);
      } else {
        if (!choice) throw new Error("District choice missing for this stock card");
        districtId = choice;
      }
      const district = findDistrict(draft.board, districtId);
      const state = draft.districts[districtId];
      if (!district || !state) throw new Error(`District ${districtId} not found`);
      const before = calculateStockPrice(draft, districtId);
      state.stockModifier = (state.stockModifier ?? 0) + effect.percent;
      const after = calculateStockPrice(draft, districtId);
      const modifier = state.stockModifier;
      logEntry(
        draft,
        "venture",
        `“${card.title}”: ${district.name}'s share price ${effect.percent > 0 ? "rises" : "falls"} by ${Math.abs(effect.percent)}% (${before} G → ${after} G).`,
        {
          lines: [
            `Share price modifier for ${district.name} is now ${modifier >= 0 ? "+" : ""}${modifier}%.`,
          ],
        },
      );
      finishTurn(draft);
      return;
    }
    case "open-stock-buy": {
      logEntry(
        draft,
        "venture",
        `“${card.title}”: ${player.name} may buy shares in one district at ${stockBuyPriceText(effect.pricePercent)}.`,
        {
          lines: [
            `Card price: ${effect.pricePercent}% of the market price. Choose one district and buy 1–${GAME_RULES.stocks.maxSharesPerPurchase} shares, or press Done.`,
          ],
        },
      );
      draft.phase = "stockTrading";
      draft.pending = {
        type: "stockTrading",
        context: "card-stock",
        boughtDistrictId: null,
        pricePercent: effect.pricePercent,
        mode: "buy",
      };
      return;
    }
    case "sell-stock-offer": {
      const heldDistricts = draft.board.districts.filter((district) => (player.shares[district.id] ?? 0) > 0);
      if (heldDistricts.length === 0) {
        logEntry(
          draft,
          "venture",
          `“${card.title}”: ${player.name} owns no stocks, so there is nothing to sell at ${stockBuyPriceText(effect.pricePercent)}.`,
        );
        finishTurn(draft);
        return;
      }
      logEntry(
        draft,
        "venture",
        `“${card.title}”: ${player.name} may sell stocks at ${stockBuyPriceText(effect.pricePercent)}.`,
        {
          lines: [
            `Card price: ${effect.pricePercent}% of the market price. Choose one district and sell 1 share or more, or press Done.`,
            `Districts held: ${heldDistricts.map((district) => `${district.name} (${player.shares[district.id] ?? 0})`).join(", ")}.`,
          ],
        },
      );
      draft.phase = "stockTrading";
      draft.pending = {
        type: "stockTrading",
        context: "card-stock-sell",
        boughtDistrictId: null,
        pricePercent: effect.pricePercent,
        mode: "sell",
      };
      return;
    }
    case "extra-move": {
      let roll: number;
      switch (effect.mode) {
        case "roll":
          roll = rollDie(draft);
          break;
        case "same-roll":
          roll = draft.movement && draft.movement.roll > 0 ? draft.movement.roll : rollDie(draft);
          break;
        case "fixed":
          roll = "amount" in effect && typeof effect.amount === "number" ? effect.amount : 1;
          break;
        case "7-or-8":
          roll = 7 + randomInt(draft.secret as RngHolder, 2);
          break;
      }
      const unit = roll === 1 ? "square" : "squares";
      const label =
        effect.mode === "roll" || effect.mode === "7-or-8"
          ? `${player.name} rolls a ${roll} and moves again (“${card.title}”).`
          : effect.mode === "same-roll"
            ? `${player.name} moves ${roll} more ${unit} at the same pace (“${card.title}”).`
            : `${player.name} moves forward ${roll} more ${unit} (“${card.title}”).`;
      startMoveWithRoll(draft, roll, label, effect.discount ?? null);
      return;
    }
    case "warp": {
      const fee = effect.fee ?? 0;
      if (effect.target === "bank") {
        if (fee > 0 && choice !== "pay") {
          logEntry(
            draft,
            "venture",
            player.cash >= fee
              ? `“${card.title}”: ${player.name} declines to pay ${fee} G and does not zoom.`
              : `“${card.title}”: ${player.name} has only ${player.cash} G and cannot pay the ${fee} G zoom fee.`,
          );
          finishTurn(draft);
          return;
        }
        if (fee > 0) {
          player.cash -= fee;
          logEntry(draft, "venture", `“${card.title}”: ${player.name} pays ${fee} G.`, {
            changes: [{ seat, label: `Zoom fee · ${card.title}`, amount: -fee }],
          });
        }
        const bank = getBankTile(draft.board);
        player.position = bank.id;
        if (draft.movement) draft.movement.path.push(bank.id);
        logEntry(draft, "venture", `“${card.title}”: ${player.name} zooms to the Bank.`);
        resolveBankArrival(draft, seat, "card");
        return;
      }
      if (fee > 0 && !choice) {
        logEntry(
          draft,
          "venture",
          player.cash >= fee
            ? `“${card.title}”: ${player.name} declines to pay ${fee} G and does not zoom.`
            : `“${card.title}”: ${player.name} has only ${player.cash} G and cannot pay the ${fee} G zoom fee.`,
        );
        finishTurn(draft);
        return;
      }
      const allowed = warpTargetsFor(draft, effect.target);
      if (!choice || !allowed.includes(choice)) {
        throw new Error("The chosen tile cannot be reached with this card.");
      }
      if (fee > 0) {
        if (player.cash < fee) throw new Error("The player cannot pay the zoom fee.");
        player.cash -= fee;
        logEntry(draft, "venture", `“${card.title}”: ${player.name} pays ${fee} G.`, {
          changes: [{ seat, label: `Zoom fee · ${card.title}`, amount: -fee }],
        });
      }
      const tile = requireTile(draft.board, choice);
      player.position = tile.id;
      if (draft.movement) draft.movement.path.push(tile.id);
      player.directionChoice = true;
      logEntry(draft, "venture", `“${card.title}”: ${player.name} zooms to ${describeTile(draft, tile.id)}.`, {
        lines:
          tile.type === "bank" ? [] : [`${player.name} may choose direction on their next turn.`],
      });
      resolveLanding(draft, tile);
      return;
    }
    case "choose-direction": {
      const targets = effect.allPlayers ? draft.players.filter((candidate) => !candidate.bankrupt) : [player];
      for (const target of targets) target.directionChoice = true;
      logEntry(
        draft,
        "venture",
        effect.allPlayers
          ? `“${card.title}”: every player may choose direction on their next turn.`
          : `“${card.title}”: ${player.name} may choose direction on their next turn.`,
        effect.allPlayers
          ? { lines: [`Players who choose direction: ${targets.map((target) => target.name).join(", ")}.`] }
          : {},
      );
      finishTurn(draft);
      return;
    }
    case "adjust-fees": {
      const targets = effect.scope === "all" ? draft.players.filter((candidate) => !candidate.bankrupt) : [player];
      for (const target of targets) {
        target.shopFeePercent = effect.percent;
        target.shopFeeFlat = 0;
      }
      const change = effect.percent > 0 ? `${effect.percent}% more` : `${Math.abs(effect.percent)}% less`;
      const until = effect.scope === "all" ? "until each owner's next turn" : "until your next turn";
      logEntry(
        draft,
        "venture",
        `“${card.title}”: ${effect.scope === "all" ? "all shops" : "all of your shops"} charge ${change} ${until}.`,
        { lines: effect.rollAgain ? ["Roll the die and move again after this card."] : [] },
      );
      if (effect.rollAgain) rollAgainForCard(draft, card, player);
      else finishTurn(draft);
      return;
    }
    case "flat-fees": {
      for (const target of draft.players) {
        if (target.bankrupt) continue;
        target.shopFeeFlat = effect.fee;
        target.shopFeePercent = 0;
      }
      logEntry(
        draft,
        "venture",
        `“${card.title}”: every shop charges a flat ${effect.fee} G until each owner's next turn.`,
        { lines: effect.rollAgain ? ["Roll the die and move again after this card."] : [] },
      );
      if (effect.rollAgain) rollAgainForCard(draft, card, player);
      else finishTurn(draft);
      return;
    }
    case "close-all-shops": {
      for (const target of draft.players) {
        if (!target.bankrupt) target.resting = true;
      }
      logEntry(draft, "venture", `“${card.title}”: all shops close until each owner's next turn.`, {
        lines: effect.rollAgain ? ["Roll the die and move again after this card."] : [],
      });
      if (effect.rollAgain) rollAgainForCard(draft, card, player);
      else finishTurn(draft);
      return;
    }
    case "gain-commission": {
      player.commissionPercent = effect.percent;
      logEntry(
        draft,
        "venture",
        `“${card.title}”: ${player.name} earns a ${effect.percent}% commission from the Bank on fees other players pay until the start of their own next turn.`,
      );
      finishTurn(draft);
      return;
    }
    case "close-shops-by-roll": {
      const roll = rollDie(draft);
      if (roll % 2 === 1) {
        player.resting = true;
        logEntry(
          draft,
          "venture",
          `“${card.title}”: ${player.name} rolls a ${roll} (odd), so their own shops close until their next turn.`,
        );
      } else {
        const others = solventSeats(draft).filter((other) => other !== seat);
        for (const otherSeat of others) getPlayer(draft, otherSeat).resting = true;
        logEntry(
          draft,
          "venture",
          `“${card.title}”: ${player.name} rolls a ${roll} (even), so all other shops close until their owners' next turns.`,
          {
            lines: [
              others.length > 0
                ? `Closed shops: ${others.map((other) => getPlayer(draft, other).name).join(", ")}.`
                : "No other players are active.",
            ],
          },
        );
      }
      finishTurn(draft);
      return;
    }
    case "force-others-roll": {
      const others = solventSeats(draft).filter((other) => other !== seat);
      for (const otherSeat of others) getPlayer(draft, otherSeat).forcedRoll = effect.value;
      logEntry(
        draft,
        "venture",
        `“${card.title}”: all other players must roll ${effect.value} on their next turn.`,
        {
          lines: [
            others.length > 0
              ? `Next roll set to ${effect.value} for ${others.map((other) => getPlayer(draft, other).name).join(", ")}.`
              : "No other players are active.",
          ],
        },
      );
      finishTurn(draft);
      return;
    }
    case "warp-others-here": {
      const others = solventSeats(draft).filter((other) => other !== seat);
      for (const otherSeat of others) {
        const other = getPlayer(draft, otherSeat);
        other.position = player.position;
        other.directionChoice = true;
      }
      logEntry(
        draft,
        "venture",
        `“${card.title}”: all other players move to ${describeTile(draft, player.position)}.`,
        {
          lines: [
            others.length > 0
              ? `${others.map((other) => getPlayer(draft, other).name).join(", ")} moved to ${player.name}'s tile. Their landing is not resolved. Each moved player may choose direction next turn.`
              : "No other players are active.",
          ],
        },
      );
      finishTurn(draft);
      return;
    }
  }
}

function resolveShopLanding(draft: GameState, seat: number, tile: BoardTile): void {
  const player = getPlayer(draft, seat);
  const shopState = draft.shopStates[tile.id];
  if (!tile.shop || !shopState || !tile.districtId) throw new Error(`Shop tile ${tile.id} is not configured`);
  const shop = tile.shop;
  const extraValue = shopState.extraValue ?? 0;
  const district = findDistrict(draft.board, tile.districtId);
  const districtName = district?.name ?? "District";
  const totalShops = countDistrictShops(draft, tile.districtId);

  if (shopState.owner === null) {
    const shareValue = sharesMarketValueAll(draft, seat);
    const buyingPower = player.cash + shareValue;
    if (buyingPower < shop.basePrice) {
      logEntry(
        draft,
        "shop",
        `${player.name} lands on ${shop.name} (${districtName}), but ${shop.basePrice} G is more than their ${player.cash} G cash and ${shareValue} G stock value.`,
      );
      finishTurn(draft);
      return;
    }
    logEntry(
      draft,
      "shop",
      `${player.name} lands on ${shop.name} (${districtName}), an unowned shop priced at ${shop.basePrice} G.`,
      {
        lines: [
          `Base fee with one owned shop in ${districtName}: ${calculateFeeAmount(shop, 0, totalShops, 1)} G.`,
          ...(player.cash < shop.basePrice
            ? [`Cash is ${player.cash} G. Stocks worth ${shareValue} G will be sold automatically after purchase to cover the shortfall.`]
            : []),
        ],
      },
    );
    draft.phase = "shopOffer";
    draft.pending = { type: "shopOffer", tileId: tile.id };
    return;
  }

  if (shopState.owner === seat) {
    const maxInvestment = calculateMaxInvestment(draft, seat, tile.id);
    if (maxInvestment <= 0) {
      logEntry(
        draft,
        "shop",
        `${player.name} visits ${shop.name}, but cannot invest right now.`,
        {
          lines: [
            `Value ${shopValue(shop, shopState.invested, extraValue)} G · level ${shopLevel(shop, shopState.invested)} · capital room, cash, or the 999 G turn limit is empty.`,
          ],
        },
      );
      finishTurn(draft);
      return;
    }
    const maxCapital = maxShopInvestment(draft, tile.id, seat);
    const { ownedShops } = districtOwnership(draft, tile.districtId, seat);
    logEntry(
      draft,
      "shop",
      `${player.name} visits ${shop.name} and may invest up to ${maxInvestment} G this turn.`,
      {
        lines: [
          `Value ${shopValue(shop, shopState.invested, extraValue)} G · level ${shopLevel(shop, shopState.invested)} · current fee ${calculateShopFee(draft, tile.id)} G.`,
          `Invested ${shopState.invested} / ${maxCapital} G maximum capital (${ownedShops} of ${totalShops} shops in ${districtName} owned).`,
        ],
      },
    );
    draft.phase = "ownShopInvest";
    draft.pending = { type: "ownShopInvest", tileId: tile.id, maxInvestment, origin: "landing" };
    return;
  }

  const owner = getPlayer(draft, shopState.owner);
  if (owner.resting) {
    logEntry(
      draft,
      "shop",
      `${player.name} lands on ${shop.name}, owned by ${owner.name}, who is resting. No fee is charged.`,
    );
    finishTurn(draft);
    return;
  }

  let fee = calculateShopFee(draft, tile.id);
  let discountLine: string | null = null;
  const landingDiscount = draft.movement?.landingDiscount ?? null;
  if (landingDiscount === "free") {
    discountLine = `Venture card discount: no fee is charged for ${shop.name}.`;
    fee = 0;
    if (draft.movement) draft.movement.landingDiscount = null;
  } else if (landingDiscount === "half") {
    const fullFee = fee;
    fee = Math.floor(fee / 2);
    discountLine = `Venture card discount: fee is halved from ${fullFee} G to ${fee} G.`;
    if (draft.movement) draft.movement.landingDiscount = null;
  }
  const forceCost = forceBuyCostOf(shop, shopState.invested, extraValue);
  const holders = draft.players.map((holder) => ({
    seat: holder.seat,
    shares: holder.shares[tile.districtId as string] ?? 0,
  }));
  const settlement = calculateFeeSettlement(fee, holders, seat);
  const canBuyoutAfterFee = player.cash >= settlement.payerNetCost && player.cash - settlement.payerNetCost >= forceCost;
  const value = shopValue(shop, shopState.invested, extraValue);
  draft.phase = "rivalShop";
  draft.pending = {
    type: "rivalShop",
    tileId: tile.id,
    ownerSeat: owner.seat,
    fee,
    forceBuyCost: forceCost,
  };
  logEntry(
    draft,
    "shop",
    `${player.name} lands on ${shop.name}, owned by ${owner.name} (${districtName}). Fee: ${fee} G. Buyout after the fee: ${forceCost} G.`,
    {
      lines: [
        `Shop value ${value} G · level ${shopLevel(shop, shopState.invested)} · ${districtOwnership(draft, tile.districtId, owner.seat).ownedShops} of ${totalShops} shops owned in ${districtName}.`,
        ...(discountLine ? [discountLine] : []),
        settlement.dividendPool > 0
          ? `The owner receives the full fee. A ${settlement.dividendPool} G dividend (${settlement.dividendPercent}% of the fee) is paid by the Bank to shareholders. Your own dividend is ${settlement.payerDividend} G, so your net cost is ${settlement.payerNetCost} G.`
          : `No dividend is paid. The fee costs ${fee} G.`,
        `Pay the fee first. After paying, you may buy out the shop for ${GAME_RULES.forceBuy.multiplier} × value = ${forceCost} G, or decline.`,
        canBuyoutAfterFee
          ? `Cash ${player.cash} G covers the net fee and the buyout.`
          : `Cash ${player.cash} G does not cover the buyout after the fee. The fee is still required.`,
      ],
    },
  );
}

/** Resolves the landing effect of a tile. Does not run passing effects. */
function resolveLanding(draft: GameState, tile: BoardTile): void {
  const seat = draft.activeSeat;
  const player = getPlayer(draft, seat);

  switch (tile.type) {
    case "warp": {
      if (!tile.warpTo) throw new Error(`Warp tile ${tile.id} has no target`);
      const target = requireTile(draft.board, tile.warpTo);
      player.position = target.id;
      if (draft.movement) draft.movement.path.push(target.id);
      player.directionChoice = true;
      logEntry(
        draft,
        "move",
        `${player.name} lands on the Warp tile and is carried to ${describeTile(draft, target.id)}.`,
        {
          lines: target.type === "bank" ? [] : [`${player.name} may choose direction on their next turn.`],
        },
      );
      resolveLanding(draft, target);
      return;
    }
    case "bank": {
      resolveBankArrival(draft, seat, "land");
      return;
    }
    case "shop": {
      resolveShopLanding(draft, seat, tile);
      return;
    }
    case "suit": {
      if (!tile.suit) return;
      const added = addSuit(player, tile.suit);
      logEntry(
        draft,
        "move",
        added
          ? `${player.name} lands on ${suitLabel(tile.suit)} and collects the ${suitLabel(tile.suit)} suit.`
          : `${player.name} lands on ${suitLabel(tile.suit)}; the ${suitLabel(tile.suit)} suit is already held.`,
      );
      drawVentureCard(draft, seat);
      return;
    }
    case "venture": {
      drawVentureCard(draft, seat);
      return;
    }
    case "broker": {
      logEntry(draft, "bank", `${player.name} visits the Stock Broker. You may buy stock in one district.`, {
        lines: [`Choose one district and buy 1–${GAME_RULES.stocks.maxSharesPerPurchase} shares, or press Done.`],
      });
      draft.phase = "stockTrading";
      draft.pending = { type: "stockTrading", context: "broker", boughtDistrictId: null };
      return;
    }
    case "rest": {
      player.resting = true;
      logEntry(
        draft,
        "move",
        `${player.name} rests at the Rest tile until the start of their next turn. Their shops charge no fees.`,
      );
      finishTurn(draft);
      return;
    }
  }
}

function takeStep(draft: GameState, exitId: string): void {
  const movement = draft.movement;
  if (!movement) throw new Error("takeStep called without a roll");
  const player = getPlayer(draft, draft.activeSeat);
  movement.stepsRemaining -= 1;
  player.position = exitId;
  movement.path.push(exitId);
  const tile = requireTile(draft.board, exitId);

  if (movement.stepsRemaining > 0) {
    // Passing effect.
    if (tile.type === "bank") {
      resolveBankArrival(draft, player.seat, "pass");
      return;
    }
    if (tile.type === "suit" && tile.suit) {
      const added = addSuit(player, tile.suit);
      logEntry(
        draft,
        "move",
        added
          ? `${player.name} passes ${suitLabel(tile.suit)} and collects the ${suitLabel(tile.suit)} suit.`
          : `${player.name} passes ${suitLabel(tile.suit)}; the ${suitLabel(tile.suit)} suit is already held.`,
      );
    }
    // Shop, venture, broker, rest, and warp tiles do nothing when passed.
    return;
  }

  // Final step: landing effect only.
  draft.phase = "moving";
  resolveLanding(draft, tile);
}

/**
 * Continues movement automatically until the player must choose an exit, a pending decision
 * opens, the turn ends, or the game ends.
 */
export function runMovement(draft: GameState, forcedExit?: string): void {
  let forced = forcedExit;
  draft.phase = "moving";
  while (draft.phase === "moving" && draft.movement && draft.movement.stepsRemaining > 0) {
    const player = getPlayer(draft, draft.activeSeat);
    const tile = requireTile(draft.board, player.position);
    const direction = draft.movement?.direction ?? "forward";
    const exits = movementExits(draft.board, tile.id, direction);
    let exitId: string;
    if (forced !== undefined) {
      exitId = forced;
      forced = undefined;
    } else if (exits.length > 1) {
      draft.phase = "awaitExit";
      return;
    } else {
      const otherDirection = direction === "forward" ? "backward" : "forward";
      const exit = exits[0] ?? movementExits(draft.board, tile.id, otherDirection)[0];
      if (!exit) throw new Error(`Tile ${tile.id} has no exit in either direction`);
      exitId = exit;
    }
    takeStep(draft, exitId);
  }
}

/** Starts a roll and advances movement. `roll` is supplied by the seeded generator in actions.ts. */
export function startMoveWithRoll(
  draft: GameState,
  roll: number,
  moveLabel?: string,
  landingDiscount: "free" | "half" | null = null,
): void {
  const player = getPlayer(draft, draft.activeSeat);
  draft.moveSeq += 1;
  draft.movement = {
    seq: draft.moveSeq,
    seat: draft.activeSeat,
    roll,
    stepsTotal: roll,
    stepsRemaining: roll,
    path: [player.position],
    direction: player.heading ?? "forward",
    landingDiscount,
  };
  logEntry(draft, "move", moveLabel ?? `${player.name} rolls a ${roll}.`);
  runMovement(draft);
}

/** Extra-move cards with rollAgain roll once, then start a new move in the player's heading. */
function rollAgainForCard(draft: GameState, card: VentureCard, player: PlayerState): void {
  const roll = rollDie(draft);
  startMoveWithRoll(draft, roll, `${player.name} rolls a ${roll} and moves again (“${card.title}”).`);
}

/** Remaining helper used by tests that need a deterministic die result. */
export function rollDie(draft: GameState): number {
  return randomInt(draft.secret as RngHolder, GAME_RULES.dice.sides) + 1;
}

export { getPlayer, tileDisplayName };

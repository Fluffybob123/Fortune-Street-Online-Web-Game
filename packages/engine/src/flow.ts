import {
  ARCADE_GAMES,
  ARCADE_GAME_LABELS,
  DART_OF_GOLD_ITEMS,
  DART_OF_GOLD_ITEM_META,
  GAME_RULES,
  MEMORY_BLOCK_POOL,
  MEMORY_BLOCK_PRIZE_META,
  PLOT_BUILDINGS,
  ROUND_BLOCK_SYMBOLS,
  ROUND_BLOCK_SYMBOL_META,
  SLIME_LANES,
  SUIT_ORDER,
  VENTURE_CARD_IDS,
  getVentureCard,
  type ArcadeGameId,
  type BoardTile,
  type DartOfGoldItem,
  type MemoryBlockPrize,
  type PlotBuildingId,
  type RoundBlockSymbol,
  type Suit,
  type VentureCard,
} from "@fortune-avenue/shared";
import { randomInt, shuffled, type RngHolder } from "./rng";
import {
  calculateFeeAmount,
  calculateFeeSettlement,
  calculateMaxInvestment,
  calculateNetWorth,
  calculatePlotFee,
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
  isPropertyTile,
  maxShopInvestment,
  movementExits,
  ownedPropertyTiles,
  ownedShopTiles,
  plotBuildingValue,
  propertyDisplayName,
  propertyShop,
  propertyValue,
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
  ArcadePending,
  AuctionKind,
  AuctionPending,
  CardCreditor,
  DebtPending,
  DebtReason,
  GameState,
  LogKind,
  MoneyChange,
  PlayerState,
  SlurpodromeRace,
  VentureChoiceKind,
  VenturePending,
} from "./types";

export type DebtOrigin = {
  reason: DebtReason;
  amountDue: number;
  creditorSeat: number | null;
  tileId: string | null;
  cardTitle: string | null;
  cardCreditors?: CardCreditor[];
  resumeMove?: boolean;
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
  const shop = propertyShop(tile, draft.shopStates[tileId]);
  if (!shop || !tile.districtId) throw new Error(`Tile ${tileId} is not a shop property`);
  const district = findDistrict(draft.board, tile.districtId);
  const shopName = shop.name;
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

/**
 * Pays a fee charged by a built plot. A 3-Star Shop uses the normal district shop fee
 * settlement (including dividends); every other building pays the owner directly with no
 * district dividend. Commission cards still apply to fees other players pay.
 */
export function settleBuildingFee(
  draft: GameState,
  payerSeat: number,
  ownerSeat: number,
  tileId: string,
  fee: number,
): void {
  const tile = requireTile(draft.board, tileId);
  const state = draft.shopStates[tileId];
  if (tile.type !== "plot" || !state || state.owner === null || !state.building) {
    throw new Error(`Tile ${tileId} is not a built plot`);
  }
  if (state.building === "threeStarShop") {
    settleFeePayment(draft, payerSeat, ownerSeat, tileId, fee);
    return;
  }
  const payer = getPlayer(draft, payerSeat);
  const owner = getPlayer(draft, ownerSeat);
  const name = propertyDisplayName(tile, state);
  const changes: MoneyChange[] = [];
  const lines: string[] = [];
  if (fee > 0) {
    payer.cash -= fee;
    changes.push({ seat: payerSeat, label: `Fee for ${name}`, amount: -fee });
    const ownerGain = gainCash(owner, fee);
    if (ownerGain > 0) changes.push({ seat: ownerSeat, label: `Fee for ${name}`, amount: ownerGain });
    for (const receiver of draft.players) {
      if (receiver.seat === payerSeat || receiver.bankrupt) continue;
      const percent = receiver.commissionPercent ?? 0;
      if (percent <= 0) continue;
      const commission = Math.floor((fee * percent) / 100);
      if (commission <= 0) continue;
      const gain = gainCash(receiver, commission);
      if (gain > 0) changes.push({ seat: receiver.seat, label: `Commission (${percent}%) · ${name}`, amount: gain });
      lines.push(`${receiver.name} receives a ${percent}% commission of ${commission} G from the Bank.`);
    }
    lines.unshift(`${owner.name} receives the ${fee} G building fee. No district dividend is paid for this building.`);
  }
  logEntry(
    draft,
    "fee",
    fee > 0
      ? `${payer.name} pays a ${fee} G fee for ${name} to ${owner.name}.`
      : `${payer.name} pays no fee for ${name}.`,
    { lines, changes },
  );
}

export function advanceCheckpointToll(draft: GameState, tileId: string): void {
  const tile = requireTile(draft.board, tileId);
  const state = draft.shopStates[tileId];
  if (tile.type !== "plot" || state?.building !== "checkpoint") return;
  const current = state.toll ?? GAME_RULES.vacantPlot.checkpoint.startToll;
  state.toll = current + GAME_RULES.vacantPlot.checkpoint.tollStep;
}

export function gatherPlayersAtHome(draft: GameState, ownerSeat: number, tileId: string): string[] {
  const owner = getPlayer(draft, ownerSeat);
  const lines: string[] = [];
  for (const other of draft.players) {
    if (other.seat === ownerSeat || other.bankrupt) continue;
    other.position = tileId;
    other.directionChoice = true;
    lines.push(`${other.name} moves to ${owner.name}'s Home and may choose direction next turn.`);
  }
  return lines.length > 0 ? lines : ["No other players are active, so no one moves."];
}

function hasAnyLiquidAsset(state: GameState, seat: number): boolean {
  const player = getPlayer(state, seat);
  if (ownedPropertyTiles(state, seat).length > 0) return true;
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
    ...(origin.cardCreditors ? { cardCreditors: origin.cardCreditors } : {}),
    ...(origin.resumeMove ? { resumeMove: true } : {}),
  };
  const reasonText =
    origin.reason === "fee"
      ? "to cover the shop fee"
      : origin.reason === "buildingFee"
        ? "to cover the building fee"
        : `to cover ${origin.cardTitle ? `“${origin.cardTitle}”` : "the card loss"}`;
  logEntry(
    draft,
    "debt",
    `${player.name} needs ${origin.amountDue} G but has ${player.cash} G. Sell stocks or properties ${reasonText}.`,
    {
      lines: [
        "Sell stocks at the current price or properties for 75% of their value.",
        "If every asset is sold and cash is still short, the player goes bankrupt.",
      ],
    },
  );
}

/** Called after a rival pays a built plot's fee, before the optional buyout. */
export function afterBuildingFeePaid(
  draft: GameState,
  seat: number,
  ownerSeat: number,
  tileId: string,
  fee: number,
): void {
  const tile = requireTile(draft.board, tileId);
  const state = draft.shopStates[tileId];
  if (!state?.building || tile.type !== "plot") {
    finishTurn(draft);
    return;
  }
  if (state.building === "checkpoint") advanceCheckpointToll(draft, tileId);
  if (state.building === "home") {
    const lines = gatherPlayersAtHome(draft, ownerSeat, tileId);
    logEntry(draft, "move", `${getPlayer(draft, ownerSeat).name}'s Home calls every other player to the tile.`, {
      lines: [...lines, "No landing effects resolve from the move."],
    });
  }
  offerRivalBuyout(draft, seat, tileId, fee);
}

function resumeAfterPassDebt(draft: GameState): void {
  if (draft.movement && draft.movement.stepsRemaining > 0) {
    draft.phase = "moving";
    runMovement(draft);
    return;
  }
  finishTurn(draft);
}

function settleDebt(draft: GameState, seat: number, debt: DebtPending): void {
  const player = getPlayer(draft, seat);
  draft.pending = null;
  if (debt.reason === "fee" || debt.reason === "buildingFee") {
    if (debt.creditorSeat === null || debt.tileId === null) {
      throw new Error("Fee debt is missing its creditor or property");
    }
    const tile = requireTile(draft.board, debt.tileId);
    if (debt.reason === "fee") {
      settleFeePayment(draft, seat, debt.creditorSeat, debt.tileId, debt.amountDue);
    } else {
      settleBuildingFee(draft, seat, debt.creditorSeat, debt.tileId, debt.amountDue);
    }
    if (debt.resumeMove) {
      resumeAfterPassDebt(draft);
      return;
    }
    if (debt.reason === "buildingFee" && tile.type === "plot") {
      afterBuildingFeePaid(draft, seat, debt.creditorSeat, debt.tileId, debt.amountDue);
    } else {
      offerRivalBuyout(draft, seat, debt.tileId, debt.amountDue);
    }
    return;
  }
  player.cash -= debt.amountDue;
  const changes: MoneyChange[] = [
    { seat, label: debt.cardTitle ? `Card loss · ${debt.cardTitle}` : "Card loss", amount: -debt.amountDue },
  ];
  const lines = ["The loss is paid in full after selling assets."];
  for (const credit of debt.cardCreditors ?? []) {
    const recipient = getPlayer(draft, credit.seat);
    const gained = gainCash(recipient, credit.amount);
    if (gained > 0) {
      changes.push({
        seat: credit.seat,
        label: debt.cardTitle ? `Venture card · ${debt.cardTitle}` : "Card payment",
        amount: gained,
      });
    }
    lines.push(`${recipient.name} receives ${credit.amount} G.`);
  }
  logEntry(
    draft,
    "venture",
    `“${debt.cardTitle ?? "Loss"}”: ${player.name} pays ${debt.amountDue} G.`,
    { lines, changes },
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
  const isPlotBuilding = tile.type === "plot" && shopState?.building != null;
  if (!isPropertyTile(tile) || !shopState || shopState.owner === null || shopState.owner === seat || (tile.type === "shop" && !tile.shop) || (tile.type === "plot" && !isPlotBuilding)) {
    finishTurn(draft);
    return;
  }
  const value = propertyValue(tile, shopState);
  const cost = value * GAME_RULES.forceBuy.multiplier;
  if (player.cash < cost) {
    finishTurn(draft);
    return;
  }
  const shop = propertyShop(tile, shopState);
  const owner = getPlayer(draft, shopState.owner);
  const name = propertyDisplayName(tile, shopState);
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
    `The fee is paid. ${player.name} may now buy out ${name} from ${owner.name} for ${cost} G, or decline.`,
    {
      lines: [
        shop
          ? `Property value ${value} G · level ${shopLevel(shop, shopState.invested)}. Buyout = ${GAME_RULES.forceBuy.multiplier} × value = ${cost} G.`
          : `Property value ${value} G. Buyout = ${GAME_RULES.forceBuy.multiplier} × value = ${cost} G.`,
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

/** Pays a cost from cash and automatically sells stocks for any shortfall. */
export function payWithAutoStocks(
  draft: GameState,
  player: PlayerState,
  cost: number,
  label: string,
): { lines: string[]; changes: MoneyChange[] } {
  const shortfall = Math.max(0, cost - player.cash);
  const autoSales: { districtId: string; shares: number; price: number; proceeds: number }[] = [];
  if (shortfall > 0) {
    let remaining = shortfall;
    for (const district of draft.board.districts) {
      if (remaining <= 0) break;
      const held = player.shares[district.id] ?? 0;
      if (held <= 0) continue;
      const price = calculateStockPrice(draft, district.id);
      const shares = Math.min(held, Math.ceil(remaining / Math.max(1, price)));
      if (shares <= 0) continue;
      const proceeds = shares * price;
      autoSales.push({ districtId: district.id, shares, price, proceeds });
      remaining -= proceeds;
    }
  }
  player.cash -= cost;
  const changes: MoneyChange[] = [];
  const lines: string[] = [];
  for (const sale of autoSales) {
    const districtName = findDistrict(draft.board, sale.districtId)?.name ?? sale.districtId;
    player.shares[sale.districtId] = (player.shares[sale.districtId] ?? 0) - sale.shares;
    const gained = gainCash(player, sale.proceeds);
    changes.push({
      seat: player.seat,
      label: `Auto-sold ${sale.shares} ${districtName} share${sale.shares === 1 ? "" : "s"}`,
      amount: gained,
    });
    lines.push(`${districtName}: sold ${sale.shares} share${sale.shares === 1 ? "" : "s"} at ${sale.price} G each for ${sale.proceeds} G.`);
  }
  for (const sale of autoSales) {
    if (sale.shares < GAME_RULES.stocks.tradeImpactShares) continue;
    const move = moveStockPrice(draft, sale.districtId, sale.shares, "sell", sale.price);
    if (move) {
      const districtName = findDistrict(draft.board, sale.districtId)?.name ?? sale.districtId;
      lines.push(`${districtName} share price falls from ${move.before} G to ${move.after} G after the 10+ share sale.`);
    }
  }
  if (autoSales.length > 0) {
    const total = autoSales.reduce((sum, sale) => sum + sale.proceeds, 0);
    lines.unshift(`Automatically sold stocks worth ${total} G to help pay ${cost} G for ${label}.`);
  }
  return { lines, changes };
}

export function buildPlotOnTile(
  draft: GameState,
  tileId: string,
  seat: number,
  building: PlotBuildingId,
): void {
  const tile = requireTile(draft.board, tileId);
  if (tile.type !== "plot") throw new Error(`Tile ${tileId} is not a plot`);
  draft.shopStates[tileId] = {
    owner: seat,
    invested: 0,
    extraValue: 0,
    building,
    buildingLevel: 0,
    toll: GAME_RULES.vacantPlot.checkpoint.startToll,
  };
}

export function renovatePlotProperty(
  draft: GameState,
  seat: number,
  tileId: string,
  building: PlotBuildingId,
): { oldName: string; newName: string; refund: number; cost: number } {
  const player = getPlayer(draft, seat);
  const tile = requireTile(draft.board, tileId);
  const state = draft.shopStates[tileId];
  if (tile.type !== "plot" || !state || state.owner !== seat || !state.building) {
    throw new Error(`Plot ${tileId} is not owned by seat ${seat}`);
  }
  const { buildCosts, renovationSalePercent } = GAME_RULES.vacantPlot;
  const oldName = PLOT_BUILDINGS[state.building].name;
  const oldValue = plotBuildingValue(state);
  const refund = Math.floor((oldValue * renovationSalePercent) / 100);
  const cost = buildCosts[building];
  player.cash += refund;
  player.cash -= cost;
  state.building = building;
  state.invested = 0;
  state.extraValue = 0;
  state.buildingLevel = 0;
  state.toll = GAME_RULES.vacantPlot.checkpoint.startToll;
  const newName = PLOT_BUILDINGS[building].name;
  logEntry(draft, "shop", `${player.name} renovates ${oldName} into a ${newName} for ${cost} G.`, {
    lines: [
      `Old building sold to the Bank for ${refund} G (${renovationSalePercent}% of its ${oldValue} G value).`,
      `New building cost ${cost} G. Net cash change: ${refund - cost >= 0 ? "+" : ""}${refund - cost} G.`,
      `Checkpoint toll and Circus level reset on the new building.`,
    ],
    changes: [
      { seat, label: `Sold ${oldName} to the Bank`, amount: refund },
      { seat, label: `Built ${newName}`, amount: -cost },
    ],
  });
  return { oldName, newName, refund, cost };
}

/** Opens the shop-target picker after an owner lands on a Checkpoint or 3-Star Shop. */
export function openInvestTarget(draft: GameState, sourceTileId: string): void {
  const seat = draft.activeSeat;
  const player = getPlayer(draft, seat);
  const source = requireTile(draft.board, sourceTileId);
  const targets = ownedShopTiles(draft, seat).filter((tile) => calculateMaxInvestment(draft, seat, tile.id) > 0);
  if (targets.length === 0) {
    logEntry(
      draft,
      "shop",
      `${player.name} visits ${propertyDisplayName(source, draft.shopStates[sourceTileId])}, but has no owned shop with capital room and cash to invest right now.`,
    );
    finishTurn(draft);
    return;
  }
  draft.phase = "investTarget";
  draft.pending = { type: "investTarget", sourceTileId };
  logEntry(
    draft,
    "shop",
    `${player.name} visits ${propertyDisplayName(source, draft.shopStates[sourceTileId])} and may invest in any shop they own.`,
    { lines: [`Eligible shops: ${targets.map((tile) => propertyDisplayName(tile, draft.shopStates[tile.id])).join(", ")}.`] },
  );
}

type StartAuctionOptions = {
  kind: AuctionKind;
  tileId: string;
  sellerSeat: number;
  startingBid: number;
  cardTitle?: string | null;
  resumePhase?: "awaitDirection" | "awaitRoll";
  resumeDebt?: DebtPending | null;
};

function auctionBidderOrder(draft: GameState, sellerSeat: number): number[] {
  const count = draft.players.length;
  const order: number[] = [];
  for (let offset = 1; offset < count; offset += 1) {
    const seat = (sellerSeat + offset) % count;
    if (!draft.players[seat]?.bankrupt) order.push(seat);
  }
  return order;
}

export function startAuction(draft: GameState, options: StartAuctionOptions): void {
  const tile = requireTile(draft.board, options.tileId);
  const state = draft.shopStates[options.tileId];
  const name = propertyDisplayName(tile, state);
  const bidders = auctionBidderOrder(draft, options.sellerSeat);
  const pending: AuctionPending = {
    type: "auction",
    kind: options.kind,
    tileId: options.tileId,
    sellerSeat: options.sellerSeat,
    startingBid: options.startingBid,
    currentBid: options.startingBid,
    highBidderSeat: null,
    activeBidders: bidders,
    currentBidderSeat: bidders[0] ?? null,
    ...(options.cardTitle ? { cardTitle: options.cardTitle } : {}),
    ...(options.resumePhase ? { resumePhase: options.resumePhase } : {}),
    ...(options.resumeDebt ? { resumeDebt: options.resumeDebt } : {}),
  };
  const contextText =
    options.kind === "voluntary"
      ? `${getPlayer(draft, options.sellerSeat).name} puts ${name} up for auction.`
      : options.kind === "card"
        ? `“${options.cardTitle ?? "Forced Auction"}”: ${getPlayer(draft, options.sellerSeat).name} must auction ${name}.`
        : `Foreclosure auction: ${name} is offered to the highest bidder for the Bank.`;
  logEntry(draft, "shop", contextText, {
    lines: [
      `Starting bid: ${options.startingBid} G. Bids rise in ${GAME_RULES.auction.bidIncrement} G steps.`,
      bidders.length > 0
        ? `Bidders in order: ${bidders.map((seat) => getPlayer(draft, seat).name).join(", ")}.`
        : "No other solvent player can bid.",
      options.kind === "debt"
        ? "The winning bid is paid to the Bank. If no one bids, the property stays unowned at its base state."
        : "The winner pays the seller. If no one bids, the Bank buys it at the starting bid and it resets to its base state.",
    ],
  });
  if (bidders.length === 0) {
    finalizeAuction(draft, pending, null);
    return;
  }
  draft.phase = "auction";
  draft.pending = pending;
  draft.activeSeat = bidders[0] as number;
  logEntry(
    draft,
    "turn",
    `${getPlayer(draft, bidders[0] as number).name} may bid ${options.startingBid + GAME_RULES.auction.bidIncrement} G or pass.`,
  );
}

export function finalizeAuction(
  draft: GameState,
  pending: AuctionPending,
  winnerSeat: number | null,
): void {
  const tile = requireTile(draft.board, pending.tileId);
  const seller = getPlayer(draft, pending.sellerSeat);
  const name = propertyDisplayName(tile, draft.shopStates[pending.tileId]);
  draft.pending = null;
  draft.activeSeat = pending.sellerSeat;
  const changes: MoneyChange[] = [];
  if (winnerSeat !== null) {
    const buyer = getPlayer(draft, winnerSeat);
    const price = pending.currentBid;
    const payment = payWithAutoStocks(draft, buyer, price, name);
    if (payment.lines.length > 0) {
      logEntry(draft, "stock", `${buyer.name} sells stocks to cover the ${price} G winning bid.`, { lines: payment.lines, changes: payment.changes });
    }
    draft.shopStates[pending.tileId] = { ...(draft.shopStates[pending.tileId] ?? { owner: null, invested: 0 }), owner: winnerSeat };
    changes.push({ seat: winnerSeat, label: `Auction purchase · ${name}`, amount: -price });
    if (pending.kind !== "debt") {
      const gained = gainCash(seller, price);
      changes.push({ seat: seller.seat, label: `Auction sale · ${name}`, amount: gained });
    }
    const headline =
      pending.kind === "voluntary"
        ? `${buyer.name} wins ${name} at auction for ${price} G.`
        : pending.kind === "card"
          ? `“${pending.cardTitle ?? "Forced Auction"}”: ${buyer.name} wins ${name} for ${price} G.`
          : `Foreclosure auction: ${buyer.name} buys ${name} for ${price} G for the Bank.`;
    logEntry(draft, "shop", headline, {
      lines: [
        pending.kind === "debt"
          ? `The winning bid of ${price} G goes to the Bank.`
          : `${seller.name} receives the full ${price} G winning bid.`,
        tile.districtId
          ? `${findDistrict(draft.board, tile.districtId)?.name ?? "District"} share price is now ${calculateStockPrice(draft, tile.districtId)} G.`
          : `Property value is ${propertyValue(tile, draft.shopStates[pending.tileId])} G.`,
      ],
      changes,
    });
  } else if (pending.kind !== "debt") {
    const startingBid = pending.startingBid;
    const gained = gainCash(seller, startingBid);
    changes.push({ seat: seller.seat, label: `Bank purchase · ${name}`, amount: gained });
    resetPropertyState(draft, pending.tileId);
    logEntry(
      draft,
      "shop",
      pending.kind === "card"
        ? `“${pending.cardTitle ?? "Forced Auction"}”: no one bids, so the Bank buys ${name} for ${startingBid} G.`
        : `No one bids for ${name}, so the Bank buys it for ${startingBid} G.`,
      {
        lines: [`The property resets to its base state. ${seller.name} receives ${startingBid} G.`],
        changes,
      },
    );
  } else {
    logEntry(draft, "shop", `No one bids for ${name} at foreclosure. It stays unowned at its base state.`);
  }

  if (pending.resumeDebt) {
    draft.phase = "debt";
    draft.pending = pending.resumeDebt;
    draft.activeSeat = pending.sellerSeat;
    checkDebtStatus(draft, pending.sellerSeat);
    return;
  }
  if (pending.kind === "card") {
    draft.activeSeat = pending.sellerSeat;
    finishTurn(draft);
    return;
  }
  draft.activeSeat = pending.sellerSeat;
  draft.phase = pending.resumePhase ?? "awaitRoll";
}

export function placeAuctionBid(draft: GameState, seat: number): void {
  const pending = draft.pending;
  if (!pending || pending.type !== "auction" || pending.currentBidderSeat !== seat) {
    throw new Error("It is not this seat's turn to bid");
  }
  const tile = requireTile(draft.board, pending.tileId);
  const name = propertyDisplayName(tile, draft.shopStates[pending.tileId]);
  pending.currentBid = pending.currentBid + GAME_RULES.auction.bidIncrement;
  pending.highBidderSeat = seat;
  const bidder = getPlayer(draft, seat);
  logEntry(draft, "shop", `${bidder.name} bids ${pending.currentBid} G for ${name}.`);
  if (pending.activeBidders.length <= 1) {
    finalizeAuction(draft, pending, seat);
    return;
  }
  const index = pending.activeBidders.indexOf(seat);
  const next = pending.activeBidders[(index + 1) % pending.activeBidders.length] as number;
  pending.currentBidderSeat = next;
  draft.activeSeat = next;
  logEntry(
    draft,
    "turn",
    `${getPlayer(draft, next).name} may bid ${pending.currentBid + GAME_RULES.auction.bidIncrement} G or pass.`,
  );
}

export function passAuction(draft: GameState, seat: number): void {
  const pending = draft.pending;
  if (!pending || pending.type !== "auction" || pending.currentBidderSeat !== seat) {
    throw new Error("It is not this seat's turn to bid");
  }
  const tile = requireTile(draft.board, pending.tileId);
  const name = propertyDisplayName(tile, draft.shopStates[pending.tileId]);
  logEntry(draft, "shop", `${getPlayer(draft, seat).name} passes on ${name}.`);
  const index = pending.activeBidders.indexOf(seat);
  if (index >= 0) pending.activeBidders.splice(index, 1);
  if (pending.activeBidders.length === 0) {
    finalizeAuction(draft, pending, null);
    return;
  }
  if (
    pending.highBidderSeat !== null &&
    pending.activeBidders.length === 1 &&
    pending.activeBidders[0] === pending.highBidderSeat
  ) {
    finalizeAuction(draft, pending, pending.highBidderSeat);
    return;
  }
  const next = pending.activeBidders[index % pending.activeBidders.length] as number;
  pending.currentBidderSeat = next;
  draft.activeSeat = next;
  logEntry(
    draft,
    "turn",
    `${getPlayer(draft, next).name} may bid ${pending.currentBid + GAME_RULES.auction.bidIncrement} G or pass.`,
  );
}

/** Debt sale of a shop: seller gets 75%, the Bank auctions the base shop, then debt continues. */
export function forecloseShopForDebt(draft: GameState, seat: number, tileId: string): void {
  const pending = draft.pending;
  if (!pending || pending.type !== "debt") throw new Error("No debt is open");
  const player = getPlayer(draft, seat);
  const tile = requireTile(draft.board, tileId);
  const state = draft.shopStates[tileId];
  if (tile.type !== "shop" || !tile.shop || !state || state.owner !== seat) {
    throw new Error(`Shop ${tileId} is not owned by seat ${seat}`);
  }
  const value = shopValue(tile.shop, state.invested, state.extraValue ?? 0);
  const sale = Math.floor((value * GAME_RULES.auction.forcedSalePercent) / 100);
  const name = tile.shop.name;
  resetPropertyState(draft, tileId);
  gainCash(player, sale);
  logEntry(draft, "shop", `${player.name} sells ${name} to the Bank for ${sale} G (75% of its ${value} G value) to cover a debt.`, {
    lines: [`${name} resets to its base state and is auctioned. The Bank keeps the winning bid.`],
    changes: [{ seat, label: `Debt sale · ${name}`, amount: sale }],
  });
  startAuction(draft, {
    kind: "debt",
    tileId,
    sellerSeat: seat,
    startingBid: tile.shop.basePrice,
    resumeDebt: pending,
  });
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
/** Clears a property tile back to its base state (unowned shop or vacant plot). */
export function resetPropertyState(draft: GameState, tileId: string): void {
  const tile = requireTile(draft.board, tileId);
  if (tile.type === "plot") {
    draft.shopStates[tileId] = {
      owner: null,
      invested: 0,
      extraValue: 0,
      building: null,
      buildingLevel: 0,
      toll: GAME_RULES.vacantPlot.checkpoint.startToll,
    };
  } else {
    draft.shopStates[tileId] = { owner: null, invested: 0 };
  }
}

/** Sells a shop or plot building back to the Bank while in debt. Caller has validated ownership. */
export function liquidateShop(draft: GameState, seat: number, tileId: string): void {
  const player = getPlayer(draft, seat);
  const tile = requireTile(draft.board, tileId);
  const state = draft.shopStates[tileId];
  if (!state || state.owner !== seat) throw new Error(`Property ${tileId} is not owned by seat ${seat}`);
  const ratio = GAME_RULES.sale.numerator / GAME_RULES.sale.denominator;
  if (tile.type === "plot") {
    if (!state.building) throw new Error(`Plot ${tileId} has no building to sell`);
    const name = propertyDisplayName(tile, state);
    const value = plotBuildingValue(state);
    const sale = Math.floor(value * ratio);
    resetPropertyState(draft, tileId);
    gainCash(player, sale);
    logEntry(
      draft,
      "shop",
      `${player.name} sells ${name} back to the Bank for ${sale} G (75% of its ${value} G value).`,
      {
        lines: [`${name} is removed and the tile becomes a vacant plot.`],
        changes: [{ seat, label: `Sold ${name} to the bank`, amount: sale }],
      },
    );
    checkDebtStatus(draft, seat);
    return;
  }
  const district = tile.districtId ? findDistrict(draft.board, tile.districtId) : undefined;
  if (!tile.shop) throw new Error(`Shop ${tileId} is not owned by seat ${seat}`);
  const extraValue = state.extraValue ?? 0;
  const value = shopValue(tile.shop, state.invested, extraValue);
  const sale = shopSaleValue(tile.shop, state.invested, extraValue);
  const levelBefore = shopLevel(tile.shop, state.invested);
  resetPropertyState(draft, tileId);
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
    if (!isPropertyTile(tile)) continue;
    const state = draft.shopStates[tile.id];
    if (state?.owner === seat) {
      resetPropertyState(draft, tile.id);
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
    `Properties reset to unowned and stocks are lost (${shopsCleared} propert${shopsCleared === 1 ? "y" : "ies"}, ${sharesCleared} share${sharesCleared === 1 ? "" : "s"} cleared).`,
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
    case "auction-shop": {
      choiceKind = "shop";
      options = ownedPropertyTiles(draft, seat).map((tile) => tile.id);
      break;
    }
    case "invest-capital": {
      optional = true;
      choiceKind = "shop";
      options = owned
        .filter((tile) => {
          const state = draft.shopStates[tile.id];
          if (!state || !propertyShop(tile, state)) return false;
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
  const shop = propertyShop(tile, state);
  if (!shop || !state) return null;
  const extra = state.extraValue ?? 0;
  const before = shopValue(shop, state.invested, extra);
  const after = Math.max(1, Math.round((before * (100 + percent)) / 100));
  state.extraValue = extra + (after - before);
  return { tileId, name: propertyDisplayName(tile, state), before, after };
}

function shrinkShop(draft: GameState, tileId: string, percent: number): ShopValueChange | null {
  const tile = requireTile(draft.board, tileId);
  const state = draft.shopStates[tileId];
  const shop = propertyShop(tile, state);
  if (!shop || !state) return null;
  const extra = state.extraValue ?? 0;
  const before = shopValue(shop, state.invested, extra);
  const after = Math.max(1, Math.round((before * (100 - percent)) / 100));
  state.extraValue = extra + (after - before);
  return { tileId, name: propertyDisplayName(tile, state), before, after };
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
    const state = draft.shopStates[tile.id];
    if (!state || !propertyShop(tile, state) || state.owner === null) continue;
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

function firstPlaceSeats(draft: GameState): number[] {
  const seats = solventSeats(draft);
  const worths = seats.map((seat) => calculateNetWorth(draft, seat));
  const best = Math.max(...worths);
  return seats.filter((_, index) => worths[index] === best);
}

function lastPlaceSeats(draft: GameState): number[] {
  const seats = solventSeats(draft);
  const worths = seats.map((seat) => calculateNetWorth(draft, seat));
  const worst = Math.min(...worths);
  return seats.filter((_, index) => worths[index] === worst);
}

function randomTileIdExcept(draft: GameState, excludeId: string): string {
  const tiles = draft.board.tiles.filter((tile) => tile.id !== excludeId);
  if (tiles.length === 0) return excludeId;
  const picked = tiles[randomInt(draft.secret as RngHolder, tiles.length)];
  return picked ? picked.id : excludeId;
}

/** Moves ready cash from other seats to the active player, limited to each payer's cash. */
function collectFromSeats(
  draft: GameState,
  seat: number,
  targets: number[],
  amountFor: (target: PlayerState) => number,
  label: string,
): { changes: MoneyChange[]; lines: string[]; total: number } {
  const player = getPlayer(draft, seat);
  const changes: MoneyChange[] = [];
  const lines: string[] = [];
  let total = 0;
  for (const targetSeat of targets) {
    const target = getPlayer(draft, targetSeat);
    const due = Math.max(0, amountFor(target));
    const paid = Math.min(target.cash, due);
    if (paid > 0) {
      target.cash -= paid;
      const gained = gainCash(player, paid);
      total += gained;
      changes.push({ seat: targetSeat, label, amount: -paid });
      if (gained > 0) changes.push({ seat, label, amount: gained });
    }
    lines.push(`${target.name} pays ${paid} G${paid < due ? " (all of their ready cash)" : ""}.`);
  }
  return { changes, lines, total };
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

type ArcadeStartOptions = { arcadeTileId?: string | null; cardTitle?: string | null };

function requireArcadePending(draft: GameState, game?: ArcadeGameId, stage?: ArcadePending["stage"]): ArcadePending {
  const pending = draft.pending;
  if (
    draft.phase !== "arcade" ||
    !pending ||
    pending.type !== "arcade" ||
    (game !== undefined && pending.game !== game) ||
    (stage !== undefined && pending.stage !== stage)
  ) {
    throw new Error("That arcade action is not available.");
  }
  return pending;
}

function mostValuableDistrictId(draft: GameState): string {
  const districts = draft.board.districts;
  const first = districts[0];
  if (!first) throw new Error("The board has no districts");
  let best = first;
  let bestPrice = calculateStockPrice(draft, best.id);
  for (const district of districts.slice(1)) {
    const price = calculateStockPrice(draft, district.id);
    if (price > bestPrice) {
      best = district;
      bestPrice = price;
    }
  }
  return best.id;
}

/** All winning three-in-a-row lines on a completed 3 × 3 Round the Blocks grid. */
export function findRoundBlockWins(rows: readonly RoundBlockSymbol[][]): { symbol: RoundBlockSymbol; line: number }[] {
  const cells = rows.flat();
  if (cells.length !== 9) return [];
  const lines: readonly [number, number, number][] = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
  ];
  const wins: { symbol: RoundBlockSymbol; line: number }[] = [];
  lines.forEach(([a, b, c], line) => {
    const first = cells[a];
    if (first && cells[b] === first && cells[c] === first) wins.push({ symbol: first, line });
  });
  return wins;
}

/** Draws one row of three Round the Blocks symbols from the seeded generator. */
export function drawRoundBlockRow(draft: GameState): RoundBlockSymbol[] {
  const rng = draft.secret as RngHolder;
  return Array.from({ length: GAME_RULES.arcade.roundTheBlocks.columns }, () => {
    const symbol = ROUND_BLOCK_SYMBOLS[randomInt(rng, ROUND_BLOCK_SYMBOLS.length)];
    if (!symbol) throw new Error("Round the Blocks has no symbols");
    return symbol;
  });
}

/** Starts an arcade visit (landing or venture card), playing queued games in order. */
export function startArcade(draft: GameState, games: readonly ArcadeGameId[], options: ArcadeStartOptions = {}): void {
  const [first, ...rest] = games;
  draft.pending = null;
  draft.secret.arcadeBlocks = null;
  if (!first) {
    finishTurn(draft);
    return;
  }
  startArcadeGame(draft, first, rest, options);
}

function startArcadeGame(
  draft: GameState,
  game: ArcadeGameId,
  queue: ArcadeGameId[],
  options: ArcadeStartOptions,
): void {
  const turnSeat = draft.activeSeat;
  const player = getPlayer(draft, turnSeat);
  draft.phase = "arcade";
  const base = {
    type: "arcade" as const,
    game,
    turnSeat,
    arcadeTileId: options.arcadeTileId ?? null,
    cardTitle: options.cardTitle ?? null,
    queue,
  };
  draft.secret.arcadeBlocks = null;
  switch (game) {
    case "roundTheBlocks": {
      draft.pending = { ...base, stage: "spin", rows: [] };
      logEntry(draft, "arcade", `${player.name} plays Round the Blocks.`, {
        lines: [
          "Stop three rows of three symbols. Any of the 8 lines of three matching symbols pays.",
          "Lantern = 50 G × level · Lucky 7 = 500 G × level · Stock = 5 × level shares · Suit Yourself = 1 card · Warp = warp to any tile.",
        ],
      });
      break;
    }
    case "memoryBlock": {
      draft.secret.arcadeBlocks = shuffled(MEMORY_BLOCK_POOL, draft.secret as RngHolder);
      draft.pending = { ...base, stage: "choose" };
      logEntry(draft, "arcade", `${player.name} plays Memory Block.`, {
        lines: [
          `Choose 1 of ${GAME_RULES.arcade.memoryBlock.blockCount} ? Blocks.`,
          "Prizes: Shop Boost +10% · Coin 50 G × level · Suit Yourself · 10 Blue Chip shares · Market Dip −5%.",
        ],
      });
      break;
    }
    case "dartOfGold": {
      draft.pending = { ...base, stage: "dart-item" };
      logEntry(draft, "arcade", `${player.name} plays Dart of Gold.`, {
        lines: [
          "Throw two darts: the first picks an item, the second picks a player or everyone.",
          "Items: Coin 10 G × level · Three Coins 30 G × level · Chest 100 G × level · 10 Stock shares · Shop Boost +5% · Market Dip −5%.",
        ],
      });
      break;
    }
    case "slurpodrome": {
      const { minChests, maxChests, slimeCount } = GAME_RULES.arcade.slurpodrome;
      const rng = draft.secret as RngHolder;
      const slimeChests = Array.from({ length: slimeCount }, () => minChests + randomInt(rng, maxChests - minChests + 1));
      const choosers = [turnSeat];
      for (let offset = 1; offset < draft.players.length; offset += 1) {
        const seat = (turnSeat + offset) % draft.players.length;
        if (!draft.players[seat]?.bankrupt) choosers.push(seat);
      }
      draft.pending = {
        ...base,
        stage: "pick-slime",
        slimeChests,
        slimeChoosers: choosers,
        slimeChooserIndex: 0,
        slimePicks: Array.from({ length: draft.players.length }, () => null),
      };
      logEntry(draft, "arcade", `${player.name} plays Slurpodrome.`, {
        lines: [
          `Each player backs 1 of ${slimeCount} slimes, starting with ${player.name}.`,
          "Every coin chest pays its backer 20 G. The backer of the winning slime gets 100 G × their level.",
        ],
      });
      break;
    }
  }
}

function applyMemoryBlockPrize(draft: GameState, pending: ArcadePending, seat: number, prize: MemoryBlockPrize): void {
  const player = getPlayer(draft, seat);
  const meta = MEMORY_BLOCK_PRIZE_META[prize];
  const lines: string[] = [meta.rule];
  const changes: MoneyChange[] = [];
  switch (prize) {
    case "growth": {
      const { growPercent } = GAME_RULES.arcade.memoryBlock;
      const shopChanges = changeShops(draft, ownedShopTiles(draft, seat), growPercent, "grow");
      lines.push(
        shopChanges.length > 0
          ? `Total value change: +${netValueChange(shopChanges)} G. ${changeDetailLines(shopChanges).join(" ")}`
          : "No owned shops are affected.",
      );
      break;
    }
    case "crash": {
      const { shrinkPercent } = GAME_RULES.arcade.memoryBlock;
      const shopChanges = changeShops(draft, ownedShopTiles(draft, seat), shrinkPercent, "shrink");
      lines.push(
        shopChanges.length > 0
          ? `Total value change: ${netValueChange(shopChanges)} G. ${changeDetailLines(shopChanges).join(" ")}`
          : "No owned shops are affected.",
      );
      break;
    }
    case "coin": {
      const total = GAME_RULES.arcade.memoryBlock.coinGoldPerLevel * player.level;
      const gained = gainCash(player, total);
      if (gained > 0) changes.push({ seat, label: "Arcade · Memory Block", amount: gained });
      lines.push(`${GAME_RULES.arcade.memoryBlock.coinGoldPerLevel} G × level ${player.level} = ${total} G.`);
      break;
    }
    case "suit": {
      const before = player.suitYourself ?? 0;
      if (before < 9) {
        player.suitYourself = before + 1;
        lines.push(`Suit Yourself cards: ${player.suitYourself}.`);
      } else {
        lines.push("Already at the 9-card limit, so no card is added.");
      }
      break;
    }
    case "stocks": {
      const { mostValuableShares } = GAME_RULES.arcade.memoryBlock;
      const districtId = mostValuableDistrictId(draft);
      const district = findDistrict(draft.board, districtId);
      addShares(player, districtId, mostValuableShares);
      lines.push(`${district?.name ?? districtId}: +${mostValuableShares} shares at ${calculateStockPrice(draft, districtId)} G each.`);
      break;
    }
  }
  logEntry(draft, "arcade", `${player.name} opens a Memory Block and finds ${meta.name}.`, { lines, changes });
  pending.resultTitle = `Memory Block · ${meta.name}`;
  pending.resultLines = lines;
}

function resolveRoundTheBlocks(draft: GameState, pending: ArcadePending): void {
  const player = getPlayer(draft, pending.turnSeat);
  const wins = findRoundBlockWins(pending.rows ?? []);
  const counts = new Map<RoundBlockSymbol, number>();
  for (const win of wins) counts.set(win.symbol, (counts.get(win.symbol) ?? 0) + 1);
  const lines: string[] = [];
  const changes: MoneyChange[] = [];
  let hasWarp = false;
  if (wins.length === 0) lines.push("No three matching symbols lined up. No prize is paid.");
  const { lanternGoldPerLevel, sevenGoldPerLevel, stockSharesPerLevel, suitYourselfPerLine } = GAME_RULES.arcade.roundTheBlocks;
  for (const symbol of ROUND_BLOCK_SYMBOLS) {
    const count = counts.get(symbol) ?? 0;
    if (count === 0) continue;
    const meta = ROUND_BLOCK_SYMBOL_META[symbol];
    if (symbol === "lantern" || symbol === "seven") {
      const perLevel = symbol === "lantern" ? lanternGoldPerLevel : sevenGoldPerLevel;
      const total = count * perLevel * player.level;
      const gained = gainCash(player, total);
      if (gained > 0) changes.push({ seat: player.seat, label: "Arcade · Round the Blocks", amount: gained });
      lines.push(`${count} ${meta.name} line${count === 1 ? "" : "s"}: ${count} × ${perLevel} G × level ${player.level} = ${total} G.`);
    } else if (symbol === "stock") {
      const shares = count * stockSharesPerLevel * player.level;
      const districtId = mostValuableDistrictId(draft);
      const district = findDistrict(draft.board, districtId);
      addShares(player, districtId, shares);
      lines.push(
        `${count} Stock line${count === 1 ? "" : "s"}: ${count} × ${stockSharesPerLevel} × level ${player.level} = ${shares} shares of ${district?.name ?? districtId} at ${calculateStockPrice(draft, districtId)} G each.`,
      );
    } else if (symbol === "suit") {
      const before = player.suitYourself ?? 0;
      const wanted = count * suitYourselfPerLine;
      const added = Math.min(wanted, Math.max(0, 9 - before));
      player.suitYourself = before + added;
      lines.push(
        added < wanted
          ? `${count} Suit Yourself line${count === 1 ? "" : "s"}: ${added} card${added === 1 ? "" : "s"} received (limit 9; ${wanted - added} not received).`
          : `${count} Suit Yourself line${count === 1 ? "" : "s"}: ${added} Suit Yourself card${added === 1 ? "" : "s"} received (now ${player.suitYourself}).`,
      );
    } else {
      hasWarp = true;
      lines.push(`${count} Warp line${count === 1 ? "" : "s"}: choose any tile to warp to.`);
    }
  }
  pending.resultTitle =
    wins.length === 0
      ? "Round the Blocks · No winning line"
      : `Round the Blocks · ${wins.length} winning line${wins.length === 1 ? "" : "s"}`;
  pending.resultLines = lines;
  logEntry(
    draft,
    "arcade",
    `${player.name} finishes Round the Blocks${wins.length > 0 ? ` with ${wins.length} winning line${wins.length === 1 ? "" : "s"}` : ""}.`,
    { lines, changes },
  );
  pending.stage = hasWarp ? "warp" : "result";
}

/** Stops the next row of Round the Blocks. The third stop resolves all winning lines. */
export function stopArcadeRound(draft: GameState): void {
  const pending = requireArcadePending(draft, "roundTheBlocks", "spin");
  const player = getPlayer(draft, pending.turnSeat);
  const row = drawRoundBlockRow(draft);
  const rows = [...(pending.rows ?? []), row];
  pending.rows = rows;
  const names = row.map((symbol) => ROUND_BLOCK_SYMBOL_META[symbol].name).join(" · ");
  logEntry(draft, "arcade", `${player.name} stops row ${rows.length} of Round the Blocks: ${names}.`);
  if (rows.length >= GAME_RULES.arcade.roundTheBlocks.rows) resolveRoundTheBlocks(draft, pending);
}

export function chooseArcadeOption(draft: GameState, choice: number): void {
  const pending = draft.pending;
  if (!pending || pending.type !== "arcade" || draft.phase !== "arcade") {
    throw new Error("That arcade choice is not available.");
  }
  if (pending.game === "memoryBlock" && pending.stage === "choose") {
    const blocks = draft.secret.arcadeBlocks;
    if (!blocks || !Number.isInteger(choice) || choice < 0 || choice >= blocks.length) {
      throw new Error("That Memory Block is not available.");
    }
    const prize = blocks[choice] as MemoryBlockPrize;
    pending.chosenBlock = choice;
    draft.secret.arcadeBlocks = null;
    applyMemoryBlockPrize(draft, pending, pending.turnSeat, prize);
    pending.stage = "result";
    return;
  }
  if (pending.game === "slurpodrome" && pending.stage === "pick-slime") {
    const choosers = pending.slimeChoosers ?? [];
    const chooserSeat = choosers[pending.slimeChooserIndex ?? 0];
    if (chooserSeat === undefined || chooserSeat !== draft.activeSeat) {
      throw new Error("It is not your turn to choose a slime.");
    }
    const picks = [...(pending.slimePicks ?? Array.from({ length: draft.players.length }, () => null))];
    if (
      !Number.isInteger(choice) ||
      choice < 0 ||
      choice >= GAME_RULES.arcade.slurpodrome.slimeCount ||
      picks.includes(choice)
    ) {
      throw new Error("Choose an unclaimed slime lane.");
    }
    picks[chooserSeat] = choice;
    pending.slimePicks = picks;
    const lane = SLIME_LANES[choice];
    const chests = pending.slimeChests?.[choice] ?? 0;
    logEntry(draft, "arcade", `${getPlayer(draft, chooserSeat).name} backs ${lane?.name ?? `Slime ${choice + 1}`} (${chests} chest${chests === 1 ? "" : "s"}).`);
    const nextIndex = (pending.slimeChooserIndex ?? 0) + 1;
    if (nextIndex < choosers.length) {
      pending.slimeChooserIndex = nextIndex;
      draft.activeSeat = choosers[nextIndex] as number;
      return;
    }
    resolveSlurpodromePicks(draft, pending);
    return;
  }
  throw new Error("That arcade choice is not available.");
}

function simulateSlurpodromeRace(draft: GameState, slimeChests: readonly number[]): SlurpodromeRace {
  const rng = draft.secret as RngHolder;
  const { trackLength, rockbombDenominator } = GAME_RULES.arcade.slurpodrome;
  const lanes = slimeChests.map((chests, slime) => {
    const chestPositions = Array.from({ length: chests }, (_, index) =>
      Math.max(1, Math.round(((index + 1) * trackLength) / (chests + 1))),
    );
    return {
      slime,
      chests,
      coins: 0,
      knockedOut: false,
      progress: 0,
      winner: false,
      speed: 1,
      opened: 0,
      chestPositions,
    };
  });
  let winnerSlime = -1;
  for (let tick = 0; tick < 100 && winnerSlime < 0 && lanes.some((lane) => !lane.knockedOut); tick += 1) {
    for (const lane of lanes) {
      if (lane.knockedOut) continue;
      lane.progress += lane.speed;
      while (lane.opened < lane.chestPositions.length && lane.progress >= (lane.chestPositions[lane.opened] as number)) {
        lane.opened += 1;
        const chestRoll = randomInt(rng, 4);
        if (chestRoll === 0) lane.coins += 1;
        else if (chestRoll === 2) {
          lane.knockedOut = true;
          break;
        } else if (chestRoll === 3) lane.speed += 1;
      }
      if (lane.knockedOut) continue;
      if (lane.progress >= trackLength) {
        lane.winner = true;
        winnerSlime = lane.slime;
        break;
      }
      if (randomInt(rng, rockbombDenominator) === 0) lane.knockedOut = true;
    }
  }
  if (winnerSlime < 0) {
    // All slimes were knocked out or the tick limit was reached: the furthest slime wins.
    const winner = [...lanes].sort((a, b) => b.progress - a.progress || a.slime - b.slime)[0];
    if (winner) {
      winner.winner = true;
      winnerSlime = winner.slime;
    }
  }
  return {
    winnerSlime,
    slimes: lanes.map(({ slime, chests, coins, knockedOut, progress, winner }) => ({
      slime,
      chests,
      coins,
      knockedOut,
      progress,
      winner,
    })),
  };
}

function resolveSlurpodromePicks(draft: GameState, pending: ArcadePending): void {
  const slimeChests = pending.slimeChests ?? [];
  const race = simulateSlurpodromeRace(draft, slimeChests);
  pending.race = race;
  draft.activeSeat = pending.turnSeat;
  const picks = pending.slimePicks ?? [];
  const winnerLane = SLIME_LANES[race.winnerSlime];
  const lines: string[] = [`${winnerLane?.name ?? `Slime ${race.winnerSlime + 1}`} wins the race.`];
  const changes: MoneyChange[] = [];
  for (const result of race.slimes) {
    const lane = SLIME_LANES[result.slime];
    const backerSeat = picks.findIndex((pick) => pick === result.slime);
    const backer = backerSeat >= 0 ? draft.players[backerSeat] : undefined;
    lines.push(
      `${lane?.name ?? `Slime ${result.slime + 1}`}${backer ? ` (${backer.name})` : " (no backer)"}: ${result.chests} chest${result.chests === 1 ? "" : "s"}, ${result.coins} coin chest${result.coins === 1 ? "" : "s"}${result.knockedOut ? ", knocked out" : ""}${result.winner ? " — winner" : ""}.`,
    );
  }
  const { chestGold, winnerGoldPerLevel } = GAME_RULES.arcade.slurpodrome;
  for (const seat of solventSeats(draft)) {
    const slime = picks[seat];
    if (slime === null || slime === undefined) continue;
    const coins = race.slimes[slime]?.coins ?? 0;
    const amount = coins * chestGold;
    const target = getPlayer(draft, seat);
    if (amount > 0) {
      const gained = gainCash(target, amount);
      if (gained > 0) changes.push({ seat, label: "Arcade · Slurpodrome", amount: gained });
      lines.push(`${target.name} receives ${coins} × ${chestGold} G = ${amount} G for coin chests.`);
    } else {
      lines.push(`${target.name} opened no coin chests and receives 0 G.`);
    }
  }
  const winnerBacker = picks.findIndex((pick) => pick === race.winnerSlime);
  if (winnerBacker >= 0) {
    const target = getPlayer(draft, winnerBacker);
    const bonus = winnerGoldPerLevel * target.level;
    const gained = gainCash(target, bonus);
    if (gained > 0) changes.push({ seat: winnerBacker, label: "Arcade · Slurpodrome winner", amount: gained });
    lines.push(`${target.name} backed the winning ${winnerLane?.name ?? "slime"} and receives ${winnerGoldPerLevel} G × level ${target.level} = ${bonus} G.`);
  } else {
    lines.push(`No player backed ${winnerLane?.name ?? "the winning slime"}, so no winner bonus is paid.`);
  }
  pending.resultTitle = `Slurpodrome · ${winnerLane?.name ?? "Slime"} wins`;
  pending.resultLines = lines;
  pending.stage = "result";
  logEntry(draft, "arcade", `${getPlayer(draft, pending.turnSeat).name} finishes Slurpodrome: ${winnerLane?.name ?? "a slime"} wins.`, {
    lines,
    changes,
  });
}

function applyDartOfGoldPrize(
  draft: GameState,
  pending: ArcadePending,
  item: DartOfGoldItem,
  recipient: number | "all",
): void {
  const targets = recipient === "all" ? solventSeats(draft) : [recipient];
  const meta = DART_OF_GOLD_ITEM_META[item];
  const lines: string[] = [];
  const changes: MoneyChange[] = [];
  let randomStockDistrictId: string | null = null;
  for (const targetSeat of targets) {
    const target = getPlayer(draft, targetSeat);
    if (item === "coin" || item === "coins3" || item === "chest") {
      const perLevel =
        item === "coin"
          ? GAME_RULES.arcade.dartOfGold.singleCoinPerLevel
          : item === "coins3"
            ? GAME_RULES.arcade.dartOfGold.tripleCoinPerLevel
            : GAME_RULES.arcade.dartOfGold.chestGoldPerLevel;
      const amount = perLevel * target.level;
      const gained = gainCash(target, amount);
      if (gained > 0) changes.push({ seat: target.seat, label: "Arcade · Dart of Gold", amount: gained });
      lines.push(`${target.name} receives ${perLevel} G × level ${target.level} = ${amount} G.`);
    } else if (item === "stocks") {
      randomStockDistrictId ??= randomDistrictId(draft);
      const district = findDistrict(draft.board, randomStockDistrictId);
      addShares(target, randomStockDistrictId, GAME_RULES.arcade.dartOfGold.stockShares);
      lines.push(
        `${target.name} receives ${GAME_RULES.arcade.dartOfGold.stockShares} shares of ${district?.name ?? randomStockDistrictId} at ${calculateStockPrice(draft, randomStockDistrictId)} G each.`,
      );
    } else {
      const percent = item === "growth" ? GAME_RULES.arcade.dartOfGold.growPercent : GAME_RULES.arcade.dartOfGold.shrinkPercent;
      const direction = item === "growth" ? "grow" : "shrink";
      const shopChanges = changeShops(draft, ownedShopTiles(draft, target.seat), percent, direction);
      lines.push(
        shopChanges.length > 0
          ? `${target.name}'s shops ${direction === "grow" ? "grow" : "lose"} ${percent}%. ${changeDetailLines(shopChanges).join(" ")}`
          : `${target.name}'s shops ${direction === "grow" ? "grow" : "lose"} ${percent}%, but no owned shops are affected.`,
      );
    }
  }
  const recipientLabel = recipient === "all" ? "everyone" : getPlayer(draft, recipient).name;
  pending.resultTitle = `Dart of Gold · ${meta.name} → ${recipientLabel}`;
  pending.resultLines = lines;
  logEntry(
    draft,
    "arcade",
    `${getPlayer(draft, pending.turnSeat).name} finishes Dart of Gold: ${meta.name} goes to ${recipientLabel}.`,
    { lines, changes },
  );
}

/** Throws the next Dart of Gold dart. The first picks an item and the second picks recipients. */
export function throwArcadeDart(draft: GameState): void {
  const pending = draft.pending;
  if (!pending || pending.type !== "arcade" || draft.phase !== "arcade" || pending.game !== "dartOfGold") {
    throw new Error("That dart throw is not available.");
  }
  const player = getPlayer(draft, pending.turnSeat);
  const rng = draft.secret as RngHolder;
  if (pending.stage === "dart-item") {
    const item = DART_OF_GOLD_ITEMS[randomInt(rng, DART_OF_GOLD_ITEMS.length)];
    if (!item) throw new Error("Dart of Gold has no items");
    pending.dartItem = item;
    pending.stage = "dart-player";
    logEntry(draft, "arcade", `${player.name} throws the first dart and hits ${DART_OF_GOLD_ITEM_META[item].name}.`, {
      lines: [DART_OF_GOLD_ITEM_META[item].rule],
    });
    return;
  }
  if (pending.stage !== "dart-player" || !pending.dartItem) throw new Error("Throw the first dart before the second.");
  const recipients: (number | "all")[] = [...solventSeats(draft), "all"];
  const recipient = recipients[randomInt(rng, recipients.length)];
  if (recipient === undefined) throw new Error("Dart of Gold has no recipients");
  pending.dartRecipient = recipient;
  applyDartOfGoldPrize(draft, pending, pending.dartItem, recipient);
  pending.stage = "result";
}

/** Continues after an arcade result: plays the next queued game or ends the turn. */
export function continueArcade(draft: GameState): void {
  const pending = requireArcadePending(draft, undefined, "result");
  draft.activeSeat = pending.turnSeat;
  if (pending.queue.length > 0) {
    const [next, ...rest] = pending.queue;
    if (next) {
      startArcadeGame(draft, next, rest, { arcadeTileId: pending.arcadeTileId, cardTitle: pending.cardTitle });
      return;
    }
  }
  draft.pending = null;
  draft.secret.arcadeBlocks = null;
  finishTurn(draft);
}

/** Warps to any tile after winning a Warp line in Round the Blocks. */
export function warpFromArcade(draft: GameState, destination: string): void {
  const pending = requireArcadePending(draft, "roundTheBlocks", "warp");
  const turnSeat = pending.turnSeat;
  const player = getPlayer(draft, turnSeat);
  const target = requireTile(draft.board, destination);
  draft.activeSeat = turnSeat;
  draft.pending = null;
  draft.secret.arcadeBlocks = null;
  player.position = target.id;
  if (draft.movement) draft.movement.path.push(target.id);
  player.directionChoice = true;
  logEntry(draft, "arcade", `${player.name} uses the Warp prize to travel to ${describeTile(draft, target.id)}.`, {
    lines: [`${player.name} may choose direction on their next turn.`],
  });
  draft.phase = "moving";
  resolveLanding(draft, target);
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
        logEntry(
          draft,
          "venture",
          effect.forced
            ? `“${card.title}”: ${player.name} owns no shop to sell.`
            : `“${card.title}”: ${player.name} keeps all shops and sells nothing.`,
        );
        finishTurn(draft);
        return;
      }
      const tile = requireTile(draft.board, choice);
      const state = draft.shopStates[choice];
      const shop = propertyShop(tile, state);
      if (!shop || !state || state.owner !== seat) {
        throw new Error("The chosen shop cannot be sold with this card.");
      }
      const extra = state.extraValue ?? 0;
      const value = shopValue(shop, state.invested, extra);
      const payout = ventureSellShopPayout(shop, state.invested, extra, effect.payout);
      const name = propertyDisplayName(tile, state);
      resetPropertyState(draft, choice);
      const gained = gainCash(player, payout);
      const lines = [
        `Property value ${value} G; payout ${payout} G (${sellPayoutWords(effect.payout, value)}).`,
        `${name} becomes unowned at its base state.`,
      ];
      if (tile.districtId) {
        const district = findDistrict(draft.board, tile.districtId);
        lines.push(`${district?.name ?? "District"} stock price is now ${calculateStockPrice(draft, tile.districtId)} G.`);
      }
      logEntry(draft, "shop", `“${card.title}”: ${player.name} sells ${name} to the Bank for ${payout} G.`, {
        lines,
        changes: gained > 0 ? [{ seat, label: `Venture card · ${card.title}`, amount: gained }] : [],
      });
      finishTurn(draft);
      return;
    }
    case "auction-shop": {
      const ownedProperties = ownedPropertyTiles(draft, seat);
      if (!choice) {
        logEntry(
          draft,
          "venture",
          ownedProperties.length === 0
            ? `“${card.title}”: ${player.name} owns no property to auction.`
            : `“${card.title}”: ${player.name} does not auction a property.`,
        );
        finishTurn(draft);
        return;
      }
      const tile = requireTile(draft.board, choice);
      const state = draft.shopStates[choice];
      if (!isPropertyTile(tile) || !state || state.owner !== seat) {
        throw new Error("The chosen property cannot be auctioned with this card.");
      }
      const value = propertyValue(tile, state);
      startAuction(draft, {
        kind: "card",
        tileId: choice,
        sellerSeat: seat,
        startingBid: value * GAME_RULES.auction.cardStartingMultiplier,
        cardTitle: card.title,
      });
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
      const shop = propertyShop(tile, state);
      if (!shop || !state || state.owner !== seat) {
        throw new Error("The chosen shop cannot receive this investment.");
      }
      const targetName = propertyDisplayName(tile, state);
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
        logEntry(draft, "venture", `“${card.title}”: ${targetName} has no room for more capital, so the investment cannot be made.`);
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
      logEntry(draft, "shop", `“${card.title}”: ${bankFunded ? "the Bank may invest" : `${player.name} may invest`} up to ${maxInvestment} G in ${targetName}.`, {
        lines: [
          bankFunded
            ? `Bank-funded investment: your cash is not reduced. Cap from the card: ${effect.cap ?? GAME_RULES.investment.turnLimit} G.`
            : `Cash after the card fee: ${player.cash} G.`,
          `Property value ${shopValue(shop, state.invested, state.extraValue ?? 0)} G · level ${shopLevel(shop, state.invested)}.`,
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
    case "gain-roll-from-first": {
      const roll = rollDie(draft);
      const leaders = firstPlaceSeats(draft);
      const drawerLeads = leaders.includes(seat);
      const targets = drawerLeads ? leaders.filter((candidate) => candidate !== seat) : leaders;
      const due = roll * effect.perRoll;
      if (targets.length === 0) {
        logEntry(draft, "venture", `“${card.title}”: ${player.name} rolls a ${roll}, is alone in first place, and no one pays.`);
        finishTurn(draft);
        return;
      }
      const collected = collectFromSeats(draft, seat, targets, () => due, `Venture card · ${card.title}`);
      logEntry(
        draft,
        "venture",
        `“${card.title}”: ${player.name} rolls a ${roll}. First-place players pay ${due} G each, and ${player.name} receives ${collected.total} G.`,
        {
          lines: [`${roll} × ${effect.perRoll} G = ${due} G from each first-place player.`, ...collected.lines],
          changes: collected.changes,
        },
      );
      finishTurn(draft);
      return;
    }
    case "gain-roll-from-all": {
      const roll = rollDie(draft);
      const due = roll * effect.perRoll;
      const targets = solventSeats(draft).filter((candidate) => candidate !== seat);
      const collected = collectFromSeats(draft, seat, targets, () => due, `Venture card · ${card.title}`);
      logEntry(
        draft,
        "venture",
        `“${card.title}”: ${player.name} rolls a ${roll}. Every other player pays ${due} G, and ${player.name} receives ${collected.total} G.`,
        {
          lines: [`${roll} × ${effect.perRoll} G = ${due} G from each other player.`, ...collected.lines],
          changes: collected.changes,
        },
      );
      finishTurn(draft);
      return;
    }
    case "give-gold-all": {
      const targets = solventSeats(draft).filter((candidate) => candidate !== seat);
      const total = targets.length * effect.amount;
      if (targets.length === 0) {
        logEntry(draft, "venture", `“${card.title}”: ${player.name} has no other active players to pay.`);
        finishTurn(draft);
        return;
      }
      if (player.cash < total) {
        logEntry(
          draft,
          "venture",
          `“${card.title}”: ${player.name} must give every other player ${effect.amount} G (${total} G total) but has only ${player.cash} G.`,
        );
        enterDebt(draft, seat, {
          reason: "loss",
          amountDue: total,
          creditorSeat: null,
          tileId: null,
          cardTitle: card.title,
          cardCreditors: targets.map((targetSeat) => ({ seat: targetSeat, amount: effect.amount })),
        });
        return;
      }
      player.cash -= total;
      const changes: MoneyChange[] = [{ seat, label: `Venture card · ${card.title}`, amount: -total }];
      for (const targetSeat of targets) {
        const target = getPlayer(draft, targetSeat);
        const gained = gainCash(target, effect.amount);
        if (gained > 0) changes.push({ seat: targetSeat, label: `Venture card · ${card.title}`, amount: gained });
      }
      logEntry(
        draft,
        "venture",
        `“${card.title}”: ${player.name} gives every other player ${effect.amount} G (${total} G total).`,
        { lines: [`${targets.length} × ${effect.amount} G = ${total} G.`], changes },
      );
      finishTurn(draft);
      return;
    }
    case "roll-pay-last": {
      const roll = rollDie(draft);
      const last = lastPlaceSeats(draft);
      if (last.includes(seat)) {
        logEntry(draft, "venture", `“${card.title}”: ${player.name} rolls a ${roll} but is in last place, so pays nothing.`);
        finishTurn(draft);
        return;
      }
      const amountEach = roll * effect.perRoll;
      const total = amountEach * last.length;
      const recipients = last.map((targetSeat) => ({ seat: targetSeat, amount: amountEach }));
      if (player.cash < total) {
        logEntry(
          draft,
          "venture",
          `“${card.title}”: ${player.name} rolls a ${roll} and must pay ${total} G to last place but has only ${player.cash} G.`,
        );
        enterDebt(draft, seat, {
          reason: "loss",
          amountDue: total,
          creditorSeat: null,
          tileId: null,
          cardTitle: card.title,
          cardCreditors: recipients,
        });
        return;
      }
      player.cash -= total;
      const changes: MoneyChange[] = [{ seat, label: `Venture card · ${card.title}`, amount: -total }];
      const lines = [`${roll} × ${effect.perRoll} G = ${amountEach} G to each last-place player.`];
      for (const recipient of recipients) {
        const target = getPlayer(draft, recipient.seat);
        const gained = gainCash(target, recipient.amount);
        if (gained > 0) changes.push({ seat: recipient.seat, label: `Venture card · ${card.title}`, amount: gained });
        lines.push(`${target.name} receives ${recipient.amount} G.`);
      }
      logEntry(draft, "venture", `“${card.title}”: ${player.name} rolls a ${roll} and pays ${total} G to last place.`, {
        lines,
        changes,
      });
      finishTurn(draft);
      return;
    }
    case "give-percent-to-last": {
      const last = lastPlaceSeats(draft);
      if (last.includes(seat)) {
        logEntry(draft, "venture", `“${card.title}”: ${player.name} is in last place, so gives nothing.`);
        finishTurn(draft);
        return;
      }
      const total = Math.floor((player.cash * effect.percent) / 100);
      const share = Math.floor(total / last.length);
      const paid = share * last.length;
      player.cash -= paid;
      const changes: MoneyChange[] = paid > 0 ? [{ seat, label: `Venture card · ${card.title}`, amount: -paid }] : [];
      const lines = [
        `${effect.percent}% of ${player.cash + paid} G = ${total} G (rounded down)${last.length > 1 ? `, split as ${share} G each among ${last.length} tied last-place players.` : "."}`,
      ];
      for (const targetSeat of last) {
        const target = getPlayer(draft, targetSeat);
        const gained = gainCash(target, share);
        if (gained > 0) changes.push({ seat: targetSeat, label: `Venture card · ${card.title}`, amount: gained });
        lines.push(`${target.name} receives ${share} G.`);
      }
      logEntry(draft, "venture", `“${card.title}”: ${player.name} gives ${share} G to each last-place player (${paid} G total).`, {
        lines,
        changes,
      });
      finishTurn(draft);
      return;
    }
    case "gain-percent-from-first": {
      const leaders = firstPlaceSeats(draft);
      if (leaders.includes(seat)) {
        logEntry(draft, "venture", `“${card.title}”: ${player.name} is in first place, so no one pays.`);
        finishTurn(draft);
        return;
      }
      const collected = collectFromSeats(
        draft,
        seat,
        leaders,
        (target) => Math.floor((target.cash * effect.percent) / 100),
        `Venture card · ${card.title}`,
      );
      logEntry(
        draft,
        "venture",
        `“${card.title}”: ${player.name} takes ${effect.percent}% of ready cash from each first-place player (${collected.total} G).`,
        {
          lines: [`${effect.percent}% of ready cash is rounded down for each payer.`, ...collected.lines],
          changes: collected.changes,
        },
      );
      finishTurn(draft);
      return;
    }
    case "take-gold-all": {
      const multiplier = effect.perLevel ? player.level : 1;
      const due = effect.amount * multiplier;
      const targets = solventSeats(draft).filter((candidate) => candidate !== seat);
      const collected = collectFromSeats(draft, seat, targets, () => due, `Venture card · ${card.title}`);
      logEntry(
        draft,
        "venture",
        `“${card.title}”: ${player.name} takes ${due} G from each other player (${collected.total} G total).`,
        {
          lines: [
            effect.perLevel
              ? `Level ${player.level} × ${effect.amount} G = ${due} G from each other player.`
              : `${due} G from each other player.`,
            ...collected.lines,
          ],
          changes: collected.changes,
        },
      );
      finishTurn(draft);
      return;
    }
    case "roll-warp": {
      const roll = rollDie(draft);
      if (roll % 2 === 1) {
        const targetId = randomTileIdExcept(draft, player.position);
        const target = requireTile(draft.board, targetId);
        player.position = target.id;
        if (draft.movement) draft.movement.path.push(target.id);
        player.directionChoice = true;
        logEntry(
          draft,
          "venture",
          `“${card.title}”: ${player.name} rolls a ${roll} (odd) and warps to ${describeTile(draft, target.id)}.`,
          { lines: [`${player.name} may choose direction on their next turn.`] },
        );
        resolveLanding(draft, target);
        return;
      }
      const others = solventSeats(draft).filter((candidate) => candidate !== seat);
      const lines: string[] = [];
      for (const otherSeat of others) {
        const other = getPlayer(draft, otherSeat);
        const from = other.position;
        const target = requireTile(draft.board, randomTileIdExcept(draft, from));
        other.position = target.id;
        other.directionChoice = true;
        lines.push(`${other.name} warps from ${describeTile(draft, from)} to ${describeTile(draft, target.id)}.`);
      }
      logEntry(
        draft,
        "venture",
        `“${card.title}”: ${player.name} rolls a ${roll} (even) and every other player warps to a random tile.`,
        {
          lines: [
            ...(others.length > 0 ? lines : ["No other players warp."]),
            "No landing effects resolve. Each warped player may choose direction next turn.",
          ],
        },
      );
      finishTurn(draft);
      return;
    }
    case "warp-others-swap": {
      const others = solventSeats(draft).filter((candidate) => candidate !== seat);
      if (others.length < 2) {
        logEntry(draft, "venture", `“${card.title}”: ${player.name} has fewer than two other players, so no one swaps places.`);
        finishTurn(draft);
        return;
      }
      const before = others.map((otherSeat) => getPlayer(draft, otherSeat).position);
      const lines: string[] = [];
      for (let index = 0; index < others.length; index += 1) {
        const otherSeat = others[index] as number;
        const other = getPlayer(draft, otherSeat);
        const from = before[index] as string;
        const to = before[(index + 1) % others.length] as string;
        other.position = to;
        other.directionChoice = true;
        lines.push(`${other.name} moves from ${describeTile(draft, from)} to ${describeTile(draft, to)}.`);
      }
      logEntry(draft, "venture", `“${card.title}”: all other players swap places in seat order.`, {
        lines: [...lines, "No landing effects resolve. Each moved player may choose direction next turn."],
      });
      finishTurn(draft);
      return;
    }
    case "warp-all-scramble": {
      const candidates = solventSeats(draft).filter((candidate) => candidate !== seat);
      if (candidates.length === 0) {
        logEntry(draft, "venture", `“${card.title}”: ${player.name} has no other player's tile to gather at.`);
        finishTurn(draft);
        return;
      }
      const anchorSeat = candidates[randomInt(draft.secret as RngHolder, candidates.length)] ?? candidates[0]!;
      const anchor = getPlayer(draft, anchorSeat);
      const anchorTileId = anchor.position;
      const anchorTile = requireTile(draft.board, anchorTileId);
      const lines = [`${anchor.name} stays at ${describeTile(draft, anchorTileId)}.`];
      for (const moverSeat of solventSeats(draft)) {
        if (moverSeat === anchorSeat) continue;
        const mover = getPlayer(draft, moverSeat);
        const from = mover.position;
        mover.position = anchorTileId;
        mover.directionChoice = true;
        if (moverSeat === seat && draft.movement) draft.movement.path.push(anchorTileId);
        lines.push(`${mover.name} warps from ${describeTile(draft, from)} to ${describeTile(draft, anchorTileId)}.`);
      }
      logEntry(
        draft,
        "venture",
        `“${card.title}”: every player except ${anchor.name} gathers at ${anchorTile.shop?.name ?? describeTile(draft, anchorTileId)}.`,
        {
          lines: [...lines, "No landing effects resolve. Each warped player may choose direction next turn."],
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
    case "arcade-dice-warp": {
      const roll = rollDie(draft);
      const wantsArcade = roll % 2 === 0;
      const wantedType = wantsArcade ? effect.evenTarget : effect.oddTarget;
      const target = draft.board.tiles.find((tile) => tile.type === wantedType);
      if (!target) {
        logEntry(
          draft,
          "venture",
          `“${card.title}”: ${player.name} rolls a ${roll}, but the board has no ${wantedType === "arcade" ? "Arcade" : wantedType === "rest" ? "Rest" : "Boon"} tile to warp to.`,
        );
        finishTurn(draft);
        return;
      }
      player.position = target.id;
      if (draft.movement) draft.movement.path.push(target.id);
      player.directionChoice = true;
      logEntry(
        draft,
        "venture",
        `“${card.title}”: ${player.name} rolls a ${roll} (${wantsArcade ? "even" : "odd"}) and warps to ${describeTile(draft, target.id)}.`,
        {
          lines: [
            wantsArcade
              ? `${player.name} plays the Arcade minigame. ${player.name} may choose direction on their next turn.`
              : `${player.name} resolves the ${describeTile(draft, target.id)} landing; all later steps of this roll are cancelled.`,
          ],
        },
      );
      draft.phase = "moving";
      resolveLanding(draft, target);
      return;
    }
    case "play-arcade": {
      const labels = effect.games.map((game) => ARCADE_GAME_LABELS[game]);
      logEntry(draft, "venture", `“${card.title}”: ${player.name} plays ${labels.join(" then ")}.`, {
        lines: [
          labels.length > 1 ? "Play the games in order." : "Play the arcade minigame.",
          "No board movement or landing effect occurs.",
        ],
      });
      startArcade(draft, effect.games, { arcadeTileId: null, cardTitle: card.title });
      return;
    }
  }
}

function resolveShopLanding(draft: GameState, seat: number, tile: BoardTile): void {
  const player = getPlayer(draft, seat);
  const shopState = draft.shopStates[tile.id];
  const shop = propertyShop(tile, shopState);
  if (!shop || !shopState || !tile.districtId) throw new Error(`Shop tile ${tile.id} is not configured`);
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
    if (tile.type === "plot") {
      openInvestTarget(draft, tile.id);
      return;
    }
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
  const displayName = propertyDisplayName(tile, shopState);
  if (owner.resting) {
    logEntry(
      draft,
      "shop",
      `${player.name} lands on ${displayName}, owned by ${owner.name}, who is resting. No fee is charged.`,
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
    `${player.name} lands on ${displayName}, owned by ${owner.name} (${districtName}). Fee: ${fee} G. Buyout after the fee: ${forceCost} G.`,
    {
      lines: [
        `Property value ${value} G · ${shopLevel(shop, shopState.invested) > 0 ? `level ${shopLevel(shop, shopState.invested)} · ` : ""}${districtOwnership(draft, tile.districtId, owner.seat).ownedShops} of ${totalShops} properties owned in ${districtName}.`,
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

/** Unowned normal shops an Estate Agency owner can afford to buy at base price. */
export function estateBuyTargets(
  draft: Pick<GameState, "board" | "players" | "shopStates" | "districts">,
  seat: number,
): string[] {
  const player = getPlayer(draft, seat);
  const buyingPower = player.cash + sharesMarketValueAll(draft, seat);
  return draft.board.tiles
    .filter((tile) => {
      if (tile.type !== "shop" || !tile.shop) return false;
      if (draft.shopStates[tile.id]?.owner !== null) return false;
      return buyingPower >= tile.shop.basePrice;
    })
    .map((tile) => tile.id);
}

function resolveVacantPlotOffer(draft: GameState, seat: number, tile: BoardTile): void {
  const player = getPlayer(draft, seat);
  const state = draft.shopStates[tile.id];
  const shareValue = sharesMarketValueAll(draft, seat);
  const buyingPower = player.cash + shareValue;
  const landValue = GAME_RULES.vacantPlot.landValue;
  if (state?.owner != null || (state?.building != null)) throw new Error(`Plot tile ${tile.id} is not vacant`);
  if (buyingPower < landValue) {
    logEntry(
      draft,
      "shop",
      `${player.name} lands on a vacant plot, but ${landValue} G is more than their ${player.cash} G cash and ${shareValue} G stock value.`,
    );
    finishTurn(draft);
    return;
  }
  logEntry(
    draft,
    "shop",
    `${player.name} lands on a vacant plot and may buy it for ${landValue} G plus a building, or decline.`,
    {
      lines: [
        `Buildings cost 200 G each, except the 3-Star Shop at ${GAME_RULES.vacantPlot.buildCosts.threeStarShop} G. The price includes the land.`,
        ...(player.cash < landValue
          ? [`Cash is ${player.cash} G. Stocks worth ${shareValue} G will be sold automatically to cover a shortfall.`]
          : []),
        `Building limits: max 2 each, except Tax Office and 3-Star Shop max 1.`,
      ],
    },
  );
  draft.phase = "plotOffer";
  draft.pending = { type: "plotOffer", tileId: tile.id };
}

function resolvePlotLanding(draft: GameState, seat: number, tile: BoardTile): void {
  const player = getPlayer(draft, seat);
  const state = draft.shopStates[tile.id];
  if (tile.type !== "plot" || !state) throw new Error(`Plot tile ${tile.id} is not configured`);
  if (state.building === "threeStarShop" && state.owner !== null) {
    resolveShopLanding(draft, seat, tile);
    return;
  }
  if (state.owner === null || !state.building) {
    resolveVacantPlotOffer(draft, seat, tile);
    return;
  }
  const owner = getPlayer(draft, state.owner);
  const name = propertyDisplayName(tile, state);
  const building = state.building;

  if (state.owner === seat) {
    switch (building) {
      case "checkpoint":
        openInvestTarget(draft, tile.id);
        return;
      case "circus": {
        const level = state.buildingLevel ?? 0;
        const { fees, upgradeCost, maxUpgrades } = GAME_RULES.vacantPlot.circus;
        if (level >= maxUpgrades) {
          logEntry(draft, "shop", `${player.name} visits their fully expanded Circus (fee ${fees[maxUpgrades]} G).`);
          finishTurn(draft);
          return;
        }
        if (player.cash < upgradeCost) {
          logEntry(
            draft,
            "shop",
            `${player.name} visits their Circus, but needs ${upgradeCost} G to expand it and has ${player.cash} G.`,
          );
          finishTurn(draft);
          return;
        }
        draft.phase = "circusOffer";
        draft.pending = { type: "circusOffer", tileId: tile.id };
        logEntry(
          draft,
          "shop",
          `${player.name} visits their Circus (level ${level}, fee ${fees[level]} G) and may pay ${upgradeCost} G to expand it.`,
          {
            lines: [
              `Next level fee: ${fees[level + 1]} G. Maximum ${maxUpgrades} upgrades.`,
              `Cash: ${player.cash} G. Current property value: ${propertyValue(tile, state)} G.`,
            ],
          },
        );
        return;
      }
      case "home": {
        const lines = gatherPlayersAtHome(draft, seat, tile.id);
        logEntry(draft, "move", `${player.name} visits Home and calls every other player to the tile.`, {
          lines: [...lines, "No landing effects resolve from the move."],
        });
        finishTurn(draft);
        return;
      }
      case "balloonport": {
        draft.phase = "balloonTravel";
        draft.pending = { type: "balloonTravel", tileId: tile.id };
        logEntry(draft, "move", `${player.name} visits their Balloonport and may fly to any other tile for free.`, {
          lines: ["Choose a destination tile. Its landing effect resolves normally."],
        });
        return;
      }
      case "taxOffice": {
        const worth = calculateNetWorth(draft, seat);
        const amount = Math.floor((worth * GAME_RULES.vacantPlot.taxOffice.ownerNetWorthPercent) / 100);
        const gained = gainCash(player, amount);
        logEntry(draft, "bank", `${player.name} visits the Tax Office and takes ${amount} G from the Bank (5% of ${worth} G net worth).`, {
          lines: [`${GAME_RULES.vacantPlot.taxOffice.ownerNetWorthPercent}% of ${worth} G = ${amount} G (rounded down).`],
          changes: gained > 0 ? [{ seat, label: "Tax Office refund", amount: gained }] : [],
        });
        finishTurn(draft);
        return;
      }
      case "estateAgency": {
        const targets = estateBuyTargets(draft, seat);
        if (targets.length === 0) {
          logEntry(draft, "shop", `${player.name} visits the Estate Agency, but no unowned shop is affordable at base price.`);
          finishTurn(draft);
          return;
        }
        draft.phase = "estateOffer";
        draft.pending = { type: "estateOffer", tileId: tile.id };
        logEntry(draft, "shop", `${player.name} visits the Estate Agency and may buy one unowned shop at its base price.`, {
          lines: [`${targets.length} unowned shop${targets.length === 1 ? "" : "s"} can be bought with cash and stock value. Stocks auto-sell for any shortfall.`],
        });
        return;
      }
      default:
        finishTurn(draft);
        return;
    }
  }

  if (owner.resting) {
    logEntry(draft, "shop", `${player.name} lands on ${name}, owned by ${owner.name}, who is resting. The building has no effect.`);
    finishTurn(draft);
    return;
  }
  if (building === "estateAgency") {
    player.resting = true;
    logEntry(draft, "move", `${player.name} lands on ${owner.name}'s Estate Agency and rests there until their next turn. Their shops charge no fees.`);
    finishTurn(draft);
    return;
  }

  const fee = calculatePlotFee(draft, tile.id, seat);
  const value = propertyValue(tile, state);
  const forceCost = value * GAME_RULES.forceBuy.multiplier;
  const canBuyoutAfterFee = player.cash >= fee && player.cash - fee >= forceCost;
  draft.phase = "rivalShop";
  draft.pending = {
    type: "rivalShop",
    tileId: tile.id,
    ownerSeat: owner.seat,
    fee,
    forceBuyCost: forceCost,
  };
  const lines = [PLOT_BUILDINGS[building].summary];
  if (building === "checkpoint") {
    lines.push(`Current toll: ${fee} G. It rises by ${GAME_RULES.vacantPlot.checkpoint.tollStep} G after this visit.`);
  } else if (building === "circus") {
    lines.push(`Circus expansion level ${state.buildingLevel ?? 0} of ${GAME_RULES.vacantPlot.circus.maxUpgrades}.`);
  } else if (building === "home") {
    lines.push(`Fee = 30 G × owner's level ${owner.level} = ${fee} G. After paying, every other player is called to this Home.`);
  } else if (building === "balloonport") {
    lines.push(`Fee = 10% of ${owner.name}'s current salary (${calculateSalary(owner.level, totalShopValue(draft, owner.seat))} G) = ${fee} G.`);
  } else if (building === "taxOffice") {
    lines.push(`Fee = 10% of ${player.name}'s net worth (${calculateNetWorth(draft, seat)} G) = ${fee} G, rounded down.`);
  }
  lines.push(
    `Fee: ${fee} G. Buyout after the fee: ${forceCost} G (${GAME_RULES.forceBuy.multiplier} × ${value} G value).`,
    canBuyoutAfterFee
      ? `Cash ${player.cash} G covers the fee and the buyout.`
      : `Cash ${player.cash} G does not cover the buyout after the fee. The fee is still required.`,
  );
  logEntry(
    draft,
    "shop",
    `${player.name} lands on ${name}, owned by ${owner.name}. Fee: ${fee} G.`,
    { lines },
  );
}

/** Resolves the landing effect of a tile. Does not run passing effects. */
export function resolveLanding(draft: GameState, tile: BoardTile): void {
  const seat = draft.activeSeat;
  const player = getPlayer(draft, seat);

  switch (tile.type) {
    case "boon": {
      player.commissionPercent = 20;
      logEntry(
        draft,
        "fee",
        `${player.name} lands on a Boon square and earns a 20% commission from the Bank on fees other players pay until their next turn.`,
        { lines: ["The Bank pays the commission on top of the full fee. A player never earns commission on their own fee."] },
      );
      finishTurn(draft);
      return;
    }
    case "boom": {
      player.commissionPercent = 50;
      logEntry(
        draft,
        "fee",
        `${player.name} lands on a Boom square and earns a 50% commission from the Bank on fees other players pay until their next turn.`,
        { lines: ["The Bank pays the commission on top of the full fee. A player never earns commission on their own fee."] },
      );
      finishTurn(draft);
      return;
    }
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
    case "plot": {
      resolvePlotLanding(draft, seat, tile);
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
    case "arcade": {
      const game = ARCADE_GAMES[randomInt(draft.secret as RngHolder, ARCADE_GAMES.length)];
      if (!game) throw new Error("Arcade has no minigames");
      logEntry(draft, "arcade", `${player.name} lands on the Arcade. ${ARCADE_GAME_LABELS[game]} starts.`, {
        lines: ["The Arcade picks 1 of the 4 minigames at random."],
      });
      startArcade(draft, [game], { arcadeTileId: tile.id, cardTitle: null });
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
    if (tile.type === "plot") {
      const state = draft.shopStates[tile.id];
      const owner = state?.owner != null ? draft.players[state.owner] : undefined;
      if (state?.building === "checkpoint" && owner && owner.seat !== player.seat && !owner.bankrupt && !owner.resting) {
        const fee = state.toll ?? GAME_RULES.vacantPlot.checkpoint.startToll;
        advanceCheckpointToll(draft, tile.id);
        const nextToll = state.toll;
        if (player.cash >= fee) {
          settleBuildingFee(draft, player.seat, owner.seat, tile.id, fee);
          logEntry(
            draft,
            "move",
            `${player.name} passes ${owner.name}'s Checkpoint and pays the ${fee} G toll. The next toll is ${nextToll} G.`,
          );
        } else {
          enterDebt(draft, player.seat, {
            reason: "buildingFee",
            amountDue: fee,
            creditorSeat: owner.seat,
            tileId: tile.id,
            cardTitle: null,
            resumeMove: true,
          });
        }
      }
    }
    // Shop, most plot buildings, venture, broker, rest, and warp tiles do nothing else when passed.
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

import { describe, expect, it } from "vitest";
import {
  applyAction,
  calculateFeeAmount,
  calculateNetWorth,
  calculateStockPrice,
  getDefaultAction,
  getLegalActions,
  type GameAction,
  type GameConfig,
  type GameState,
} from "../src/index";
import { act, asActive, atTile, clone, expectError, moveFrom, newGame } from "./helpers";

function multiGame(seats: number, overrides: Partial<GameConfig> = {}): GameState {
  const characters = ["mira-quill", "bram-oakes", "tessa-fen", "coro-wren"];
  return newGame({
    seed: 2718,
    startingCash: 2000,
    targetNetWorth: 50000,
    seats: characters.slice(0, seats).map((characterId) => ({
      characterId,
      controller: "human",
      difficulty: null,
    })),
    ...overrides,
  });
}

function stockMarket(state: GameState, seat: number): GameState {
  const draft = asActive(state, seat);
  draft.phase = "stockTrading";
  draft.pending = { type: "stockTrading", context: "broker", boughtDistrictId: null };
  draft.movement = null;
  return draft;
}

function setAllShares(player: GameState["players"][number], values: Record<string, number>): void {
  for (const key of Object.keys(player.shares)) player.shares[key] = values[key] ?? 0;
}

describe("stock pricing", () => {
  it("prices shares at 4% of average shop value, then applies card modifiers and a 1 G minimum", () => {
    const state = newGame();
    // Lantern Lane: average shop value 250 → 4% = 10.
    expect(calculateStockPrice(state, "lantern-lane")).toBe(10);
    // Copper Kettle (hr-02, basePrice 240) at 240 invested: value 480; average 290 → 4% = 11.6 → 12.
    state.shopStates["hr-02"] = { owner: 0, invested: 240 };
    expect(calculateStockPrice(state, "lantern-lane")).toBe(12);
    // Glow & Wick (hr-01, basePrice 200) at 600 invested: value 800; average 390 → 4% = 15.6 → 16.
    state.shopStates["hr-01"] = { owner: 0, invested: 600 };
    expect(calculateStockPrice(state, "lantern-lane")).toBe(16);
    // Card modifiers multiply the value baseline: 16 × 1.2 = 19.2 → 19.
    state.districts["lantern-lane"]!.stockModifier = 20;
    expect(calculateStockPrice(state, "lantern-lane")).toBe(19);
    state.districts["lantern-lane"]!.stockModifier = -30; // 16 × 0.7 = 11.2 → 11
    expect(calculateStockPrice(state, "lantern-lane")).toBe(11);
    // Other districts keep their own price: Bakers Court average 310 → 4% = 12.4 → 12.
    expect(calculateStockPrice(state, "bakers-court")).toBe(12);
    // Trade offset is additive after the card-modified baseline.
    state.districts["lantern-lane"]!.stockOffset = 3;
    expect(calculateStockPrice(state, "lantern-lane")).toBe(14);
    // The price never drops below 1 G.
    state.districts["lantern-lane"]!.stockModifier = -100;
    state.districts["lantern-lane"]!.stockOffset = 0;
    expect(calculateStockPrice(state, "lantern-lane")).toBe(1);
  });

  it("splits halves up when rounding the value baseline and the card modifier", () => {
    const data = clone(newGame());
    data.districts = {
      "lantern-lane": { eventModifier: 0, stockModifier: 5, stockOffset: 0 },
      "bakers-court": { eventModifier: 0, stockModifier: 0, stockOffset: 0 },
      "quill-quarter": { eventModifier: 0, stockModifier: 0, stockOffset: 0 },
      "greenroot": { eventModifier: 0, stockModifier: 0, stockOffset: 0 },
    };
    // 10 × 105 / 100 = 10.5 → 11.
    expect(calculateStockPrice(data, "lantern-lane")).toBe(11);
    data.districts["lantern-lane"]!.stockModifier = -5;
    // 10 × 95 / 100 = 9.5 → 10.
    expect(calculateStockPrice(data, "lantern-lane")).toBe(10);
    // +75 extra value on Copper Kettle → average 262.5 → 4% = 10.5 → 11.
    data.shopStates = { "hr-02": { owner: null, invested: 0, extraValue: 75 } };
    data.districts["lantern-lane"]!.stockModifier = 0;
    expect(calculateStockPrice(data, "lantern-lane")).toBe(11);
  });

  it("includes owned shops and shares at current prices in net worth", () => {
    const draft = asActive(newGame(), 0);
    draft.shopStates["hr-02"] = { owner: 0, invested: 240 }; // value 480, average 290 → Lantern Lane 12
    draft.players[0]!.shares["lantern-lane"] = 3;
    draft.players[0]!.shares["bakers-court"] = 2;
    draft.players[0]!.cash = 1000;
    // 1000 + 480 + 3×12 + 2×12 = 1000 + 480 + 36 + 24 = 1540.
    expect(calculateNetWorth(draft, 0)).toBe(1540);
  });
});

describe("stock trading", () => {
  it("shows legal whole-share buys, enforces 0–99 per purchase, and handles cash limits", () => {
    const draft = stockMarket(newGame(), 0);
    draft.players[0]!.cash = 250;
    const actions = getLegalActions(draft, 0);
    // Lantern Lane at 10 G: 25 shares are affordable, 26 are not.
    expect(actions.some((a) => a.type === "buyStock" && a.districtId === "lantern-lane" && a.shares === 1)).toBe(true);
    expect(actions.some((a) => a.type === "buyStock" && a.districtId === "lantern-lane" && a.shares === 25)).toBe(true);
    expect(actions.some((a) => a.type === "buyStock" && a.districtId === "lantern-lane" && a.shares === 26)).toBe(false);
    expect(actions.some((a) => a.type === "sellStock")).toBe(false);
    expect(actions.some((a) => a.type === "endTrading")).toBe(true);
    expectError(draft, { type: "buyStock", seat: 0, districtId: "lantern-lane", shares: 26 }, "INSUFFICIENT_CASH");
    expectError(draft, { type: "buyStock", seat: 0, districtId: "lantern-lane", shares: 0 }, "INVALID_SHARES");
    expectError(draft, { type: "buyStock", seat: 0, districtId: "lantern-lane", shares: 1.5 }, "INVALID_SHARES");
    expectError(draft, { type: "sellStock", seat: 0, districtId: "lantern-lane", shares: 1 }, "WRONG_PHASE");

    const rich = stockMarket(newGame(), 0);
    rich.players[0]!.cash = 1_000_000;
    const richActions = getLegalActions(rich, 0);
    expect(richActions.some((a) => a.type === "buyStock" && a.districtId === "lantern-lane" && a.shares === 99)).toBe(true);
    expect(richActions.some((a) => a.type === "buyStock" && a.districtId === "lantern-lane" && a.shares === 100)).toBe(false);
    expectError(rich, { type: "buyStock", seat: 0, districtId: "lantern-lane", shares: 100 }, "SHARE_LIMIT");
  });

  it("allows one 1–99 share purchase in one district per visit, with no total holding cap", () => {
    const draft = stockMarket(newGame(), 0);
    draft.players[0]!.cash = 1_000_000;
    draft.players[0]!.shares["bakers-court"] = 50;
    // Holding shares does not reduce the 99-share purchase limit.
    expect(getLegalActions(draft, 0).some((a) => a.type === "buyStock" && a.districtId === "bakers-court" && a.shares === 99)).toBe(true);

    const state = act(draft, { type: "buyStock", seat: 0, districtId: "lantern-lane", shares: 99 });
    expect(state.players[0]!.shares["lantern-lane"]).toBe(99);
    // 99 shares × 10 G; the 10+ share purchase then pushes the price from 10 to 11.
    expect(state.players[0]!.cash).toBe(1_000_000 - 990);
    expect(calculateStockPrice(state, "lantern-lane")).toBe(11);
    expect(state.phase).toBe("stockTrading"); // still in the same visit, showing the receipt
    expect(state.activeSeat).toBe(0);
    expect(state.pending).toMatchObject({ type: "stockTrading", boughtDistrictId: "lantern-lane" });
    // After one district is bought, only Done is legal.
    expect(getLegalActions(state, 0)).toEqual([{ type: "endTrading", seat: 0 }]);
    expectError(state, { type: "buyStock", seat: 0, districtId: "lantern-lane", shares: 1 }, "STOCK_VISIT_USED");
    expectError(state, { type: "buyStock", seat: 0, districtId: "bakers-court", shares: 1 }, "STOCK_VISIT_USED");

    const ended = act(state, { type: "endTrading", seat: 0 });
    expect(ended.activeSeat).toBe(1);
    expect(ended.phase).toBe("awaitRoll");

    // A later visit can buy another 99 shares in the same district; holdings are now 198.
    const nextVisit = stockMarket(ended, 0);
    nextVisit.players[0]!.cash = 1_000_000;
    const second = act(nextVisit, { type: "buyStock", seat: 0, districtId: "lantern-lane", shares: 99 });
    expect(second.players[0]!.shares["lantern-lane"]).toBe(198);
    expect(second.players[0]!.cash).toBe(1_000_000 - 99 * 11);
    expect(calculateStockPrice(second, "lantern-lane")).toBe(12);
  });

  it("treats an old stock visit with no boughtDistrictId field as unused", () => {
    const draft = stockMarket(newGame(), 0);
    if (draft.pending?.type === "stockTrading") delete draft.pending.boughtDistrictId;
    const bought = act(draft, { type: "buyStock", seat: 0, districtId: "lantern-lane", shares: 1 });
    expect(bought.players[0]!.shares["lantern-lane"]).toBe(1);
    expect(bought.pending).toMatchObject({ type: "stockTrading", boughtDistrictId: "lantern-lane" });
  });

  it("buys 10 shares, moves the price up, and sells before rolling at the current price", () => {
    const draft = stockMarket(newGame(), 0);
    draft.players[0]!.cash = 2000;
    const netWorthBefore = calculateNetWorth(draft, 0);
    const priceBefore = calculateStockPrice(draft, "lantern-lane");
    expect(priceBefore).toBe(10);
    const state = act(draft, { type: "buyStock", seat: 0, districtId: "lantern-lane", shares: 10 });
    // 10 × 10 G paid; 10+ share purchase moves price 10 → 11 (floor(10/16)+1 = 1).
    expect(state.players[0]!.cash).toBe(1900);
    expect(state.players[0]!.shares["lantern-lane"]).toBe(10);
    expect(calculateStockPrice(state, "lantern-lane")).toBe(11);
    expect(state.districts["lantern-lane"]!.stockOffset).toBe(1);
    expect(calculateNetWorth(state, 0)).toBe(netWorthBefore + 10);
    const ended = act(state, { type: "endTrading", seat: 0 });
    expect(ended.activeSeat).toBe(1);

    // Seat 0's next turn starts in awaitRoll: selling is legal before the roll.
    let turn = asActive(ended, 0);
    expect(getLegalActions(turn, 0)[0]).toEqual({ type: "roll", seat: 0 });
    expect(getLegalActions(turn, 0).some((a) => a.type === "sellStock" && a.shares === 10)).toBe(true);
    expectError(turn, { type: "sellStock", seat: 0, districtId: "lantern-lane", shares: 11 }, "INSUFFICIENT_SHARES");
    turn = act(turn, { type: "sellStock", seat: 0, districtId: "lantern-lane", shares: 4 });
    expect(turn.phase).toBe("awaitRoll");
    expect(turn.activeSeat).toBe(0);
    expect(turn.players[0]!.shares["lantern-lane"]).toBe(6);
    expect(turn.players[0]!.cash).toBe(1944); // 4 × 11; a sale below 10 shares does not move the price
    expect(turn.log.at(-1)?.text).toContain("before rolling");
    expect(calculateStockPrice(turn, "lantern-lane")).toBe(11);
    turn = act(turn, { type: "sellStock", seat: 0, districtId: "lantern-lane", shares: 6 });
    expect(turn.players[0]!.cash).toBe(2010);
    expect(turn.players[0]!.shares["lantern-lane"]).toBe(0);
    expect(calculateStockPrice(turn, "lantern-lane")).toBe(11); // 6-share sale also stays below the 10-share threshold
    expect(getLegalActions(turn, 0)).toEqual([{ type: "roll", seat: 0 }]);
    expect(() => act(turn, { type: "roll", seat: 0 })).not.toThrow();
  });

  it("moves the price down on a 10+ share sale and respects the value-based floor", () => {
    const draft = asActive(newGame(), 0);
    draft.districts["lantern-lane"]!.stockOffset = 1; // market price 11, value floor 10
    draft.players[0]!.shares["lantern-lane"] = 10;
    draft.players[0]!.cash = 0;
    const sold = act(draft, { type: "sellStock", seat: 0, districtId: "lantern-lane", shares: 10 });
    expect(sold.players[0]!.cash).toBe(110); // 10 × 11, paid before the price moves
    expect(calculateStockPrice(sold, "lantern-lane")).toBe(10); // max(floor 10, 11 − (floor(11/16)+1))
    const log = sold.log.at(-1)!;
    expect(log.lines.join(" ")).toContain("10+ share sale moves the price from 11 G to 10 G");
    expect(sold.districts["lantern-lane"]!.stockOffset).toBe(0);
  });

  it("allows one purchase at the Bank during a pass, then resumes the move", () => {
    const draft = asActive(newGame(), 0);
    draft.shopStates["hr-02"] = { owner: 0, invested: 240 }; // value 480 → Lantern Lane average 290 → price 12
    draft.players[0]!.position = "hr-04";
    const state = moveFrom(draft, "hr-04", 2); // passes Bank → trading → one step remains
    expect(state.phase).toBe("stockTrading");
    expect(state.pending).toMatchObject({ type: "stockTrading", context: "bank-pass", boughtDistrictId: null });
    const bought = act(state, { type: "buyStock", seat: 0, districtId: "lantern-lane", shares: 5 });
    expect(bought.players[0]!.cash).toBe(2000 - 5 * 12);
    expect(bought.players[0]!.shares["lantern-lane"]).toBe(5);
    expect(bought.phase).toBe("stockTrading");
    expectError(bought, { type: "buyStock", seat: 0, districtId: "bakers-court", shares: 1 }, "STOCK_VISIT_USED");
    expect(getLegalActions(bought, 0)).toEqual([{ type: "endTrading", seat: 0 }]);
    const resumed = act(bought, { type: "endTrading", seat: 0 });
    expect(resumed.players[0]!.position).toBe("hr-06");
    expect(resumed.movement?.path).toEqual(["hr-04", "hr-05", "hr-06"]);
    expect(resumed.phase).toBe("shopOffer");
    expect(resumed.players[0]!.shares["lantern-lane"]).toBe(5);
  });

  it("rejects stock actions outside a trading phase and for the wrong seat", () => {
    const normal = asActive(newGame(), 0);
    expectError(normal, { type: "buyStock", seat: 0, districtId: "lantern-lane", shares: 1 }, "WRONG_PHASE");
    const market = stockMarket(newGame(), 0);
    expectError(market, { type: "buyStock", seat: 1, districtId: "lantern-lane", shares: 1 }, "NOT_ACTIVE_SEAT");
    expectError(market, { type: "buyStock", seat: 0, districtId: "nope", shares: 1 }, "UNKNOWN_DISTRICT");
    expectError(market, { type: "sellStock", seat: 0, districtId: "lantern-lane", shares: 1 }, "WRONG_PHASE");
    expectError(market, { type: "sellStock", seat: 1, districtId: "lantern-lane", shares: 1 }, "NOT_ACTIVE_SEAT");
    expectError(market, { type: "endTrading", seat: 1 }, "NOT_ACTIVE_SEAT");
  });
});

describe("debt, liquidation, and bankruptcy", () => {
  it("enters debt when a fee is too large, liquidates stocks first, and pays the fee once covered", () => {
    const draft = atTile(asActive(newGame(), 1), "hr-01", { cash: 20 });
    draft.players[1]!.shares["lantern-lane"] = 5; // 10 G each
    draft.shopStates["hr-02"] = { owner: 0, invested: 0 };
    draft.shopStates["hr-01"] = { owner: 1, invested: 0 }; // another asset that should not be needed
    const landed = moveFrom(draft, "hr-01", 1);
    expect(landed.pending).toMatchObject({ type: "rivalShop", fee: 50, forceBuyCost: 1200 });
    expect(getDefaultAction(landed, 1)).toEqual({ type: "payFee", seat: 1, tileId: "hr-02" });

    const debt = act(landed, { type: "payFee", seat: 1, tileId: "hr-02" });
    expect(debt.phase).toBe("debt");
    expect(debt.pending).toEqual({
      type: "debt",
      reason: "fee",
      amountDue: 50,
      creditorSeat: 0,
      tileId: "hr-02",
      cardTitle: null,
    });
    expect(debt.players[1]!.cash).toBe(20);
    expect(debt.log.some((entry) => entry.kind === "debt" && entry.text.includes("needs 50 G but has 20 G"))).toBe(true);

    // Default debt action: stocks first, one share at a time, only until the 50 G fee is covered.
    let cleared = debt;
    let sells = 0;
    while (cleared.phase === "debt") {
      expect(getDefaultAction(cleared, 1)).toEqual({ type: "sellStock", seat: 1, districtId: "lantern-lane", shares: 1 });
      cleared = act(cleared, getDefaultAction(cleared, 1)!);
      sells += 1;
    }
    expect(sells).toBe(3); // 20 G cash + 3 × 10 G = 50 G
    expect(cleared.phase).toBe("awaitRoll");
    expect(cleared.activeSeat).toBe(0);
    // The 50 G fee is paid, then the Bank pays a 4 G dividend (8% for 2 shares) back to the payer.
    expect(cleared.players[1]!.cash).toBe(4);
    expect(cleared.players[1]!.shares["lantern-lane"]).toBe(2);
    expect(cleared.players[0]!.cash).toBe(2050);
    // The shop was not sold because stocks covered the debt.
    expect(cleared.shopStates["hr-01"]).toEqual({ owner: 1, invested: 0 });
    expect(cleared.log.some((entry) => entry.text.includes("to settle a debt"))).toBe(true);
    expect(cleared.log.some((entry) => entry.kind === "fee")).toBe(true);
  });

  it("default liquidation order: stocks by price then district ID, then shops by sale value then tile ID", () => {
    const draft = asActive(multiGame(3), 1);
    draft.phase = "debt";
    draft.pending = {
      type: "debt",
      reason: "loss",
      amountDue: 2000,
      creditorSeat: null,
      tileId: null,
      cardTitle: "Test debt",
    };
    const p = draft.players[1]!;
    p.cash = 0;
    setAllShares(p, { "lantern-lane": 1, "bakers-court": 1, "quill-quarter": 1, "greenroot": 1 });
    // Both Lantern Lane shops gain value, so its stock baseline rises: average 1600/6 = 266.67 → 4% = 11.
    // Equal sale values: hr-01 value 200+60=260 → 195 (75%); hr-06 value 220+40=260 → 195.
    draft.shopStates["hr-01"] = { owner: 1, invested: 60 };
    draft.shopStates["hr-06"] = { owner: 1, invested: 40 };

    let state = draft;
    const stockSells: GameAction[] = [
      { type: "sellStock", seat: 1, districtId: "lantern-lane", shares: 1 },
      { type: "sellStock", seat: 1, districtId: "bakers-court", shares: 1 },
      { type: "sellStock", seat: 1, districtId: "quill-quarter", shares: 1 },
      { type: "sellStock", seat: 1, districtId: "greenroot", shares: 1 },
    ];
    for (const [index, action] of stockSells.entries()) {
      expect(getDefaultAction(state, 1), `stock step ${index + 1}`).toEqual(action);
      const result = applyAction(state, action);
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error(result.error.message);
      state = result.state;
    }
    // Tie in shop sale value is resolved by tile ID: hr-01 is sold first.
    expect(getDefaultAction(state, 1)).toEqual({ type: "sellShop", seat: 1, tileId: "hr-01" });
    let result = applyAction(state, { type: "sellShop", seat: 1, tileId: "hr-01" });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error.message);
    state = result.state;
    expect(state.phase).toBe("auction");
    // No bidders for the base shop: pass with both bidders, then the debt resumes.
    for (const bidder of [2, 0]) {
      expect(state.activeSeat).toBe(bidder);
      expect(getDefaultAction(state, bidder)).toEqual({ type: "auctionPass", seat: bidder });
      result = applyAction(state, { type: "auctionPass", seat: bidder });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error(result.error.message);
      state = result.state;
    }
    expect(state.phase).toBe("debt");
    expect(getDefaultAction(state, 1)).toEqual({ type: "sellShop", seat: 1, tileId: "hr-06" });
    result = applyAction(state, { type: "sellShop", seat: 1, tileId: "hr-06" });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error.message);
    state = result.state;
    for (const bidder of [2, 0]) {
      expect(state.activeSeat).toBe(bidder);
      result = applyAction(state, { type: "auctionPass", seat: bidder });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error(result.error.message);
      state = result.state;
    }
    // Selling everything raised (11+12+16+20) + 195+195 = 449 G, still short of 2000 G.
    expect(state.players[1]!.bankrupt).toBe(true);
    expect(state.players[1]!.cash).toBe(0);
    expect(state.shopStates["hr-01"]).toEqual({ owner: null, invested: 0 });
    expect(state.shopStates["hr-06"]).toEqual({ owner: null, invested: 0 });
    expect(state.phase).toBe("awaitRoll");
    expect(state.activeSeat).toBe(2); // eliminated seat 1 is skipped
    const bankruptLog = state.log.find((entry) => entry.kind === "bankrupt")!;
    expect(bankruptLog.text).toContain("Bram Oakes is bankrupt");
    expect(bankruptLog.changes).toEqual([{ seat: 1, label: "Remaining cash paid to the bank", amount: -449 }]);
    expect(bankruptLog.lines.join(" ")).toContain("449 G remaining cash goes to the bank");
  });

  it("breaks stock price ties by district ID during default liquidation", () => {
    const draft = asActive(multiGame(3), 1);
    draft.phase = "debt";
    draft.pending = {
      type: "debt",
      reason: "loss",
      amountDue: 1000,
      creditorSeat: null,
      tileId: null,
      cardTitle: "Test debt",
    };
    draft.players[1]!.cash = 0;
    setAllShares(draft.players[1]!, { "quill-quarter": 1, "lantern-lane": 1 });
    // Force both districts to price 10 G: Lantern baseline 10; Quill baseline 16 with a −6 G trade offset = 10.
    draft.districts["quill-quarter"]!.stockOffset = -6;
    expect(calculateStockPrice(draft, "lantern-lane")).toBe(10);
    expect(calculateStockPrice(draft, "quill-quarter")).toBe(10);
    // "lantern-lane" sorts before "quill-quarter".
    expect(getDefaultAction(draft, 1)).toEqual({
      type: "sellStock",
      seat: 1,
      districtId: "lantern-lane",
      shares: 1,
    });
  });

  it("gives remaining cash to the shop owner on fee bankruptcy and pays no dividend", () => {
    const game = multiGame(3);
    const draft = asActive(clone(game), 1);
    draft.players[1]!.cash = 10;
    draft.players[1]!.position = "hr-32";
    draft.shopStates["hr-33"] = { owner: 0, invested: 0 }; // Sage Shelf: value 750, base fee 150
    draft.shopStates["hr-30"] = { owner: 0, invested: 0 }; // second Greenroot shop → 1.25× multiplier
    draft.shopStates["hr-01"] = { owner: 1, invested: 0 }; // value 200 → sale 150 (75%)
    draft.players[2]!.shares["greenroot"] = 5; // would earn a dividend on a full fee
    // Fee = 150 × 1.25 = 187.5 → 187; buyout (3750) only comes after the fee.
    const fee = calculateFeeAmount({ name: "Sage Shelf", basePrice: 750, baseFee: 150 }, 0, 6, 1);
    expect(fee).toBe(150);
    expect(calculateFeeAmount({ name: "Sage Shelf", basePrice: 750, baseFee: 150 }, 0, 6, 2)).toBe(187);

    const landed = moveFrom(draft, "hr-32", 1);
    expect(landed.phase).toBe("rivalShop");
    expect(landed.pending).toMatchObject({
      type: "rivalShop",
      tileId: "hr-33",
      ownerSeat: 0,
      fee: 187,
      forceBuyCost: 3750,
    });
    expect(getLegalActions(landed, 1).map((action) => action.type)).toEqual(["payFee"]);

    const debt = act(landed, { type: "payFee", seat: 1, tileId: "hr-33" });
    expect(debt.phase).toBe("debt");
    expect(getDefaultAction(debt, 1)).toEqual({ type: "sellShop", seat: 1, tileId: "hr-01" });
    const auction = act(debt, { type: "sellShop", seat: 1, tileId: "hr-01" });
    expect(auction.phase).toBe("auction");
    expect(auction.activeSeat).toBe(2);
    const passOne = act(auction, { type: "auctionPass", seat: 2 });
    expect(passOne.activeSeat).toBe(0);
    const sold = act(passOne, { type: "auctionPass", seat: 0 });
    // 10 + 150 = 160 G, still below the 187 G fee, so the player goes bankrupt.
    expect(sold.players[1]!.bankrupt).toBe(true);
    expect(sold.players[1]!.cash).toBe(0);
    expect(sold.players[0]!.cash).toBe(2000 + 160);
    expect(sold.players[2]!.cash).toBe(2000); // no dividend on bankruptcy
    expect(sold.shopStates["hr-01"]).toEqual({ owner: null, invested: 0 });
    expect(sold.phase).toBe("awaitRoll");
    expect(sold.activeSeat).toBe(2);
    expect(sold.winnerSeat).toBeNull();
    expect(sold.log.some((entry) => entry.kind === "fee")).toBe(false);
    const bankruptLog = sold.log.find((entry) => entry.kind === "bankrupt")!;
    expect(bankruptLog.changes).toEqual([
      { seat: 1, label: "Forfeited remaining cash", amount: -160 },
      { seat: 0, label: "Bankrupt player's remaining cash (Bram Oakes)", amount: 160 },
    ]);
    expect(bankruptLog.lines.join(" ")).toContain("160 G remaining cash goes to Mira Quill toward the unpaid fee");
    expect(bankruptLog.lines.join(" ")).toContain("Properties reset to unowned and stocks are lost");
  });

  it("applies card share taxes through debt and only sells what is needed", () => {
    const draft = asActive(newGame(), 1);
    draft.phase = "ventureCard";
    draft.pending = { type: "venture", cardId: "share-tax", panelIndex: 0, choiceKind: "none", options: [], optional: false };
    draft.players[1]!.cash = 50;
    draft.players[1]!.shares["lantern-lane"] = 75; // 75 × 2 G = 150 G tax
    const resolved = act(draft, { type: "resolveVenture", seat: 1, cardId: "share-tax" });
    expect(resolved.phase).toBe("debt");
    expect(resolved.pending).toMatchObject({ type: "debt", reason: "loss", amountDue: 150, cardTitle: "Share Tax" });
    // Shares cost 10 G: ten 1-share sales raise cash from 50 to 150; the other 65 shares are kept.
    let paid = resolved;
    let sells = 0;
    while (paid.phase === "debt") {
      paid = act(paid, getDefaultAction(paid, 1)!);
      sells += 1;
    }
    expect(sells).toBe(10);
    expect(paid.players[1]!.cash).toBe(0);
    expect(paid.players[1]!.shares["lantern-lane"]).toBe(65);
    expect(paid.log.some((entry) => entry.kind === "venture" && entry.text.includes("Share Tax") && entry.text.includes("pays 150 G"))).toBe(true);
    expect(paid.activeSeat).toBe(0);
  });

  it("bankrupts a player whose shares cannot cover a card loss, sends remaining cash to the bank, and crowns the last solvent player", () => {
    const draft = asActive(newGame(), 1);
    draft.phase = "ventureCard";
    draft.pending = { type: "venture", cardId: "share-tax", panelIndex: 0, choiceKind: "none", options: [], optional: false };
    draft.players[1]!.cash = 1;
    for (const district of draft.board.districts) draft.districts[district.id]!.stockModifier = -99;
    expect(calculateStockPrice(draft, "lantern-lane")).toBe(1);
    draft.players[1]!.shares["lantern-lane"] = 10; // 10 shares × 2 G = 20 G tax; shares sell for 1 G each.
    const resolved = act(draft, { type: "resolveVenture", seat: 1, cardId: "share-tax" });
    expect(resolved.phase).toBe("debt");
    expect(resolved.pending).toMatchObject({ type: "debt", reason: "loss", amountDue: 20, cardTitle: "Share Tax" });
    let result = resolved;
    for (let step = 0; step < 15 && result.phase === "debt"; step += 1) {
      expect(getDefaultAction(result, 1)).toEqual({ type: "sellStock", seat: 1, districtId: "lantern-lane", shares: 1 });
      result = act(result, getDefaultAction(result, 1)!);
    }
    expect(result.phase).toBe("gameOver");
    expect(result.winnerSeat).toBe(0);
    expect(result.activeSeat).toBe(0);
    expect(result.pending).toBeNull();
    expect(result.players[1]!.bankrupt).toBe(true);
    expect(result.players[1]!.cash).toBe(0);
    expect(result.players[0]!.cash).toBe(2000); // remaining cash goes to the bank, not the opponent
    const bankruptLog = result.log.find((entry) => entry.kind === "bankrupt")!;
    // 1 G cash + 10 shares × 1 G = 11 G raised, then paid to the bank.
    expect(bankruptLog.changes).toEqual([{ seat: 1, label: "Remaining cash paid to the bank", amount: -11 }]);
    const winLog = result.log.find((entry) => entry.kind === "win")!;
    expect(winLog.text).toContain("last solvent player");
    expect(winLog.text).toContain("Mira Quill");
  });

  it("opens the buyout offer after a fee debt is settled in full and cash still covers the buyout", () => {
    const draft = atTile(asActive(newGame(), 1), "hr-01", { cash: 20 });
    draft.shopStates["hr-02"] = { owner: 0, invested: 0 }; // fee 50, buyout 1200
    // A high stock price lets one share sale settle the fee and still leave enough for the buyout.
    draft.districts["quill-quarter"]!.stockModifier = 8000; // 16 × 81 = 1296 G per share
    draft.players[1]!.shares["quill-quarter"] = 1;
    const landed = moveFrom(draft, "hr-01", 1);
    const debt = act(landed, { type: "payFee", seat: 1, tileId: "hr-02" });
    expect(debt.phase).toBe("debt");
    const settled = act(debt, getDefaultAction(debt, 1)!);
    // 20 + 1296 − 50 = 1266 G left, which covers the 1200 G buyout.
    expect(settled.phase).toBe("rivalBuyout");
    expect(settled.pending).toEqual({
      type: "rivalBuyout",
      tileId: "hr-02",
      ownerSeat: 0,
      feePaid: 50,
      forceBuyCost: 1200,
    });
    expect(settled.players[1]!.cash).toBe(1266);
    expect(settled.players[0]!.cash).toBe(2050);
    const declined = act(settled, { type: "declineBuyout", seat: 1, tileId: "hr-02" });
    expect(declined.activeSeat).toBe(0);
    expect(declined.phase).toBe("awaitRoll");
    expect(declined.shopStates["hr-02"]!.owner).toBe(0);
  });

  it("lets the player choose how many shares to sell during debt", () => {
    const draft = asActive(newGame(), 1);
    draft.phase = "debt";
    draft.pending = {
      type: "debt",
      reason: "loss",
      amountDue: 350,
      creditorSeat: null,
      tileId: null,
      cardTitle: "Test debt",
    };
    draft.players[1]!.cash = 0;
    draft.players[1]!.shares["lantern-lane"] = 5;
    draft.districts["lantern-lane"]!.stockModifier = 900; // 10 × 10 = 100 G per share
    const legalShares = getLegalActions(draft, 1)
      .filter((action) => action.type === "sellStock")
      .map((action) => (action.type === "sellStock" ? action.shares : 0));
    expect(legalShares).toEqual([1, 2, 3, 4, 5]);

    // Selling 2 shares raises 200 G: still 150 G short, so debt stays open.
    const partial = act(draft, { type: "sellStock", seat: 1, districtId: "lantern-lane", shares: 2 });
    expect(partial.phase).toBe("debt");
    expect(partial.players[1]!.cash).toBe(200);
    expect(partial.players[1]!.shares["lantern-lane"]).toBe(3);
    expectError(partial, { type: "sellStock", seat: 1, districtId: "lantern-lane", shares: 4 }, "INSUFFICIENT_SHARES");
    expect(
      getLegalActions(partial, 1)
        .filter((action) => action.type === "sellStock")
        .map((action) => (action.type === "sellStock" ? action.shares : 0)),
    ).toEqual([1, 2, 3]);

    // Selling a chosen 2 more shares (200 G more) settles the 350 G debt and keeps 50 G.
    const paid = act(partial, { type: "sellStock", seat: 1, districtId: "lantern-lane", shares: 2 });
    expect(paid.phase).toBe("awaitRoll");
    expect(paid.activeSeat).toBe(0);
    expect(paid.players[1]!.cash).toBe(50);
    expect(paid.players[1]!.shares["lantern-lane"]).toBe(1);
  });

  it("rejects debt actions that are not possible", () => {
    const draft = asActive(newGame(), 1);
    draft.phase = "debt";
    draft.pending = {
      type: "debt",
      reason: "loss",
      amountDue: 100,
      creditorSeat: null,
      tileId: null,
      cardTitle: "Test debt",
    };
    expectError(draft, { type: "sellStock", seat: 1, districtId: "lantern-lane", shares: 1 }, "INSUFFICIENT_SHARES");
    expectError(draft, { type: "sellShop", seat: 1, tileId: "hr-01" }, "SHOP_STATE_MISMATCH");
    expectError(draft, { type: "buyStock", seat: 1, districtId: "lantern-lane", shares: 1 }, "WRONG_PHASE");
    expectError(asActive(newGame(), 0), { type: "sellShop", seat: 0, tileId: "hr-01" }, "WRONG_PHASE");
  });
});

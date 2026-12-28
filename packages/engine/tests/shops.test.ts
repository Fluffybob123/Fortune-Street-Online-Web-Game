import { describe, expect, it } from "vitest";
import {
  applyAction,
  calculateFeeAmount,
  calculateNetWorth,
  getDefaultAction,
  getLegalActions,
  splitDividendPool,
  type GameConfig,
  type GameState,
} from "../src/index";
import { act, asActive, atTile, clone, expectError, moveFrom, newGame } from "./helpers";

function multiPlayerGame(seats = 4, overrides: Partial<GameConfig> = {}): GameState {
  const characters = ["mira-quill", "bram-oakes", "tessa-fen", "coro-wren"];
  return newGame({
    seed: 31415,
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

describe("shops: buying and declining", () => {
  it("buys an unowned shop for its base price", () => {
    const base = asActive(newGame(), 0);
    const offered = moveFrom(base, "hr-01", 1); // hr-02 Copper Kettle: 240 G
    expect(offered.phase).toBe("shopOffer");
    const openedLog = offered.log[offered.log.length - 1]!;
    expect(openedLog.text).toContain("Copper Kettle");
    expect(openedLog.text).toContain("240 G");

    const bought = act(offered, { type: "buyShop", seat: 0, tileId: "hr-02" });
    expect(bought.players[0]!.cash).toBe(1760);
    expect(bought.shopStates["hr-02"]).toEqual({ owner: 0, invested: 0 });
    expect(bought.activeSeat).toBe(1);
    expect(bought.phase).toBe("awaitRoll");
    const buyLog = bought.log.find((entry) => entry.text.includes("buys Copper Kettle"))!;
    expect(buyLog.changes).toEqual([{ seat: 0, label: "Bought Copper Kettle", amount: -240 }]);
  });

  it("declines an unowned shop without changing cash", () => {
    const base = asActive(newGame(), 0);
    const offered = moveFrom(base, "hr-01", 1);
    const declined = act(offered, { type: "declineShop", seat: 0, tileId: "hr-02" });
    expect(declined.players[0]!.cash).toBe(2000);
    expect(declined.shopStates["hr-02"]).toEqual({ owner: null, invested: 0 });
    expect(declined.activeSeat).toBe(1);
    expect(declined.log.some((entry) => entry.text.includes("declines to buy Copper Kettle"))).toBe(true);
  });

  it("does not offer a shop the player cannot afford", () => {
    const base = asActive(newGame(), 0);
    const poor = atTile(base, "hr-01", { cash: 100 });
    const landed = moveFrom(poor, "hr-01", 1);
    expect(landed.phase).toBe("awaitRoll");
    expect(landed.pending).toBeNull();
    expect(landed.players[0]!.cash).toBe(100);
    expect(landed.shopStates["hr-02"]!.owner).toBeNull();
    expect(landed.activeSeat).toBe(1);
    expect(landed.log.some((entry) => entry.text.includes("more than their 100 G cash"))).toBe(true);
  });
});

describe("shops: investing", () => {
  it("offers investment from 1 G up to the ownership-based capital limit and raises value and fee immediately", () => {
    const base = asActive(newGame(), 0);
    const draft = atTile(base, "hr-01");
    draft.shopStates["hr-02"] = { owner: 0, invested: 0 }; // Copper Kettle: base 240, fee 50; 1 of 6 shops → 0.5× capital cap = 120
    const landed = moveFrom(draft, "hr-01", 1);
    expect(landed.phase).toBe("ownShopInvest");
    expect(landed.pending).toEqual({ type: "ownShopInvest", tileId: "hr-02", maxInvestment: 120, origin: "landing" });

    const legal = getLegalActions(landed, 0);
    expect(legal).toHaveLength(121); // 1..120 plus skip
    expect(legal[0]).toEqual({ type: "invest", seat: 0, tileId: "hr-02", amount: 1 });
    expect(legal[119]).toEqual({ type: "invest", seat: 0, tileId: "hr-02", amount: 120 });
    expect(legal[120]).toEqual({ type: "skipInvest", seat: 0, tileId: "hr-02" });

    expectError(landed, { type: "invest", seat: 0, tileId: "hr-02", amount: 0 }, "INVALID_AMOUNT");
    expectError(landed, { type: "invest", seat: 0, tileId: "hr-02", amount: 121 }, "INVEST_LIMIT");
    expectError(landed, { type: "invest", seat: 0, tileId: "hr-02", amount: 1.5 }, "INVALID_AMOUNT");

    const invested = act(landed, { type: "invest", seat: 0, tileId: "hr-02", amount: 120 });
    expect(invested.players[0]!.cash).toBe(1880);
    expect(invested.shopStates["hr-02"]).toEqual({ owner: 0, invested: 120 });
    // The investment ends the turn, and the next turn starts with a fresh budget.
    expect(invested.turnInvestmentUsed).toBe(0);
    expect(invested.activeSeat).toBe(1);
    const log = invested.log.find((entry) => entry.text.includes("invests 120 G"))!;
    expect(log.changes).toEqual([{ seat: 0, label: "Invested in Copper Kettle", amount: -120 }]);
    expect(log.lines.join(" ")).toContain("value is now 360 G");
    expect(log.lines.join(" ")).toContain("level is now 1");
    // Base fee 50 × ownership 1 × (240 + 2×120) / 240 = 100.
    expect(log.lines.join(" ")).toContain("Current fee: 100 G");
    expect(log.lines.join(" ")).toContain("Investment budget used this turn: 120 / 999 G");
  });

  it("caps one turn of investment at 999 G even when the shop has more room", () => {
    const base = asActive(newGame(), 0);
    const draft = atTile(base, "hr-07", { cash: 5000 });
    // Own all 6 Lantern Lane shops: capital cap 13 × 300 = 3900, so the 999 G turn limit binds.
    for (const tileId of ["hr-01", "hr-02", "hr-04", "hr-06", "hr-08", "hr-34"]) {
      draft.shopStates[tileId] = { owner: 0, invested: 0 };
    }
    const landed = moveFrom(draft, "hr-07", 1);
    expect(landed.pending).toEqual({ type: "ownShopInvest", tileId: "hr-08", maxInvestment: 999, origin: "landing" });
    expectError(landed, { type: "invest", seat: 0, tileId: "hr-08", amount: 1000 }, "INVEST_LIMIT");
    const invested = act(landed, { type: "invest", seat: 0, tileId: "hr-08", amount: 999 });
    expect(invested.players[0]!.cash).toBe(4001);
    expect(invested.shopStates["hr-08"]).toEqual({ owner: 0, invested: 999 });
    expect(invested.turnInvestmentUsed).toBe(0);
    const log = invested.log.find((entry) => entry.text.includes("invests 999 G"))!;
    expect(log.lines.join(" ")).toContain("value is now 1299 G");
    expect(log.lines.join(" ")).toContain("level is now 4");
    expect(log.lines.join(" ")).toContain("Investment budget used this turn: 999 / 999 G");
  });

  it("limits investment by available cash and skips when nothing can be invested", () => {
    const base = asActive(newGame(), 0);
    const poorDraft = atTile(base, "hr-01", { cash: 100 });
    poorDraft.shopStates["hr-02"] = { owner: 0, invested: 0 };
    const poor = moveFrom(poorDraft, "hr-01", 1);
    expect(poor.pending).toEqual({ type: "ownShopInvest", tileId: "hr-02", maxInvestment: 100, origin: "landing" });
    expectError(poor, { type: "invest", seat: 0, tileId: "hr-02", amount: 101 }, "INVEST_LIMIT");

    // A shop at its 1-of-6 capital cap (0.5 × 300 = 150) has no room.
    const maxedDraft = atTile(asActive(newGame(), 0), "hr-07", { cash: 5000 });
    maxedDraft.shopStates["hr-08"] = { owner: 0, invested: 150 };
    const maxed = moveFrom(maxedDraft, "hr-07", 1);
    expect(maxed.phase).toBe("awaitRoll");
    expect(maxed.pending).toBeNull();
    expect(maxed.activeSeat).toBe(1);
    expect(maxed.log.some((entry) => entry.text.includes("cannot invest right now"))).toBe(true);
  });

  it("allows skipping investment", () => {
    const base = asActive(newGame(), 0);
    const draft = atTile(base, "hr-01");
    draft.shopStates["hr-02"] = { owner: 0, invested: 0 };
    const landed = moveFrom(draft, "hr-01", 1);
    expect(getDefaultAction(landed, 0)).toEqual({ type: "skipInvest", seat: 0, tileId: "hr-02" });
    const skipped = act(landed, { type: "skipInvest", seat: 0, tileId: "hr-02" });
    expect(skipped.players[0]!.cash).toBe(2000);
    expect(skipped.shopStates["hr-02"]!.invested).toBe(0);
    expect(skipped.activeSeat).toBe(1);
  });
});

describe("shops: rival fees, buyouts, and resting owners", () => {
  it("pays the fee first, then offers the buyout, and declining ends the turn", () => {
    const base = asActive(newGame(), 0);
    const draft = atTile(asActive(clone(base), 1), "hr-01");
    draft.shopStates["hr-02"] = { owner: 0, invested: 0 };
    const landed = moveFrom(draft, "hr-01", 1);
    expect(landed.phase).toBe("rivalShop");
    expect(landed.pending).toEqual({
      type: "rivalShop",
      tileId: "hr-02",
      ownerSeat: 0,
      fee: 50,
      forceBuyCost: 1200,
    });
    expect(getDefaultAction(landed, 1)).toEqual({ type: "payFee", seat: 1, tileId: "hr-02" });
    const legal = getLegalActions(landed, 1);
    expect(legal.map((action) => action.type)).toEqual(["payFee"]);
    // The buyout cannot happen before the fee is paid.
    expectError(landed, { type: "forceBuy", seat: 1, tileId: "hr-02" }, "WRONG_PHASE");

    const paid = act(landed, { type: "payFee", seat: 1, tileId: "hr-02" });
    expect(paid.players[1]!.cash).toBe(1950);
    expect(paid.players[0]!.cash).toBe(2050);
    expect(paid.shopStates["hr-02"]!.owner).toBe(0);
    expect(paid.phase).toBe("rivalBuyout");
    expect(paid.pending).toEqual({
      type: "rivalBuyout",
      tileId: "hr-02",
      ownerSeat: 0,
      feePaid: 50,
      forceBuyCost: 1200,
    });
    expect(getLegalActions(paid, 1).map((action) => action.type)).toEqual(["forceBuy", "declineBuyout"]);
    const feeLog = paid.log.find((entry) => entry.kind === "fee")!;
    expect(feeLog.text).toContain("pays a 50 G fee for Copper Kettle to Mira Quill");
    expect(feeLog.changes).toEqual([
      { seat: 1, label: "Fee for Copper Kettle", amount: -50 },
      { seat: 0, label: "Fee for Copper Kettle", amount: 50 },
    ]);

    const declined = act(paid, { type: "declineBuyout", seat: 1, tileId: "hr-02" });
    expect(declined.players[1]!.cash).toBe(1950);
    expect(declined.players[0]!.cash).toBe(2050);
    expect(declined.shopStates["hr-02"]!.owner).toBe(0);
    expect(declined.activeSeat).toBe(0);
    expect(declined.phase).toBe("awaitRoll");
    expect(declined.log.some((entry) => entry.text.includes("declines to buy out Copper Kettle"))).toBe(true);
  });

  it("only offers the buyout when cash after the fee still covers 5 × value", () => {
    const landed = (cash: number) => {
      const draft = atTile(asActive(newGame(), 1), "hr-01", { cash });
      draft.shopStates["hr-02"] = { owner: 0, invested: 0 }; // fee 50, buyout 1200
      return moveFrom(draft, "hr-01", 1);
    };
    // 1249 G covers the fee but leaves 1199 G, one short of the buyout.
    const short = act(landed(1249), { type: "payFee", seat: 1, tileId: "hr-02" });
    expect(short.players[1]!.cash).toBe(1199);
    expect(short.phase).toBe("awaitRoll");
    expect(short.activeSeat).toBe(0);
    expect(short.shopStates["hr-02"]!.owner).toBe(0);
    expect(short.log.some((entry) => entry.lines.some((line) => line.includes("does not cover the buyout after the fee")))).toBe(true);

    // 1250 G leaves exactly 1200 G after the fee, so the buyout opens.
    const exact = act(landed(1250), { type: "payFee", seat: 1, tileId: "hr-02" });
    expect(exact.phase).toBe("rivalBuyout");
    expect(exact.pending).toMatchObject({ type: "rivalBuyout", feePaid: 50, forceBuyCost: 1200 });
    expect(getLegalActions(exact, 1).map((action) => action.type)).toEqual(["forceBuy", "declineBuyout"]);
  });

  it("charges the fee and the buyout separately, with the seller getting 3 × value and the Bank 2 × value", () => {
    const draft = atTile(asActive(newGame(), 1), "hr-01", { cash: 1250 });
    draft.shopStates["hr-02"] = { owner: 0, invested: 0 }; // value 240, fee 50, buyout 1200
    const landed = moveFrom(draft, "hr-01", 1);
    const afterFee = act(landed, { type: "payFee", seat: 1, tileId: "hr-02" });
    expect(afterFee.players[1]!.cash).toBe(1200);
    expect(afterFee.players[0]!.cash).toBe(2050);
    const bought = act(afterFee, { type: "forceBuy", seat: 1, tileId: "hr-02" });
    expect(bought.players[1]!.cash).toBe(0);
    // Fee 50 G already paid + 3 × 240 = 720 G to the seller; the Bank keeps 2 × 240 = 480 G.
    expect(bought.players[0]!.cash).toBe(2050 + 720);
    expect(bought.shopStates["hr-02"]).toEqual({ owner: 1, invested: 0 });
    expect(bought.activeSeat).toBe(0);
    expect(bought.phase).toBe("awaitRoll");
    const log = bought.log.find((entry) => entry.text.includes("buys out Copper Kettle"))!;
    expect(log.changes).toEqual([
      { seat: 1, label: "Bought out Copper Kettle", amount: -1200 },
      { seat: 0, label: "Sold Copper Kettle to Bram Oakes", amount: 720 },
    ]);
    expect(log.lines.join(" ")).toContain("Fee 50 G was paid first");
    expect(log.lines.join(" ")).toContain("receives 720 G (3 × value)");
    expect(log.lines.join(" ")).toContain("Bank keeps 480 G");
  });

  it("uses the district ownership multiplier and truncates to whole gold", () => {
    // Pure formula: floor(baseFee × ownership multiplier × (basePrice + 2 × invested) / basePrice).
    const shop = { name: "Copper Kettle", basePrice: 240, baseFee: 50 };
    expect(calculateFeeAmount(shop, 0, 6, 1)).toBe(50);
    expect(calculateFeeAmount(shop, 0, 6, 2)).toBe(62); // 50 × 1.25 = 62.5 → 62
    expect(calculateFeeAmount(shop, 0, 6, 3)).toBe(100); // 50 × 2
    expect(calculateFeeAmount(shop, 0, 6, 4)).toBe(137); // 50 × 2.75 = 137.5 → 137
    expect(calculateFeeAmount(shop, 0, 6, 5)).toBe(212); // 50 × 4.25 = 212.5 → 212
    expect(calculateFeeAmount(shop, 0, 6, 6)).toBe(337); // 50 × 6.75 = 337.5 → 337
    expect(calculateFeeAmount(shop, 240, 6, 1)).toBe(150); // 50 × 1 × 720 / 240
    expect(calculateFeeAmount({ name: "Inkwell", basePrice: 400, baseFee: 80 }, 0, 4, 3)).toBe(200); // 80 × 2.5
    expect(calculateFeeAmount({ name: "Brass Bellows", basePrice: 420, baseFee: 90 }, 0, 4, 2)).toBe(112); // 112.5 → 112
    // 5-shop, 7-shop, and 8-shop district rows from the Wii table.
    expect(calculateFeeAmount(shop, 0, 5, 5)).toBe(300); // 50 × 6
    expect(calculateFeeAmount(shop, 0, 7, 3)).toBe(87); // 50 × 1.75 = 87.5 → 87
    expect(calculateFeeAmount(shop, 0, 7, 7)).toBe(375); // 50 × 7.5
    expect(calculateFeeAmount(shop, 0, 8, 8)).toBe(400); // 50 × 8

    const draft = atTile(asActive(newGame(), 1), "hr-01");
    // Owner seat 0 holds hr-01 (Glow & Wick) and hr-02 (Copper Kettle) in Lantern Lane.
    draft.shopStates["hr-01"] = { owner: 0, invested: 0 };
    draft.shopStates["hr-02"] = { owner: 0, invested: 0 };
    // A shop in another district must not count.
    draft.shopStates["hr-09"] = { owner: 0, invested: 0 };
    const landed = moveFrom(draft, "hr-01", 1);
    // 2 of 6 owned → 1.25 × 50 = 62.5 → 62.
    expect(landed.pending).toMatchObject({ type: "rivalShop", fee: 62, forceBuyCost: 1200 });

    // With investment, value rises and so does the fee: 50 × 1.25 × (240 + 480) / 240 = 187.5 → 187.
    const investedDraft = clone(draft);
    investedDraft.shopStates["hr-02"] = { owner: 0, invested: 240 }; // value 480, level 2
    const investedLanded = moveFrom(investedDraft, "hr-01", 1);
    expect(investedLanded.pending).toMatchObject({ type: "rivalShop", fee: 187, forceBuyCost: 2400 });
  });

  it("buys out a leveled shop after the fee and keeps its level and value", () => {
    const base = asActive(newGame(), 0);
    const draft = atTile(asActive(clone(base), 1), "hr-01", { cash: 3000 });
    draft.shopStates["hr-02"] = { owner: 0, invested: 240 }; // value 480, level 2, fee 150, buyout 2400
    const landed = moveFrom(draft, "hr-01", 1);
    expect(landed.pending).toMatchObject({
      type: "rivalShop",
      ownerSeat: 0,
      fee: 150,
      forceBuyCost: 2400,
    });
    const afterFee = act(landed, { type: "payFee", seat: 1, tileId: "hr-02" });
    expect(afterFee.phase).toBe("rivalBuyout");
    expect(afterFee.players[1]!.cash).toBe(2850);
    expect(afterFee.players[0]!.cash).toBe(2150);
    const bought = act(afterFee, { type: "forceBuy", seat: 1, tileId: "hr-02" });
    expect(bought.players[1]!.cash).toBe(450);
    // 2150 + 3 × 480 = 3590; the Bank keeps 2 × 480 = 960.
    expect(bought.players[0]!.cash).toBe(3590);
    expect(bought.shopStates["hr-02"]).toEqual({ owner: 1, invested: 240 });
    expect(bought.activeSeat).toBe(0);
    const log = bought.log.find((entry) => entry.text.includes("buys out Copper Kettle"))!;
    expect(log.changes).toEqual([
      { seat: 1, label: "Bought out Copper Kettle", amount: -2400 },
      { seat: 0, label: "Sold Copper Kettle to Bram Oakes", amount: 1440 },
    ]);
    expect(log.lines.join(" ")).toContain("keeps its level 2");
    expect(log.lines.join(" ")).toContain("Bank keeps 960 G");
  });

  it("does not allow a buyout without the full cash price after the fee, even with other assets", () => {
    const base = asActive(newGame(), 0);
    const draft = atTile(asActive(clone(base), 1), "hr-01", { cash: 1199 });
    draft.shopStates["hr-02"] = { owner: 0, invested: 0 }; // value 240 → buyout 1200
    draft.shopStates["hr-08"] = { owner: 1, invested: 0 }; // a valuable asset for seat 1
    const landed = moveFrom(draft, "hr-01", 1);
    expect(landed.pending).toMatchObject({ type: "rivalShop", fee: 50, forceBuyCost: 1200 });
    expect(getLegalActions(landed, 1).map((action) => action.type)).toEqual(["payFee"]);
    expectError(landed, { type: "forceBuy", seat: 1, tileId: "hr-02" }, "WRONG_PHASE");
    // Paying still works normally, and the turn ends without a buyout offer.
    const paid = act(landed, { type: "payFee", seat: 1, tileId: "hr-02" });
    expect(paid.players[1]!.cash).toBe(1149);
    expect(paid.shopStates["hr-08"]!.owner).toBe(1);
    expect(paid.phase).toBe("awaitRoll");
    expect(paid.activeSeat).toBe(0);
    expect(paid.log.some((entry) => entry.lines.some((line) => line.includes("does not cover the buyout after the fee")))).toBe(true);
    expectError(paid, { type: "declineBuyout", seat: 0, tileId: "hr-02" }, "WRONG_PHASE");
  });

  it("uses extraValue from venture cards for the fee and the buyout price", () => {
    const draft = atTile(asActive(newGame(), 1), "hr-01", { cash: 2000 });
    draft.shopStates["hr-02"] = { owner: 0, invested: 0, extraValue: 48 }; // value 288; card value does not change the fee
    const landed = moveFrom(draft, "hr-01", 1);
    // Fee = 50 × 1 = 50; buyout = 5 × 288 = 1440.
    expect(landed.pending).toMatchObject({ type: "rivalShop", fee: 50, forceBuyCost: 1440 });
    const afterFee = act(landed, { type: "payFee", seat: 1, tileId: "hr-02" });
    expect(afterFee.phase).toBe("rivalBuyout");
    expect(afterFee.players[1]!.cash).toBe(1950);
    const bought = act(afterFee, { type: "forceBuy", seat: 1, tileId: "hr-02" });
    expect(bought.players[1]!.cash).toBe(510);
    expect(bought.players[0]!.cash).toBe(2000 + 50 + 864); // 3 × 288 = 864
    expect(bought.shopStates["hr-02"]).toEqual({ owner: 1, invested: 0, extraValue: 48 });
  });

  it("charges nothing and blocks force-buy while the owner rests", () => {
    const base = asActive(newGame(), 0);
    const draft = asActive(clone(base), 1);
    draft.players[0]!.resting = true;
    draft.players[1]!.position = "hr-01";
    draft.shopStates["hr-02"] = { owner: 0, invested: 0 };
    draft.phase = "awaitRoll";
    draft.pending = null;
    draft.movement = null;
    const landed = moveFrom(draft, "hr-01", 1);
    expect(landed.players[1]!.cash).toBe(2000);
    expect(landed.players[0]!.cash).toBe(2000);
    expect(landed.pending).toBeNull();
    expect(landed.phase).toBe("awaitRoll");
    expect(landed.activeSeat).toBe(0);
    expect(landed.log.some((entry) => entry.text.includes("who is resting. No fee is charged."))).toBe(true);
    // Resting is cleared at the start of the owner's next turn.
    expect(landed.players[0]!.resting).toBe(false);
  });
});

describe("fees: dividends and rounding", () => {
  it("splits dividend pools by shares with leftover gold to largest remainders, ties to lowest seat", () => {
    // Pool 5 across three equal holders: floor(5/3) = 1 each, 2 left over → seats 0 and 1.
    expect(splitDividendPool(5, [{ seat: 0, shares: 1 }, { seat: 1, shares: 1 }, { seat: 2, shares: 1 }])).toEqual([
      { seat: 0, shares: 1, amount: 2 },
      { seat: 1, shares: 1, amount: 2 },
      { seat: 2, shares: 1, amount: 1 },
    ]);
    // Largest remainders first: 11 × 1/6, 2/6, 3/6 → 1 r5, 3 r4, 5 r3; two leftovers to seats 0 and 1.
    expect(splitDividendPool(11, [{ seat: 0, shares: 1 }, { seat: 1, shares: 2 }, { seat: 2, shares: 3 }])).toEqual([
      { seat: 0, shares: 1, amount: 2 },
      { seat: 1, shares: 2, amount: 4 },
      { seat: 2, shares: 3, amount: 5 },
    ]);
    // Exact split, no leftovers.
    expect(splitDividendPool(10, [{ seat: 0, shares: 2 }, { seat: 1, shares: 3 }])).toEqual([
      { seat: 0, shares: 2, amount: 4 },
      { seat: 1, shares: 3, amount: 6 },
    ]);
    // Zero shares are ignored; zero pool pays zero.
    expect(splitDividendPool(0, [{ seat: 0, shares: 5 }])).toEqual([{ seat: 0, shares: 5, amount: 0 }]);
    expect(splitDividendPool(10, [{ seat: 0, shares: 0 }])).toEqual([]);
  });

  it("pays the full fee to the owner and Bank-funded dividends to holders, including owner and payer", () => {
    const game = multiPlayerGame(4); // 4 seats
    const draft = asActive(clone(game), 3);
    draft.players[3]!.position = "hr-01";
    draft.shopStates["hr-02"] = { owner: 0, invested: 0 }; // fee 50: owner gets 50, dividend pool 16% = 8
    draft.players[0]!.shares["lantern-lane"] = 1;
    draft.players[1]!.shares["lantern-lane"] = 1;
    draft.players[2]!.shares["lantern-lane"] = 1;
    draft.players[3]!.shares["lantern-lane"] = 1;
    const landed = moveFrom(draft, "hr-01", 1);
    expect(landed.pending).toMatchObject({ type: "rivalShop", ownerSeat: 0, fee: 50 });
    const paid = act(landed, { type: "payFee", seat: 3, tileId: "hr-02" });

    // 4 shares → 16% dividend = 8 G, split 2 each. The payer's own 2 G dividend cuts the net cost to 48.
    expect(paid.players[3]!.cash).toBe(2000 - 50 + 2);
    expect(paid.players[0]!.cash).toBe(2000 + 50 + 2);
    expect(paid.players[1]!.cash).toBe(2000 + 2);
    expect(paid.players[2]!.cash).toBe(2000 + 2);
    const feeLog = paid.log.find((entry) => entry.kind === "fee")!;
    expect(feeLog.changes).toEqual([
      { seat: 3, label: "Fee for Copper Kettle", amount: -50 },
      { seat: 0, label: "Fee for Copper Kettle", amount: 50 },
      { seat: 0, label: "Dividend · Lantern Lane (1 shares)", amount: 2 },
      { seat: 1, label: "Dividend · Lantern Lane (1 shares)", amount: 2 },
      { seat: 2, label: "Dividend · Lantern Lane (1 shares)", amount: 2 },
      { seat: 3, label: "Dividend · Lantern Lane (1 shares)", amount: 2 },
    ]);
    // Bank-funded dividend adds 8 G to player cash; external flows are -50 + 50 + 8.
    expect(feeLog.changes.reduce((sum, change) => sum + change.amount, 0)).toBe(8);
    expect(feeLog.lines.join(" ")).toContain("The Bank pays a 8 G dividend (16% of the fee)");
    expect(feeLog.lines.join(" ")).toContain("Mira Quill (1 shares): +2 G");
    // Paying a fee does not move stock prices or shares. Lantern Lane stock = 4% × 250 average = 10 G.
    expect(paid.players[0]!.shares["lantern-lane"]).toBe(1);
    expect(calculateNetWorth(paid, 0)).toBe(2000 + 50 + 2 + 10 + 240);
  });

  it("caps the dividend pool at 20% for 5 or more shares and uses the lowest seat for leftover ties", () => {
    const game = multiPlayerGame(4);
    const draft = asActive(clone(game), 3);
    draft.players[3]!.position = "hr-01";
    draft.shopStates["hr-02"] = { owner: 0, invested: 0 };
    draft.players[0]!.shares["lantern-lane"] = 2;
    draft.players[1]!.shares["lantern-lane"] = 3;
    draft.players[2]!.shares["lantern-lane"] = 0;
    const landed = moveFrom(draft, "hr-01", 1);
    const paid = act(landed, { type: "payFee", seat: 3, tileId: "hr-02" });
    // 5 shares → 20% cap → pool 10 G, split 2:3 → 4 and 6 G.
    expect(paid.players[3]!.cash).toBe(1950);
    expect(paid.players[0]!.cash).toBe(2000 + 50 + 4);
    expect(paid.players[1]!.cash).toBe(2000 + 6);
    expect(paid.players[2]!.cash).toBe(2000);
    const feeLog = paid.log.find((entry) => entry.kind === "fee")!;
    expect(feeLog.lines.join(" ")).toContain("The Bank pays a 10 G dividend (20% of the fee)");
  });

  it("gives the full fee to the owner when nobody holds district shares", () => {
    const draft = asActive(newGame(), 1);
    draft.players[1]!.position = "hr-01";
    draft.shopStates["hr-02"] = { owner: 0, invested: 0 };
    // A holder in a different district does not share this fee.
    draft.players[1]!.shares["bakers-court"] = 10;
    const landed = moveFrom(draft, "hr-01", 1);
    const paid = act(landed, { type: "payFee", seat: 1, tileId: "hr-02" });
    expect(paid.players[0]!.cash).toBe(2050);
    expect(paid.players[1]!.cash).toBe(1950);
    const feeLog = paid.log.find((entry) => entry.kind === "fee")!;
    expect(feeLog.changes).toEqual([
      { seat: 1, label: "Fee for Copper Kettle", amount: -50 },
      { seat: 0, label: "Fee for Copper Kettle", amount: 50 },
    ]);
    expect(feeLog.lines.join(" ")).toContain("receives the full 50 G fee. No dividend is paid");
  });
});

describe("shops: sales during debt", () => {
  it("sells a shop for 75% of its value and resets it to unowned", () => {
    const draft = asActive(newGame(), 1);
    draft.players[1]!.cash = 0;
    draft.players[1]!.shares = { "lantern-lane": 0, "bakers-court": 0, "quill-quarter": 0, "greenroot": 0 };
    draft.shopStates["hr-02"] = { owner: 1, invested: 240 }; // value 480, level 2, sale 360
    draft.phase = "debt";
    draft.pending = {
      type: "debt",
      reason: "loss",
      amountDue: 200,
      creditorSeat: null,
      tileId: null,
      cardTitle: "Test debt",
    };
    expect(getDefaultAction(draft, 1)).toEqual({ type: "sellShop", seat: 1, tileId: "hr-02" });
    const after = act(draft, { type: "sellShop", seat: 1, tileId: "hr-02" });
    // Foreclosure: 360 G is paid immediately; the base shop is offered at auction first.
    expect(after.players[1]!.cash).toBe(360);
    expect(after.shopStates["hr-02"]).toEqual({ owner: null, invested: 0 });
    expect(after.phase).toBe("auction");
    expect(after.pending).toMatchObject({
      type: "auction",
      kind: "debt",
      tileId: "hr-02",
      sellerSeat: 1,
      startingBid: 240,
      currentBid: 240,
    });
    const saleLog = after.log.find((entry) => entry.text.includes("sells Copper Kettle to the Bank for 360 G"))!;
    expect(saleLog.changes).toEqual([{ seat: 1, label: "Debt sale · Copper Kettle", amount: 360 }]);
    expect(saleLog.text).toContain("75% of its 480 G value");
    expect(saleLog.lines.join(" ")).toContain("resets to its base state and is auctioned");
    // No one bids, the debt resumes, and the 360 G sale covers the 200 G loss leaving 160 G.
    const settled = act(after, { type: "auctionPass", seat: 0 });
    expect(settled.players[1]!.cash).toBe(160);
    expect(settled.log.some((entry) => entry.text.includes("pays 200 G"))).toBe(true);
    expect(settled.activeSeat).toBe(0);
    expect(settled.phase).toBe("awaitRoll");
  });

  it("accepts a shop sale as a direct action during debt and rejects sales outside debt", () => {
    const draft = asActive(newGame(), 1);
    draft.phase = "debt";
    draft.pending = {
      type: "debt",
      reason: "loss",
      amountDue: 50,
      creditorSeat: null,
      tileId: null,
      cardTitle: "Test debt",
    };
    draft.players[1]!.cash = 0;
    draft.shopStates["hr-01"] = { owner: 1, invested: 0 };
    const result = applyAction(draft, { type: "sellShop", seat: 1, tileId: "hr-01" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state.phase).toBe("auction");
      const settled = act(result.state, { type: "auctionPass", seat: 0 });
      expect(settled.players[1]!.cash).toBe(100); // 150 sale (75% of 200) − 50 loss; no bidder for the base shop
      expect(settled.shopStates["hr-01"]).toEqual({ owner: null, invested: 0 });
    }

    const notOwned = clone(draft);
    expectError(notOwned, { type: "sellShop", seat: 1, tileId: "hr-02" }, "SHOP_STATE_MISMATCH");
    expectError(asActive(newGame(), 0), { type: "sellShop", seat: 0, tileId: "hr-01" }, "WRONG_PHASE");
  });
});

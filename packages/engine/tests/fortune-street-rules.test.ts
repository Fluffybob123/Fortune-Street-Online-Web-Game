import { describe, expect, it } from "vitest";
import { GAME_RULES, VENTURE_CARD_IDS, type Suit } from "@fortune-avenue/shared";
import {
  calculateFeeAmount,
  calculateStockPrice,
  getLegalActions,
  rollDie,
  upgradeSavedGame,
  type GameAction,
  type GameState,
} from "../src/index";
import { act, asActive, atTile, clone, moveFrom, newGame } from "./helpers";

const ALL_SUITS: Suit[] = ["spade", "heart", "diamond", "club"];

type Setup = {
  cash?: number;
  position?: string;
  suits?: Suit[];
  suitYourself?: number;
  shares?: Record<string, number>;
  shops?: { tileId: string; owner: number; invested?: number; extraValue?: number }[];
  nextRoll?: number;
};

function withNextRoll(state: GameState, roll: number): GameState {
  for (let rngState = 1; rngState < 100000; rngState += 1) {
    const probe = clone(state);
    probe.secret.rngState = rngState;
    if (rollDie(probe) === roll) {
      const draft = clone(state);
      draft.secret.rngState = rngState;
      return draft;
    }
  }
  throw new Error(`Could not find an RNG state for roll ${roll}`);
}

function revealCard(cardId: string, setup: Setup = {}): GameState {
  const draft = asActive(newGame({ seed: 777 }), 0);
  const player = draft.players[0]!;
  player.cash = setup.cash ?? 2000;
  player.position = setup.position ?? "hr-17";
  if (setup.suits) player.suits = [...setup.suits];
  if (setup.suitYourself !== undefined) player.suitYourself = setup.suitYourself;
  for (const [districtId, shares] of Object.entries(setup.shares ?? {})) {
    player.shares[districtId] = shares;
  }
  for (const shop of setup.shops ?? []) {
    draft.shopStates[shop.tileId] = {
      owner: shop.owner,
      invested: shop.invested ?? 0,
      ...(shop.extraValue !== undefined ? { extraValue: shop.extraValue } : {}),
    };
  }
  draft.ventureMarks = Array.from({ length: GAME_RULES.venture.cardsInGrid }, () => null);
  const filler = VENTURE_CARD_IDS.filter((id) => id !== cardId);
  draft.secret.cardGrid = Array.from({ length: GAME_RULES.venture.cardsInGrid }, (_, index) =>
    index === 0 ? cardId : (filler[index % filler.length] as string),
  );
  draft.phase = "venturePick";
  draft.pending = { type: "venturePick" };
  const revealed = act(draft, { type: "pickVenture", seat: 0, panelIndex: 0 });
  return setup.nextRoll ? withNextRoll(revealed, setup.nextRoll) : revealed;
}

function cardActions(state: GameState): Extract<GameAction, { type: "resolveVenture" }>[] {
  return getLegalActions(state, 0).filter(
    (action): action is Extract<GameAction, { type: "resolveVenture" }> => action.type === "resolveVenture",
  );
}

function takeCardAction(state: GameState, choice?: string): GameState {
  const actions = cardActions(state);
  const action =
    choice !== undefined
      ? actions.find((candidate) => candidate.choice === choice)
      : (actions.find((candidate) => candidate.choice !== undefined) ?? actions[0]);
  if (!action) throw new Error("No card action");
  return act(state, action);
}

describe("Fortune Street exact rules: Suit Yourself", () => {
  it("buys a Suit Yourself card, fills a missing suit at the Bank, and promotes", () => {
    const revealed = revealCard("wild-deal", { cash: 500, suits: ["spade", "heart", "diamond"] });
    expect(revealed.pending).toMatchObject({ type: "venture", choiceKind: "confirm", optional: true, options: ["buy"] });
    const bought = takeCardAction(revealed, "buy");
    expect(bought.players[0]!.cash).toBe(400);
    expect(bought.players[0]!.suitYourself).toBe(1);
    expect(bought.activeSeat).toBe(1);

    const turn = asActive(bought, 0);
    turn.players[0]!.position = "hr-04";
    const landed = moveFrom(turn, "hr-04", 1);
    const player = landed.players[0]!;
    expect(player.level).toBe(2);
    expect(player.suitYourself).toBe(0);
    expect(player.suits).toEqual([]);
    // Salary = 250 + 150 × level before promotion (1) + floor(0 / 10) = 400.
    expect(player.cash).toBe(800);
    const salaryLog = landed.log.find((entry) => entry.kind === "salary")!;
    expect(salaryLog.lines.join(" ")).toContain("1 Suit Yourself card filled the missing suit.");
    expect(landed.phase).toBe("stockTrading");
  });

  it("does not promote at the Bank when Suit Yourself cards cannot fill every missing suit", () => {
    const base = atTile(asActive(newGame(), 0), "hr-04", { suits: ["spade"], level: 1 });
    base.players[0]!.suitYourself = 1;
    const landed = moveFrom(base, "hr-04", 1);
    const player = landed.players[0]!;
    expect(player.level).toBe(1);
    expect(player.suitYourself).toBe(1);
    expect(player.suits).toEqual(["spade"]);
    expect(player.cash).toBe(2000);
    expect(landed.phase).toBe("stockTrading");
    expect(landed.log.some((entry) => entry.kind === "salary")).toBe(false);
  });

  it("pays 100 G when a Suit Yourself award overflows the 9-card limit", () => {
    const revealed = revealCard("lucky-wild", { suitYourself: 9 });
    const resolved = takeCardAction(revealed);
    expect(resolved.players[0]!.suitYourself).toBe(9);
    expect(resolved.players[0]!.cash).toBe(2100);
    expect(resolved.log.some((entry) => entry.kind === "venture" && entry.lines.some((line) => line.includes("+100 G")))).toBe(true);
  });

  it("caps Suit Yourself awards at 9 for all-player and half-roll cards without paying unverified gold", () => {
    const gift = takeCardAction(revealCard("wild-gift", { suitYourself: 9 }));
    expect(gift.players[0]!.suitYourself).toBe(9);
    expect(gift.players[0]!.cash).toBe(2000);
    expect(gift.players[1]!.suitYourself).toBe(1);
    expect(
      gift.log.some((entry) => entry.kind === "venture" && entry.lines.some((line) => line.includes("not received (limit 9)"))),
    ).toBe(true);

    const roll = takeCardAction(revealCard("wild-roll", { suitYourself: 8, nextRoll: 6 }));
    expect(roll.players[0]!.suitYourself).toBe(9);
    expect(roll.players[0]!.cash).toBe(2000);
  });

  it("gives all missing suits first, or a Suit Yourself card when all four suits are held", () => {
    const missing = takeCardAction(revealCard("wild-hand", { suits: ["spade", "heart"] }));
    expect(missing.players[0]!.suits).toEqual(ALL_SUITS);
    expect(missing.players[0]!.suitYourself).toBe(0);

    const full = takeCardAction(revealCard("wild-hand", { suits: ALL_SUITS, suitYourself: 2 }));
    expect(full.players[0]!.suits).toEqual(ALL_SUITS);
    expect(full.players[0]!.suitYourself).toBe(3);
  });

  it("clears Suit Yourself cards and suits on bankruptcy", () => {
    const draft = asActive(newGame(), 0);
    draft.players[0]!.cash = 0;
    draft.players[0]!.suits = [...ALL_SUITS];
    draft.players[0]!.suitYourself = 4;
    draft.shopStates["hr-01"] = { owner: 0, invested: 0 }; // sale value 150
    draft.phase = "debt";
    draft.pending = {
      type: "debt",
      reason: "loss",
      amountDue: 1000,
      creditorSeat: null,
      tileId: null,
      cardTitle: "Test debt",
    };
    const sold = act(draft, { type: "sellShop", seat: 0, tileId: "hr-01" });
    expect(sold.phase).toBe("auction");
    const passed = act(sold, { type: "auctionPass", seat: 1 });
    expect(passed.players[0]!.bankrupt).toBe(true);
    expect(passed.players[0]!.suits).toEqual([]);
    expect(passed.players[0]!.suitYourself).toBe(0);
    expect(passed.players[0]!.cash).toBe(0);
  });
});

describe("Fortune Street exact rules: paid warps, discounts, and bank capital", () => {
  it("lets the player pay 100 G to zoom to the Bank or decline and keep the cash", () => {
    const revealed = revealCard("bank-hop", { cash: 500 });
    expect(revealed.pending).toMatchObject({ type: "venture", choiceKind: "confirm", optional: true, options: ["pay"] });

    const declined = act(revealed, { type: "resolveVenture", seat: 0, cardId: "bank-hop" });
    expect(declined.players[0]!.cash).toBe(500);
    expect(declined.players[0]!.position).toBe("hr-17");
    expect(declined.activeSeat).toBe(1);

    const paid = takeCardAction(revealed, "pay");
    expect(paid.players[0]!.cash).toBe(400);
    expect(paid.players[0]!.position).toBe("hr-05");
    expect(paid.phase).toBe("stockTrading");
    expect(paid.pending).toMatchObject({ type: "stockTrading", context: "card-bank" });
    expect(paid.log.some((entry) => entry.kind === "venture" && entry.text.includes("pays 100 G"))).toBe(true);
  });

  it("cannot pay a zoom fee without enough cash, so the card does nothing", () => {
    const revealed = revealCard("bank-hop", { cash: 50 });
    expect(revealed.pending).toMatchObject({ type: "venture", optional: true, options: [] });
    expect(cardActions(revealed).some((action) => action.choice === "pay")).toBe(false);
    const resolved = act(revealed, { type: "resolveVenture", seat: 0, cardId: "bank-hop" });
    expect(resolved.players[0]!.cash).toBe(50);
    expect(resolved.players[0]!.position).toBe("hr-17");
    expect(resolved.activeSeat).toBe(1);
  });

  it("charges 100 G for a chosen non-suit, non-venture tile zoom", () => {
    const revealed = revealCard("paid-shortcut", { cash: 300, position: "hr-17" });
    expect(revealed.pending).toMatchObject({ type: "venture", choiceKind: "tile", optional: true });
    expect(cardActions(revealed).some((action) => action.choice === "hr-01")).toBe(true);
    const zoomed = takeCardAction(revealed, "hr-01");
    expect(zoomed.players[0]!.cash).toBe(200);
    expect(zoomed.players[0]!.position).toBe("hr-01");
    expect(zoomed.phase).toBe("shopOffer");
    expect(zoomed.pending).toMatchObject({ type: "shopOffer", tileId: "hr-01" });
    expect(zoomed.log.some((entry) => entry.kind === "venture" && entry.text.includes("pays 100 G"))).toBe(true);
  });

  it("applies free and half-price extra-move landings on owned shops", () => {
    const free = takeCardAction(
      revealCard("browse-roll", {
        position: "hr-01",
        nextRoll: 1,
        shops: [{ tileId: "hr-02", owner: 1 }],
      }),
    );
    expect(free.players[0]!.position).toBe("hr-02");
    expect(free.phase).toBe("rivalShop");
    expect(free.pending).toMatchObject({ type: "rivalShop", tileId: "hr-02", fee: 0 });
    const freeLog = free.log.find((entry) => entry.kind === "shop" && entry.text.includes("lands on Copper Kettle"))!;
    expect(freeLog.lines.join(" ")).toContain("no fee is charged");

    const half = takeCardAction(
      revealCard("half-price-roll", {
        position: "hr-01",
        nextRoll: 1,
        shops: [{ tileId: "hr-02", owner: 1 }],
      }),
    );
    expect(half.players[0]!.position).toBe("hr-02");
    expect(half.pending).toMatchObject({ type: "rivalShop", tileId: "hr-02", fee: 25 });
    const halfLog = half.log.find((entry) => entry.kind === "shop" && entry.text.includes("lands on Copper Kettle"))!;
    expect(halfLog.lines.join(" ")).toContain("halved from 50 G to 25 G");
  });

  it("invests Bank money up to the card cap without reducing the player's cash", () => {
    const revealed = revealCard("bank-capital-200", {
      cash: 500,
      shops: [
        { tileId: "hr-01", owner: 0 },
        { tileId: "hr-02", owner: 0 },
      ],
    });
    const opened = takeCardAction(revealed, "hr-02");
    expect(opened.phase).toBe("ownShopInvest");
    expect(opened.pending).toMatchObject({
      type: "ownShopInvest",
      tileId: "hr-02",
      origin: "card",
      maxInvestment: 200,
      bankFunded: true,
    });
    const invested = act(opened, { type: "invest", seat: 0, tileId: "hr-02", amount: 150 });
    expect(invested.players[0]!.cash).toBe(500);
    expect(invested.shopStates["hr-02"]!.invested).toBe(150);
    expect(invested.activeSeat).toBe(1);
    const log = invested.log.find((entry) => entry.text.includes("the Bank invests 150 G"))!;
    expect(log.lines.join(" ")).toContain("no cash was paid");
    expect(log.changes).toEqual([]);

    // With one shop owned the capital room is 0.5 × 240 = 120, so the room limits the Bank investment.
    const roomLimited = takeCardAction(revealCard("bank-capital-200", { cash: 500, shops: [{ tileId: "hr-02", owner: 0 }] }), "hr-02");
    expect(roomLimited.pending).toMatchObject({ maxInvestment: 120, bankFunded: true });

    // Card value growth counts toward the capital ceiling, so it reduces the Bank-funded room.
    const grown = takeCardAction(
      revealCard("bank-capital-400", {
        cash: 500,
        shops: [{ tileId: "hr-02", owner: 0, extraValue: 40 }],
      }),
      "hr-02",
    );
    expect(grown.pending).toMatchObject({ maxInvestment: 80, bankFunded: true });
  });
});

describe("Fortune Street exact rules: stock card sales, asset purchases, and max fee", () => {
  it("sells stock in one district at the card premium without moving the market price", () => {
    const revealed = revealCard("premium-stock-exit", { shares: { "lantern-lane": 20 } });
    expect(revealed.pending).toMatchObject({ type: "venture", options: [], optional: false });
    const opened = takeCardAction(revealed);
    expect(opened.phase).toBe("stockTrading");
    expect(opened.pending).toMatchObject({
      type: "stockTrading",
      context: "card-stock-sell",
      mode: "sell",
      pricePercent: 135,
      boughtDistrictId: null,
    });
    expect(calculateStockPrice(opened, "lantern-lane")).toBe(10);
    const sellActions = getLegalActions(opened, 0).filter((action) => action.type === "sellStock");
    expect(sellActions).toHaveLength(20);

    // 135% of 10 G = 13.5 → 14 G per share. Five shares pay 70 G.
    const sold = act(opened, { type: "sellStock", seat: 0, districtId: "lantern-lane", shares: 5 });
    expect(sold.players[0]!.cash).toBe(2070);
    expect(sold.players[0]!.shares["lantern-lane"]).toBe(15);
    expect(calculateStockPrice(sold, "lantern-lane")).toBe(10);
    expect(sold.pending).toMatchObject({ boughtDistrictId: "lantern-lane" });
    expect(getLegalActions(sold, 0)).toEqual([{ type: "endTrading", seat: 0 }]);
    expect(act(sold, { type: "endTrading", seat: 0 }).activeSeat).toBe(1);

    // Declining the offer keeps every share.
    const declined = act(opened, { type: "endTrading", seat: 0 });
    expect(declined.players[0]!.shares["lantern-lane"]).toBe(20);
    expect(declined.players[0]!.cash).toBe(2000);
    expect(declined.activeSeat).toBe(1);
  });

  it("auto-sells stocks in district order only when cash is short for a shop purchase", () => {
    const draft = atTile(asActive(newGame(), 0), "hr-01", { cash: 230 });
    draft.players[0]!.shares["lantern-lane"] = 1; // 10 G, board order first
    draft.players[0]!.shares["quill-quarter"] = 1; // 16 G, later district
    const landed = moveFrom(draft, "hr-01", 1); // hr-02 costs 240; shortfall 10 G
    expect(landed.phase).toBe("shopOffer");
    const bought = act(landed, { type: "buyShop", seat: 0, tileId: "hr-02" });
    expect(bought.players[0]!.cash).toBe(0);
    expect(bought.players[0]!.shares["lantern-lane"]).toBe(0);
    expect(bought.players[0]!.shares["quill-quarter"]).toBe(1); // not touched
    expect(bought.shopStates["hr-02"]!.owner).toBe(0);
    const autoLog = bought.log.find((entry) => entry.kind === "stock" && entry.text.includes("automatically sells"))!;
    expect(autoLog.lines.join(" ")).toContain("Lantern Lane: sold 1 share at 10 G each for 10 G");
    expect(autoLog.changes).toEqual([{ seat: 0, label: "Auto-sold 1 Lantern Lane share", amount: 10 }]);
    expect(bought.log.some((entry) => entry.text.includes("buys Copper Kettle"))).toBe(true);
  });

  it("does not offer a shop when cash plus stock value is short", () => {
    const draft = atTile(asActive(newGame(), 0), "hr-01", { cash: 229 });
    draft.players[0]!.shares["lantern-lane"] = 1; // buying power 239 < 240
    const landed = moveFrom(draft, "hr-01", 1);
    expect(landed.phase).toBe("awaitRoll");
    expect(landed.pending).toBeNull();
    expect(landed.shopStates["hr-02"]!.owner).toBeNull();
    expect(landed.activeSeat).toBe(1);
    expect(landed.log.some((entry) => entry.text.includes("240 G is more than their 229 G cash and 10 G stock value"))).toBe(true);
  });

  it("reaches a 95 × base fee at a full 4-shop monopoly", () => {
    // 4-shop district, 4 owned → fee multiplier 5; 9 × base price invested → base fee × (1 + 2×9) = 19×.
    const shop = { name: "Test Shop", basePrice: 400, baseFee: 80 };
    expect(calculateFeeAmount(shop, 9 * 400, 4, 4)).toBe(95 * 80);
    expect(calculateFeeAmount(shop, 0, 4, 1)).toBe(80);
  });

  it("upgrades old saves with Suit Yourself and stock trade fields", () => {
    const modern = newGame({ seed: 123 });
    const old = clone(modern) as unknown as Record<string, unknown>;
    for (const player of old.players as Record<string, unknown>[]) delete player.suitYourself;
    for (const district of Object.values(old.districts as Record<string, Record<string, unknown>>)) {
      delete district.stockOffset;
      delete district.stockModifier;
    }
    const upgraded = upgradeSavedGame(old as unknown as GameState);
    expect(upgraded.players.every((player) => player.suitYourself === 0)).toBe(true);
    expect(Object.values(upgraded.districts).every((district) => district.stockOffset === 0)).toBe(true);
    expect(Object.values(upgraded.districts).every((district) => district.stockModifier === 0)).toBe(true);
  });
});

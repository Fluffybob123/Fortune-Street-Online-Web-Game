import { describe, expect, it } from "vitest";
import { GAME_RULES, VENTURE_CARD_IDS } from "@fortune-avenue/shared";
import {
  calculateShopFee,
  finishTurn,
  getBotAction,
  getDefaultAction,
  getLegalActions,
  movementExits,
  rollDie,
  startMoveWithRoll,
  upgradeSavedGame,
  type GameAction,
  type GameState,
} from "../src/index";
import { act, actDefault, asActive, clone, expectError, moveFrom, newGame } from "./helpers";

const CHARACTERS = ["mira-quill", "bram-oakes", "tessa-fen", "coro-wren"];

type ShopSetup = { tileId: string; owner: number; invested?: number };

function testGame(seats = 2): GameState {
  return newGame({
    seed: 777,
    startingCash: 2000,
    targetNetWorth: 50000,
    seats: CHARACTERS.slice(0, seats).map((characterId) => ({
      characterId,
      controller: "human",
      difficulty: null,
    })),
  });
}

/** Sets the next die result by searching the seeded RNG state (test setup only). */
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

function revealCard(
  cardId: string,
  setup: { shops?: ShopSetup[]; position?: string; nextRoll?: number; seats?: number } = {},
): GameState {
  const draft = asActive(testGame(setup.seats ?? 2), 0);
  const player = draft.players[0]!;
  player.position = setup.position ?? "hr-17";
  for (const shop of setup.shops ?? []) {
    draft.shopStates[shop.tileId] = { owner: shop.owner, invested: shop.invested ?? 0 };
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

function takeCardAction(state: GameState, choice?: string): GameState {
  const actions = getLegalActions(state, 0).filter(
    (action): action is Extract<GameAction, { type: "resolveVenture" }> => action.type === "resolveVenture",
  );
  const action =
    choice !== undefined
      ? actions.find((candidate) => candidate.choice === choice)
      : (actions.find((candidate) => candidate.choice !== undefined) ?? actions[0]);
  if (!action) throw new Error(`No card action in phase ${state.phase}`);
  return act(state, action);
}

/** Plays default actions until a chosen seat is active. */
function advanceToSeat(state: GameState, seat: number): GameState {
  let current = state;
  let guard = 0;
  while (current.activeSeat !== seat && current.phase !== "gameOver" && guard < 80) {
    current = actDefault(current);
    guard += 1;
  }
  if (current.activeSeat !== seat) throw new Error(`Seat ${seat} did not become active`);
  return current;
}

describe("direction choice", () => {
  it("starts on the Bank with a direction choice and travels backward along incoming exits", () => {
    const game = testGame(2);
    const seat = game.activeSeat;
    expect(game.phase).toBe("awaitDirection");
    expect(getLegalActions(game, seat)).toEqual([
      { type: "chooseDirection", seat, direction: "forward" },
      { type: "chooseDirection", seat, direction: "backward" },
    ]);
    expect(getDefaultAction(game, seat)).toEqual({ type: "chooseDirection", seat, direction: "forward" });
    expectError(game, { type: "roll", seat }, "WRONG_PHASE");

    const chosen = act(game, { type: "chooseDirection", seat, direction: "backward" });
    expect(chosen.phase).toBe("awaitRoll");
    expect(chosen.players[seat]!.heading).toBe("backward");
    expect(chosen.players[seat]!.directionChoice).toBe(false);
    expectError(chosen, { type: "chooseDirection", seat, direction: "backward" }, "WRONG_PHASE");

    const moved = act(withNextRoll(chosen, 1), { type: "roll", seat });
    expect(moved.players[seat]!.position).toBe("hr-04");
    expect(moved.movement?.direction).toBe("backward");
    expect(moved.movement?.path).toEqual(["hr-05", "hr-04"]);
    expect(moved.phase).toBe("shopOffer");
  });

  it("uses incoming exits at a backward branch and rejects forward-only exits", () => {
    const board = testGame(2).board;
    expect(movementExits(board, "hr-15", "forward")).toEqual(["hr-16"]);
    expect(movementExits(board, "hr-15", "backward")).toEqual(["hr-12", "hr-14"]);

    const draft = asActive(testGame(2), 0);
    draft.players[0]!.position = "hr-16";
    draft.players[0]!.heading = "backward";
    draft.phase = "awaitRoll";
    startMoveWithRoll(draft, 2);
    expect(draft.players[0]!.position).toBe("hr-15");
    expect(draft.phase).toBe("awaitExit");
    expect(getLegalActions(draft, 0)).toEqual([
      { type: "chooseExit", seat: 0, exit: "hr-12" },
      { type: "chooseExit", seat: 0, exit: "hr-14" },
    ]);
    expectError(draft, { type: "chooseExit", seat: 0, exit: "hr-16" }, "INVALID_EXIT");

    const chosen = act(draft, { type: "chooseExit", seat: 0, exit: "hr-14" });
    expect(chosen.players[0]!.position).toBe("hr-14");
    expect(chosen.movement?.path).toEqual(["hr-16", "hr-15", "hr-14"]);
    expect(chosen.movement?.stepsRemaining).toBe(0);
    expect(chosen.phase).toBe("venturePick");
  });

  it("grants direction choice after landing on the Bank, but not after passing it", () => {
    const landed = moveFrom(asActive(testGame(2), 0), "hr-04", 1);
    expect(landed.phase).toBe("stockTrading");
    expect(landed.pending).toMatchObject({ type: "stockTrading", context: "bank-land" });
    expect(landed.players[0]!.directionChoice).toBe(true);
    expect(landed.log.some((entry) => entry.lines.some((line) => line.includes("choose direction")))).toBe(true);

    const afterTrading = act(landed, { type: "endTrading", seat: 0 });
    expect(afterTrading.activeSeat).toBe(1);
    const backToZero = advanceToSeat(afterTrading, 0);
    expect(backToZero.phase).toBe("awaitDirection");
    expect(backToZero.players[0]!.directionChoice).toBe(true);

    const passed = moveFrom(asActive(testGame(2), 0), "hr-04", 2);
    expect(passed.phase).toBe("stockTrading");
    expect(passed.pending).toMatchObject({ type: "stockTrading", context: "bank-pass" });
    expect(passed.players[0]!.directionChoice).toBe(false);
    const movedOn = act(passed, { type: "endTrading", seat: 0 });
    expect(movedOn.players[0]!.position).toBe("hr-06");
    expect(movedOn.players[0]!.directionChoice).toBe(false);
    expect(movedOn.phase).toBe("shopOffer");
  });

  it("grants direction choice after a Warp tile and after a warping card", () => {
    const warped = moveFrom(asActive(testGame(2), 0), "hr-23", 1);
    expect(warped.players[0]!.position).toBe("hr-03");
    expect(warped.phase).toBe("venturePick");
    expect(warped.players[0]!.directionChoice).toBe(true);
    expect(warped.log.some((entry) => entry.text.includes("Warp tile") && entry.lines.some((line) => line.includes("choose direction")))).toBe(true);

    const revealed = revealCard("space-hop");
    const zooms = getLegalActions(revealed, 0).filter(
      (action): action is Extract<GameAction, { type: "resolveVenture" }> =>
        action.type === "resolveVenture" && typeof action.choice === "string",
    );
    expect(zooms.some((action) => action.choice === "hr-01")).toBe(true);
    const zoomed = takeCardAction(revealed, "hr-01");
    expect(zoomed.players[0]!.position).toBe("hr-01");
    expect(zoomed.phase).toBe("shopOffer");
    expect(zoomed.players[0]!.directionChoice).toBe(true);
    expect(zoomed.log.some((entry) => entry.lines.some((line) => line.includes("choose direction")))).toBe(true);
  });

  it("grants direction choice with Turning Point cards", () => {
    const single = takeCardAction(revealCard("turning-point"));
    expect(single.activeSeat).toBe(1);
    expect(single.phase).toBe("awaitRoll");
    expect(single.players[0]!.directionChoice).toBe(true);
    expect(single.players[1]!.directionChoice).toBe(false);

    const nextTurn = advanceToSeat(single, 0);
    expect(nextTurn.phase).toBe("awaitDirection");
    expect(nextTurn.players[0]!.directionChoice).toBe(true);
    const chosen = act(nextTurn, { type: "chooseDirection", seat: 0, direction: "backward" });
    expect(chosen.phase).toBe("awaitRoll");
    expect(chosen.players[0]!.heading).toBe("backward");

    const shared = takeCardAction(revealCard("shared-turning-point"));
    expect(shared.phase).toBe("awaitDirection");
    expect(shared.players[0]!.directionChoice).toBe(true);
    expect(shared.players[1]!.directionChoice).toBe(true);
  });

  it("lets a CPU choose a direction", () => {
    const cpuGame = newGame({
      seed: 99,
      seats: [
        { characterId: "mira-quill", controller: "cpu", difficulty: "hard" },
        { characterId: "bram-oakes", controller: "cpu", difficulty: "normal" },
      ],
    });
    const seat = cpuGame.activeSeat;
    expect(cpuGame.phase).toBe("awaitDirection");
    expect(getBotAction(cpuGame, seat, cpuGame.players[seat]!.difficulty ?? "normal")).toEqual({
      type: "chooseDirection",
      seat,
      direction: "forward",
    });
  });
});

describe("temporary fee modifiers and commissions", () => {
  it("applies own-shop fee percent cards and clears them when the owner's next turn starts", () => {
    for (const [cardId, percent] of [
      ["price-hike", 30],
      ["half-price-sale", -50],
    ] as const) {
      const revealed = revealCard(cardId, { shops: [{ tileId: "hr-01", owner: 0 }] });
      const baseFee = calculateShopFee(revealed, "hr-01");
      expect(baseFee).toBeGreaterThan(0);

      const done = takeCardAction(revealed);
      expect(done.activeSeat).toBe(1);
      expect(done.players[0]!.shopFeePercent).toBe(percent);
      expect(done.players[0]!.shopFeeFlat).toBe(0);
      expect(done.players[1]!.shopFeePercent).toBe(0);
      expect(calculateShopFee(done, "hr-01")).toBe(Math.floor((baseFee * (100 + percent)) / 100));

      const ownerTurn = clone(done);
      finishTurn(ownerTurn);
      expect(ownerTurn.activeSeat).toBe(0);
      expect(ownerTurn.players[0]!.shopFeePercent).toBe(0);
      expect(calculateShopFee(ownerTurn, "hr-01")).toBe(baseFee);
    }
  });

  it("applies an all-shop fee card until each owner's next turn", () => {
    const revealed = revealCard("market-hike", {
      shops: [
        { tileId: "hr-01", owner: 0 },
        { tileId: "hr-02", owner: 1 },
      ],
    });
    const baseOwn = calculateShopFee(revealed, "hr-01");
    const baseOther = calculateShopFee(revealed, "hr-02");

    const done = takeCardAction(revealed);
    // Seat 1's turn starts now, so their shop modifier has already expired. Seat 0's is still active.
    expect(done.activeSeat).toBe(1);
    expect(done.players[0]!.shopFeePercent).toBe(30);
    expect(done.players[1]!.shopFeePercent).toBe(0);
    expect(calculateShopFee(done, "hr-01")).toBe(Math.floor((baseOwn * 130) / 100));
    expect(calculateShopFee(done, "hr-02")).toBe(baseOther);

    const ownerTurn = clone(done);
    finishTurn(ownerTurn);
    expect(ownerTurn.activeSeat).toBe(0);
    expect(ownerTurn.players[0]!.shopFeePercent).toBe(0);
    expect(calculateShopFee(ownerTurn, "hr-01")).toBe(baseOwn);
  });

  it("roll-again fee cards set their modifiers, roll, and move again", () => {
    const hike = revealCard("price-hike-rush", { shops: [{ tileId: "hr-01", owner: 0 }], nextRoll: 1 });
    const baseFee = calculateShopFee(hike, "hr-01");
    const hikeDone = takeCardAction(hike);
    expect(hikeDone.activeSeat).toBe(0);
    expect(hikeDone.phase).toBe("shopOffer"); // Landed one step ahead on hr-18.
    expect(hikeDone.moveSeq).toBe(1);
    expect(hikeDone.players[0]!.shopFeePercent).toBe(30);
    expect(hikeDone.players[1]!.shopFeePercent).toBe(30);
    expect(calculateShopFee(hikeDone, "hr-01")).toBe(Math.floor((baseFee * 130) / 100));
    expect(hikeDone.log.some((entry) => entry.text.includes("moves again"))).toBe(true);

    const cheaper = takeCardAction(revealCard("half-price-rush", { nextRoll: 1 }));
    expect(cheaper.phase).toBe("shopOffer");
    expect(cheaper.moveSeq).toBe(1);
    expect(cheaper.players[0]!.shopFeePercent).toBe(-50);
    expect(cheaper.players[1]!.shopFeePercent).toBe(-50);

    const flat = takeCardAction(
      revealCard("flat-rate-rush", { shops: [{ tileId: "hr-01", owner: 0 }], nextRoll: 1 }),
    );
    expect(flat.phase).toBe("shopOffer");
    expect(flat.moveSeq).toBe(1);
    expect(flat.players[0]!.shopFeeFlat).toBe(100);
    expect(flat.players[0]!.shopFeePercent).toBe(0);
    expect(flat.players[1]!.shopFeeFlat).toBe(100);
    expect(calculateShopFee(flat, "hr-01")).toBe(100);
  });

  it("closes every shop and rolls again with Closed for the Day", () => {
    const revealed = revealCard("closed-for-day", { nextRoll: 1 });
    const done = takeCardAction(revealed);
    expect(done.phase).toBe("shopOffer");
    expect(done.moveSeq).toBe(1);
    expect(done.activeSeat).toBe(0);
    expect(done.players.every((player) => player.resting)).toBe(true);
    expect(done.log.some((entry) => entry.text.includes("moves again"))).toBe(true);
  });

  it("pays commission from the Bank on fees other players pay, rounded down, and never to the payer", () => {
    const ready = asActive(testGame(3), 0);
    ready.players[0]!.commissionPercent = 50; // The payer does not earn commission on their own fee.
    ready.players[2]!.commissionPercent = 75;
    ready.shopStates["hr-01"] = { owner: 1, invested: 0 };
    const mover = moveFrom(ready, "hr-36", 1);
    expect(mover.phase).toBe("rivalShop");
    const pending = mover.pending;
    if (!pending || pending.type !== "rivalShop") throw new Error("Expected a rival shop fee");
    const fee = pending.fee;
    expect(fee).toBeGreaterThan(0);
    const before = mover.players.map((player) => player.cash);

    const paid = act(mover, { type: "payFee", seat: 0, tileId: "hr-01" });
    expect(paid.players[0]!.cash).toBe(before[0]! - fee);
    expect(paid.players[1]!.cash).toBe(before[1]! + fee);
    expect(paid.players[2]!.cash).toBe(before[2]! + Math.floor((fee * 75) / 100));
    const feeLog = [...paid.log].reverse().find((entry) => entry.kind === "fee");
    expect(feeLog?.lines.some((line) => line.includes("75% commission"))).toBe(true);
  });

  it("grants commission cards until the holder's next turn", () => {
    const big = takeCardAction(revealCard("big-commission"));
    expect(big.activeSeat).toBe(1);
    expect(big.phase).toBe("awaitRoll");
    expect(big.players[0]!.commissionPercent).toBe(50);
    expect(big.players[1]!.commissionPercent).toBe(0);
    const nextTurn = clone(big);
    finishTurn(nextTurn);
    expect(nextTurn.activeSeat).toBe(0);
    expect(nextTurn.players[0]!.commissionPercent).toBe(0);

    const huge = takeCardAction(revealCard("huge-commission"));
    expect(huge.players[0]!.commissionPercent).toBe(75);
    expect(huge.activeSeat).toBe(1);
  });
});

describe("old saves and new fields", () => {
  it("fills direction and temporary fee fields with safe defaults on old saves", () => {
    const draft = clone(testGame(2));
    draft.phase = "awaitRoll";
    draft.movement = null;
    for (const player of draft.players) {
      delete player.heading;
      delete player.directionChoice;
      delete player.shopFeePercent;
      delete player.shopFeeFlat;
      delete player.commissionPercent;
    }
    const upgraded = upgradeSavedGame(draft);
    expect(upgraded.phase).toBe("awaitRoll");
    for (const player of upgraded.players) {
      expect(player.heading).toBe("forward");
      expect(player.directionChoice).toBe(false);
      expect(player.shopFeePercent).toBe(0);
      expect(player.shopFeeFlat).toBe(0);
      expect(player.commissionPercent).toBe(0);
    }
  });
});

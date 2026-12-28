import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  GAME_RULES,
  type GameConfig,
} from "@fortune-avenue/shared";
import {
  applyAction,
  createGame,
  getBotAction,
  getDefaultAction,
  getLegalActions,
  getPublicView,
  type GameState,
} from "../src/index";
import { DEFAULT_CONFIG, act, actDefault, asActive, clone, expectError, moveFrom, newGame, rollWith } from "./helpers";

function threePlayerConfig(overrides: Partial<GameConfig> = {}): GameConfig {
  return {
    boardId: "hearthlight-row",
    startingCash: 1000,
    targetNetWorth: 50000,
    seed: 606,
    seats: [
      { characterId: "mira-quill", controller: "human", difficulty: null },
      { characterId: "bram-oakes", controller: "cpu", difficulty: "normal" },
      { characterId: "tessa-fen", controller: "human", difficulty: null },
    ],
    ...overrides,
  };
}

function allValuesAreJsonSafe(value: unknown): boolean {
  if (value === null) return true;
  const kind = typeof value;
  if (kind === "string" || kind === "boolean") return true;
  if (kind === "number") return Number.isFinite(value);
  if (kind === "undefined" || kind === "function" || kind === "symbol" || kind === "bigint") return false;
  if (Array.isArray(value)) return value.every(allValuesAreJsonSafe);
  if (kind === "object") return Object.values(value as Record<string, unknown>).every(allValuesAreJsonSafe);
  return false;
}

describe("deterministic setup and seeded randomness", () => {
  it("creates identical states for identical config, seed, and actions", () => {
    const a = newGame({ seed: 777 });
    const b = newGame({ seed: 777 });
    expect(a).toEqual(b);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.secret.seed).toBe(777);
    expect(a.secret.cardGrid).toHaveLength(64);
    expect(new Set(a.secret.cardGrid).size).toBe(64);
    expect(a.ventureMarks).toHaveLength(64);
    expect(a.ventureMarks.every((mark) => mark === null)).toBe(true);

    // Same action sequence: normal bots on both copies stay lockstep for many actions.
    let left = a;
    let right = b;
    for (let i = 0; i < 150 && left.phase !== "gameOver"; i += 1) {
      const actionLeft = getBotAction(left, left.activeSeat, "normal");
      const actionRight = getBotAction(right, right.activeSeat, "normal");
      expect(actionLeft).not.toBeNull();
      expect(actionRight).toEqual(actionLeft);
      const resultLeft = applyAction(left, actionLeft!);
      const resultRight = applyAction(right, actionRight!);
      expect(resultLeft.ok).toBe(true);
      expect(resultRight.ok).toBe(true);
      if (!resultLeft.ok || !resultRight.ok) throw new Error("Bot action failed");
      left = resultLeft.state;
      right = resultRight.state;
      expect(left).toEqual(right);
    }
  });

  it("ships the same deterministic deck order and first player for the same seed, and varies with other seeds", () => {
    const firstSeats = new Set<number>();
    const deckOrders = new Set<string>();
    for (let seed = 1; seed <= 24; seed += 1) {
      const state = createGame({ ...DEFAULT_CONFIG, seed });
      const repeat = createGame({ ...DEFAULT_CONFIG, seed });
      expect(state.setup.firstSeat).toBe(repeat.setup.firstSeat);
      expect(state.secret.cardGrid).toEqual(repeat.secret.cardGrid);
      expect(state.activeSeat).toBe(state.setup.firstSeat);
      firstSeats.add(state.setup.firstSeat);
      deckOrders.add(state.secret.cardGrid.join(","));
    }
    // Seeded randomness chooses different first seats and deck orders across seeds.
    expect(firstSeats.size).toBeGreaterThan(1);
    expect(deckOrders.size).toBeGreaterThan(4);
  });

  it("uses only the seeded generator for dice rolls", () => {
    const config = threePlayerConfig({ seed: 4040 });
    const a = createGame(config);
    const b = createGame(config);
    let sa = a;
    let sb = b;
    const rollsA: number[] = [];
    const rollsB: number[] = [];
    for (let turn = 0; turn < 12; turn += 1) {
      // A player who landed on the Bank or arrived by warp picks a direction before rolling.
      if (sa.phase === "awaitDirection") sa = actDefault(sa);
      if (sb.phase === "awaitDirection") sb = actDefault(sb);
      const seatA = sa.activeSeat;
      const seatB = sb.activeSeat;
      const probeA = clone(sa);
      const { roll: expectedRoll } = rollWith(probeA);
      // rollWith consumes a clone, so compare directly against applyAction on both copies.
      const ra = applyAction(sa, { type: "roll", seat: seatA });
      const rb = applyAction(sb, { type: "roll", seat: seatB });
      expect(ra.ok && rb.ok).toBe(true);
      if (!ra.ok || !rb.ok) throw new Error("roll failed");
      sa = ra.state;
      sb = rb.state;
      rollsA.push(sa.movement!.roll);
      rollsB.push(sb.movement!.roll);
      expect(sa.movement!.roll).toBe(expectedRoll);
      let guard = 0;
      while (sa.activeSeat === seatA && sa.phase !== "gameOver" && guard < 40) {
        sa = actDefault(sa);
        guard += 1;
      }
      while (sb.activeSeat === seatB && sb.phase !== "gameOver" && guard < 80) {
        sb = actDefault(sb);
        guard += 1;
      }
      expect(sa).toEqual(sb);
      if (sa.phase === "gameOver") break;
    }
    expect(rollsA).toEqual(rollsB);
    expect(new Set(rollsA).size).toBeGreaterThan(1);
    expect(rollsA.every((roll) => roll >= 1 && roll <= GAME_RULES.dice.sides)).toBe(true);
  });

  it("keeps the engine free of Math.random and platform imports", () => {
    const srcDir = join(__dirname, "..", "src");
    const files = readdirSync(srcDir).filter((name) => name.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(3);
    for (const file of files) {
      const text = readFileSync(join(srcDir, file), "utf8");
      expect(text, `${file} must not call Math.random`).not.toMatch(/Math\.random\s*\(/);
      expect(text, `${file} must not import React`).not.toMatch(/from\s+["']react/);
      expect(text, `${file} must not import Node APIs`).not.toMatch(/from\s+["']node:/);
      expect(text, `${file} must not use fetch`).not.toMatch(/\bfetch\s*\(/);
    }
  });
});

describe("setup and turn order", () => {
  it("starts every player on the Bank with level 1, no suits, shops, or stocks, and no tile effects", () => {
    for (let seats = 2; seats <= 4; seats += 1) {
      const characters = ["mira-quill", "bram-oakes", "tessa-fen", "coro-wren"].slice(0, seats);
      const state = newGame({
        seed: 12,
        startingCash: 3000,
        targetNetWorth: 14000,
        seats: characters.map((characterId, index) => ({
          characterId,
          controller: index % 2 === 0 ? "human" : "cpu",
          difficulty: index % 2 === 0 ? null : index === 1 ? "easy" : "hard",
        })),
      });
      expect(state.players).toHaveLength(seats);
      const bankId = state.board.tiles.find((tile) => tile.type === "bank")!.id;
      for (const player of state.players) {
        expect(player.cash).toBe(3000);
        expect(player.position).toBe(bankId);
        expect(player.level).toBe(1);
        expect(player.suits).toEqual([]);
        expect(player.resting).toBe(false);
        expect(player.bankrupt).toBe(false);
        expect(player.heading).toBe("forward");
        expect(player.directionChoice).toBe(true);
        expect(Object.values(player.shares)).toEqual(state.board.districts.map(() => 0));
        expect(Object.values(state.shopStates).every((shop) => shop.owner === null && shop.invested === 0)).toBe(true);
      }
      expect(state.setup.targetNetWorth).toBe(14000);
      // Every player starts on the Bank, so the first player picks a direction before rolling.
      expect(state.phase).toBe("awaitDirection");
      expect(state.pending).toBeNull();
      expect(state.activeSeat).toBe(state.setup.firstSeat);
      expect(state.round).toBe(1);
      expect(state.players.some((player) => player.suits.length > 0)).toBe(false);
      expect(state.secret.cardGrid).toHaveLength(64);
      expect(state.ventureMarks).toHaveLength(64);
      expect(state.ventureMarks.every((mark) => mark === null)).toBe(true);
      for (const seat of state.setup.seats) {
        expect(seat.name.length).toBeGreaterThan(0);
        expect(seat.name.length).toBeLessThanOrEqual(14);
      }
    }
  });

  it("rejects invalid configs with clear errors", () => {
    const good = DEFAULT_CONFIG;
    expect(() => createGame({ ...good, boardId: "missing-board" })).toThrow(/Unknown board/);
    expect(() => createGame({ ...good, seats: good.seats.slice(0, 1) })).toThrow(/2–4 seats/);
    expect(() =>
      createGame({
        ...good,
        seats: [
          ...good.seats,
          { characterId: "tessa-fen", controller: "human", difficulty: null },
          { characterId: "coro-wren", controller: "human", difficulty: null },
          { characterId: "mira-quill", controller: "human", difficulty: null },
        ],
      }),
    ).toThrow(/2–4 seats/);
    expect(() =>
      createGame({ ...good, seats: [good.seats[0]!, { ...good.seats[1]!, characterId: "mira-quill" }] }),
    ).toThrow(/different starter character/);
    expect(() => createGame({ ...good, seats: [good.seats[0]!, { ...good.seats[1]!, characterId: "ghost" }] })).toThrow(/unknown starter/);
    expect(() =>
      createGame({ ...good, seats: [good.seats[0]!, { ...good.seats[1]!, controller: "cpu", difficulty: null }] }),
    ).toThrow(/difficulty/);
    expect(() => createGame({ ...good, startingCash: 2250 })).toThrow(/startingCash/);
    expect(() => createGame({ ...good, startingCash: 500 })).toThrow(/startingCash/);
    expect(() => createGame({ ...good, startingCash: 11000 })).toThrow(/startingCash/);
    expect(() => createGame({ ...good, targetNetWorth: 12500 })).toThrow(/targetNetWorth/);
    expect(() => createGame({ ...good, targetNetWorth: 4000 })).toThrow(/targetNetWorth/);
    expect(() => createGame({ ...good, startingCash: 6000, targetNetWorth: 6000 })).toThrow(/above startingCash/);
    expect(() => createGame({ ...good, seed: 1.5 })).toThrow(/Invalid game config/);
    expect(() => createGame({ ...good, extra: true } as unknown as GameConfig)).toThrow(/Invalid game config/);
  });

  it("follows seat order, skips bankrupt players, and increments the round on returning to the first active seat", () => {
    const state = createGame(threePlayerConfig({ seed: 88 }));
    const first = state.setup.firstSeat;
    const expectedOrder = [first, (first + 1) % 3, (first + 2) % 3];
    let current = state;
    expect(current.round).toBe(1);
    for (let turn = 0; turn < 6; turn += 1) {
      expect(current.activeSeat).toBe(expectedOrder[turn % 3]);
      expect(current.round).toBe(1 + Math.floor(turn / 3));
      const seat = current.activeSeat;
      let guard = 0;
      while (current.activeSeat === seat && current.phase !== "gameOver" && guard < 40) {
        current = actDefault(current);
        guard += 1;
      }
      expect(guard).toBeLessThan(40);
      expect(current.phase).not.toBe("gameOver");
    }
    // After 6 turns we are back at the first seat in round 3.
    expect(current.activeSeat).toBe(expectedOrder[0]);
    expect(current.round).toBe(3);

    // Skips an eliminated seat and increments the round when play reaches the first active seat.
    const skipped = clone(current);
    skipped.activeSeat = expectedOrder[0];
    skipped.round = 5;
    skipped.players[expectedOrder[1]]!.bankrupt = true;
    // Finish seat 0's turn with a no-op default: easiest is to roll with target huge and resolve defaults.
    let after = skipped;
    const seat0 = expectedOrder[0]!;
    let guard = 0;
    while (after.activeSeat === seat0 && after.phase !== "gameOver" && guard < 40) {
      after = actDefault(after);
      guard += 1;
    }
    expect(after.activeSeat).toBe(expectedOrder[2]);
    expect(after.round).toBe(5);
    // Finish seat 2's turn: play returns to seat 0 (the first active seat), so the round increments.
    const seat2 = expectedOrder[2]!;
    guard = 0;
    while (after.activeSeat === seat2 && after.phase !== "gameOver" && guard < 40) {
      after = actDefault(after);
      guard += 1;
    }
    expect(after.activeSeat).toBe(seat0);
    expect(after.round).toBe(6);
    expect(after.players[expectedOrder[1]]!.bankrupt).toBe(true);
  });
});

describe("action validation, defaults, and legal actions", () => {
  it("returns legal actions and deterministic defaults only for the active seat", () => {
    const state = asActive(newGame(), 0);
    expect(getLegalActions(state, 0)).toEqual([{ type: "roll", seat: 0 }]);
    expect(getLegalActions(state, 1)).toEqual([]);
    expect(getDefaultAction(state, 0)).toEqual({ type: "roll", seat: 0 });
    expect(getDefaultAction(state, 1)).toBeNull();

    // Exit choice: first listed exit.
    const branch = moveFrom(state, "hr-11", 4);
    expect(getDefaultAction(branch, 0)).toEqual({ type: "chooseExit", seat: 0, exit: "hr-13" });

    // Shop offer: decline.
    const offer = moveFrom(asActive(newGame(), 0), "hr-01", 1);
    expect(getDefaultAction(offer, 0)).toEqual({ type: "declineShop", seat: 0, tileId: "hr-02" });

    // Own shop: decline investment.
    const investDraft = asActive(newGame(), 0);
    investDraft.players[0]!.position = "hr-01";
    investDraft.shopStates["hr-02"] = { owner: 0, invested: 0 };
    const ownShop = moveFrom(investDraft, "hr-01", 1);
    expect(getDefaultAction(ownShop, 0)).toEqual({ type: "skipInvest", seat: 0, tileId: "hr-02" });

    // Rival shop: pay the required fee.
    const rivalDraft = asActive(newGame(), 1);
    rivalDraft.players[1]!.position = "hr-01";
    rivalDraft.shopStates["hr-02"] = { owner: 0, invested: 0 };
    const rival = moveFrom(rivalDraft, "hr-01", 1);
    expect(getDefaultAction(rival, 1)).toEqual({ type: "payFee", seat: 1, tileId: "hr-02" });

    // Stock trading: end optional trading.
    const market = asActive(newGame(), 0);
    market.phase = "stockTrading";
    market.pending = { type: "stockTrading", context: "broker" };
    expect(getDefaultAction(market, 0)).toEqual({ type: "endTrading", seat: 0 });

    // Venture card: first eligible target in the listed option order.
    const card = asActive(newGame(), 0);
    card.phase = "ventureCard";
    card.pending = {
      type: "venture",
      cardId: "chosen-rise",
      panelIndex: 0,
      choiceKind: "district",
      options: ["bakers-court", "lantern-lane", "quill-quarter", "greenroot"],
      optional: false,
    };
    expect(getDefaultAction(card, 0)).toEqual({
      type: "resolveVenture",
      seat: 0,
      cardId: "chosen-rise",
      choice: "bakers-court",
    });
    card.pending = { type: "venture", cardId: "shop-stipend", panelIndex: 0, choiceKind: "none", options: [], optional: false };
    expect(getDefaultAction(card, 0)).toEqual({ type: "resolveVenture", seat: 0, cardId: "shop-stipend" });
    // Optional cards default to the no-choice skip.
    card.pending = {
      type: "venture",
      cardId: "small-bloom",
      panelIndex: 0,
      choiceKind: "shop",
      options: ["hr-02"],
      optional: true,
    };
    expect(getDefaultAction(card, 0)).toEqual({ type: "resolveVenture", seat: 0, cardId: "small-bloom" });
    // Card grid picks default to the first face-down panel.
    card.phase = "venturePick";
    card.pending = { type: "venturePick" };
    card.ventureMarks = Array.from({ length: 64 }, (_, index) => (index < 2 ? 0 : null));
    expect(getDefaultAction(card, 0)).toEqual({ type: "pickVenture", seat: 0, panelIndex: 2 });
    // Rival buyout defaults to declining.
    card.phase = "rivalBuyout";
    card.pending = { type: "rivalBuyout", tileId: "hr-02", ownerSeat: 1, feePaid: 50, forceBuyCost: 1200 };
    expect(getDefaultAction(card, 0)).toEqual({ type: "declineBuyout", seat: 0, tileId: "hr-02" });
  });

  it("rejects illegal actions with clear error codes", () => {
    const state = asActive(newGame(), 0);
    expectError(state, { type: "roll", seat: 1 }, "NOT_ACTIVE_SEAT");
    expectError(state, { type: "buyShop", seat: 0, tileId: "hr-02" }, "WRONG_PHASE");
    expectError(state, { type: "endTrading", seat: 0 }, "WRONG_PHASE");
    expectError(state, { type: "sellShop", seat: 0, tileId: "hr-01" }, "WRONG_PHASE");
    expectError(state, { type: "teleport", seat: 0 } as unknown, "UNKNOWN_ACTION");
    expectError(state, { type: "roll" } as unknown, "INVALID_ACTION");
    expectError(state, { seat: 0 } as unknown, "INVALID_ACTION");
    expectError(state, null as unknown, "INVALID_ACTION");

    const branch = moveFrom(state, "hr-11", 4);
    expectError(branch, { type: "chooseExit", seat: 0, exit: "hr-01" }, "INVALID_EXIT");
    expectError(branch, { type: "roll", seat: 0 }, "WRONG_PHASE");

    const offer = moveFrom(state, "hr-01", 1);
    expectError(offer, { type: "declineShop", seat: 0, tileId: "hr-01" }, "SHOP_STATE_MISMATCH");
    expectError(offer, { type: "buyShop", seat: 0, tileId: "hr-01" }, "SHOP_STATE_MISMATCH");

    // Game over rejects every action.
    const winning = clone(asActive(newGame({ targetNetWorth: 5000 }), 0));
    winning.players[0]!.position = "hr-04";
    winning.players[0]!.cash = 5000;
    const over = moveFrom(winning, "hr-04", 1);
    expect(over.phase).toBe("gameOver");
    expectError(over, { type: "roll", seat: 0 }, "GAME_OVER");
    expect(getLegalActions(over, 0)).toEqual([]);
    expect(getDefaultAction(over, 0)).toBeNull();
    expect(getLegalActions(over, 1)).toEqual([]);
    expectError(over, { type: "roll", seat: 1 }, "NOT_ACTIVE_SEAT");
  });

  it("does not mutate the input state", () => {
    const state = asActive(newGame(), 0);
    const before = clone(state);
    const after = act(state, { type: "roll", seat: 0 });
    expect(state).toEqual(before);
    expect(after).not.toEqual(before);
    expect(Object.isFrozen(state)).toBe(false);
  });
});

describe("JSON serialization, public view, and secret separation", () => {
  it("keeps state JSON-serializable after arbitrary actions", () => {
    let state = newGame({
      seed: 555,
      seats: [
        { characterId: "mira-quill", controller: "cpu", difficulty: "hard" },
        { characterId: "bram-oakes", controller: "cpu", difficulty: "normal" },
        { characterId: "tessa-fen", controller: "cpu", difficulty: "easy" },
      ],
    });
    for (let i = 0; i < 120 && state.phase !== "gameOver"; i += 1) {
      expect(allValuesAreJsonSafe(state)).toBe(true);
      const serialized = JSON.stringify(state);
      const roundTripped = JSON.parse(serialized) as GameState;
      expect(roundTripped).toEqual(state);
      if (i % 25 === 0) {
        const action = getBotAction(state, state.activeSeat, state.players[state.activeSeat]!.difficulty ?? "normal")!;
        const direct = applyAction(state, action);
        const viaJson = applyAction(roundTripped, action);
        expect(viaJson).toEqual(direct);
      }
      const action = getBotAction(state, state.activeSeat, state.players[state.activeSeat]!.difficulty ?? "normal");
      if (!action) break;
      const result = applyAction(state, action);
      if (!result.ok) throw new Error(result.error.message);
      state = result.state;
    }
    const finalRoundTrip = JSON.parse(JSON.stringify(state)) as GameState;
    expect(finalRoundTrip).toEqual(state);
  });

  it("strips secret state from the public view and returns a copy", () => {
    let state = newGame({ seed: 24680 });
    state = moveFrom(asActive(state, 0), "hr-02", 1); // land on a Venture tile, drawing a card
    const view = getPublicView(state);
    expect("secret" in view).toBe(false);
    expect(Object.keys(view)).not.toContain("secret");
    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain("rngState");
    expect(serialized).not.toContain("cardGrid");
    expect(serialized).not.toContain(state.secret.cardGrid[0]!);
    expect(serialized).not.toContain('"seed"');
    expect(view).not.toHaveProperty("setup.seed");
    expect(allValuesAreJsonSafe(view)).toBe(true);
    expect(view.pending).toEqual(state.pending);
    expect(view.players).toEqual(state.players);

    // Mutating the public view never touches the real state.
    const before = clone(state);
    (view.players[0] as { cash: number }).cash = 999_999;
    expect(state).toEqual(before);
    expect(getPublicView(state)).not.toBe(view);
    // Secret values are available only on the full state for persistence.
    expect(state.secret.seed).toBe(24680);
    expect(typeof state.secret.rngState).toBe("number");
  });
});

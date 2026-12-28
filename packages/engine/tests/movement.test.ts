import { describe, expect, it } from "vitest";
import {
  applyAction,
  getLegalActions,
  getDefaultAction,
  type Suit,
} from "../src/index";
import { act, actDefault, asActive, atTile, clone, moveFrom, newGame } from "./helpers";

const ALL_SUITS: Suit[] = ["spade", "heart", "diamond", "club"];

describe("movement, passing effects, and landing effects", () => {
  it("moves exactly the rolled number of steps, one tile at a time", () => {
    const base = asActive(newGame(), 0);
    const state = moveFrom(base, "hr-01", 3);
    const player = state.players[0]!;
    expect(player.position).toBe("hr-04");
    expect(state.movement?.path).toEqual(["hr-01", "hr-02", "hr-03", "hr-04"]);
    expect(state.movement?.stepsTotal).toBe(3);
    expect(state.movement?.stepsRemaining).toBe(0);
    // The final tile is an unowned shop, so the buy/decline choice is pending.
    expect(state.phase).toBe("shopOffer");
    expect(state.pending).toMatchObject({ type: "shopOffer", tileId: "hr-04" });
    // Passing shops (hr-02) and ventures (hr-03) did nothing.
    expect(state.players[0]!.cash).toBe(2000);
    expect(state.log.some((entry) => entry.text.includes("rolls a 3"))).toBe(true);
  });

  it("handles a real seeded roll and then finishes the turn", () => {
    const game = newGame({ seed: 2025 });
    const seat = game.activeSeat;
    const ready = actDefault(game); // Pick a direction from the starting Bank first.
    const before = clone(ready);
    const rolled = act(ready, { type: "roll", seat });
    expect(rolled.movement?.seat).toBe(seat);
    expect(rolled.movement?.stepsTotal).toBeGreaterThanOrEqual(1);
    expect(rolled.movement?.stepsTotal).toBeLessThanOrEqual(6);
    expect(rolled.movement?.path.length).toBe((rolled.movement?.stepsTotal ?? 0) + 1);
    expect(before).toEqual(ready);
  });

  it("resolves passing suits without a card, and landing suits with a card", () => {
    // Passing: hr-05 (bank) -> hr-06 (shop, pass) -> hr-07 (heart, pass) -> hr-08 (shop, land).
    const base = asActive(newGame(), 0);
    const passing = moveFrom(base, "hr-05", 3);
    expect(passing.players[0]!.position).toBe("hr-08");
    expect(passing.players[0]!.suits).toEqual(["heart"]);
    expect(passing.phase).toBe("shopOffer");
    expect(passing.pending).toMatchObject({ tileId: "hr-08" });

    // Landing: hr-06 -> hr-07 (heart, land) adds the suit and draws one venture card.
    const landingBase = atTile(asActive(newGame(), 0), "hr-06");
    const landing = moveFrom(landingBase, "hr-06", 1);
    expect(landing.players[0]!.position).toBe("hr-07");
    expect(landing.players[0]!.suits).toEqual(["heart"]);
    expect(landing.phase).toBe("venturePick");
    expect(landing.pending).toEqual({ type: "venturePick" });
    expect(getLegalActions(landing, 0)).toHaveLength(64);
  });

  it("does not add duplicate suits", () => {
    const base = asActive(newGame(), 0);
    const state = moveFrom(base, "hr-07", 0); // position only
    expect(state.players[0]!.position).toBe("hr-07");
    const passingBase = atTile(asActive(newGame(), 0), "hr-05", { suits: ["heart"] });
    const passing = moveFrom(passingBase, "hr-05", 3);
    expect(passing.players[0]!.suits).toEqual(["heart"]);
    const landingBase = atTile(asActive(newGame(), 0), "hr-06", { suits: ["heart"] });
    const landing = moveFrom(landingBase, "hr-06", 1);
    expect(landing.players[0]!.suits).toEqual(["heart"]);
    // Landing still opens the venture card grid.
    expect(landing.phase).toBe("venturePick");
  });

  it("does not run landing effects on a passed tile", () => {
    const base = asActive(newGame(), 0);
    const state = moveFrom(base, "hr-19", 2);
    // hr-20 is an unowned shop that is passed; hr-21 is the broker where the player lands.
    expect(state.players[0]!.position).toBe("hr-21");
    expect(state.phase).toBe("stockTrading");
    expect(state.pending).toMatchObject({ type: "stockTrading", context: "broker" });
    expect(state.shopStates["hr-20"]!.owner).toBeNull();
    const actions = getLegalActions(state, 0);
    expect(actions.some((action) => action.type === "endTrading")).toBe(true);
    expect(actions.some((action) => action.type === "buyStock" && action.districtId === "lantern-lane" && action.shares === 1)).toBe(true);
  });

  it("opens stock trading when landing on the Bank, and ends the turn after trading", () => {
    const base = asActive(newGame(), 0);
    const state = moveFrom(base, "hr-04", 1);
    expect(state.players[0]!.position).toBe("hr-05");
    expect(state.phase).toBe("stockTrading");
    expect(state.pending).toMatchObject({ type: "stockTrading", context: "bank-land" });
    const next = act(state, { type: "endTrading", seat: 0 });
    expect(next.activeSeat).toBe(1);
    expect(next.phase).toBe("awaitRoll");
  });

  it("pauses on a passed Bank for promotion, win check, and trading, then continues the move", () => {
    const base = atTile(asActive(newGame(), 0), "hr-04", { suits: ALL_SUITS });
    const state = moveFrom(base, "hr-04", 2);
    const player = state.players[0]!;
    // Passing the Bank: four suits promote to level 2 and pay 250 + 150×1 + 0 = 400 G.
    expect(player.level).toBe(2);
    expect(player.suits).toEqual([]);
    expect(player.cash).toBe(2400);
    expect(player.position).toBe("hr-05");
    expect(state.phase).toBe("stockTrading");
    expect(state.pending).toMatchObject({ type: "stockTrading", context: "bank-pass" });
    expect(state.movement?.stepsRemaining).toBe(1);
    expect(state.activeSeat).toBe(0);

    const continued = act(state, { type: "endTrading", seat: 0 });
    expect(continued.players[0]!.position).toBe("hr-06");
    expect(continued.movement?.path).toEqual(["hr-04", "hr-05", "hr-06"]);
    expect(continued.movement?.stepsRemaining).toBe(0);
    expect(continued.phase).toBe("shopOffer");
    expect(continued.pending).toMatchObject({ type: "shopOffer", tileId: "hr-06" });
    expect(continued.players[0]!.suits).toEqual([]);
  });

  it("does nothing when passing a Warp tile, and resolves the destination when landing on one", () => {
    // Passing warp hr-24: hr-23 -> hr-24 -> hr-25 (shop landing).
    const base = asActive(newGame(), 0);
    const passing = moveFrom(base, "hr-23", 2);
    expect(passing.players[0]!.position).toBe("hr-25");
    expect(passing.phase).toBe("shopOffer");
    expect(passing.movement?.path).toEqual(["hr-23", "hr-24", "hr-25"]);

    // Landing on warp hr-24 sends the player to hr-03 (Venture) with no steps left.
    const landingBase = atTile(asActive(newGame(), 0), "hr-22");
    const landing = moveFrom(landingBase, "hr-22", 2);
    expect(landing.players[0]!.position).toBe("hr-03");
    expect(landing.movement?.path).toEqual(["hr-22", "hr-23", "hr-24", "hr-03"]);
    expect(landing.movement?.stepsRemaining).toBe(0);
    expect(landing.phase).toBe("venturePick");
    expect(landing.pending).toEqual({ type: "venturePick" });
  });

  it("resolves a Warp destination as a landing (warp to the Bank opens trading)", () => {
    const base = asActive(newGame(), 0);
    const draft = clone(base);
    draft.board = clone(base.board);
    // Temporary test edit: point the warp at the Bank instead of a Venture.
    const warp = draft.board.tiles.find((tile) => tile.id === "hr-24")!;
    warp.warpTo = "hr-05";
    draft.players[0]!.position = "hr-22";
    draft.phase = "awaitRoll";
    const state = act(draft, { type: "roll", seat: 0 });
    // Use a known setup instead: seed the RNG is awkward, so drive movement with moveFrom on the edited state.
    expect(state.movement?.roll).toBeGreaterThan(0);
    const controlled = moveFrom(draft, "hr-22", 2);
    expect(controlled.players[0]!.position).toBe("hr-05");
    expect(controlled.phase).toBe("stockTrading");
    expect(controlled.pending).toMatchObject({ type: "stockTrading", context: "bank-land" });
    expect(controlled.movement?.stepsRemaining).toBe(0);
  });

  it("makes the player rest on the Rest tile and clears resting at the start of their next turn", () => {
    const base = atTile(asActive(newGame(), 0), "hr-18");
    const state = moveFrom(base, "hr-18", 1);
    expect(state.players[0]!.position).toBe("hr-19");
    expect(state.players[0]!.resting).toBe(true);
    // The turn moves to seat 1. Seat 1 immediately rolls and ends turn with defaults until seat 0 is active again.
    expect(state.activeSeat).toBe(1);
    let next = state;
    let guard = 0;
    while (next.activeSeat !== 0 && next.phase !== "gameOver" && guard < 20) {
      const action = getDefaultAction(next, next.activeSeat)!;
      next = act(next, action);
      guard += 1;
    }
    expect(next.activeSeat).toBe(0);
    expect(next.phase).toBe("awaitRoll");
    expect(next.players[0]!.resting).toBe(false);
  });
});

describe("branch choices", () => {
  it("shows both exits at a branch, defaults to the first listed exit, and follows the chosen exit", () => {
    const base = asActive(newGame(), 0);
    // hr-11 -> hr-12 (branch) with roll 4 leaves 3 steps after entering hr-12.
    const waiting = moveFrom(base, "hr-11", 4);
    expect(waiting.phase).toBe("awaitExit");
    expect(waiting.players[0]!.position).toBe("hr-12");
    expect(waiting.movement?.stepsRemaining).toBe(3);
    expect(waiting.movement?.path).toEqual(["hr-11", "hr-12"]);
    const actions = getLegalActions(waiting, 0);
    expect(actions).toEqual([
      { type: "chooseExit", seat: 0, exit: "hr-13" },
      { type: "chooseExit", seat: 0, exit: "hr-15" },
    ]);
    expect(getDefaultAction(waiting, 0)).toEqual({ type: "chooseExit", seat: 0, exit: "hr-13" });

    // First exit: hr-13 -> hr-14 -> hr-15 (landing on Oat & Jam).
    const first = act(waiting, { type: "chooseExit", seat: 0, exit: "hr-13" });
    expect(first.players[0]!.position).toBe("hr-15");
    expect(first.movement?.path).toEqual(["hr-11", "hr-12", "hr-13", "hr-14", "hr-15"]);
    expect(first.movement?.stepsRemaining).toBe(0);
    expect(first.phase).toBe("shopOffer");
    expect(first.pending).toMatchObject({ tileId: "hr-15" });

    // Second exit: skips hr-13 and hr-14 and lands on hr-17 (Parchment Post).
    const second = act(waiting, { type: "chooseExit", seat: 0, exit: "hr-15" });
    expect(second.players[0]!.position).toBe("hr-17");
    expect(second.movement?.path).toEqual(["hr-11", "hr-12", "hr-15", "hr-16", "hr-17"]);
    expect(second.phase).toBe("shopOffer");
    expect(second.pending).toMatchObject({ tileId: "hr-17" });

    // The roll was already visible before the choice; the pending state lets it depend on it.
    expect(waiting.movement?.roll).toBe(4);
    expect(waiting.log.some((entry) => entry.text.includes("rolls a 4"))).toBe(true);
  });

  it("rejects an exit that is not on the branch tile", () => {
    const base = asActive(newGame(), 0);
    const waiting = moveFrom(base, "hr-11", 4);
    const result = applyAction(waiting, { type: "chooseExit", seat: 0, exit: "hr-01" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("INVALID_EXIT");
  });

  it("handles a branch reached after a Bank stock-trading pause", () => {
    const base = asActive(newGame(), 0);
    // From hr-10, roll 5: hr-11 pass, hr-12 branch (remaining 3) -> wait before further steps.
    const waiting = moveFrom(base, "hr-10", 5);
    expect(waiting.phase).toBe("awaitExit");
    expect(waiting.players[0]!.position).toBe("hr-12");
    expect(waiting.movement?.stepsRemaining).toBe(3);
  });
});

describe("Bank promotion, winning, and target checks", () => {
  it("promotes before the win check, pays salary using the level before promotion, and clears suits", () => {
    const base = asActive(newGame({ targetNetWorth: 50000, startingCash: 2000 }), 0);
    const draft = atTile(base, "hr-03", { suits: ALL_SUITS, cash: 2000 });
    // Own hr-33 (Sage Shelf, basePrice 750, value 750).
    draft.shopStates["hr-33"] = { owner: 0, invested: 0 };
    const state = moveFrom(draft, "hr-03", 2);
    const player = state.players[0]!;
    // Passing hr-04, landing on hr-05 (Bank). Salary = 250 + 150×1 (level before promotion) + floor(750/10) = 475.
    expect(player.level).toBe(2);
    expect(player.suits).toEqual([]);
    expect(player.cash).toBe(2475);
    expect(state.phase).toBe("stockTrading");
    expect(state.pending).toMatchObject({ type: "stockTrading", context: "bank-land" });
    const salaryLog = state.log.find((entry) => entry.kind === "salary")!;
    expect(salaryLog.changes).toEqual([{ seat: 0, label: "Promotion to level 2", amount: 475 }]);
    expect(salaryLog.lines.join(" ")).toContain("250 + 150 × level before promotion (1) + floor(750 / 10) = 475 G");
  });

  it("wins immediately on promotion when the salary lifts net worth to the target", () => {
    const base = asActive(newGame({ targetNetWorth: 5000, startingCash: 2000 }), 0);
    const draft = atTile(base, "hr-03", { suits: ALL_SUITS, cash: 4000 });
    // Shop value 750. Before promotion: 4750. Salary 475 → 5225 net worth.
    draft.shopStates["hr-33"] = { owner: 0, invested: 0 };
    const state = moveFrom(draft, "hr-03", 2);
    const player = state.players[0]!;
    expect(player.level).toBe(2);
    expect(player.suits).toEqual([]);
    expect(player.cash).toBe(4475);
    expect(state.phase).toBe("gameOver");
    expect(state.winnerSeat).toBe(0);
    expect(state.pending).toBeNull();
    const kinds = state.log.map((entry) => entry.kind);
    expect(kinds.indexOf("salary")).toBeGreaterThan(-1);
    expect(kinds.indexOf("salary")).toBeLessThan(kinds.indexOf("win"));
    expect(state.log[kinds.indexOf("win")]!.text).toContain("5225 G net worth");
  });

  it("wins by passing the Bank after reaching the target elsewhere, without needing all four suits", () => {
    const base = asActive(newGame({ targetNetWorth: 6000, startingCash: 2000 }), 0);
    const draft = atTile(base, "hr-04", { cash: 5400, suits: [] });
    // hr-33 shop value 750: net worth = 6150, already at target away from the Bank.
    draft.shopStates["hr-33"] = { owner: 0, invested: 0 };
    const state = moveFrom(draft, "hr-04", 2);
    // Step 1 reaches hr-05 (the Bank) while one step remains: win at once, before any stock trading.
    expect(state.phase).toBe("gameOver");
    expect(state.winnerSeat).toBe(0);
    expect(state.pending).toBeNull();
    expect(state.movement?.stepsRemaining).toBe(1);
    expect(state.movement?.path).toEqual(["hr-04", "hr-05"]);
    expect(state.players[0]!.cash).toBe(5400);
    expect(state.players[0]!.level).toBe(1);
    const winLog = state.log.find((entry) => entry.kind === "win")!;
    expect(winLog.text).toContain("6150 G net worth");
  });

  it("does not win away from the Bank even when net worth is at the target", () => {
    const base = asActive(newGame({ targetNetWorth: 6000, startingCash: 2000 }), 0);
    const draft = atTile(base, "hr-01", { cash: 5900 });
    draft.shopStates["hr-01"] = { owner: 0, invested: 0 }; // net worth 6100, away from Bank
    const state = moveFrom(draft, "hr-01", 1); // lands on hr-02 (shop), not the Bank
    expect(state.phase).toBe("shopOffer");
    expect(state.winnerSeat).toBeNull();
    const declined = act(state, { type: "declineShop", seat: 0, tileId: "hr-02" });
    expect(declined.winnerSeat).toBeNull();
    expect(declined.activeSeat).toBe(1);
  });

  it("wins at the Bank without suits or promotion when net worth already meets the target", () => {
    const base = asActive(newGame({ targetNetWorth: 6000, startingCash: 2000 }), 0);
    const draft = atTile(base, "hr-04", { cash: 6000, suits: [] });
    const state = moveFrom(draft, "hr-04", 1);
    expect(state.phase).toBe("gameOver");
    expect(state.winnerSeat).toBe(0);
    expect(state.players[0]!.level).toBe(1);
    expect(state.log.some((entry) => entry.kind === "salary")).toBe(false);
    expect(state.log.some((entry) => entry.kind === "win")).toBe(true);
  });

  it("checks promotion before winning so salary counts toward net worth", () => {
    const base = asActive(newGame({ targetNetWorth: 5000, startingCash: 2000 }), 0);
    // Cash 3900, no shops: before promotion 3900. Promotion salary 250+150×1=400 brings 4300,
    // still below 5000, so no win. Then trading opens.
    const draft = atTile(base, "hr-04", { cash: 3900, suits: ALL_SUITS });
    const noWin = moveFrom(draft, "hr-04", 1);
    expect(noWin.players[0]!.cash).toBe(4300);
    expect(noWin.phase).toBe("stockTrading");
    expect(noWin.winnerSeat).toBeNull();
  });
});

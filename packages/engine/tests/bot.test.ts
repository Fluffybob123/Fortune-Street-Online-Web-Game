import { describe, expect, it } from "vitest";
import {
  GAME_RULES,
  BUILT_IN_BOARDS,
} from "@fortune-avenue/shared";
import {
  applyAction,
  getBotAction,
  getLegalActions,
  getPublicView,
  type CpuDifficulty,
  type GameState,
} from "../src/index";
import { clone, newGame } from "./helpers";

function playBotGame(boardId: string, seed: number, difficulties: [CpuDifficulty, CpuDifficulty]): GameState {
  let state = newGame({
    boardId,
    seed,
    targetNetWorth: 12000,
    startingCash: 2000,
    seats: [
      { characterId: "mira-quill", controller: "cpu", difficulty: difficulties[0] },
      { characterId: "bram-oakes", controller: "cpu", difficulty: difficulties[1] },
    ],
  });
  let steps = 0;
  while (state.phase !== "gameOver" && steps < 4000) {
    const action = getBotAction(state, state.activeSeat, state.players[state.activeSeat]!.difficulty ?? "normal");
    if (!action) break;
    const result = applyAction(state, action);
    if (!result.ok) {
      throw new Error(`Bot proposed illegal action ${JSON.stringify(action)}: ${result.error.code} ${result.error.message}`);
    }
    state = result.state;
    steps += 1;
  }
  return state;
}

describe("CPU seats", () => {
  it("finish full games on all four built-in boards using only legal actions", { timeout: 20000 }, () => {
    for (let i = 0; i < BUILT_IN_BOARDS.length; i += 1) {
      const board = BUILT_IN_BOARDS[i]!;
      const pair: [CpuDifficulty, CpuDifficulty] =
        i === 0 ? ["normal", "easy"] : i === 1 ? ["hard", "normal"] : i === 2 ? ["hard", "easy"] : ["normal", "hard"];
      const state = playBotGame(board.id, 9000 + i * 17, pair);
      expect(state.phase, `${board.name} should finish`).toBe("gameOver");
      expect(state.winnerSeat).not.toBeNull();
      expect(state.log.some((entry) => entry.kind === "win")).toBe(true);
    }
  });

  it("handles 4-player CPU games", () => {
    let state = newGame({
      boardId: "hearthlight-row",
      seed: 424242,
      targetNetWorth: 8000,
      startingCash: 2000,
      seats: [
        { characterId: "mira-quill", controller: "cpu", difficulty: "normal" },
        { characterId: "bram-oakes", controller: "cpu", difficulty: "easy" },
        { characterId: "tessa-fen", controller: "cpu", difficulty: "hard" },
        { characterId: "coro-wren", controller: "cpu", difficulty: "normal" },
      ],
    });
    let steps = 0;
    while (state.phase !== "gameOver" && steps < 6000) {
      const seat = state.activeSeat;
      const action = getBotAction(state, seat, state.players[seat]!.difficulty ?? "normal");
      if (!action) break;
      expect(getLegalActions(state, seat).some((legal) => JSON.stringify(legal) === JSON.stringify(action))).toBe(true);
      const result = applyAction(state, action);
      if (!result.ok) throw new Error(result.error.message);
      state = result.state;
      steps += 1;
    }
    expect(state.phase).toBe("gameOver");
    expect(state.winnerSeat).not.toBeNull();
    expect(steps).toBeLessThan(6000);
  });

  it("returns the same action for the same public state when secret values differ", () => {
    const state = newGame({
      seed: 77,
      seats: [
        { characterId: "mira-quill", controller: "cpu", difficulty: "hard" },
        { characterId: "bram-oakes", controller: "cpu", difficulty: "normal" },
      ],
    });
    const view = getPublicView(state);
    const action = getBotAction(state, state.activeSeat, "hard");
    expect(action).not.toBeNull();
    const changedSecret = clone(state);
    changedSecret.secret.rngState = 99999;
    changedSecret.secret.cardGrid = [...changedSecret.secret.cardGrid].reverse();
    expect(getBotAction(changedSecret, changedSecret.activeSeat, "hard")).toEqual(action);
    expect(JSON.stringify(view)).not.toContain("rngState");
  });

  it("never buys more than the per-purchase limit or sells shares it does not hold", () => {
    for (const difficulty of ["easy", "normal", "hard"] as const) {
      let state = newGame({
        seed: 5,
        startingCash: 10000,
        targetNetWorth: 50000,
        seats: [
          { characterId: "mira-quill", controller: "cpu", difficulty },
          { characterId: "bram-oakes", controller: "cpu", difficulty },
        ],
      });
      // Run a short game and assert the public invariant on every action.
      for (let i = 0; i < 300 && state.phase !== "gameOver"; i += 1) {
        for (const player of state.players) {
          for (const shares of Object.values(player.shares)) {
            expect(Number.isInteger(shares)).toBe(true);
            expect(shares).toBeGreaterThanOrEqual(0);
          }
        }
        const action = getBotAction(state, state.activeSeat, difficulty);
        if (!action) break;
        if (action.type === "buyStock") {
          expect(action.shares).toBeGreaterThanOrEqual(1);
          expect(action.shares).toBeLessThanOrEqual(GAME_RULES.stocks.maxSharesPerPurchase);
        }
        if (action.type === "sellStock") {
          expect(action.shares).toBeLessThanOrEqual(state.players[state.activeSeat]!.shares[action.districtId] ?? 0);
        }
        const result = applyAction(state, action);
        if (!result.ok) throw new Error(`${difficulty}: ${result.error.code} ${result.error.message}`);
        state = result.state;
      }
    }
  });
});

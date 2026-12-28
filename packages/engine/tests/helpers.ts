import { expect } from "vitest";
import {
  applyAction,
  createGame,
  getDefaultAction,
  rollDie,
  startMoveWithRoll,
  type GameAction,
  type GameConfig,
  type GameErrorCode,
  type GameState,
} from "../src/index";

export const DEFAULT_CONFIG: GameConfig = {
  boardId: "hearthlight-row",
  startingCash: 2000,
  targetNetWorth: 12000,
  seed: 2025,
  seats: [
    { characterId: "mira-quill", controller: "human", difficulty: null },
    { characterId: "bram-oakes", controller: "cpu", difficulty: "normal" },
  ],
};

export function newGame(overrides: Partial<GameConfig> = {}): GameState {
  return createGame({ ...DEFAULT_CONFIG, ...overrides });
}

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Applies an action and throws if the engine rejects it. */
export function act(state: GameState, action: GameAction): GameState {
  const result = applyAction(state, action);
  if (!result.ok) {
    throw new Error(`Action ${action.type} failed: ${result.error.code} — ${result.error.message}`);
  }
  return result.state;
}

export function expectError(state: GameState, action: unknown, code: GameErrorCode): void {
  const result = applyAction(state, action as GameAction);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.code).toBe(code);
}

/** Applies the default action for the active seat. */
export function actDefault(state: GameState): GameState {
  const action = getDefaultAction(state, state.activeSeat);
  if (!action) throw new Error(`No default action in phase ${state.phase}`);
  return act(state, action);
}

/** Forces a clean start-of-turn state for a chosen seat (test setup only). */
export function asActive(state: GameState, seat: number): GameState {
  const draft = clone(state);
  draft.activeSeat = seat;
  draft.phase = "awaitRoll";
  draft.pending = null;
  draft.movement = null;
  draft.turnInvestmentUsed = 0;
  clearDirectionChoices(draft);
  return draft;
}

/** Test setup: no player is waiting to choose a direction, and everyone faces forward. */
function clearDirectionChoices(draft: GameState): void {
  for (const player of draft.players) {
    player.directionChoice = false;
    player.heading = "forward";
  }
}

/** Rolls using the state's seeded RNG and returns the new state plus the rolled number. */
export function rollWith(state: GameState): { state: GameState; roll: number } {
  const probe = clone(state);
  const roll = rollDie(probe);
  const next = act(state, { type: "roll", seat: state.activeSeat });
  return { state: next, roll };
}

/**
 * Puts the active player on a tile, sets their cash/suits, and starts a move with a chosen roll.
 * Tests use this to reach exact rules scenarios without fishing for a seed.
 */
export function moveFrom(
  state: GameState,
  tileId: string,
  roll: number,
  options: { cash?: number; suits?: GameState["players"][number]["suits"]; level?: number } = {},
): GameState {
  const draft = clone(state);
  const player = draft.players[draft.activeSeat]!;
  player.position = tileId;
  if (options.cash !== undefined) player.cash = options.cash;
  if (options.suits !== undefined) player.suits = [...options.suits];
  if (options.level !== undefined) player.level = options.level;
  draft.phase = "awaitRoll";
  draft.pending = null;
  draft.turnInvestmentUsed = 0;
  draft.movement = null;
  clearDirectionChoices(draft);
  startMoveWithRoll(draft, roll);
  return draft;
}

/** Sets up a clean turn for the active seat on a chosen tile. */
export function atTile(
  state: GameState,
  tileId: string,
  options: { cash?: number; suits?: GameState["players"][number]["suits"]; level?: number } = {},
): GameState {
  const draft = clone(state);
  const player = draft.players[draft.activeSeat]!;
  player.position = tileId;
  if (options.cash !== undefined) player.cash = options.cash;
  if (options.suits !== undefined) player.suits = [...options.suits];
  if (options.level !== undefined) player.level = options.level;
  draft.phase = "awaitRoll";
  draft.pending = null;
  draft.movement = null;
  draft.turnInvestmentUsed = 0;
  clearDirectionChoices(draft);
  return draft;
}

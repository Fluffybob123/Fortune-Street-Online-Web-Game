import { create } from "zustand";
import {
  applyAction as applyEngineAction,
  createGame,
  upgradeSavedGame,
  type ActionResult,
  type GameAction,
  type GameState,
} from "@fortune-avenue/engine";
import type { GameConfig } from "@fortune-avenue/shared";
import type { SetupDraft } from "../lib/setup";

export const SAVE_KEY = "fortune-avenue:local-save:v1";
const SAVE_VERSION = 1;

type SavedPayload = {
  version: number;
  savedAt: string;
  game: GameState;
};

export type GameStore = {
  game: GameState | null;
  savedAt: string | null;
  setupDraft: SetupDraft | null;
  startGame: (config: GameConfig) => void;
  dispatch: (action: GameAction) => ActionResult;
  abandonGame: () => void;
  setSetupDraft: (draft: SetupDraft | null) => void;
};

function isPlausibleGame(value: unknown): value is GameState {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<GameState>;
  return (
    candidate.schemaVersion === 1 &&
    !!candidate.board &&
    typeof candidate.board.id === "string" &&
    Array.isArray(candidate.players) &&
    candidate.players.length >= 2 &&
    candidate.players.length <= 4 &&
    !!candidate.setup &&
    Array.isArray(candidate.setup.seats) &&
    !!    candidate.secret &&
    typeof candidate.secret.rngState === "number" &&
    typeof candidate.phase === "string" &&
    typeof candidate.activeSeat === "number" &&
    typeof candidate.round === "number" &&
    Array.isArray(candidate.log)
  );
}

function readSavedGame(): { game: GameState; savedAt: string } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const payload = JSON.parse(raw) as Partial<SavedPayload>;
    if (payload.version !== SAVE_VERSION || !isPlausibleGame(payload.game)) return null;
    return {
      // Old saves with a draw pile are upgraded to the 8 × 8 card grid on load.
      game: upgradeSavedGame(payload.game),
      savedAt: typeof payload.savedAt === "string" ? payload.savedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

function writeSavedGame(game: GameState): string {
  const savedAt = new Date().toISOString();
  if (typeof window === "undefined") return savedAt;
  try {
    const payload: SavedPayload = { version: SAVE_VERSION, savedAt, game };
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
  } catch {
    // Storage can be full or blocked. The in-memory game still continues.
  }
  return savedAt;
}

const saved = readSavedGame();

export const useGameStore = create<GameStore>((set, get) => ({
  game: saved?.game ?? null,
  savedAt: saved?.savedAt ?? null,
  setupDraft: null,

  startGame: (config) => {
    const game = createGame(config);
    const savedAt = writeSavedGame(game);
    set({ game, savedAt, setupDraft: null });
  },

  dispatch: (action) => {
    const current = get().game;
    if (!current) {
      return {
        ok: false,
        error: { code: "GAME_OVER", message: "There is no active game. Start or resume a local game." },
      };
    }
    const result = applyEngineAction(current, action);
    if (result.ok) {
      const savedAt = writeSavedGame(result.state);
      set({ game: result.state, savedAt });
    }
    return result;
  },

  abandonGame: () => {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(SAVE_KEY);
      } catch {
        // Ignore blocked storage.
      }
    }
    set({ game: null, savedAt: null, setupDraft: null });
  },

  setSetupDraft: (draft) => set({ setupDraft: draft }),
}));

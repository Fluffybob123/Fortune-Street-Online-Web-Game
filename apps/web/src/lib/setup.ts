import {
  BUILT_IN_BOARDS,
  GAME_RULES,
  STARTER_CHARACTERS,
  getBuiltInBoard,
  type CpuDifficulty,
  type GameConfig,
  type SeatController,
} from "@fortune-avenue/shared";
import type { GameSetup } from "@fortune-avenue/engine";

export type SetupSeatDraft = {
  characterId: string;
  controller: SeatController;
  difficulty: CpuDifficulty;
};

export type SetupDraft = {
  boardId: string;
  startingCash: number;
  targetNetWorth: number;
  seats: SetupSeatDraft[];
};

export const CPU_DIFFICULTIES: { id: CpuDifficulty; label: string; blurb: string }[] = [
  { id: "easy", label: "Easy", blurb: "Plays loosely" },
  { id: "normal", label: "Normal", blurb: "Sensible moves" },
  { id: "hard", label: "Hard", blurb: "Looks ahead" },
];

export function defaultSetupDraft(): SetupDraft {
  const board = BUILT_IN_BOARDS[0]!;
  return {
    boardId: board.id,
    startingCash: board.startingCash,
    targetNetWorth: board.targetNetWorth,
    seats: [
      { characterId: STARTER_CHARACTERS[0]!.id, controller: "human", difficulty: "normal" },
      { characterId: STARTER_CHARACTERS[1]!.id, controller: "cpu", difficulty: "normal" },
    ],
  };
}

export function draftFromSetup(setup: GameSetup): SetupDraft {
  return {
    boardId: setup.boardId,
    startingCash: setup.startingCash,
    targetNetWorth: setup.targetNetWorth,
    seats: setup.seats.map((seat) => ({
      characterId: seat.characterId,
      controller: seat.controller,
      difficulty: seat.difficulty ?? "normal",
    })),
  };
}

/** Adds seats using the next unused starter characters. */
export function growSeats(seats: SetupSeatDraft[], count: number): SetupSeatDraft[] {
  const next = seats.slice(0, count).map((seat) => ({ ...seat }));
  const used = new Set(next.map((seat) => seat.characterId));
  for (let index = next.length; index < count; index += 1) {
    const character = STARTER_CHARACTERS.find((entry) => !used.has(entry.id)) ?? STARTER_CHARACTERS[index % STARTER_CHARACTERS.length]!;
    used.add(character.id);
    next.push({
      characterId: character.id,
      controller: index === 0 ? "human" : "cpu",
      difficulty: "normal",
    });
  }
  return next;
}

export function configFromDraft(draft: SetupDraft, seed: number): GameConfig {
  return {
    boardId: draft.boardId,
    startingCash: draft.startingCash,
    targetNetWorth: draft.targetNetWorth,
    seed,
    seats: draft.seats.map((seat) => ({
      characterId: seat.characterId,
      controller: seat.controller,
      difficulty: seat.controller === "cpu" ? seat.difficulty : null,
    })),
  };
}

export function configFromSetup(setup: GameSetup, seed: number): GameConfig {
  return {
    boardId: setup.boardId,
    startingCash: setup.startingCash,
    targetNetWorth: setup.targetNetWorth,
    seed,
    seats: setup.seats.map((seat) => ({
      characterId: seat.characterId,
      controller: seat.controller,
      difficulty: seat.difficulty,
    })),
  };
}

/** Local UI validation. createGame still performs the engine's own validation. */
export function validateSetupDraft(draft: SetupDraft): string[] {
  const errors: string[] = [];
  const board = getBuiltInBoard(draft.boardId);
  if (!board) errors.push("Choose a built-in board.");
  if (draft.seats.length < GAME_RULES.seats.min || draft.seats.length > GAME_RULES.seats.max) {
    errors.push(`Choose ${GAME_RULES.seats.min}–${GAME_RULES.seats.max} seats.`);
  }
  const seenCharacters = new Set<string>();
  draft.seats.forEach((seat, index) => {
    if (seenCharacters.has(seat.characterId)) errors.push(`Seat ${index + 1} shares a starter character with another seat.`);
    seenCharacters.add(seat.characterId);
  });

  const cashRule = GAME_RULES.startingCash;
  if (
    !Number.isInteger(draft.startingCash) ||
    draft.startingCash < cashRule.min ||
    draft.startingCash > cashRule.max ||
    draft.startingCash % cashRule.step !== 0
  ) {
    errors.push(`Starting cash must be between ${cashRule.min} G and ${cashRule.max} G, in steps of ${cashRule.step} G.`);
  }
  const targetRule = GAME_RULES.targetNetWorth;
  if (
    !Number.isInteger(draft.targetNetWorth) ||
    draft.targetNetWorth < targetRule.min ||
    draft.targetNetWorth > targetRule.max ||
    draft.targetNetWorth % targetRule.step !== 0
  ) {
    errors.push(
      `Target net worth must be between ${targetRule.min} G and ${targetRule.max} G, in steps of ${targetRule.step} G.`,
    );
  }
  if (draft.targetNetWorth <= draft.startingCash) {
    errors.push("Target net worth must be above starting cash.");
  }
  return errors;
}

/** UI-only seed generation. The engine itself never calls this. */
export function freshSeed(): number {
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const values = new Uint32Array(1);
    crypto.getRandomValues(values);
    return values[0] ?? 1;
  }
  return Math.floor(Date.now() % 4_294_967_290) + 1;
}

export const BOARD_BLURBS: Record<string, string> = {
  "hearthlight-row": "36 tiles · 4 districts · cosy ring",
  "saffron-docks": "34 tiles · 5 districts · harbor loop",
  "moonpetal-orchard": "42 tiles · 4 districts · twin loops",
  "clockwork-heights": "40 tiles · 4 districts · sky bridges",
};

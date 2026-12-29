import {
  GAME_RULES,
  GameConfigSchema,
  VENTURE_CARD_IDS,
  getBuiltInBoard,
  getStarterCharacter,
  getVentureCard,
  type BoardMap,
} from "@fortune-avenue/shared";
import { logEntry, logTurnStart } from "./flow";
import { normalizeSeed, randomInt, shuffled, type RngHolder } from "./rng";
import { getBankTile, getPlayer } from "./selectors";
import type { GameConfig, GameState, PlayerState, PublicGameView, ResolvedSeat } from "./types";

function isStepValue(value: number, range: { min: number; max: number; step: number }): boolean {
  return Number.isInteger(value) && value >= range.min && value <= range.max && value % range.step === 0;
}

/**
 * Creates a deterministic game from a config and seed. The same config and seed always produce
 * the same starting state, deck order, and first player.
 */
export function createGame(config: GameConfig, boardOverride?: BoardMap): GameState {
  const parsed = GameConfigSchema.safeParse(config);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => `${issue.path.join(".") || "config"}: ${issue.message}`);
    throw new Error(`Invalid game config:\n${details.join("\n")}`);
  }
  const cfg = parsed.data;

  const board = boardOverride ?? getBuiltInBoard(cfg.boardId);
  if (!board) throw new Error(`Unknown board "${cfg.boardId}".`);
  if (board.id !== cfg.boardId) throw new Error(`Board id "${board.id}" does not match config boardId "${cfg.boardId}".`);

  if (cfg.seats.length < GAME_RULES.seats.min || cfg.seats.length > GAME_RULES.seats.max) {
    throw new Error(`A game needs ${GAME_RULES.seats.min}–${GAME_RULES.seats.max} seats.`);
  }
  if (!isStepValue(cfg.startingCash, GAME_RULES.startingCash)) {
    const r = GAME_RULES.startingCash;
    throw new Error(`startingCash must be ${r.min}–${r.max} in steps of ${r.step}.`);
  }
  if (!isStepValue(cfg.targetNetWorth, GAME_RULES.targetNetWorth)) {
    const r = GAME_RULES.targetNetWorth;
    throw new Error(`targetNetWorth must be ${r.min}–${r.max} in steps of ${r.step}.`);
  }
  if (cfg.targetNetWorth <= cfg.startingCash) {
    throw new Error("targetNetWorth must be above startingCash.");
  }

  const seenCharacters = new Set<string>();
  const seats: ResolvedSeat[] = cfg.seats.map((seatConfig, seat) => {
    const starter = getStarterCharacter(seatConfig.characterId);
    if (!starter) throw new Error(`Seat ${seat + 1}: unknown starter character "${seatConfig.characterId}".`);
    if (seenCharacters.has(seatConfig.characterId)) {
      throw new Error("Each seat needs a different starter character.");
    }
    seenCharacters.add(seatConfig.characterId);
    if (seatConfig.controller === "cpu" && !seatConfig.difficulty) {
      throw new Error(`Seat ${seat + 1}: CPU seats need a difficulty.`);
    }
    return {
      seat,
      characterId: starter.id,
      name: starter.character.name,
      controller: seatConfig.controller,
      difficulty: seatConfig.controller === "cpu" ? (seatConfig.difficulty ?? "normal") : null,
    };
  });

  const bankTile = getBankTile(board);

  const players: PlayerState[] = seats.map((seat) => ({
    seat: seat.seat,
    characterId: seat.characterId,
    name: seat.name,
    controller: seat.controller,
    difficulty: seat.difficulty,
    cash: cfg.startingCash,
    position: bankTile.id,
    level: 1,
    suits: [],
    shares: Object.fromEntries(board.districts.map((district) => [district.id, 0])),
    resting: false,
    bankrupt: false,
    suitYourself: 0,
    heading: "forward",
    directionChoice: true,
    shopFeePercent: 0,
    shopFeeFlat: 0,
    commissionPercent: 0,
  }));

  const shopStates: GameState["shopStates"] = {};
  for (const tile of board.tiles) {
    if (tile.type === "shop") shopStates[tile.id] = { owner: null, invested: 0 };
    if (tile.type === "plot") {
      shopStates[tile.id] = { owner: null, invested: 0, building: null, buildingLevel: 0, toll: GAME_RULES.vacantPlot.checkpoint.startToll };
    }
  }
  const districts: GameState["districts"] = {};
  for (const district of board.districts) {
    districts[district.id] = { eventModifier: 0, stockModifier: 0, stockOffset: 0 };
  }

  // Seeded setup: deal a 64-card grid from the venture deck, then choose the first player.
  const rng: RngHolder = { rngState: normalizeSeed(cfg.seed) };
  if (VENTURE_CARD_IDS.length < GAME_RULES.venture.cardsInGrid) {
    throw new Error("The venture card deck needs at least 64 cards.");
  }
  const cardGrid = shuffled(VENTURE_CARD_IDS, rng).slice(0, GAME_RULES.venture.cardsInGrid);
  const firstSeat = randomInt(rng, seats.length);

  const state: GameState = {
    schemaVersion: 1,
    setup: {
      boardId: board.id,
      boardName: board.name,
      startingCash: cfg.startingCash,
      targetNetWorth: cfg.targetNetWorth,
      firstSeat,
      seats,
    },
    board,
    players,
    shopStates,
    districts,
    ventureMarks: Array.from({ length: GAME_RULES.venture.cardsInGrid }, () => null),
    activeSeat: firstSeat,
    round: 1,
    // Every player starts on the Bank, so the first player picks a direction before rolling.
    phase: "awaitDirection",
    pending: null,
    movement: null,
    turnInvestmentUsed: 0,
    moveSeq: 0,
    log: [],
    nextLogId: 1,
    winnerSeat: null,
    secret: {
      seed: cfg.seed,
      rngState: rng.rngState,
      cardGrid,
    },
  };

  const firstPlayer = getPlayer(state, firstSeat);
  logEntry(
    state,
    "system",
    `Welcome to ${board.name}. ${firstPlayer.name} goes first (chosen by the seeded generator).`,
    { lines: [`Starting cash: ${cfg.startingCash} G · Target net worth: ${cfg.targetNetWorth} G.`] },
  );
  logTurnStart(state);
  return state;
}

/** Returns the public part of the state. Secret RNG state and the face-down card grid are never included. */
export function getPublicView(state: GameState): PublicGameView {
  const { secret: _secret, ...publicState } = state;
  return JSON.parse(JSON.stringify(publicState)) as PublicGameView;
}

/**
 * Brings an older local save up to the current state shape without changing visible game data.
 * Old saves used a draw pile and discard pile instead of the 8 × 8 card grid. A missing grid is
 * dealt from the seeded generator, and a pending old card is replaced by a fresh card pick.
 */
export function upgradeSavedGame(input: GameState): GameState {
  const draft = JSON.parse(JSON.stringify(input)) as GameState;
  const rawSecret = draft.secret as unknown as {
    seed?: number;
    rngState?: number;
    cardGrid?: unknown;
    drawPile?: unknown;
    discardPile?: unknown;
    arcadeBlocks?: unknown;
  };
  const rng: RngHolder = {
    rngState: typeof rawSecret.rngState === "number" ? rawSecret.rngState : normalizeSeed(draft.setup?.firstSeat ?? 1),
  };
  const gridSize = GAME_RULES.venture.cardsInGrid;
  const validGrid =
    Array.isArray(rawSecret.cardGrid) &&
    rawSecret.cardGrid.length === gridSize &&
    rawSecret.cardGrid.every((id) => typeof id === "string" && getVentureCard(id));
  rawSecret.cardGrid = validGrid
    ? rawSecret.cardGrid
    : shuffled(VENTURE_CARD_IDS, rng).slice(0, gridSize);
  rawSecret.rngState = rng.rngState;
  if (typeof rawSecret.seed !== "number") rawSecret.seed = 0;
  delete rawSecret.drawPile;
  delete rawSecret.discardPile;
  if (!Array.isArray(rawSecret.arcadeBlocks)) rawSecret.arcadeBlocks = null;
  draft.secret = rawSecret as GameState["secret"];

  if (!Array.isArray(draft.ventureMarks) || draft.ventureMarks.length !== gridSize) {
    draft.ventureMarks = Array.from({ length: gridSize }, () => null);
  }
  for (const player of draft.players) {
    if (typeof player.suitYourself !== "number") player.suitYourself = 0;
    if (player.heading !== "backward") player.heading = "forward";
    if (typeof player.directionChoice !== "boolean") player.directionChoice = false;
    if (typeof player.shopFeePercent !== "number") player.shopFeePercent = 0;
    if (typeof player.shopFeeFlat !== "number") player.shopFeeFlat = 0;
    if (typeof player.commissionPercent !== "number") player.commissionPercent = 0;
  }
  for (const district of draft.board.districts) {
    const state = draft.districts[district.id];
    if (!state) {
      draft.districts[district.id] = { stockModifier: 0, stockOffset: 0 };
      continue;
    }
    if (typeof state.stockModifier !== "number") state.stockModifier = 0;
    if (typeof state.stockOffset !== "number") state.stockOffset = 0;
  }
  if (!draft.shopStates) draft.shopStates = {};
  for (const tile of draft.board.tiles) {
    if (tile.type === "shop") {
      const state = draft.shopStates[tile.id];
      if (!state) draft.shopStates[tile.id] = { owner: null, invested: 0, extraValue: 0 };
      else if (typeof state.extraValue !== "number") state.extraValue = 0;
    }
    if (tile.type === "plot") {
      const state = draft.shopStates[tile.id];
      if (!state) {
        draft.shopStates[tile.id] = {
          owner: null,
          invested: 0,
          extraValue: 0,
          building: null,
          buildingLevel: 0,
          toll: GAME_RULES.vacantPlot.checkpoint.startToll,
        };
      } else {
        if (state.building === undefined) state.building = null;
        if (typeof state.buildingLevel !== "number") state.buildingLevel = 0;
        if (typeof state.toll !== "number") state.toll = GAME_RULES.vacantPlot.checkpoint.startToll;
        if (typeof state.extraValue !== "number") state.extraValue = 0;
        if (typeof state.invested !== "number") state.invested = 0;
        if (state.owner === undefined) state.owner = null;
      }
    }
  }
  const rawPending = draft.pending as { type?: string; cardId?: unknown } | null;
  if (rawPending && rawPending.type === "venture") {
    const cardId = rawPending.cardId;
    if (typeof cardId !== "string" || !getVentureCard(cardId)) {
      draft.phase = "venturePick";
      draft.pending = { type: "venturePick" };
    }
  } else if (draft.phase === "ventureCard" && (!rawPending || rawPending.type !== "venture")) {
    draft.phase = "venturePick";
    draft.pending = { type: "venturePick" };
  }
  return draft;
}

/** Helper for tests and UI result ordering: standings use final net worth, bankrupt players last. */
export function getStandings(view: GameState | PublicGameView, calculate: (seat: number) => number): number[] {
  return [...view.players]
    .sort((a, b) => {
      if (a.bankrupt !== b.bankrupt) return a.bankrupt ? 1 : -1;
      const diff = calculate(b.seat) - calculate(a.seat);
      return diff !== 0 ? diff : a.seat - b.seat;
    })
    .map((player) => player.seat);
}

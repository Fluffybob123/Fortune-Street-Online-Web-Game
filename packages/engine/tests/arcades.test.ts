import { describe, expect, it } from "vitest";
import {
  ARCADE_GAMES,
  BUILT_IN_BOARDS,
  DART_OF_GOLD_ITEMS,
  GAME_RULES,
  MEMORY_BLOCK_POOL,
  ROUND_BLOCK_SYMBOLS,
  SLIME_LANES,
  VENTURE_CARD_IDS,
  type ArcadeGameId,
  type MemoryBlockPrize,
  type RoundBlockSymbol,
} from "@fortune-avenue/shared";
import {
  calculateStockPrice,
  findRoundBlockWins,
  getDefaultAction,
  getLegalActions,
  getPublicView,
  propertyShop,
  randomInt,
  rollDie,
  shopValue,
  startArcade,
  upgradeSavedGame,
  type ArcadePending,
  type GameState,
} from "../src/index";
import { act, asActive, clone, expectError, moveFrom, newGame } from "./helpers";

const CHARACTERS = ["mira-quill", "bram-oakes", "tessa-fen", "coro-wren"];

function baseGame(seats = 2, seed = 20261228): GameState {
  return newGame({
    seed,
    startingCash: 2000,
    targetNetWorth: 50000,
    seats: CHARACTERS.slice(0, seats).map((characterId) => ({
      characterId,
      controller: "human",
      difficulty: null,
    })),
  });
}

function arcadeState(
  game: ArcadeGameId,
  setup?: (state: GameState) => void,
  seats = 2,
  seed = 20261228,
): GameState {
  const state = asActive(baseGame(seats, seed), 0);
  setup?.(state);
  startArcade(state, [game], { arcadeTileId: "hr-37", cardTitle: null });
  return state;
}

function arcadePending(state: GameState): ArcadePending {
  if (!state.pending || state.pending.type !== "arcade") throw new Error("Expected an arcade pending state.");
  return state.pending;
}

/** Finds an RNG state whose next max-sided draw returns target (test setup only). */
function withNextRandom(state: GameState, max: number, target: number): GameState {
  for (let rngState = 1; rngState < 1_000_000; rngState += 1) {
    const holder = { rngState };
    if (randomInt(holder, max) === target) {
      const draft = clone(state);
      draft.secret.rngState = rngState;
      return draft;
    }
  }
  throw new Error(`Could not find an RNG state for draw ${target} of ${max}`);
}

/** Finds an RNG state whose next die roll is the requested value (test setup only). */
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

/** Finds an RNG state that draws the requested Round the Blocks row. */
function withRoundRow(state: GameState, row: RoundBlockSymbol[]): GameState {
  const target = row.map((symbol) => ROUND_BLOCK_SYMBOLS.indexOf(symbol));
  for (let rngState = 1; rngState < 1_000_000; rngState += 1) {
    const holder = { rngState };
    const draws = [randomInt(holder, ROUND_BLOCK_SYMBOLS.length), randomInt(holder, ROUND_BLOCK_SYMBOLS.length), randomInt(holder, ROUND_BLOCK_SYMBOLS.length)];
    if (draws.every((value, index) => value === target[index])) {
      const draft = clone(state);
      draft.secret.rngState = rngState;
      return draft;
    }
  }
  throw new Error("Could not find an RNG state for the requested Round the Blocks row.");
}

function stopRoundRows(state: GameState, rows: RoundBlockSymbol[][]): GameState {
  let current = state;
  for (const row of rows) {
    current = act(withRoundRow(current, row), { type: "arcadeStop", seat: current.activeSeat });
  }
  return current;
}

function revealCard(
  cardId: string,
  setup: { seats?: number; nextRoll?: number } = {},
): GameState {
  const seats = setup.seats ?? 3;
  const draft = asActive(baseGame(seats, 24680), 0);
  draft.players[0]!.position = "hr-17";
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

function resolvePendingCard(state: GameState): GameState {
  if (!state.pending || state.pending.type !== "venture") throw new Error("No venture card is pending.");
  return act(state, { type: "resolveVenture", seat: state.activeSeat, cardId: state.pending.cardId });
}

function giveShop(state: GameState, tileId: string, owner: number, invested = 0): void {
  state.shopStates[tileId] = { owner, invested };
}

function shopValueOf(state: GameState, tileId: string): number {
  const tile = state.board.tiles.find((candidate) => candidate.id === tileId);
  const shopState = state.shopStates[tileId];
  if (!tile || !shopState) throw new Error(`No property at ${tileId}`);
  const shop = propertyShop(tile, shopState);
  if (!shop) throw new Error(`No property at ${tileId}`);
  return shopValue(shop, shopState.invested, shopState.extraValue ?? 0);
}

function mostValuableDistrictId(state: GameState): string {
  let best = state.board.districts[0]!;
  let bestPrice = calculateStockPrice(state, best.id);
  for (const district of state.board.districts.slice(1)) {
    const price = calculateStockPrice(state, district.id);
    if (price > bestPrice) {
      best = district;
      bestPrice = price;
    }
  }
  return best.id;
}

function completeArcade(state: GameState, maxSteps = 30): GameState {
  let current = state;
  for (let step = 0; step < maxSteps && current.phase === "arcade"; step += 1) {
    const action = getDefaultAction(current, current.activeSeat);
    if (!action) throw new Error(`No default arcade action in stage ${arcadePending(current).stage}`);
    current = act(current, action);
  }
  return current;
}

describe("Arcade tiles and boards", () => {
  it("gives every built-in board 1–2 Arcade tiles", () => {
    for (const board of BUILT_IN_BOARDS) {
      const count = board.tiles.filter((tile) => tile.type === "arcade").length;
      expect(count).toBeGreaterThanOrEqual(GAME_RULES.arcade.minPerBoard);
      expect(count).toBeLessThanOrEqual(GAME_RULES.arcade.maxPerBoard);
    }
  });

  it("landing on an Arcade starts a random minigame with no fee or owner", () => {
    const base = asActive(baseGame(2), 0);
    const landed = moveFrom(base, "hr-35", 1);
    expect(landed.phase).toBe("arcade");
    const pending = arcadePending(landed);
    expect(pending.arcadeTileId).toBe("hr-37");
    expect(pending.turnSeat).toBe(0);
    expect(ARCADE_GAMES).toContain(pending.game);
    expect(pending.cardTitle).toBeNull();
    expect(Object.values(landed.shopStates).some((shop) => shop.owner === 0)).toBe(false);
    expect(landed.log.at(-1)?.kind).toBe("arcade");
    expect(getPublicView(landed).pending).toMatchObject({ type: "arcade", game: pending.game });

    const done = completeArcade(landed);
    expect(done.phase).not.toBe("arcade");
    expect(done.activeSeat).toBe(1);
    expect(done.pending).toBeNull();
  });

  it("upgrades old saves without arcadeBlocks and keeps Memory Block prizes secret", () => {
    const state = arcadeState("memoryBlock");
    expect(state.secret.arcadeBlocks).toHaveLength(GAME_RULES.arcade.memoryBlock.blockCount);
    expect([...(state.secret.arcadeBlocks ?? [])].sort()).toEqual([...MEMORY_BLOCK_POOL].sort());
    const publicView = getPublicView(state);
    expect(JSON.stringify(publicView)).not.toContain("arcadeBlocks");
    expect(JSON.stringify(publicView)).not.toContain("memoryBlockPool");

    const oldSave = clone(state);
    delete (oldSave.secret as { arcadeBlocks?: unknown }).arcadeBlocks;
    expect(upgradeSavedGame(oldSave).secret.arcadeBlocks).toBeNull();
  });
});

describe("Round the Blocks", () => {
  it("finds all 8 lines and pays every winning line at once", () => {
    expect(
      findRoundBlockWins([
        ["lantern", "seven", "lantern"],
        ["lantern", "seven", "suit"],
        ["lantern", "seven", "stock"],
      ]),
    ).toEqual([
      { symbol: "lantern", line: 3 },
      { symbol: "seven", line: 4 },
    ]);

    let state = arcadeState("roundTheBlocks", (draft) => {
      draft.players[0]!.level = 2;
      draft.players[0]!.cash = 1000;
    });
    expect(arcadePending(state).stage).toBe("spin");
    expect(getLegalActions(state, 0)).toEqual([{ type: "arcadeStop", seat: 0 }]);
    expectError(state, { type: "arcadeContinue", seat: 0 }, "INVALID_CHOICE");
    const afterOne = stopRoundRows(state, [["lantern", "seven", "suit"]]);
    expect(arcadePending(afterOne).stage).toBe("spin");
    expect(arcadePending(afterOne).rows).toHaveLength(1);
    state = stopRoundRows(afterOne, [
      ["lantern", "seven", "stock"],
      ["lantern", "seven", "warp"],
    ]);
    const pending = arcadePending(state);
    expect(pending.stage).toBe("result");
    expect(state.players[0]!.cash).toBe(1000 + 50 * 2 + 500 * 2);
    expect(pending.resultTitle).toContain("2 winning lines");
    const log = state.log.at(-1);
    expect(log?.kind).toBe("arcade");
    expect(log?.changes.map((change) => change.amount)).toEqual([100, 1000]);
    const done = act(state, { type: "arcadeContinue", seat: 0 });
    expect(done.activeSeat).toBe(1);
    expect(done.phase).not.toBe("arcade");
  });

  it("pays stock lines at 5 shares × level of the most valuable district", () => {
    const state = arcadeState("roundTheBlocks", (draft) => {
      draft.players[0]!.level = 2;
    });
    const before = clone(state.players[0]!.shares);
    const districtId = mostValuableDistrictId(state);
    const resolved = stopRoundRows(state, [
      ["stock", "stock", "stock"],
      ["stock", "stock", "stock"],
      ["lantern", "seven", "warp"],
    ]);
    const pending = arcadePending(resolved);
    expect(pending.stage).toBe("result");
    expect(resolved.players[0]!.shares[districtId]).toBe((before[districtId] ?? 0) + 2 * 5 * 2);
    expect(pending.resultLines?.join(" ")).toContain("20 shares");
  });

  it("gives one Suit Yourself card per line and caps at 9", () => {
    const state = arcadeState("roundTheBlocks", (draft) => {
      draft.players[0]!.suitYourself = 8;
    });
    const resolved = stopRoundRows(state, [
      ["suit", "suit", "suit"],
      ["suit", "suit", "suit"],
      ["lantern", "seven", "warp"],
    ]);
    expect(resolved.players[0]!.suitYourself).toBe(9);
    expect(arcadePending(resolved).resultLines?.join(" ")).toContain("limit 9");

    const capped = arcadeState("roundTheBlocks", (draft) => {
      draft.players[0]!.suitYourself = 9;
    });
    const resolvedCapped = stopRoundRows(capped, [
      ["suit", "suit", "suit"],
      ["suit", "suit", "suit"],
      ["lantern", "seven", "warp"],
    ]);
    expect(resolvedCapped.players[0]!.suitYourself).toBe(9);
  });

  it("reports no prize when no line matches", () => {
    const state = arcadeState("roundTheBlocks", (draft) => {
      draft.players[0]!.cash = 1000;
    });
    const resolved = stopRoundRows(state, [
      ["lantern", "seven", "suit"],
      ["seven", "suit", "lantern"],
      ["seven", "lantern", "seven"],
    ]);
    expect(resolved.players[0]!.cash).toBe(1000);
    expect(arcadePending(resolved).stage).toBe("result");
    expect(arcadePending(resolved).resultTitle).toContain("No winning line");
  });

  it("offers a warp to any tile and resolves the destination landing", () => {
    const state = arcadeState("roundTheBlocks", (draft) => {
      draft.players[0]!.cash = 1000;
    });
    const resolved = stopRoundRows(state, [
      ["warp", "warp", "warp"],
      ["lantern", "lantern", "lantern"],
      ["suit", "seven", "stock"],
    ]);
    const pending = arcadePending(resolved);
    expect(pending.stage).toBe("warp");
    expect(resolved.players[0]!.cash).toBe(1050);
    expect(getLegalActions(resolved, 0)).toHaveLength(resolved.board.tiles.length);
    expectError(resolved, { type: "arcadeContinue", seat: 0 }, "INVALID_CHOICE");
    expectError(resolved, { type: "arcadeWarp", seat: 0, destination: "missing-tile" }, "UNKNOWN_TILE");

    const boon = resolved.board.tiles.find((tile) => tile.type === "boon")!;
    const warped = act(resolved, { type: "arcadeWarp", seat: 0, destination: boon.id });
    expect(warped.players[0]!.position).toBe(boon.id);
    expect(warped.players[0]!.commissionPercent).toBe(20);
    expect(warped.players[0]!.directionChoice).toBe(true);
    expect(warped.pending).toBeNull();
    expect(warped.activeSeat).toBe(1);
    expect(warped.phase).not.toBe("arcade");
    expect(warped.log.some((entry) => entry.kind === "arcade" && entry.text.includes("Warp prize"))).toBe(true);
  });
});

describe("Memory Block", () => {
  function memoryWithPrize(prize: MemoryBlockPrize, setup?: (state: GameState) => void): GameState {
    const state = arcadeState("memoryBlock", setup);
    expect(state.secret.arcadeBlocks).toHaveLength(6);
    state.secret.arcadeBlocks![2] = prize;
    return act(state, { type: "arcadeChoose", seat: 0, choice: 2 });
  }

  it("offers six hidden blocks and validates the choice", () => {
    const state = arcadeState("memoryBlock");
    expect(getLegalActions(state, 0)).toHaveLength(6);
    expect(getLegalActions(state, 0)[0]).toEqual({ type: "arcadeChoose", seat: 0, choice: 0 });
    expectError(state, { type: "arcadeChoose", seat: 0, choice: -1 }, "INVALID_CHOICE");
    expectError(state, { type: "arcadeChoose", seat: 0, choice: 6 }, "INVALID_CHOICE");
    expectError(state, { type: "arcadeChoose", seat: 0, choice: 1.5 }, "INVALID_CHOICE");
  });

  it("applies Shop Boost +10%, Market Dip −5%, Coin, Suit Yourself, and Blue Chips", () => {
    const beforeGrowth = shopValueOf(arcadeState("memoryBlock"), "hr-02");
    const growth = memoryWithPrize("growth", (state) => {
      giveShop(state, "hr-02", 0);
      state.players[0]!.cash = 1000;
    });
    expect(shopValueOf(growth, "hr-02")).toBe(Math.round((beforeGrowth * 110) / 100));
    expect(growth.players[0]!.cash).toBe(1000);
    expect(arcadePending(growth).stage).toBe("result");
    expect(arcadePending(growth).resultTitle).toContain("Shop Boost");
    expect(growth.secret.arcadeBlocks).toBeNull();

    const beforeCrash = shopValueOf(arcadeState("memoryBlock"), "hr-02");
    const crash = memoryWithPrize("crash", (state) => giveShop(state, "hr-02", 0));
    expect(shopValueOf(crash, "hr-02")).toBe(Math.max(1, Math.round((beforeCrash * 95) / 100)));
    expect(arcadePending(crash).resultTitle).toContain("Market Dip");

    const coin = memoryWithPrize("coin", (state) => {
      state.players[0]!.level = 3;
      state.players[0]!.cash = 1000;
    });
    expect(coin.players[0]!.cash).toBe(1000 + 50 * 3);
    expect(arcadePending(coin).resultTitle).toContain("Coin");

    const suit = memoryWithPrize("suit", (state) => {
      state.players[0]!.suitYourself = 2;
    });
    expect(suit.players[0]!.suitYourself).toBe(3);
    const suitCap = memoryWithPrize("suit", (state) => {
      state.players[0]!.suitYourself = 9;
    });
    expect(suitCap.players[0]!.suitYourself).toBe(9);
    expect(arcadePending(suitCap).resultLines?.join(" ")).toContain("limit");

    const baseForStocks = arcadeState("memoryBlock");
    const districtId = mostValuableDistrictId(baseForStocks);
    const stocks = memoryWithPrize("stocks");
    expect(stocks.players[0]!.shares[districtId]).toBe(10);
    expect(arcadePending(stocks).resultTitle).toContain("Blue Chips");
    const done = act(stocks, { type: "arcadeContinue", seat: 0 });
    expect(done.activeSeat).toBe(1);
    expect(done.phase).not.toBe("arcade");
    expect(done.log.at(-2)?.kind).toBe("arcade");
  });
});

describe("Dart of Gold", () => {
  function dartState(setup?: (state: GameState) => void): GameState {
    return arcadeState("dartOfGold", setup, 3);
  }

  function forcedDart(
    state: GameState,
    itemIndex: number,
    recipientIndex: number,
  ): GameState {
    const first = withNextRandom(state, DART_OF_GOLD_ITEMS.length, itemIndex);
    const afterItem = act(first, { type: "arcadeThrow", seat: 0 });
    const recipientCount = afterItem.players.filter((player) => !player.bankrupt).length + 1;
    const second = withNextRandom(afterItem, recipientCount, recipientIndex);
    return act(second, { type: "arcadeThrow", seat: 0 });
  }

  it("uses two throw steps and validates actions", () => {
    const state = dartState();
    expect(arcadePending(state).stage).toBe("dart-item");
    expect(getLegalActions(state, 0)).toEqual([{ type: "arcadeThrow", seat: 0 }]);
    expectError(state, { type: "arcadeStop", seat: 0 }, "INVALID_CHOICE");
    expectError(state, { type: "arcadeChoose", seat: 0, choice: 0 }, "INVALID_CHOICE");
    expectError(state, { type: "arcadeThrow", seat: 1 }, "NOT_ACTIVE_SEAT");
    const afterItem = act(withNextRandom(state, DART_OF_GOLD_ITEMS.length, 0), { type: "arcadeThrow", seat: 0 });
    expect(arcadePending(afterItem).stage).toBe("dart-player");
    expect(arcadePending(afterItem).dartItem).toBe(DART_OF_GOLD_ITEMS[0]);
    expect(getLegalActions(afterItem, 0)).toEqual([{ type: "arcadeThrow", seat: 0 }]);
    expectError(afterItem, { type: "arcadeContinue", seat: 0 }, "INVALID_CHOICE");
  });

  it("pays Coin, Three Coins, and Treasure Chest per recipient level, including everyone", () => {
    const coin = forcedDart(dartState((state) => {
      state.players[0]!.level = 2;
      state.players[0]!.cash = 1000;
      state.players[1]!.cash = 1000;
    }), 0, 0);
    expect(coin.players[0]!.cash).toBe(1000 + 10 * 2);
    expect(coin.players[1]!.cash).toBe(1000);
    expect(arcadePending(coin).stage).toBe("result");
    expect(arcadePending(coin).resultTitle).toContain("Coin");

    const coins3 = forcedDart(dartState((state) => {
      state.players[1]!.level = 3;
      state.players[0]!.cash = 1000;
      state.players[1]!.cash = 1000;
    }), 1, 1);
    expect(coins3.players[1]!.cash).toBe(1000 + 30 * 3);
    expect(coins3.players[0]!.cash).toBe(1000);

    const everyone = forcedDart(dartState((state) => {
      state.players[0]!.level = 2;
      state.players[1]!.level = 3;
      state.players[2]!.bankrupt = true;
      state.players[2]!.cash = 0;
      state.players[0]!.cash = 1000;
      state.players[1]!.cash = 1000;
    }), 2, 2);
    expect(everyone.players[0]!.cash).toBe(1000 + 100 * 2);
    expect(everyone.players[1]!.cash).toBe(1000 + 100 * 3);
    expect(everyone.players[2]!.cash).toBe(0);
    expect(arcadePending(everyone).resultTitle).toContain("everyone");
    expect(everyone.log.at(-1)?.kind).toBe("arcade");
  });

  it("gives 10 shares in one random district to the recipient or everyone", () => {
    const state = dartState((state) => {
      state.players[0]!.cash = 1000;
      state.players[1]!.cash = 1000;
      state.players[2]!.bankrupt = true;
      state.players[2]!.cash = 0;
    });
    const before = clone(state.players.map((player) => player.shares));
    const result = forcedDart(state, 3, 2);
    const gainedBySeat = result.players.slice(0, 2).map((player, seat) => {
      const delta: Record<string, number> = {};
      for (const district of result.board.districts) {
        const change = (player.shares[district.id] ?? 0) - (before[seat]?.[district.id] ?? 0);
        if (change !== 0) delta[district.id] = change;
      }
      return delta;
    });
    expect(gainedBySeat[0]).toEqual(gainedBySeat[1]);
    expect(Object.keys(gainedBySeat[0] ?? {})).toHaveLength(1);
    expect(Object.values(gainedBySeat[0] ?? {})[0]).toBe(10);
    expect(result.players[2]!.shares).toEqual(before[2]);
    expect(arcadePending(result).resultLines?.join(" ")).toContain("10 shares");
  });

  it("grows or shrinks the recipient's shops by 5%", () => {
    const growthBefore = shopValueOf(arcadeState("dartOfGold"), "hr-02");
    const grownState = forcedDart(dartState((state) => {
      giveShop(state, "hr-02", 0);
      giveShop(state, "hr-04", 1);
    }), 4, 0);
    expect(shopValueOf(grownState, "hr-02")).toBe(Math.round((growthBefore * 105) / 100));
    const beforeOther = grownState.shopStates["hr-04"];
    expect(beforeOther?.extraValue ?? 0).toBe(0);

    const crashBefore = shopValueOf(arcadeState("dartOfGold"), "hr-04");
    const crashedState = forcedDart(dartState((state) => {
      giveShop(state, "hr-02", 0);
      giveShop(state, "hr-04", 1);
    }), 5, 1);
    expect(shopValueOf(crashedState, "hr-04")).toBe(Math.max(1, Math.round((crashBefore * 95) / 100)));
    expect(crashedState.shopStates["hr-02"]?.extraValue ?? 0).toBe(0);
  });

  it("finishes with the default action", () => {
    const done = completeArcade(dartState());
    expect(done.phase).not.toBe("arcade");
    expect(done.activeSeat).toBe(1);
  });
});

describe("Slurpodrome", () => {
  it("lets the lander pick first, then other solvent players in turn order", () => {
    let state = arcadeState("slurpodrome", (draft) => {
      draft.players[0]!.cash = 1000;
      draft.players[1]!.cash = 1000;
      draft.players[2]!.cash = 1000;
      draft.players[0]!.level = 1;
      draft.players[1]!.level = 2;
      draft.players[2]!.level = 3;
    }, 3);
    const pending = arcadePending(state);
    expect(pending.slimeChests).toHaveLength(SLIME_LANES.length);
    expect(pending.slimeChests!.every((chests) => chests >= 1 && chests <= 3)).toBe(true);
    expect(pending.slimeChoosers).toEqual([0, 1, 2]);
    expect(state.activeSeat).toBe(0);
    expect(getLegalActions(state, 0)).toHaveLength(5);
    expectError(state, { type: "arcadeChoose", seat: 0, choice: 5 }, "INVALID_CHOICE");

    state = act(state, { type: "arcadeChoose", seat: 0, choice: 2 });
    expect(arcadePending(state).slimeChooserIndex).toBe(1);
    expect(state.activeSeat).toBe(1);
    expect(arcadePending(state).slimePicks).toEqual([2, null, null]);
    expectError(state, { type: "arcadeChoose", seat: 0, choice: 3 }, "NOT_ACTIVE_SEAT");
    expectError(state, { type: "arcadeChoose", seat: 1, choice: 2 }, "INVALID_CHOICE");
    expect(getLegalActions(state, 1)).toHaveLength(4);

    state = act(state, { type: "arcadeChoose", seat: 1, choice: 0 });
    expect(state.activeSeat).toBe(2);
    state = act(state, { type: "arcadeChoose", seat: 2, choice: 4 });
    const resultPending = arcadePending(state);
    expect(resultPending.stage).toBe("result");
    expect(resultPending.slimePicks).toEqual([2, 0, 4]);
    expect(resultPending.race?.slimes).toHaveLength(5);
    expect(resultPending.race?.winnerSlime).toBeGreaterThanOrEqual(0);
    expect(resultPending.race?.winnerSlime).toBeLessThan(5);
    expect(state.activeSeat).toBe(0);
    const winner = resultPending.race!.winnerSlime;
    expect(resultPending.resultLines?.[0]).toContain(SLIME_LANES[winner]!.name);
    for (const slime of resultPending.race!.slimes) {
      expect(slime.chests).toBe(resultPending.slimeChests?.[slime.slime]);
      expect(slime.coins).toBeGreaterThanOrEqual(0);
    }

    const expected = [0, 1, 2].map((seat) => {
      const backed = resultPending.slimePicks![seat]!;
      const raceResult = resultPending.race!.slimes[backed]!;
      const winnerBonus = backed === winner ? 100 * state.players[seat]!.level : 0;
      return 1000 + raceResult.coins * 20 + winnerBonus;
    });
    expect(state.players.slice(0, 3).map((player) => player.cash)).toEqual(expected);
    expect(state.log.at(-1)?.kind).toBe("arcade");
    expect(getLegalActions(state, 0)).toEqual([{ type: "arcadeContinue", seat: 0 }]);

    const done = act(state, { type: "arcadeContinue", seat: 0 });
    expect(done.activeSeat).toBe(1);
    expect(done.phase).not.toBe("arcade");
    expect(done.pending).toBeNull();
  });

  it("pays no winner bonus when the winning slime has no backer", () => {
    let state = arcadeState("slurpodrome", (draft) => {
      for (const player of draft.players) player.cash = 1000;
    }, 3);
    state = act(state, { type: "arcadeChoose", seat: 0, choice: 1 });
    state = act(state, { type: "arcadeChoose", seat: 1, choice: 3 });
    let result: GameState | null = null;
    for (let rngState = 1; rngState < 5000 && !result; rngState += 1) {
      const candidate = clone(state);
      candidate.secret.rngState = rngState;
      const resolved = act(candidate, { type: "arcadeChoose", seat: 2, choice: 4 });
      const winner = arcadePending(resolved).race!.winnerSlime;
      if (![1, 3, 4].includes(winner)) result = resolved;
    }
    expect(result).not.toBeNull();
    const pending = arcadePending(result!);
    expect(pending.stage).toBe("result");
    expect(pending.resultLines?.join(" ")).toContain("no winner bonus");
    const winner = pending.race!.winnerSlime;
    expect(pending.slimePicks ?? []).not.toContain(winner);
    for (let seat = 0; seat < 3; seat += 1) {
      const backed = pending.slimePicks![seat]!;
      const coins = pending.race!.slimes[backed]!.coins;
      expect(result!.players[seat]!.cash).toBe(1000 + coins * 20);
    }
  });

  it("completes with default actions for every chooser", () => {
    const state = arcadeState("slurpodrome", undefined, 3);
    const done = completeArcade(state);
    expect(done.phase).not.toBe("arcade");
    expect(done.activeSeat).toBe(1);
  });
});

describe("Arcade venture cards", () => {
  it("Dicey Adventure: Rest or Arcade warps by die parity", () => {
    const odd = resolvePendingCard(revealCard("dicey-rest-arcade", { nextRoll: 3 }));
    const restTile = odd.board.tiles.find((tile) => tile.type === "rest")!;
    expect(odd.players[0]!.position).toBe(restTile.id);
    expect(odd.players[0]!.resting).toBe(true);
    expect(odd.phase).not.toBe("arcade");

    const even = resolvePendingCard(revealCard("dicey-rest-arcade", { nextRoll: 4 }));
    expect(even.phase).toBe("arcade");
    const pending = arcadePending(even);
    expect(pending.cardTitle).toBeNull();
    expect(pending.arcadeTileId).toBe("hr-37");
    expect(pending.game).toBeDefined();
    expect(even.players[0]!.position).toBe("hr-37");
    expect(even.players[0]!.directionChoice).toBe(true);
    const done = completeArcade(even);
    expect(done.activeSeat).toBe(1);
    expect(done.phase).not.toBe("arcade");
  });

  it("Dicey Adventure: Boon or Arcade warps to Boon on an odd roll", () => {
    const odd = resolvePendingCard(revealCard("dicey-boon-arcade", { nextRoll: 5 }));
    const boonTile = odd.board.tiles.find((tile) => tile.type === "boon")!;
    expect(odd.players[0]!.position).toBe(boonTile.id);
    expect(odd.players[0]!.commissionPercent).toBe(20);
    expect(odd.phase).not.toBe("arcade");

    const even = resolvePendingCard(revealCard("dicey-boon-arcade", { nextRoll: 2 }));
    expect(even.phase).toBe("arcade");
    expect(arcadePending(even).arcadeTileId).toBe("hr-37");
  });

  it("direct-play arcade cards start the game without moving the player", () => {
    const memory = resolvePendingCard(revealCard("arcade-memory-block"));
    expect(memory.players[0]!.position).toBe("hr-17");
    expect(memory.phase).toBe("arcade");
    expect(arcadePending(memory).game).toBe("memoryBlock");
    expect(arcadePending(memory).arcadeTileId).toBeNull();
    expect(arcadePending(memory).cardTitle).toBe("Memory Block Invitation");
    expect(arcadePending(memory).queue).toEqual([]);
    const memoryDone = completeArcade(memory);
    expect(memoryDone.players[0]!.position).toBe("hr-17");
    expect(memoryDone.activeSeat).toBe(1);
    expect(memoryDone.phase).not.toBe("arcade");

    const round = resolvePendingCard(revealCard("arcade-round-the-blocks"));
    expect(round.phase).toBe("arcade");
    expect(arcadePending(round).game).toBe("roundTheBlocks");
    expect(arcadePending(round).arcadeTileId).toBeNull();
    const roundDone = completeArcade(round);
    expect(roundDone.activeSeat).toBe(1);
  });

  it("Arcade Double Feature queues Round the Blocks then Memory Block", () => {
    const played = resolvePendingCard(revealCard("arcade-double-feature"));
    expect(played.phase).toBe("arcade");
    expect(arcadePending(played).game).toBe("roundTheBlocks");
    expect(arcadePending(played).queue).toEqual(["memoryBlock"]);
    expect(arcadePending(played).cardTitle).toBe("Arcade Double Feature");

    const resolvedRound = stopRoundRows(played, [
      ["lantern", "lantern", "lantern"],
      ["seven", "seven", "seven"],
      ["suit", "stock", "warp"],
    ]);
    expect(arcadePending(resolvedRound).stage).toBe("result");
    const afterRound = act(resolvedRound, { type: "arcadeContinue", seat: 0 });
    expect(afterRound.phase).toBe("arcade");
    const next = arcadePending(afterRound);
    expect(next.game).toBe("memoryBlock");
    expect(next.stage).toBe("choose");
    expect(next.queue).toEqual([]);
    expect(next.cardTitle).toBe("Arcade Double Feature");
    expect(afterRound.players[0]!.position).toBe("hr-17");

    const done = completeArcade(afterRound);
    expect(done.activeSeat).toBe(1);
    expect(done.phase).not.toBe("arcade");
    expect(done.players[0]!.position).toBe("hr-17");
  });

  it("a queued Warp prize replaces the remaining queued game with the warp landing", () => {
    let state = resolvePendingCard(revealCard("arcade-double-feature"));
    expect(arcadePending(state).queue).toEqual(["memoryBlock"]);
    state = stopRoundRows(state, [
      ["warp", "warp", "warp"],
      ["lantern", "lantern", "lantern"],
      ["suit", "seven", "stock"],
    ]);
    expect(arcadePending(state).stage).toBe("warp");
    const boon = state.board.tiles.find((tile) => tile.type === "boon")!;
    const warped = act(state, { type: "arcadeWarp", seat: 0, destination: boon.id });
    expect(warped.players[0]!.position).toBe(boon.id);
    expect(warped.players[0]!.commissionPercent).toBe(20);
    expect(warped.activeSeat).toBe(1);
    expect(warped.phase).not.toBe("arcade");
    expect(warped.pending).toBeNull();
    expect(warped.log.some((entry) => entry.text.includes("plays Memory Block"))).toBe(false);
  });
});


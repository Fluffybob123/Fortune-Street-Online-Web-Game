import { describe, expect, it } from "vitest";
import {
  GAME_RULES,
  VENTURE_CARDS,
  VENTURE_CARD_IDS,
  getVentureCard,
  type Suit,
  type VentureCard,
} from "@fortune-avenue/shared";
import {
  applyAction,
  calculateStockPrice,
  getDefaultAction,
  getLegalActions,
  getPublicView,
  rollDie,
  shopValue,
  stockValueBasePrice,
  upgradeSavedGame,
  ventureLineBonus,
  type GameAction,
  type GameState,
} from "../src/index";
import { act, asActive, clone, expectError, moveFrom, newGame } from "./helpers";

const CHARACTERS = ["mira-quill", "bram-oakes", "tessa-fen", "coro-wren"];

type ShopSetup = { tileId: string; owner: number | null; invested?: number; extraValue?: number };

type Setup = {
  cash?: number;
  level?: number;
  suits?: Suit[];
  shares?: Record<string, number>;
  shops?: ShopSetup[];
  targetNetWorth?: number;
  seats?: number;
  panelIndex?: number;
  marks?: (number | null)[];
  nextRoll?: number;
  position?: string;
  districts?: Record<string, { stockModifier?: number; eventModifier?: number }>;
  otherCash?: number;
};

function testGame(seats = 2, overrides: { targetNetWorth?: number; seed?: number } = {}): GameState {
  return newGame({
    seed: overrides.seed ?? 777,
    startingCash: 2000,
    targetNetWorth: overrides.targetNetWorth ?? 50000,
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

/** Sets up a clean turn, puts a chosen card at one grid panel, and picks that panel. */
function revealCard(cardId: string, setup: Setup = {}): GameState {
  const draft = asActive(testGame(setup.seats ?? 2, { targetNetWorth: setup.targetNetWorth }), 0);
  const player = draft.players[0]!;
  player.cash = setup.cash ?? 2000;
  player.level = setup.level ?? 1;
  player.suits = [...(setup.suits ?? [])];
  player.position = setup.position ?? "hr-17";
  for (const other of draft.players) {
    if (other.seat !== 0) other.cash = setup.otherCash ?? 3000;
  }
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
  for (const [districtId, changes] of Object.entries(setup.districts ?? {})) {
    const district = draft.districts[districtId]!;
    if (changes.stockModifier !== undefined) district.stockModifier = changes.stockModifier;
    if (changes.eventModifier !== undefined) district.eventModifier = changes.eventModifier;
  }
  const panelIndex = setup.panelIndex ?? 0;
  draft.ventureMarks = Array.from({ length: GAME_RULES.venture.cardsInGrid }, (_, index) => {
    if (index === panelIndex) return null;
    return setup.marks?.[index] ?? null;
  });
  const filler = VENTURE_CARD_IDS.filter((id) => id !== cardId);
  draft.secret.cardGrid = Array.from({ length: GAME_RULES.venture.cardsInGrid }, (_, index) =>
    index === panelIndex ? cardId : (filler[index % filler.length] as string),
  );
  draft.phase = "venturePick";
  draft.pending = { type: "venturePick" };
  const revealed = act(draft, { type: "pickVenture", seat: 0, panelIndex });
  return setup.nextRoll ? withNextRoll(revealed, setup.nextRoll) : revealed;
}

function legalCardActions(state: GameState): Extract<GameAction, { type: "resolveVenture" }>[] {
  return getLegalActions(state, 0).filter(
    (action): action is Extract<GameAction, { type: "resolveVenture" }> => action.type === "resolveVenture",
  );
}

/** Resolves the revealed card. With no choice text, takes the first real option (or the only action). */
function takeCardAction(state: GameState, choice?: string): GameState {
  const actions = legalCardActions(state);
  const action =
    choice !== undefined
      ? actions.find((candidate) => candidate.choice === choice)
      : (actions.find((candidate) => candidate.choice !== undefined) ?? actions[0]);
  if (!action) throw new Error(`No card action in phase ${state.phase}`);
  return act(state, action);
}

/** Plays default actions for the active seat until the turn passes or a human-style input stops it. */
function settleTurn(state: GameState): GameState {
  let current = state;
  for (let step = 0; step < 30; step += 1) {
    if (current.activeSeat !== 0 || current.phase === "awaitRoll" || current.phase === "gameOver") break;
    const action = getDefaultAction(current, 0);
    if (!action) break;
    current = act(current, action);
  }
  return current;
}

function cardByType<T extends VentureCard["effect"]["type"]>(type: T): VentureCard {
  const card = VENTURE_CARDS.find((candidate) => candidate.effect.type === type);
  if (!card) throw new Error(`No card with effect ${type}`);
  return card;
}

function card(id: string): VentureCard {
  const found = getVentureCard(id);
  if (!found) throw new Error(`Missing card ${id}`);
  return found;
}

describe("venture card deck and 8 × 8 grid", () => {
  it("deals 64 distinct cards from the 120-card Wii pool into a seeded grid", () => {
    expect(VENTURE_CARDS).toHaveLength(120);
    expect(new Set(VENTURE_CARD_IDS).size).toBe(120);
    const first = newGame({ seed: 12345 });
    const second = newGame({ seed: 12345 });
    expect(first.secret.cardGrid).toHaveLength(64);
    expect(new Set(first.secret.cardGrid).size).toBe(64);
    for (const id of first.secret.cardGrid) expect(getVentureCard(id)).toBeDefined();
    expect(first.secret.cardGrid).toEqual(second.secret.cardGrid);
    expect(first.ventureMarks).toHaveLength(64);
    expect(first.ventureMarks.every((mark) => mark === null)).toBe(true);
  });

  it("opens the grid on a Venture tile, marks the picked panel, and reveals its card", () => {
    const base = asActive(newGame({ seed: 4242 }), 0);
    const landed = moveFrom(base, "hr-02", 1); // hr-03 is a Venture tile
    expect(landed.phase).toBe("venturePick");
    expect(landed.pending).toEqual({ type: "venturePick" });
    const legal = getLegalActions(landed, 0);
    expect(legal).toHaveLength(64);
    expect(legal[0]).toEqual({ type: "pickVenture", seat: 0, panelIndex: 0 });
    expectError(landed, { type: "pickVenture", seat: 0, panelIndex: 64 }, "INVALID_PANEL");
    expectError(landed, { type: "pickVenture", seat: 0, panelIndex: -1 }, "INVALID_PANEL");

    const cardId = landed.secret.cardGrid[5] as string;
    const revealed = act(landed, { type: "pickVenture", seat: 0, panelIndex: 5 });
    expect(revealed.phase).toBe("ventureCard");
    expect(revealed.ventureMarks[5]).toBe(0);
    expect(revealed.pending).toMatchObject({ type: "venture", cardId, panelIndex: 5 });
    const log = revealed.log.find((entry) => entry.text.includes("picks a panel"))!;
    expect(log.lines).toContain(getVentureCard(cardId)!.text);
    // Picked panels cannot be picked again.
    const again = clone(revealed);
    again.phase = "venturePick";
    again.pending = { type: "venturePick" };
    expectError(again, { type: "pickVenture", seat: 0, panelIndex: 5 }, "INVALID_PANEL");
    expect(getLegalActions(again, 0)).toHaveLength(63);
  });

  it("keeps hidden card faces secret while marks stay public", () => {
    const landed = moveFrom(asActive(newGame({ seed: 99 }), 0), "hr-02", 1);
    const revealed = act(landed, { type: "pickVenture", seat: 0, panelIndex: 2 });
    const view = getPublicView(revealed) as unknown as Record<string, unknown>;
    expect(view.secret).toBeUndefined();
    expect(JSON.stringify(view)).not.toContain((landed.secret.cardGrid[3] as string));
    expect((view.ventureMarks as (number | null)[])[2]).toBe(0);
  });

  it("deals a fresh 8 × 8 grid and clears marks when every panel is face up", () => {
    const draft = moveFrom(asActive(newGame({ seed: 31337 }), 0), "hr-02", 1);
    draft.ventureMarks = Array.from({ length: 64 }, (_, index) => index % 2);
    draft.secret.cardGrid = VENTURE_CARD_IDS.slice(0, 64).reverse();
    const fresh = moveFrom(draft, "hr-02", 1);
    expect(fresh.phase).toBe("venturePick");
    expect(fresh.ventureMarks.every((mark) => mark === null)).toBe(true);
    expect(fresh.secret.cardGrid).toHaveLength(64);
    expect(new Set(fresh.secret.cardGrid).size).toBe(64);
    expect(fresh.log.some((entry) => entry.text.includes("fresh 8 × 8 card grid"))).toBe(true);
  });

  it("pays line bonuses for 4–8 in a row and never counts other seats", () => {
    const empty: (number | null)[] = Array.from({ length: 64 }, () => null);
    expect(ventureLineBonus(empty, 0, 0)).toBe(0);
    const row = [...empty];
    for (const index of [16, 17, 18]) row[index] = 0;
    expect(ventureLineBonus(row, 19, 0)).toBe(40);
    row[20] = 0;
    expect(ventureLineBonus(row, 19, 0)).toBe(50);
    row[21] = 0;
    expect(ventureLineBonus(row, 19, 0)).toBe(60);
    row[22] = 0;
    expect(ventureLineBonus(row, 19, 0)).toBe(70);
    row[23] = 0;
    expect(ventureLineBonus(row, 19, 0)).toBe(200);
    // Other seats do not complete a line.
    const otherSeat = [...empty];
    for (const index of [16, 17, 18]) otherSeat[index] = 1;
    expect(ventureLineBonus(otherSeat, 19, 0)).toBe(0);
    // Diagonal and crossing lines both pay.
    const cross = [...empty];
    for (const index of [24, 25, 26]) cross[index] = 0;
    for (const index of [3, 11, 19]) cross[index] = 0;
    expect(ventureLineBonus(cross, 27, 0)).toBe(80);
  });

  it("pays a line bonus when a pick completes a line", () => {
    const revealed = revealCard("shop-stipend", {
      panelIndex: 19,
      marks: [16, 17, 18].reduce((marks, index) => {
        marks[index] = 0;
        return marks;
      }, Array.from({ length: 64 }, () => null) as (number | null)[]),
    });
    expect(revealed.players[0]!.cash).toBe(2040);
    const bonusLog = revealed.log.find((entry) => entry.text.includes("line bonus"))!;
    expect(bonusLog.changes).toEqual([{ seat: 0, label: "Venture card line bonus", amount: 40 }]);
    expect(revealed.log[revealed.log.length - 2]!.text).toContain("Shop Stipend");
  });

  it("upgrades an old draw-pile save to the card grid and reopens the pick", () => {
    const modern = newGame({ seed: 555 });
    const old = clone(modern) as unknown as Record<string, unknown>;
    const secret = old.secret as Record<string, unknown>;
    secret.drawPile = ["market-day", ...VENTURE_CARD_IDS];
    secret.discardPile = ["orchard-chill"];
    delete secret.cardGrid;
    delete old.ventureMarks;
    old.phase = "ventureCard";
    old.pending = { type: "venture", cardId: "orchard-chill", choiceKind: "suit", options: ["heart"] };
    const upgraded = upgradeSavedGame(old as unknown as GameState);
    expect(upgraded.phase).toBe("venturePick");
    expect(upgraded.pending).toEqual({ type: "venturePick" });
    expect(upgraded.secret.cardGrid).toHaveLength(64);
    expect(new Set(upgraded.secret.cardGrid).size).toBe(64);
    expect("drawPile" in upgraded.secret).toBe(false);
    expect("discardPile" in upgraded.secret).toBe(false);
    expect(upgraded.ventureMarks).toHaveLength(64);
    expect(upgraded.ventureMarks.every((mark) => mark === null)).toBe(true);
    // Old optional fields stay valid: a missing extraValue counts as 0.
    expect(shopValue(upgraded.board.tiles.find((tile) => tile.id === "hr-02")!.shop!, 0, 0)).toBe(240);
  });
});

describe("every Standard venture card", () => {
  const rich: Setup = {
    seats: 3,
    cash: 2000,
    level: 2,
    suits: ["spade"],
    shares: { "lantern-lane": 10, "bakers-court": 10, "quill-quarter": 10, greenroot: 10 },
    shops: [
      { tileId: "hr-02", owner: 0, invested: 0 },
      { tileId: "hr-09", owner: 0, invested: 0 },
      { tileId: "hr-16", owner: 1, invested: 0 },
      { tileId: "hr-17", owner: 1, invested: 0 },
    ],
    nextRoll: 3,
  };

  it.each(VENTURE_CARDS.map((entry) => [entry.title, entry] as const))(
    "%s reveals on the grid and resolves cleanly",
    (_title, entry) => {
      const revealed = revealCard(entry.id, rich);
      expect(revealed.phase).toBe("ventureCard");
      expect(revealed.pending).toMatchObject({ type: "venture", cardId: entry.id, panelIndex: 0 });
      expect(revealed.ventureMarks[0]).toBe(0);
      const pending = revealed.pending;
      if (!pending || pending.type !== "venture") throw new Error("Expected a venture pending");
      const log = revealed.log.find((item) => item.text.includes("picks a panel"))!;
      expect(log.lines).toContain(entry.text);

      // Optional cards list the no-choice skip first and leave the game untouched.
      if (pending.optional && pending.options.length > 0) {
        const actions = legalCardActions(revealed);
        expect(actions[0]).toEqual({ type: "resolveVenture", seat: 0, cardId: entry.id });
        expect(actions[0]!.choice).toBeUndefined();
        const cashBefore = revealed.players[0]!.cash;
        const skipped = settleTurn(act(revealed, actions[0]!));
        expect(skipped.activeSeat).toBe(1);
        expect(skipped.phase).toBe("awaitRoll");
        expect(skipped.players[0]!.cash).toBe(cashBefore);
      }

      // Taking the card (first real option when there is one) always completes.
      const fresh = revealCard(entry.id, rich);
      const afterCard = takeCardAction(fresh);
      const settled = settleTurn(afterCard);
      expect(settled.activeSeat !== 0 || settled.phase === "gameOver").toBe(true);
      expect(settled.log.some((item) => item.text.includes(entry.title))).toBe(true);
    },
  );
});

describe("venture card effects with exact numbers", () => {
  it("pays shop stipends, roll gold, level payouts, half salary, and sudden promotion", () => {
    const stipend = settleTurn(
      takeCardAction(
        revealCard("shop-stipend", {
          shops: [
            { tileId: "hr-01", owner: 0 },
            { tileId: "hr-02", owner: 0 },
            { tileId: "hr-09", owner: 0 },
          ],
        }),
      ),
    );
    expect(stipend.players[0]!.cash).toBe(2000 + 3 * 27);
    expect(stipend.log.some((entry) => entry.text.includes("3 shops × 27 G"))).toBe(true);

    const piggy = settleTurn(takeCardAction(revealCard("piggy-bank", { nextRoll: 4 })));
    expect(piggy.players[0]!.cash).toBe(2200);
    const bankBonus = settleTurn(takeCardAction(revealCard("bank-bonus", { nextRoll: 4 })));
    expect(bankBonus.players[0]!.cash).toBe(2340);

    const levelPayout = settleTurn(takeCardAction(revealCard("level-payout", { nextRoll: 2, level: 3 })));
    expect(levelPayout.players[0]!.cash).toBe(2000 + 2 * 3 * 40);
    const smallPayout = settleTurn(takeCardAction(revealCard("small-level-payout", { nextRoll: 2, level: 3 })));
    expect(smallPayout.players[0]!.cash).toBe(2000 + 2 * 3 * 20);

    // Salary at level 2 with no shops = 250 + 150 × 2 = 550; half is 275.
    const half = settleTurn(takeCardAction(revealCard("half-pay", { level: 2 })));
    expect(half.players[0]!.cash).toBe(2275);

    // Promotion from level 1 to 2 with a 240 G shop: 250 + 150×1 + floor(240 / 10) = 424.
    const promoted = settleTurn(
      takeCardAction(
        revealCard("promotion-day", {
          level: 1,
          suits: ["spade", "heart", "diamond", "club"],
          shops: [{ tileId: "hr-02", owner: 0 }],
        }),
      ),
    );
    expect(promoted.players[0]!.level).toBe(2);
    expect(promoted.players[0]!.cash).toBe(2000 + 424);
    expect(promoted.players[0]!.suits).toEqual([]);
    expect(promoted.log.some((entry) => entry.kind === "salary" && entry.text.includes("Promotion Day"))).toBe(true);
  });

  it("handles suits, gifts, and suit rolls", () => {
    const heart = settleTurn(takeCardAction(revealCard("heart-gift", { suits: [] })));
    expect(heart.players[0]!.suits).toEqual(["heart"]);
    expect(heart.players[0]!.cash).toBe(2000);
    const heartAgain = settleTurn(takeCardAction(revealCard("heart-gift", { suits: ["heart"] })));
    expect(heartAgain.players[0]!.suits).toEqual(["heart"]);
    expect(heartAgain.players[0]!.cash).toBe(2100);

    const spade = settleTurn(takeCardAction(revealCard("spade-gift", { suits: [] })));
    expect(spade.players[0]!.suits).toEqual(["spade"]);
    const club = settleTurn(takeCardAction(revealCard("club-gift", { suits: [] })));
    expect(club.players[0]!.suits).toEqual(["club"]);
    const diamond = settleTurn(takeCardAction(revealCard("diamond-gift", { suits: [] })));
    expect(diamond.players[0]!.suits).toEqual(["diamond"]);

    const lose = settleTurn(
      takeCardAction(revealCard("suit-roll", { suits: ["spade", "heart", "diamond", "club"], nextRoll: 1 })),
    );
    expect(lose.players[0]!.suits).toEqual([]);
    const gain = settleTurn(takeCardAction(revealCard("suit-roll", { suits: [], nextRoll: 4 })));
    expect(gain.players[0]!.suits).toEqual(["spade", "heart", "diamond", "club"]);
  });

  it("takes cash losses, share taxes, and shop gambles with debt when cash is short", () => {
    const purse = settleTurn(takeCardAction(revealCard("dropped-purse", { cash: 2037 })));
    expect(purse.players[0]!.cash).toBe(2037 - 203);
    const wallet = settleTurn(takeCardAction(revealCard("lost-wallet", { cash: 2037 })));
    expect(wallet.players[0]!.cash).toBe(2037 - 407);

    const tax = settleTurn(takeCardAction(revealCard("share-tax", { cash: 2050, shares: { "lantern-lane": 10, "bakers-court": 10 } })));
    expect(tax.players[0]!.cash).toBe(2050 - 40);

    const taxDebt = takeCardAction(
      revealCard("share-tax", { cash: 20, shares: { "lantern-lane": 10, "bakers-court": 10, "quill-quarter": 10 } }),
    );
    expect(taxDebt.phase).toBe("debt");
    expect(taxDebt.pending).toMatchObject({ type: "debt", reason: "loss", amountDue: 60, cardTitle: "Share Tax" });

    const gambleWin = settleTurn(
      takeCardAction(
        revealCard("shop-gamble", {
          nextRoll: 3,
          shops: [
            { tileId: "hr-01", owner: 0 },
            { tileId: "hr-02", owner: 0 },
          ],
        }),
      ),
    );
    expect(gambleWin.players[0]!.cash).toBe(2040);
    const gambleLose = settleTurn(
      takeCardAction(
        revealCard("shop-gamble", {
          nextRoll: 4,
          shops: [
            { tileId: "hr-01", owner: 0 },
            { tileId: "hr-02", owner: 0 },
          ],
        }),
      ),
    );
    expect(gambleLose.players[0]!.cash).toBe(1960);
    const gambleDebt = takeCardAction(
      revealCard("shop-gamble", {
        nextRoll: 4,
        cash: 30,
        shops: [
          { tileId: "hr-01", owner: 0 },
          { tileId: "hr-02", owner: 0 },
        ],
      }),
    );
    expect(gambleDebt.phase).toBe("debt");
    expect(gambleDebt.pending).toMatchObject({ type: "debt", reason: "loss", amountDue: 40, cardTitle: "Shop Gamble" });
  });

  it("grows and shrinks shop values with extraValue and leaves rivals alone", () => {
    const bloom = settleTurn(takeCardAction(revealCard("small-bloom", { shops: [{ tileId: "hr-02", owner: 0 }, { tileId: "hr-16", owner: 1 }] })));
    expect(bloom.shopStates["hr-02"]!.extraValue).toBe(17); // 240 → 257
    expect(shopValue(bloom.board.tiles.find((tile) => tile.id === "hr-02")!.shop!, 0, 17)).toBe(257);
    expect(bloom.shopStates["hr-16"]!.extraValue ?? 0).toBe(0);

    const chill = settleTurn(takeCardAction(revealCard("market-chill", { shops: [{ tileId: "hr-02", owner: 0 }] })));
    expect(chill.shopStates["hr-02"]!.extraValue).toBe(-31); // 240 → 209
    expect(shopValue(chill.board.tiles.find((tile) => tile.id === "hr-02")!.shop!, 0, -31)).toBe(209);

    const bloom8 = settleTurn(takeCardAction(revealCard("grand-bloom", { shops: [{ tileId: "hr-02", owner: 0 }] })));
    expect(bloom8.shopStates["hr-02"]!.extraValue).toBe(50); // 240 → 290
    const crash = settleTurn(takeCardAction(revealCard("market-crash", { shops: [{ tileId: "hr-02", owner: 0 }] })));
    expect(crash.shopStates["hr-02"]!.extraValue).toBe(-60); // 240 → 180

    // Random district growth only touches shops in the chosen district.
    const allDistricts: ShopSetup[] = [
      { tileId: "hr-02", owner: 0 }, // Lantern Lane
      { tileId: "hr-09", owner: 0 }, // Bakers Court
      { tileId: "hr-16", owner: 0 }, // Quill Quarter
      { tileId: "hr-26", owner: 0 }, // Greenroot
    ];
    const rumor = settleTurn(takeCardAction(revealCard("district-rumor", { shops: allDistricts })));
    const changed = allDistricts.filter((shop) => (rumor.shopStates[shop.tileId]!.extraValue ?? 0) !== 0);
    expect(changed).toHaveLength(1);
    expect(rumor.shopStates[changed[0]!.tileId]!.extraValue).toBe(Math.round(shopValue(rumor.board.tiles.find((tile) => tile.id === changed[0]!.tileId)!.shop!, 0, 0) * 0.1));

    const growth = settleTurn(takeCardAction(revealCard("district-growth", { shops: allDistricts })));
    const growthChanged = allDistricts.filter((shop) => (growth.shopStates[shop.tileId]!.extraValue ?? 0) !== 0);
    // Three random district picks; the same district can be picked more than once.
    expect(growthChanged.length).toBeGreaterThanOrEqual(1);
    expect(growthChanged.length).toBeLessThanOrEqual(3);
    expect(growth.log.some((entry) => entry.text.includes("three random district picks"))).toBe(true);
  });

  it("resolves optional expand, shrink rolls, and die growth", () => {
    const optional = revealCard("small-expansion", { shops: [{ tileId: "hr-02", owner: 0 }] });
    const legal = legalCardActions(optional);
    expect(legal[0]).toEqual({ type: "resolveVenture", seat: 0, cardId: "small-expansion" });
    const skip = act(optional, legal[0]!);
    expect(skip.activeSeat).toBe(1);
    expect(skip.shopStates["hr-02"]!.extraValue ?? 0).toBe(0);

    const grown = settleTurn(takeCardAction(optional, "hr-02"));
    expect(grown.shopStates["hr-02"]!.extraValue).toBe(48); // 240 → 288

    const noShops = revealCard("steady-expansion");
    expect(legalCardActions(noShops)).toEqual([{ type: "resolveVenture", seat: 0, cardId: "steady-expansion" }]);
    const noOp = settleTurn(takeCardAction(noShops));
    expect(noOp.activeSeat).toBe(1);
    expect(noOp.players[0]!.cash).toBe(2000);

    const odd = settleTurn(
      takeCardAction(
        revealCard("growth-roll", {
          nextRoll: 3,
          shops: [
            { tileId: "hr-02", owner: 0 },
            { tileId: "hr-16", owner: 1 },
          ],
        }),
      ),
    );
    expect(odd.shopStates["hr-02"]!.extraValue).toBe(24); // 240 → 264
    expect(odd.shopStates["hr-16"]!.extraValue ?? 0).toBe(0);

    const even = settleTurn(
      takeCardAction(
        revealCard("growth-roll", {
          nextRoll: 4,
          shops: [
            { tileId: "hr-02", owner: 0 },
            { tileId: "hr-16", owner: 1 },
          ],
        }),
      ),
    );
    expect(even.shopStates["hr-02"]!.extraValue ?? 0).toBe(0);
    expect(even.shopStates["hr-16"]!.extraValue).toBe(20); // 400 → 420

    const lucky = settleTurn(
      takeCardAction(revealCard("lucky-growth", { nextRoll: 4, shops: [{ tileId: "hr-02", owner: 0 }] })),
    );
    expect(lucky.shopStates["hr-02"]!.extraValue).toBe(19); // 240 × 1.08 = 259
  });

  it("sells shops to the Bank for the card payout and resets them to unowned", () => {
    const forced = revealCard("bank-buyback", {
      shops: [
        { tileId: "hr-02", owner: 0 },
        { tileId: "hr-09", owner: 0 },
      ],
    });
    expect(legalCardActions(forced).every((action) => action.choice !== undefined)).toBe(true);
    expect(legalCardActions(forced)).toHaveLength(2);
    const sold = settleTurn(takeCardAction(forced, "hr-02"));
    expect(sold.players[0]!.cash).toBe(2000 + 480);
    expect(sold.shopStates["hr-02"]).toEqual({ owner: null, invested: 0 });
    expect(sold.shopStates["hr-09"]!.owner).toBe(0);

    const optional = revealCard("cash-out", { shops: [{ tileId: "hr-02", owner: 0 }] });
    const skip = settleTurn(act(optional, legalCardActions(optional)[0]!));
    expect(skip.players[0]!.cash).toBe(2000);
    expect(skip.shopStates["hr-02"]!.owner).toBe(0);
    expect(settleTurn(takeCardAction(optional, "hr-02")).players[0]!.cash).toBe(2480);

    const table: [string, number][] = [
      ["bank-buyback", 480],
      ["good-cash-out", 720],
      ["bank-buyback-bonus", 440],
      ["top-dollar", 960],
      ["bonus-sale", 740],
    ];
    for (const [id, payout] of table) {
      const freed = settleTurn(takeCardAction(revealCard(id, { shops: [{ tileId: "hr-02", owner: 0 }] }), "hr-02"));
      expect(freed.players[0]!.cash, id).toBe(2000 + payout);
      expect(freed.shopStates["hr-02"]!.owner, id).toBeNull();
    }
    // Selling a grown shop uses its current value.
    const grown = settleTurn(
      takeCardAction(revealCard("good-cash-out", { shops: [{ tileId: "hr-02", owner: 0, extraValue: 60 }] }), "hr-02"),
    );
    expect(grown.players[0]!.cash).toBe(2000 + 300 * 3);
  });

  it("buys unowned and rival shops at the card price and pays rival sellers in full", () => {
    const deal = settleTurn(takeCardAction(revealCard("property-deal"), "hr-02"));
    expect(deal.players[0]!.cash).toBe(1760);
    expect(deal.shopStates["hr-02"]!.owner).toBe(0);

    const doubleDeal = settleTurn(takeCardAction(revealCard("double-price-deal"), "hr-02"));
    expect(doubleDeal.players[0]!.cash).toBe(1520);

    const lateDeal = settleTurn(takeCardAction(revealCard("late-fee-deal"), "hr-02"));
    expect(lateDeal.players[0]!.cash).toBe(1560);

    // Inkwell hr-16: base 400 owned by seat 1. Cut-Price Buyout = 3 × 400.
    const cut = settleTurn(takeCardAction(revealCard("cut-price-buyout", { shops: [{ tileId: "hr-16", owner: 1 }] }), "hr-16"));
    expect(cut.players[0]!.cash).toBe(800);
    expect(cut.players[1]!.cash).toBe(3000 + 1200);
    expect(cut.shopStates["hr-16"]!.owner).toBe(0);
    const cutLog = cut.log.find((entry) => entry.text.includes("Cut-Price Buyout") && entry.text.includes("buys Inkwell"))!;
    expect(cutLog.lines.join(" ")).toContain("receives the full 1200 G price");
    expect(cutLog.lines.join(" ")).toContain("The Bank takes no cut");

    // Bargain Buyout = 4 × 400 = 1600; the rival receives the full 1600 G price.
    const bargain = settleTurn(takeCardAction(revealCard("bargain-buyout", { shops: [{ tileId: "hr-16", owner: 1 }] }), "hr-16"));
    expect(bargain.players[0]!.cash).toBe(400);
    expect(bargain.players[1]!.cash).toBe(4600);
    expect(bargain.log.find((entry) => entry.text.includes("buys Inkwell"))!.lines.join(" ")).toContain("receives the full 1600 G price");

    // Grand Buyout = 5 × 400 = 2000; the rival receives the full 2000 G price.
    const grand = settleTurn(
      takeCardAction(revealCard("grand-buyout", { cash: 2500, shops: [{ tileId: "hr-16", owner: 1 }] }), "hr-16"),
    );
    expect(grand.players[0]!.cash).toBe(500);
    expect(grand.players[1]!.cash).toBe(5000);
    expect(grand.log.find((entry) => entry.text.includes("buys Inkwell"))!.lines.join(" ")).toContain("receives the full 2000 G price");

    // Own shops never appear as card buy targets; unaffordable shops are filtered out.
    const own = revealCard("grand-buyout", { cash: 100, shops: [{ tileId: "hr-16", owner: 0 }] });
    expect(legalCardActions(own)).toEqual([{ type: "resolveVenture", seat: 0, cardId: "grand-buyout" }]);
    const noTargets = settleTurn(takeCardAction(own));
    expect(noTargets.activeSeat).toBe(1);
    expect(noTargets.players[0]!.cash).toBe(100);
  });

  it("opens own-shop investment from a card, with the paid fee taken first", () => {
    const boost = revealCard("capital-boost", { shops: [{ tileId: "hr-02", owner: 0 }] });
    expect(legalCardActions(boost)[0]).toEqual({ type: "resolveVenture", seat: 0, cardId: "capital-boost" });
    const opened = takeCardAction(boost, "hr-02");
    expect(opened.phase).toBe("ownShopInvest");
    expect(opened.pending).toMatchObject({
      type: "ownShopInvest",
      tileId: "hr-02",
      maxInvestment: 120,
      origin: "card",
      cardTitle: "Capital Boost",
    });
    expect(opened.players[0]!.cash).toBe(2000);
    const invested = act(opened, { type: "invest", seat: 0, tileId: "hr-02", amount: 100 });
    expect(invested.players[0]!.cash).toBe(1900);
    expect(invested.shopStates["hr-02"]!.invested).toBe(100);
    expect(invested.activeSeat).toBe(1);

    const paid = takeCardAction(
      revealCard("paid-capital", { shops: [{ tileId: "hr-02", owner: 0 }], cash: 500 }),
      "hr-02",
    );
    expect(paid.phase).toBe("ownShopInvest");
    expect(paid.players[0]!.cash).toBe(400);
    expect(paid.pending).toMatchObject({ type: "ownShopInvest", tileId: "hr-02", maxInvestment: 120, origin: "card" });
    expect(paid.log.some((entry) => entry.text.includes("pays 100 G"))).toBe(true);

    // No shop with room or no cash after the fee = no targets, so the optional card is skipped.
    const maxed = revealCard("paid-capital", {
      shops: [{ tileId: "hr-08", owner: 0, invested: 150 }],
      cash: 2000,
    });
    expect(legalCardActions(maxed)).toEqual([{ type: "resolveVenture", seat: 0, cardId: "paid-capital" }]);
    const poor = revealCard("paid-capital", { shops: [{ tileId: "hr-02", owner: 0 }], cash: 100 });
    expect(legalCardActions(poor)).toEqual([{ type: "resolveVenture", seat: 0, cardId: "paid-capital" }]);
    // A paid-capital skip does not charge the fee.
    const skipped = settleTurn(takeCardAction(poor));
    expect(skipped.players[0]!.cash).toBe(100);
    expect(skipped.activeSeat).toBe(1);
  });

  it("grants stocks, pays stock dividends, and shifts share prices", () => {
    const gift = settleTurn(takeCardAction(revealCard("share-gift", { nextRoll: 3 })));
    const totalShares = Object.values(gift.players[0]!.shares).reduce((sum, shares) => sum + shares, 0);
    expect(totalShares).toBe(20);
    expect(gift.players[0]!.cash).toBe(2000);

    const all = settleTurn(takeCardAction(revealCard("five-each")));
    for (const district of all.board.districts) expect(all.players[0]!.shares[district.id]).toBe(5);

    // Base prices: lantern 100, bakers 150, quill 200, greenroot 250. Greenroot is the most valuable.
    const blue = settleTurn(takeCardAction(revealCard("blue-chips")));
    expect(blue.players[0]!.shares["greenroot"]).toBe(10);
    expect(blue.players[0]!.shares["lantern-lane"]).toBe(0);
    const blueShifted = settleTurn(takeCardAction(revealCard("blue-chips", { districts: { "lantern-lane": { stockModifier: 200 } } })));
    expect(blueShifted.players[0]!.shares["lantern-lane"]).toBe(10);

    // Ten shares in each district: current total market value is 580 G (Greenroot includes vacant plots).
    const shares = { "lantern-lane": 10, "bakers-court": 10, "quill-quarter": 10, greenroot: 10 };
    const dividend = settleTurn(takeCardAction(revealCard("share-dividend", { shares })));
    expect(dividend.players[0]!.cash).toBe(2058); // +10% of 580
    const bigDividend = settleTurn(takeCardAction(revealCard("big-dividend", { shares })));
    expect(bigDividend.players[0]!.cash).toBe(2116); // +20% of 580

    const rise = settleTurn(takeCardAction(revealCard("stock-rise")));
    const shifted = rise.board.districts.filter((district) => (rise.districts[district.id]!.stockModifier ?? 0) === 10);
    expect(shifted).toHaveLength(1);
    const shiftedId = shifted[0]!.id;
    expect(calculateStockPrice(rise, shiftedId)).toBe(Math.round(stockValueBasePrice(rise, shiftedId) * 1.1));

    const slide = settleTurn(takeCardAction(revealCard("stock-tumble")));
    const down = slide.board.districts.filter((district) => (slide.districts[district.id]!.stockModifier ?? 0) === -20);
    expect(down).toHaveLength(1);
    expect(calculateStockPrice(slide, down[0]!.id)).toBe(Math.round(stockValueBasePrice(slide, down[0]!.id) * 0.8));

    const chosen = revealCard("chosen-rise");
    expect(legalCardActions(chosen).map((action) => action.choice)).toEqual([
      "lantern-lane",
      "bakers-court",
      "quill-quarter",
      "greenroot",
    ]);
    const boosted = settleTurn(takeCardAction(chosen, "lantern-lane"));
    expect(boosted.districts["lantern-lane"]!.stockModifier).toBe(20);
    expect(calculateStockPrice(boosted, "lantern-lane")).toBe(12); // 10 × 1.2
  });

  it("opens card stock offers at 110%, 90%, and 100% of the market price", () => {
    const premium = takeCardAction(revealCard("premium-shares", { cash: 1000 }));
    expect(premium.phase).toBe("stockTrading");
    expect(premium.pending).toEqual({
      type: "stockTrading",
      context: "card-stock",
      mode: "buy",
      boughtDistrictId: null,
      pricePercent: 110,
    });
    const buyLegal = getLegalActions(premium, 0).filter((action) => action.type === "buyStock");
    const lanternOne = buyLegal.find(
      (action) => action.type === "buyStock" && action.districtId === "lantern-lane" && action.shares === 1,
    );
    expect(lanternOne).toBeDefined();
    // 1000 G at 11 G per Lantern Lane share (110% of 10 G) = at most 90 shares.
    expect(
      buyLegal.some((action) => action.type === "buyStock" && action.districtId === "lantern-lane" && action.shares === 10),
    ).toBe(true);
    expect(
      buyLegal.some((action) => action.type === "buyStock" && action.districtId === "lantern-lane" && action.shares === 90),
    ).toBe(true);
    expect(
      buyLegal.some((action) => action.type === "buyStock" && action.districtId === "lantern-lane" && action.shares === 91),
    ).toBe(false);
    const bought = act(premium, lanternOne as GameAction);
    expect(bought.players[0]!.cash).toBe(1000 - 11);
    expect(bought.players[0]!.shares["lantern-lane"]).toBe(1);
    expect(bought.log.some((entry) => entry.lines.some((line) => line.includes("110%")))).toBe(true);
    // One district per card offer; Done ends the turn.
    expect(getLegalActions(bought, 0).map((action) => action.type)).toEqual(["endTrading"]);
    const done = act(bought, { type: "endTrading", seat: 0 });
    expect(done.activeSeat).toBe(1);
    expect(done.phase).toBe("awaitRoll");

    const discount = takeCardAction(revealCard("discount-shares", { cash: 1000 }));
    expect(discount.pending).toMatchObject({ type: "stockTrading", context: "card-stock", pricePercent: 90 });
    const cheap = act(discount, { type: "buyStock", seat: 0, districtId: "lantern-lane", shares: 1 });
    expect(cheap.players[0]!.cash).toBe(1000 - 9);
    expect(act(cheap, { type: "endTrading", seat: 0 }).activeSeat).toBe(1);

    const errand = takeCardAction(revealCard("stock-errand", { cash: 1000 }));
    expect(errand.pending).toMatchObject({ type: "stockTrading", context: "card-stock", pricePercent: 100 });

    const poor = takeCardAction(revealCard("premium-shares", { cash: 5 })); // one share costs 11 G
    expect(getLegalActions(poor, 0).filter((action) => action.type === "buyStock")).toEqual([]);
    expectError(poor, { type: "buyStock", seat: 0, districtId: "lantern-lane", shares: 1 }, "INSUFFICIENT_CASH");
  });

  it("moves again from extra-move cards with the right die result", () => {
    const revealed = revealCard("one-more-step", { position: "hr-03" });
    revealed.movement = { seq: 1, seat: 0, roll: 1, stepsTotal: 1, stepsRemaining: 0, path: ["hr-02", "hr-03"] };
    const afterOne = takeCardAction(revealed);
    expect(afterOne.players[0]!.position).toBe("hr-04");
    expect(afterOne.phase).toBe("shopOffer");
    expect(afterOne.movement!.roll).toBe(1);
    expect(afterOne.movement!.path).toEqual(["hr-03", "hr-04"]);

    const twoRevealed = revealCard("two-more-steps", { position: "hr-03" });
    twoRevealed.movement = { seq: 1, seat: 0, roll: 1, stepsTotal: 1, stepsRemaining: 0, path: ["hr-02", "hr-03"] };
    const afterTwo = takeCardAction(twoRevealed);
    expect(afterTwo.players[0]!.position).toBe("hr-05");
    expect(afterTwo.phase).toBe("stockTrading");
    expect(afterTwo.movement!.roll).toBe(2);

    const same = revealCard("same-pace");
    same.movement = { seq: 1, seat: 0, roll: 5, stepsTotal: 5, stepsRemaining: 0, path: ["hr-17"] };
    const afterSame = takeCardAction(same);
    expect(afterSame.movement!.roll).toBe(5);
    expect(afterSame.movement!.stepsTotal).toBe(5);

    const high = settleTurnWithCard("high-roll", { nextRoll: 2 });
    expect([7, 8]).toContain(high.movement!.roll);
    expect(high.movement!.stepsTotal).toBe(high.movement!.roll);

    const again = settleTurnWithCard("roll-again", { nextRoll: 4 });
    expect(again.movement!.roll).toBe(4);
    expect(again.movement!.stepsTotal).toBe(4);
  });

  it("warps to chosen tiles and resolves the new landing", () => {
    const bank = takeCardAction(revealCard("bank-hop"));
    expect(bank.players[0]!.position).toBe("hr-05");
    expect(bank.phase).toBe("stockTrading");
    expect(bank.pending).toEqual({ type: "stockTrading", context: "card-bank", boughtDistrictId: null });
    expect(act(bank, { type: "endTrading", seat: 0 }).activeSeat).toBe(1);

    const shop = revealCard("shop-hop");
    const shopOptions = legalCardActions(shop).map((action) => action.choice);
    expect(shopOptions).toContain("hr-02");
    expect(shopOptions).not.toContain("hr-05");
    const landedShop = takeCardAction(shop, "hr-02");
    expect(landedShop.players[0]!.position).toBe("hr-02");
    expect(landedShop.phase).toBe("shopOffer");

    const space = revealCard("space-hop");
    const spaceOptions = legalCardActions(space).map((action) => action.choice);
    expect(spaceOptions).toContain("hr-05");
    expect(spaceOptions).toContain("hr-21");
    expect(spaceOptions).not.toContain("hr-03"); // venture
    expect(spaceOptions).not.toContain("hr-07"); // suit

    const cardHop = revealCard("card-hop");
    const cardOptions = legalCardActions(cardHop).map((action) => action.choice);
    expect(cardOptions).toContain("hr-03");
    expect(cardOptions).toContain("hr-07");
    expect(cardOptions).not.toContain("hr-02");
    const hopped = takeCardAction(cardHop, "hr-03"); // Venture tile opens the grid again
    expect(hopped.phase).toBe("venturePick");
    expect(getLegalActions(hopped, 0)).toHaveLength(63);

    const tour = revealCard("grand-tour");
    expect(legalCardActions(tour)).toHaveLength(tour.board.tiles.length);
    const rested = takeCardAction(tour, "hr-19");
    expect(rested.players[0]!.resting).toBe(true);
    expect(rested.activeSeat).toBe(1);
  });

  it("closes shops by roll, forces other rolls, and pulls players to the active tile", () => {
    const odd = settleTurnWithCard("closing-time", { seats: 3, nextRoll: 3 });
    expect(odd.players[0]!.resting).toBe(true);
    expect(odd.activeSeat).toBe(1);

    const even = settleTurnWithCard("closing-time", { seats: 3, nextRoll: 4 });
    expect(even.players[0]!.resting).toBe(false);
    expect(even.players[1]!.resting).toBe(false); // next player opens immediately
    expect(even.players[2]!.resting).toBe(true);

    const slow = revealCard("slow-go", { seats: 3 });
    const slowed = takeCardAction(slow);
    expect(slowed.players[1]!.forcedRoll).toBe(1);
    expect(slowed.players[2]!.forcedRoll).toBe(1);
    expect(slowed.players[0]!.forcedRoll ?? null).toBeNull();
    const rolledOne = act(slowed, { type: "roll", seat: 1 });
    expect(rolledOne.movement!.roll).toBe(1);
    expect(rolledOne.players[1]!.forcedRoll).toBeNull();

    const long = revealCard("long-go", { seats: 3 });
    const forced7 = takeCardAction(long);
    expect(forced7.players[1]!.forcedRoll).toBe(7);
    const rolledSeven = act(forced7, { type: "roll", seat: 1 });
    expect(rolledSeven.movement!.roll).toBe(7);
    expect(rolledSeven.players[1]!.forcedRoll).toBeNull();

    const party = revealCard("party-time", { seats: 3, position: "hr-17" });
    party.players[1]!.position = "hr-20";
    party.players[2]!.position = "hr-01";
    const moved = takeCardAction(party);
    expect(moved.players[1]!.position).toBe("hr-17");
    expect(moved.players[2]!.position).toBe("hr-17");
    expect(moved.players[1]!.directionChoice).toBe(true);
    expect(moved.players[2]!.directionChoice).toBe(true);
    expect(moved.activeSeat).toBe(1);
    // Seat 1 was warped by the card, so their next turn starts with a direction choice.
    expect(moved.phase).toBe("awaitDirection");
  });
});

function settleTurnWithCard(cardId: string, setup: Setup = {}): GameState {
  const revealed = revealCard(cardId, setup);
  const resolved = takeCardAction(revealed);
  return settleTurn(resolved);
}

describe("venture card API guards", () => {
  it("rejects non-optional cards without a target and skips when asked", () => {
    const forced = revealCard("bank-buyback", { shops: [{ tileId: "hr-02", owner: 0 }] });
    expectError(forced, { type: "resolveVenture", seat: 0, cardId: "bank-buyback" }, "INVALID_CHOICE");
    const optional = revealCard("small-expansion", { shops: [{ tileId: "hr-02", owner: 0 }] });
    const result = applyAction(optional, { type: "resolveVenture", seat: 0, cardId: "small-expansion" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.state.activeSeat).toBe(1);
  });

  it("exposes no effect types outside the documented Standard card system", () => {
    const types = new Set(VENTURE_CARDS.map((entry) => entry.effect.type));
    expect(types.size).toBe(49);
    expect(types.has(cardByType("roll-gain-or-lose-per-shop").effect.type)).toBe(true);
    expect(card("grand-buyout").effect).toEqual({ type: "buy-shop", target: "any", price: "x5" });
    expect(card("promotion-day").effect).toEqual({ type: "sudden-promotion" });
  });
});

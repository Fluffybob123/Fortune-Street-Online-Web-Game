import { describe, expect, it } from "vitest";
import { GAME_RULES, VENTURE_CARD_IDS } from "@fortune-avenue/shared";
import { rollDie, type GameState } from "../src/index";
import { act, asActive, clone, moveFrom, newGame } from "./helpers";

const CHARACTERS = ["mira-quill", "bram-oakes", "tessa-fen", "coro-wren"];

type PlayerSetup = { cash?: number; level?: number; position?: string };
type ShopSetup = { tileId: string; owner: number; invested?: number };

function testGame(seats = 3): GameState {
  return newGame({
    seed: 4242,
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
  setup: { seats?: number; nextRoll?: number; players?: PlayerSetup[]; shops?: ShopSetup[] } = {},
): GameState {
  const seats = setup.seats ?? 3;
  const draft = asActive(testGame(seats), 0);
  for (let seat = 0; seat < seats; seat += 1) {
    const config = setup.players?.[seat];
    if (!config) continue;
    const player = draft.players[seat]!;
    if (config.cash !== undefined) player.cash = config.cash;
    if (config.level !== undefined) player.level = config.level;
    if (config.position !== undefined) player.position = config.position;
  }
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

function resolvePending(state: GameState): GameState {
  if (!state.pending || state.pending.type !== "venture") throw new Error("No venture card is pending.");
  return act(state, { type: "resolveVenture", seat: state.activeSeat, cardId: state.pending.cardId });
}

/** Finds an RNG state where the odd random warp lands on an unowned shop. */
function resolveOddWarpToShop(state: GameState, roll: number): GameState {
  for (let rngState = 1; rngState < 500; rngState += 1) {
    const probe = clone(state);
    probe.secret.rngState = rngState;
    if (rollDie(clone(probe)) !== roll) continue;
    const resolved = resolvePending(probe);
    if (resolved.phase === "shopOffer") return resolved;
  }
  throw new Error("Could not find an RNG state where the random warp lands on a shop.");
}

describe("player transfer cards", () => {
  it("roll-from-first cards collect from first place and handle ties", () => {
    const lead = resolvePending(
      revealCard("roll-from-first-40", {
        seats: 3,
        nextRoll: 3,
        players: [{ cash: 1000 }, { cash: 3000 }, { cash: 2000 }],
      }),
    );
    expect(lead.players[0]!.cash).toBe(1120);
    expect(lead.players[1]!.cash).toBe(2880);
    expect(lead.players[2]!.cash).toBe(2000);
    expect(lead.activeSeat).toBe(1);

    const tied = resolvePending(
      revealCard("roll-from-first-60", {
        seats: 3,
        nextRoll: 2,
        players: [{ cash: 3000 }, { cash: 3000 }, { cash: 1000 }],
      }),
    );
    expect(tied.players[0]!.cash).toBe(3120);
    expect(tied.players[1]!.cash).toBe(2880);
    expect(tied.players[2]!.cash).toBe(1000);

    const alone = resolvePending(
      revealCard("roll-from-first-40", {
        seats: 3,
        nextRoll: 3,
        players: [{ cash: 3500 }, { cash: 3000 }, { cash: 1000 }],
      }),
    );
    expect(alone.players[0]!.cash).toBe(3500);
    expect(alone.players[1]!.cash).toBe(3000);
  });

  it("group roll cards collect from every other player and cap at ready cash", () => {
    const small = resolvePending(
      revealCard("roll-from-all-11", {
        seats: 3,
        nextRoll: 4,
        players: [{ cash: 1000 }, { cash: 100 }, { cash: 500 }],
      }),
    );
    expect(small.players[0]!.cash).toBe(1088);
    expect(small.players[1]!.cash).toBe(56);
    expect(small.players[2]!.cash).toBe(456);

    const grand = resolvePending(
      revealCard("roll-from-all-33", {
        seats: 3,
        nextRoll: 1,
        players: [{ cash: 1000 }, { cash: 100 }, { cash: 20 }],
      }),
    );
    expect(grand.players[0]!.cash).toBe(1053);
    expect(grand.players[1]!.cash).toBe(67);
    expect(grand.players[2]!.cash).toBe(0);
  });

  it("take-gold-all cards use a flat 100 G or 40 G times level", () => {
    const flat = resolvePending(
      revealCard("take-100-each", {
        seats: 3,
        players: [{ cash: 1000 }, { cash: 50 }, { cash: 300 }],
      }),
    );
    expect(flat.players[0]!.cash).toBe(1150);
    expect(flat.players[1]!.cash).toBe(0);
    expect(flat.players[2]!.cash).toBe(200);

    const level = resolvePending(
      revealCard("take-level-40", {
        seats: 3,
        players: [{ cash: 1000, level: 3 }, { cash: 500 }, { cash: 120 }],
      }),
    );
    expect(level.players[0]!.cash).toBe(1240);
    expect(level.players[1]!.cash).toBe(380);
    expect(level.players[2]!.cash).toBe(0);
  });

  it("give-gold-all pays every other player directly", () => {
    const done = resolvePending(
      revealCard("give-30-each", {
        seats: 3,
        players: [{ cash: 100 }, { cash: 10 }, { cash: 20 }],
      }),
    );
    expect(done.players[0]!.cash).toBe(40);
    expect(done.players[1]!.cash).toBe(40);
    expect(done.players[2]!.cash).toBe(50);
    expect(done.activeSeat).toBe(1);
  });

  it("give-gold-all enters debt and pays recipients after selling an asset", () => {
    const debt = resolvePending(
      revealCard("give-80-each", {
        seats: 3,
        players: [{ cash: 150 }, { cash: 0 }, { cash: 0 }],
        shops: [{ tileId: "hr-01", owner: 0 }],
      }),
    );
    expect(debt.phase).toBe("debt");
    expect(debt.pending).toMatchObject({
      type: "debt",
      amountDue: 160,
      cardTitle: "Grand Treats",
      cardCreditors: [
        { seat: 1, amount: 80 },
        { seat: 2, amount: 80 },
      ],
    });

    const auction = act(debt, { type: "sellShop", seat: 0, tileId: "hr-01" });
    expect(auction.phase).toBe("auction");
    // Two other players pass, so the Bank keeps the base shop and the debt resumes.
    const firstPass = act(auction, { type: "auctionPass", seat: 1 });
    expect(firstPass.phase).toBe("auction");
    const paid = act(firstPass, { type: "auctionPass", seat: 2 });
    expect(paid.players[0]!.cash).toBe(140);
    expect(paid.players[1]!.cash).toBe(80);
    expect(paid.players[2]!.cash).toBe(80);
    expect(paid.shopStates["hr-01"]!.owner).toBeNull();
    expect(paid.activeSeat).toBe(1);
  });

  it("last-place cards skip a last-place drawer and pay the lowest net worth", () => {
    const gift = resolvePending(
      revealCard("give-10-percent-last", {
        seats: 3,
        players: [{ cash: 1000 }, { cash: 200 }, { cash: 400 }],
      }),
    );
    expect(gift.players[0]!.cash).toBe(900);
    expect(gift.players[1]!.cash).toBe(300);
    expect(gift.players[2]!.cash).toBe(400);

    const toll = resolvePending(
      revealCard("roll-pay-last-44", {
        seats: 3,
        nextRoll: 2,
        players: [{ cash: 1000 }, { cash: 200 }, { cash: 400 }],
      }),
    );
    expect(toll.players[0]!.cash).toBe(912);
    expect(toll.players[1]!.cash).toBe(288);

    const last = resolvePending(
      revealCard("give-10-percent-last", {
        seats: 3,
        players: [{ cash: 100 }, { cash: 200 }, { cash: 400 }],
      }),
    );
    expect(last.players[0]!.cash).toBe(100);
    expect(last.players[1]!.cash).toBe(200);
    expect(last.players[2]!.cash).toBe(400);
  });

  it("leader percentage cards take from first place and skip a first-place drawer", () => {
    const cut = resolvePending(
      revealCard("take-10-percent-leader", {
        seats: 3,
        players: [{ cash: 1000 }, { cash: 3000 }, { cash: 2000 }],
      }),
    );
    expect(cut.players[0]!.cash).toBe(1300);
    expect(cut.players[1]!.cash).toBe(2700);
    expect(cut.players[2]!.cash).toBe(2000);

    const tiedLeaders = resolvePending(
      revealCard("take-20-percent-leader", {
        seats: 3,
        players: [{ cash: 1000 }, { cash: 2500 }, { cash: 2500 }],
      }),
    );
    expect(tiedLeaders.players[0]!.cash).toBe(2000);
    expect(tiedLeaders.players[1]!.cash).toBe(2000);
    expect(tiedLeaders.players[2]!.cash).toBe(2000);

    const first = resolvePending(
      revealCard("take-20-percent-leader", {
        seats: 3,
        players: [{ cash: 5000 }, { cash: 2500 }, { cash: 2500 }],
      }),
    );
    expect(first.players[0]!.cash).toBe(5000);
    expect(first.players[1]!.cash).toBe(2500);
  });
});

describe("swap, scramble, and random warp cards", () => {
  it("random warp on an odd roll moves the drawer and resolves the new tile", () => {
    const odd = resolveOddWarpToShop(
      revealCard("random-warp-roll", {
        seats: 2,
        nextRoll: 3,
        players: [{ cash: 1000, position: "hr-02" }, { cash: 1000, position: "hr-04" }],
      }),
      3,
    );
    expect(odd.players[0]!.position).not.toBe("hr-02");
    expect(odd.phase).toBe("shopOffer");
    expect(odd.players[0]!.directionChoice).toBe(true);
    expect(odd.log.some((entry) => entry.lines.some((line) => line.includes("choose direction")))).toBe(true);
  });

  it("random warp on an even roll moves every other player without resolving landings", () => {
    const even = resolvePending(
      revealCard("random-warp-roll", {
        seats: 3,
        nextRoll: 4,
        players: [
          { cash: 1000, position: "hr-02" },
          { cash: 1000, position: "hr-04" },
          { cash: 1000, position: "hr-06" },
        ],
      }),
    );
    expect(even.players[0]!.position).toBe("hr-02");
    expect(even.players[1]!.position).not.toBe("hr-04");
    expect(even.players[2]!.position).not.toBe("hr-06");
    expect(even.players[0]!.directionChoice).toBe(false);
    expect(even.players[1]!.directionChoice).toBe(true);
    expect(even.players[2]!.directionChoice).toBe(true);
    expect(even.phase).toBe("awaitDirection");
    expect(even.log.some((entry) => entry.text.includes("every other player warps"))).toBe(true);
  });

  it("swap-others rotates other players' positions and grants direction choice", () => {
    const swapped = resolvePending(
      revealCard("swap-others", {
        seats: 4,
        players: [
          { cash: 1000, position: "hr-05" },
          { cash: 1000, position: "hr-01" },
          { cash: 1000, position: "hr-02" },
          { cash: 1000, position: "hr-03" },
        ],
      }),
    );
    expect(swapped.players[0]!.position).toBe("hr-05");
    expect(swapped.players[1]!.position).toBe("hr-02");
    expect(swapped.players[2]!.position).toBe("hr-03");
    expect(swapped.players[3]!.position).toBe("hr-01");
    expect(swapped.players[0]!.directionChoice).toBe(false);
    expect(swapped.players[1]!.directionChoice).toBe(true);
    expect(swapped.players[2]!.directionChoice).toBe(true);
    expect(swapped.players[3]!.directionChoice).toBe(true);
    expect(swapped.phase).toBe("awaitDirection");
    expect(swapped.activeSeat).toBe(1);
  });

  it("scramble gathers everyone except one random other player and skips landings", () => {
    const scrambled = resolvePending(
      revealCard("emergency-meetup", {
        seats: 4,
        players: [
          { cash: 1000, position: "hr-01" },
          { cash: 1000, position: "hr-02" },
          { cash: 1000, position: "hr-03" },
          { cash: 1000, position: "hr-04" },
        ],
      }),
    );
    expect(new Set(scrambled.players.map((player) => player.position)).size).toBe(1);
    const anchor = scrambled.players.find((player) => !player.directionChoice);
    expect(anchor).toBeDefined();
    expect(anchor!.seat).not.toBe(0);
    for (const player of scrambled.players) {
      expect(player.position).toBe(anchor!.position);
    }
    expect(scrambled.players[0]!.directionChoice).toBe(true);
    expect(scrambled.log.some((entry) => entry.lines.some((line) => line.includes(`${anchor!.name} stays at`)))).toBe(true);
    expect(scrambled.log.some((entry) => entry.lines.includes("No landing effects resolve. Each warped player may choose direction next turn."))).toBe(true);
  });
});

describe("Boon and Boom squares", () => {
  it("grant 20% and 50% commission on landing", () => {
    const boon = moveFrom(asActive(testGame(2), 0), "hr-34", 1);
    expect(boon.players[0]!.position).toBe("hr-35");
    expect(boon.players[0]!.commissionPercent).toBe(20);
    expect(boon.activeSeat).toBe(1);

    const boom = moveFrom(asActive(testGame(2), 0), "hr-26", 1);
    expect(boom.players[0]!.position).toBe("hr-27");
    expect(boom.players[0]!.commissionPercent).toBe(50);
    expect(boom.activeSeat).toBe(1);
  });
});

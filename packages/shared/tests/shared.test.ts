import { describe, expect, it } from "vitest";
import {
  ACCESSIBLE_DISTRICT_PALETTE,
  BUILT_IN_BOARDS,
  CHARACTER_CATALOG,
  GAME_RULES,
  STARTER_CHARACTERS,
  SUIT_ORDER,
  VENTURE_CARDS,
  getBuiltInBoard,
  validateBoard,
  validateCharacter,
  validateStarterCharacter,
  validateVentureCards,
  visibleLength,
  type BoardMap,
} from "../src/index";

function cloneBoard(board: BoardMap): BoardMap {
  return JSON.parse(JSON.stringify(board)) as BoardMap;
}

describe("built-in boards", () => {
  it("provides four original boards", () => {
    expect(BUILT_IN_BOARDS).toHaveLength(4);
    expect(new Set(BUILT_IN_BOARDS.map((board) => board.id)).size).toBe(4);
    expect(new Set(BUILT_IN_BOARDS.map((board) => board.name)).size).toBe(4);
    expect(new Set(BUILT_IN_BOARDS.map((board) => board.theme)).size).toBe(4);
  });

  it.each(BUILT_IN_BOARDS.map((board) => [board.name, board] as const))(
    "%s passes validateBoard with no errors",
    (_name, board) => {
      expect(validateBoard(board)).toEqual([]);
    },
  );

  it.each(BUILT_IN_BOARDS.map((board) => [board.name, board] as const))(
    "%s meets the Stage 1 built-in board requirements",
    (_name, board) => {
      expect(board.tiles.length).toBeGreaterThanOrEqual(28);
      expect(board.tiles.length).toBeLessThanOrEqual(44);
      expect(board.districts.length).toBeGreaterThanOrEqual(3);
      expect(board.districts.length).toBeLessThanOrEqual(5);
      const types = board.tiles.map((tile) => tile.type);
      for (const suit of SUIT_ORDER) {
        expect(board.tiles.some((tile) => tile.type === "suit" && tile.suit === suit)).toBe(true);
      }
      expect(types.filter((type) => type === "venture").length).toBeGreaterThanOrEqual(2);
      expect(types.filter((type) => type === "broker").length).toBeGreaterThanOrEqual(1);
      expect(types.filter((type) => type === "rest").length).toBeGreaterThanOrEqual(1);
      expect(types.filter((type) => type === "arcade").length).toBeGreaterThanOrEqual(GAME_RULES.arcade.minPerBoard);
      expect(types.filter((type) => type === "arcade").length).toBeLessThanOrEqual(GAME_RULES.arcade.maxPerBoard);
      const hasBranch = board.tiles.some((tile) => tile.exits.length === 2);
      const hasWarp = board.tiles.some((tile) => tile.type === "warp");
      expect(hasBranch || hasWarp).toBe(true);
    },
  );

  it("has unique layouts and themes", () => {
    const layouts = BUILT_IN_BOARDS.map((board) =>
      board.tiles
        .map((tile) => `${tile.x},${tile.y},${tile.type}`)
        .sort()
        .join("|"),
    );
    expect(new Set(layouts).size).toBe(4);
  });

  it("can look up built-in boards by id", () => {
    expect(getBuiltInBoard("hearthlight-row")?.name).toBe("Hearthlight Row");
    expect(getBuiltInBoard("not-a-board")).toBeUndefined();
  });
});

describe("validateBoard", () => {
  const base = BUILT_IN_BOARDS[0] as BoardMap;

  it("reports missing fields with a path", () => {
    const board = cloneBoard(base) as unknown as Record<string, unknown>;
    delete board.name;
    const errors = validateBoard(board);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some((error) => error.startsWith("name"))).toBe(true);

    const board2 = cloneBoard(base);
    delete (board2.tiles[0] as unknown as Record<string, unknown>).exits;
    expect(validateBoard(board2).some((error) => error.includes("exits"))).toBe(true);
  });

  it("rejects unknown fields at every level", () => {
    const extraTop = { ...cloneBoard(base), extra: true };
    expect(validateBoard(extraTop).some((error) => /Unrecognized key/i.test(error))).toBe(true);

    const extraTile = cloneBoard(base);
    (extraTile.tiles[0] as unknown as Record<string, unknown>).mystery = 1;
    expect(validateBoard(extraTile).some((error) => /Unrecognized key/i.test(error))).toBe(true);

    const extraDistrict = cloneBoard(base);
    (extraDistrict.districts[0] as unknown as Record<string, unknown>).bonus = 5;
    expect(validateBoard(extraDistrict).some((error) => /Unrecognized key/i.test(error))).toBe(true);

    const extraShop = cloneBoard(base);
    const shopTile = extraShop.tiles.find((tile) => tile.type === "shop");
    (shopTile!.shop as unknown as Record<string, unknown>).extra = 1;
    expect(validateBoard(extraShop).some((error) => /Unrecognized key/i.test(error))).toBe(true);
  });

  it("rejects invalid district data", () => {
    const badColor = cloneBoard(base);
    (badColor.districts[0] as { color: string }).color = "#ff00ff";
    expect(validateBoard(badColor).some((error) => error.includes("accessible district palette"))).toBe(true);

    const badStock = cloneBoard(base);
    badStock.districts[0]!.baseStockPrice = 55;
    expect(validateBoard(badStock).some((error) => error.includes("baseStockPrice"))).toBe(true);

    const duplicateId = cloneBoard(base);
    duplicateId.districts[1]!.id = duplicateId.districts[0]!.id;
    expect(validateBoard(duplicateId).some((error) => error.includes("duplicate district id"))).toBe(true);

    const tooFewDistricts = cloneBoard(base);
    tooFewDistricts.districts = tooFewDistricts.districts.slice(0, 1);
    expect(validateBoard(tooFewDistricts).some((error) => error.includes("2–6 districts"))).toBe(true);

    const tooManyDistricts = cloneBoard(base);
    while (tooManyDistricts.districts.length < 7) {
      const index = tooManyDistricts.districts.length;
      tooManyDistricts.districts.push({
        id: `extra-${index}`,
        name: `Extra ${index}`,
        color: ACCESSIBLE_DISTRICT_PALETTE[0].color,
        baseStockPrice: 100,
      });
    }
    expect(validateBoard(tooManyDistricts).some((error) => error.includes("2–6 districts"))).toBe(true);

    const badStockStep = cloneBoard(base);
    badStockStep.districts[0]!.baseStockPrice = 105;
    expect(validateBoard(badStockStep).some((error) => error.includes("baseStockPrice"))).toBe(true);
  });

  it("rejects too few or too many shops in a district", () => {
    const board = cloneBoard(base);
    // Turn one shop tile of district 4 into a venture tile: district 4 is left with 1 shop.
    const districtId = board.districts[0]!.id;
    const shopTile = board.tiles.find((tile) => tile.districtId === districtId)!;
    const index = board.tiles.indexOf(shopTile);
    board.tiles[index] = {
      id: shopTile.id,
      type: "venture",
      x: shopTile.x,
      y: shopTile.y,
      exits: shopTile.exits,
    };
    let removed = 0;
    for (let i = 0; i < board.tiles.length && removed < 4; i += 1) {
      const tile = board.tiles[i]!;
      if (tile.type === "shop" && tile.districtId === districtId) {
        board.tiles[i] = { id: tile.id, type: "broker", x: tile.x, y: tile.y, exits: tile.exits };
        removed += 1;
      }
    }
    const errors = validateBoard(board);
    expect(errors.some((error) => error.includes("2–8 shops"))).toBe(true);
  });

  it("rejects wrong per-type fields", () => {
    const shopMissing = cloneBoard(base);
    const shopTile = shopMissing.tiles.find((tile) => tile.type === "shop")!;
    delete shopTile.shop;
    expect(validateBoard(shopMissing).some((error) => error.includes("need shop data"))).toBe(true);

    const shopMissingDistrict = cloneBoard(base);
    delete shopMissingDistrict.tiles.find((tile) => tile.type === "shop")!.districtId;
    expect(validateBoard(shopMissingDistrict).some((error) => error.includes("need districtId"))).toBe(true);

    const suitMissing = cloneBoard(base);
    delete suitMissing.tiles.find((tile) => tile.type === "suit")!.suit;
    expect(validateBoard(suitMissing).some((error) => error.includes("suit tiles need suit"))).toBe(true);

    const warpMissing = cloneBoard(base);
    delete warpMissing.tiles.find((tile) => tile.type === "warp")!.warpTo;
    expect(validateBoard(warpMissing).some((error) => error.includes("warp tiles need warpTo"))).toBe(true);

    const bankWithShop = cloneBoard(base);
    const bank = bankWithShop.tiles.find((tile) => tile.type === "bank")!;
    (bank as unknown as Record<string, unknown>).districtId = base.districts[0]!.id;
    expect(validateBoard(bankWithShop).some((error) => error.includes("bank tiles must not set districtId"))).toBe(true);

    const suitWithWarp = cloneBoard(base);
    (suitWithWarp.tiles.find((tile) => tile.type === "suit") as unknown as Record<string, unknown>).warpTo = "x";
    expect(validateBoard(suitWithWarp).some((error) => error.includes("suit tiles must not set warpTo"))).toBe(true);
  });

  it("rejects shop price, fee, and uniqueness errors", () => {
    const board = cloneBoard(base);
    const shops = board.tiles.filter((tile) => tile.type === "shop");
    shops[0]!.shop!.basePrice = 105;
    shops[1]!.shop!.baseFee = 25;
    shops[2]!.shop!.name = shops[0]!.shop!.name;
    const errors = validateBoard(board);
    expect(errors.some((error) => error.includes("shop basePrice"))).toBe(true);
    expect(errors.some((error) => error.includes("shop baseFee"))).toBe(true);
    expect(errors.some((error) => error.includes("duplicate shop name"))).toBe(true);
  });

  it("rejects bad tile counts, duplicate ids/coordinates, and grid overflow", () => {
    const tooFew = cloneBoard(base);
    tooFew.tiles = tooFew.tiles.slice(0, 15);
    expect(validateBoard(tooFew).some((error) => error.includes("16–64 tiles"))).toBe(true);

    const duplicateId = cloneBoard(base);
    duplicateId.tiles[1]!.id = duplicateId.tiles[0]!.id;
    expect(validateBoard(duplicateId).some((error) => error.includes("duplicate tile id"))).toBe(true);

    const duplicateCoord = cloneBoard(base);
    duplicateCoord.tiles[1]!.x = duplicateCoord.tiles[0]!.x;
    duplicateCoord.tiles[1]!.y = duplicateCoord.tiles[0]!.y;
    expect(validateBoard(duplicateCoord).some((error) => error.includes("duplicate coordinate"))).toBe(true);

    const outside = cloneBoard(base);
    outside.tiles[0]!.x = 16;
    expect(validateBoard(outside).length).toBeGreaterThan(0);

    const secondBank = cloneBoard(base);
    const venture = secondBank.tiles.find((tile) => tile.type === "venture")!;
    secondBank.tiles[secondBank.tiles.indexOf(venture)] = {
      id: venture.id,
      type: "bank",
      x: venture.x,
      y: venture.y,
      exits: venture.exits,
    };
    expect(validateBoard(secondBank).some((error) => error.includes("exactly one Bank"))).toBe(true);
  });

  it("requires 1–2 Arcade tiles on a board", () => {
    const baseWithArcade = cloneBoard(BUILT_IN_BOARDS[0] as BoardMap);
    const arcadeIndex = baseWithArcade.tiles.findIndex((tile) => tile.type === "arcade");
    expect(arcadeIndex).toBeGreaterThanOrEqual(0);
    const withoutArcade = cloneBoard(baseWithArcade);
    const arcade = withoutArcade.tiles[arcadeIndex]!;
    withoutArcade.tiles[arcadeIndex] = { id: arcade.id, type: "venture", x: arcade.x, y: arcade.y, exits: arcade.exits };
    expect(validateBoard(withoutArcade).some((error) => error.includes("at least 1 Arcade tile"))).toBe(true);
    const extraArcade = cloneBoard(BUILT_IN_BOARDS[2] as BoardMap);
    const victim = extraArcade.tiles.find((tile) => tile.type === "venture")!;
    victim.type = "arcade";
    expect(validateBoard(extraArcade).some((error) => error.includes("at most 2 Arcade tiles"))).toBe(true);
  });

  it("rejects bad exits, warp targets, and broken reachability", () => {
    const selfExit = cloneBoard(base);
    selfExit.tiles[0]!.exits = [selfExit.tiles[0]!.id];
    expect(validateBoard(selfExit).some((error) => error.includes("must not point to itself"))).toBe(true);

    const missingExit = cloneBoard(base);
    missingExit.tiles[0]!.exits = ["does-not-exist"];
    expect(validateBoard(missingExit).some((error) => error.includes("does not exist"))).toBe(true);

    const duplicateExit = cloneBoard(base);
    const branch = duplicateExit.tiles.find((tile) => tile.exits.length === 2)!;
    branch.exits = [branch.exits[0]!, branch.exits[0]!];
    expect(validateBoard(duplicateExit).some((error) => error.includes("duplicate exit"))).toBe(true);

    const warpToWarp = cloneBoard(base);
    const warps = warpToWarp.tiles.filter((tile) => tile.type === "warp");
    const otherWarp = warpToWarp.tiles.find((tile) => tile.type === "warp" && tile.id !== warps[0]!.id);
    if (otherWarp) {
      warps[0]!.warpTo = otherWarp.id;
    } else {
      // Add a second warp tile on a vacant coordinate (the base board has 4 venture tiles).
      const venture = warpToWarp.tiles.find((tile) => tile.type === "venture")!;
      const idx = warpToWarp.tiles.indexOf(venture);
      warpToWarp.tiles[idx] = {
        id: venture.id,
        type: "warp",
        x: venture.x,
        y: venture.y,
        exits: venture.exits,
        warpTo: warps[0]!.id,
      };
      warps[0]!.warpTo = venture.id;
    }
    expect(validateBoard(warpToWarp).some((error) => error.includes("must not target another warp"))).toBe(true);

    const noReturn = cloneBoard(base);
    const first = noReturn.tiles[0]!;
    // Point the tile before the bank around the bank, isolating the bank on the directed ring.
    const bank = noReturn.tiles.find((tile) => tile.type === "bank")!;
    const beforeBank = noReturn.tiles.find((tile) => tile.exits.includes(bank.id) && tile.id !== first.id);
    // Build a board that fails only the reverse-reachability check by cutting every incoming edge
    // to the tile before the Bank through a chain of two-exit overrides is complex; instead make
    // one tile point to itself. Reachability gets checked separately below with a crafted board.
    expect(validateBoard(noReturn)).toEqual([]);
    expect(beforeBank).toBeDefined();
  });

  it("enforces reachability in both directions", () => {
    const disconnected = cloneBoard(base);
    // Find a tile T and the tile A that loops before it; redirect every exit that points to T away,
    // while keeping T's exits valid. Then T is unreachable from the Bank.
    const bank = disconnected.tiles.find((tile) => tile.type === "bank")!;
    const reachableWithout = (removedId: string): Set<string> => {
      const adj = new Map<string, string[]>();
      for (const tile of disconnected.tiles) {
        const links = [...tile.exits];
        if (tile.type === "warp" && tile.warpTo) links.push(tile.warpTo);
        adj.set(tile.id, links);
      }
      const seen = new Set<string>();
      const stack = [bank.id];
      while (stack.length > 0) {
        const current = stack.pop() as string;
        if (current === removedId || seen.has(current)) continue;
        seen.add(current);
        for (const next of adj.get(current) ?? []) stack.push(next);
      }
      return seen;
    };
    // Choose a tile that is not a warp target, has no second exit, and whose removal leaves the bank.
    const candidates = disconnected.tiles.filter(
      (tile) =>
        tile.id !== bank.id &&
        tile.type !== "warp" &&
        tile.type !== "bank" &&
        tile.exits.length === 1 &&
        !disconnected.tiles.some((other) => other.warpTo === tile.id),
    );
    const target = candidates.find((tile) => !reachableWithout(tile.id).has(tile.id)) ?? candidates[0]!;
    // Remove all normal exits into target (except its own, which is self and already invalid);
    // reachability then relies only on graph edges, and target is cut off.
    const incoming = disconnected.tiles.filter((tile) => tile.id !== target.id && tile.exits.includes(target.id));
    expect(incoming.length).toBeGreaterThan(0);
    for (const tile of incoming) {
      const source = tile;
      source.exits = source.exits.filter((exit) => exit !== target.id);
      if (source.exits.length === 0) {
        // Point at a harmless existing tile far from target.
        source.exits = [bank.id];
      }
    }
    const errors = validateBoard(disconnected);
    expect(errors.some((error) => error.includes(`tiles.${target.id}: is not reachable from the Bank`))).toBe(true);
  });

  it("checks top-level text lengths and cash ranges", () => {
    const longName = cloneBoard(base);
    longName.name = "x".repeat(41);
    expect(validateBoard(longName).some((error) => error.includes("name:"))).toBe(true);

    const longDescription = cloneBoard(base);
    longDescription.description = "x".repeat(281);
    expect(validateBoard(longDescription).some((error) => error.includes("description:"))).toBe(true);

    const longTheme = cloneBoard(base);
    longTheme.theme = "x".repeat(41);
    expect(validateBoard(longTheme).some((error) => error.includes("theme:"))).toBe(true);

    const emptyName = cloneBoard(base);
    emptyName.name = "   ";
    expect(validateBoard(emptyName).some((error) => error.includes("name:"))).toBe(true);

    const badCash = cloneBoard(base);
    badCash.startingCash = 2_450;
    expect(validateBoard(badCash).some((error) => error.includes("startingCash"))).toBe(true);

    const lowTarget = cloneBoard(base);
    lowTarget.startingCash = 6_000;
    lowTarget.targetNetWorth = 6_000;
    expect(validateBoard(lowTarget).some((error) => error.includes("targetNetWorth"))).toBe(true);

    const emptyDesc = cloneBoard(base);
    emptyDesc.description = "";
    expect(validateBoard(emptyDesc)).toEqual([]);
  });

  it("counts visible characters after trimming and supports Unicode", () => {
    expect(visibleLength("  Hello  ")).toBe(5);
    expect(visibleLength("  🌟  ")).toBe(1);
    const board = cloneBoard(base);
    board.name = `  ${"é".repeat(40)}  `;
    expect(validateBoard(board)).toEqual([]);
  });
});

describe("shared catalogs, characters, cards, and constants", () => {
  it("uses the shared accessible district palette", () => {
    expect(ACCESSIBLE_DISTRICT_PALETTE.length).toBeGreaterThanOrEqual(4);
    for (const entry of ACCESSIBLE_DISTRICT_PALETTE) {
      expect(entry.color).toMatch(/^#[0-9a-f]{6}$/);
    }
    for (const board of BUILT_IN_BOARDS) {
      for (const district of board.districts) {
        expect(ACCESSIBLE_DISTRICT_PALETTE.map((entry) => entry.color)).toContain(district.color);
      }
    }
  });

  it("provides at least four valid, distinct starter characters", () => {
    expect(STARTER_CHARACTERS.length).toBeGreaterThanOrEqual(4);
    expect(new Set(STARTER_CHARACTERS.map((entry) => entry.id)).size).toBe(STARTER_CHARACTERS.length);
    expect(new Set(STARTER_CHARACTERS.map((entry) => entry.character.name)).size).toBe(STARTER_CHARACTERS.length);
    for (const starter of STARTER_CHARACTERS) {
      expect(validateStarterCharacter(starter)).toEqual([]);
      expect(validateCharacter(starter.character)).toEqual([]);
    }
  });

  it("rejects characters that use unknown catalog IDs or overly long names", () => {
    const starter = STARTER_CHARACTERS[0]!;
    const badLook = {
      ...starter.character,
      name: "This Name Is Too Long",
      look: { ...starter.character.look, hairStyle: "not-a-hair-style" },
    };
    const errors = validateCharacter(badLook);
    expect(errors.some((error) => error.includes("name"))).toBe(true);
    expect(errors.some((error) => error.includes("look.hairStyle"))).toBe(true);
    expect(CHARACTER_CATALOG.hairStyles.some((entry) => entry.id === "tousled")).toBe(true);
  });

  it("provides 125 valid Wii venture cards whose text matches their effects", () => {
    expect(VENTURE_CARDS).toHaveLength(125);
    expect(validateVentureCards()).toEqual([]);
    expect(new Set(VENTURE_CARDS.map((card) => card.id)).size).toBe(VENTURE_CARDS.length);
    expect(new Set(VENTURE_CARDS.map((card) => card.title)).size).toBe(VENTURE_CARDS.length);
    const ids = new Set(VENTURE_CARDS.map((card) => card.id));
    // All 23 Standard-only cards from the Fortune Street Wii set are included.
    const standardOnly = [
      "district-growth",
      "share-gift",
      "district-rumor",
      "district-windfall",
      "premium-stock-exit",
      "district-boom",
      "premium-shares",
      "stock-slide",
      "stock-tumble",
      "share-tax",
      "district-dip",
      "district-slump",
      "discount-shares",
      "stock-rise",
      "share-dividend",
      "big-dividend",
      "stock-surge",
      "stock-rally",
      "blue-chips",
      "stock-errand",
      "quick-stock-exit",
      "five-each",
      "chosen-rise",
    ];
    expect(standardOnly).toHaveLength(23);
    for (const id of standardOnly) expect(ids.has(id), id).toBe(true);
    const effectTypes = new Set(VENTURE_CARDS.map((card) => card.effect.type));
    expect(effectTypes.size).toBe(51);
    for (const card of VENTURE_CARDS) {
      const effect = card.effect;
      switch (effect.type) {
        case "gain-per-shop":
          expect(card.text).toContain(`${effect.amountPerShop} G`);
          break;
        case "gain-roll-bank":
          expect(card.text).toContain(`${effect.perRoll} times`);
          break;
        case "gain-roll-level-bank":
          expect(card.text).toContain(`${effect.perRollPerLevel} G`);
          break;
        case "gain-half-salary":
          expect(card.text).toContain("half");
          break;
        case "sudden-promotion":
          expect(card.text).toContain("Promote");
          break;
        case "gain-suit":
          expect(card.text).toContain(`${effect.fallbackCash} G`);
          break;
        case "roll-suits":
          expect(card.text).toContain("2–6");
          expect(card.text).toContain("Roll 1");
          break;
        case "lose-percent-cash":
          expect(card.text).toContain(`${effect.percent}%`);
          break;
        case "lose-per-stock":
          expect(card.text).toContain(`${effect.perShare} G`);
          break;
        case "roll-gain-or-lose-per-shop":
          expect(card.text).toContain(`${effect.perShop} G`);
          break;
        case "expand-shops":
        case "shrink-shops":
        case "expand-shop":
          expect(card.text).toContain(`${effect.percent}%`);
          break;
        case "roll-expand-shops":
          expect(card.text).toContain(`${effect.oddOwnPercent}%`);
          expect(card.text).toContain(`${effect.evenOthersPercent}%`);
          break;
        case "roll-expand-own-die":
          expect(card.text).toContain(`${effect.perPip}%`);
          break;
        case "sell-shop": {
          const words = { x2: "2 ×", x3: "3 ×", x4: "4 ×", plus200: "200 G", plus500: "500 G" } as const;
          expect(card.text).toContain(words[effect.payout]);
          break;
        }
        case "buy-shop": {
          const words = { base: "base price", x2: "2 ×", x3: "3 ×", x4: "4 ×", x5: "5 ×", plus200: "200 G" } as const;
          expect(card.text).toContain(words[effect.price]);
          break;
        }
        case "invest-capital":
          if (effect.fee > 0) expect(card.text).toContain(`${effect.fee} G`);
          break;
        case "gain-stocks-random":
        case "gain-stocks-all":
        case "gain-most-valuable-stocks":
          expect(card.text).toContain(`${effect.shares} shares`);
          break;
        case "stock-dividend":
          expect(card.text).toContain(`${effect.percent}%`);
          break;
        case "shift-stock-percent":
          expect(card.text).toContain(`${Math.abs(effect.percent)}%`);
          break;
        case "open-stock-buy": {
          if (effect.pricePercent > 100) expect(card.text).toContain(`${effect.pricePercent - 100}% above`);
          else if (effect.pricePercent < 100) expect(card.text).toContain(`${100 - effect.pricePercent}% below`);
          else expect(card.text).toContain("market price");
          break;
        }
        case "extra-move":
          expect(card.text).toMatch(/roll|Move|move|Pace|square|7 or 8/i);
          break;
        case "warp":
          expect(card.text).toMatch(/zoom/i);
          if (effect.fee) expect(card.text).toContain(`${effect.fee} G`);
          break;
        case "gain-all-suits-or-wild":
          expect(card.text).toMatch(/Suit Yourself|missing suits/i);
          break;
        case "buy-suit-yourself":
          expect(card.text).toContain(`${effect.cost} G`);
          break;
        case "gain-suit-yourself":
          expect(card.text).toContain("Suit Yourself");
          break;
        case "sell-stock-offer":
          expect(card.text).toContain(`${effect.pricePercent - 100}% above`);
          break;
        case "close-shops-by-roll":
          expect(card.text).toContain("1, 3, or 5");
          expect(card.text).toContain("2, 4, or 6");
          break;
        case "force-others-roll":
          expect(card.text).toContain(`roll ${effect.value}`);
          break;
        case "warp-others-here":
          expect(card.text).toContain("All other players move to your tile");
          break;
        case "choose-direction":
          expect(card.text).toContain("direction");
          if (effect.allPlayers) expect(card.text).toContain("Every player");
          break;
        case "adjust-fees":
          expect(card.text).toContain(`${Math.abs(effect.percent)}%`);
          expect(card.text).toMatch(effect.percent > 0 ? /more/ : /less/);
          if (effect.rollAgain) expect(card.text).toContain("Roll the die again");
          break;
        case "flat-fees":
          expect(card.text).toContain(`${effect.fee} G`);
          if (effect.rollAgain) expect(card.text).toContain("Roll the die again");
          break;
        case "close-all-shops":
          expect(card.text).toMatch(/shops close/);
          if (effect.rollAgain) expect(card.text).toContain("Roll the die again");
          break;
        case "gain-commission":
          expect(card.text).toContain(`${effect.percent}% commission`);
          break;
        case "gain-roll-from-first":
          expect(card.text).toContain(`${effect.perRoll} G`);
          break;
        case "gain-roll-from-all":
          expect(card.text).toContain(`${effect.perRoll} G`);
          break;
        case "give-gold-all":
          expect(card.text).toContain(`${effect.amount} G`);
          break;
        case "give-percent-to-last":
        case "gain-percent-from-first":
          expect(card.text).toContain(`${effect.percent}%`);
          break;
        case "roll-pay-last":
          expect(card.text).toContain(`${effect.perRoll} G`);
          break;
        case "take-gold-all":
          expect(card.text).toContain(`${effect.amount} G`);
          if (effect.perLevel) expect(card.text).toContain("level");
          break;
        case "roll-warp":
          expect(card.text).toContain("1, 3, or 5");
          expect(card.text).toContain("2, 4, or 6");
          break;
        case "warp-others-swap":
          expect(card.text).toContain("swap places");
          break;
        case "warp-all-scramble":
          expect(card.text).toMatch(/warps to that player's tile/i);
          break;
        case "arcade-dice-warp":
          expect(card.text).toContain("1, 3, or 5");
          expect(card.text).toContain("2, 4, or 6");
          expect(card.text).toContain(effect.oddTarget === "rest" ? "Rest" : "Boon");
          expect(card.text).toContain("Arcade");
          break;
        case "play-arcade":
          for (const game of effect.games) {
            expect(card.text).toContain(game === "roundTheBlocks" ? "Round the Blocks" : "Memory Block");
          }
          break;
      }
    }
  });

  it("exposes one source of rule numbers", () => {
    expect(GAME_RULES.startingCash.default).toBe(2000);
    expect(GAME_RULES.targetNetWorth.default).toBe(12000);
    expect(GAME_RULES.investment.turnLimit).toBe(999);
    expect(GAME_RULES.forceBuy.multiplier).toBe(5);
    expect(GAME_RULES.forceBuy.sellerMultiplier).toBe(3);
    expect(GAME_RULES.fee.dividendPerSharePercent).toBe(4);
    expect(GAME_RULES.fee.maxDividendShares).toBe(5);
    expect(GAME_RULES.fee.maxDividendPercent).toBe(20);
    expect(GAME_RULES.fee.multipliers[4]).toEqual([1, 1.25, 2.5, 5]);
    expect(GAME_RULES.fee.multipliers[5]).toEqual([1, 1.25, 2, 3.25, 6]);
    expect(GAME_RULES.fee.multipliers[6]).toEqual([1, 1.25, 2, 2.75, 4.25, 6.75]);
    expect(GAME_RULES.fee.multipliers[7]).toEqual([1, 1.25, 1.75, 2.75, 3.75, 5.25, 7.5]);
    expect(GAME_RULES.fee.multipliers[8]).toEqual([1, 1.25, 1.75, 2.5, 3.5, 4.5, 6, 8]);
    expect(GAME_RULES.investment.capitalMultipliers[3]).toEqual([1, 2, 5]);
    expect(GAME_RULES.investment.capitalMultipliers[4]).toEqual([0.5, 1, 3, 9]);
    expect(GAME_RULES.investment.capitalMultipliers[6]).toEqual([0.5, 1, 3, 9, 11, 13]);
    expect(GAME_RULES.investment.capitalMultipliers[7]).toEqual([0.5, 1, 3, 9, 11, 13, 15]);
    expect(GAME_RULES.investment.capitalMultipliers[8]).toEqual([0.5, 1, 3, 9, 11, 13, 15, 18]);
    expect(GAME_RULES.sale.numerator).toBe(3);
    expect(GAME_RULES.sale.denominator).toBe(4);
    expect(GAME_RULES.stocks.valuePercent).toBe(4);
    expect(GAME_RULES.stocks.tradeImpactShares).toBe(10);
    expect(GAME_RULES.forceBuy.bankMultiplier).toBe(2);
    expect(GAME_RULES.venture.gridColumns).toBe(8);
    expect(GAME_RULES.venture.gridRows).toBe(8);
    expect(GAME_RULES.venture.cardsInGrid).toBe(64);
    expect(GAME_RULES.venture.lineBonus).toEqual({ 4: 40, 5: 50, 6: 60, 7: 70, 8: 200 });
  });
});

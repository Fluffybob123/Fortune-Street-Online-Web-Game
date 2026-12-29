import {
  ACCESSIBLE_DISTRICT_PALETTE,
  DISTRICT_PALETTE_HEX,
  GAME_RULES,
  SUIT_ORDER,
  type Suit,
} from "./constants";
import { BoardMapSchema, type BoardMap, type BoardTile } from "./schemas";
import { visibleLength } from "./text";

export { ACCESSIBLE_DISTRICT_PALETTE, DISTRICT_PALETTE_HEX };
export type { BoardMap, BoardTile };

function isMultipleOf(value: number, step: number): boolean {
  return Number.isInteger(value) && value % step === 0;
}

function formatPath(path: (string | number)[]): string {
  return path.length > 0 ? path.join(".") : "board";
}

/**
 * Validates an unknown value against the board format and all Stage 1 board rules.
 * Returns a list of human-readable errors. An empty list means the board is valid.
 */
export function validateBoard(value: unknown): string[] {
  const parsed = BoardMapSchema.safeParse(value);
  if (!parsed.success) {
    return parsed.error.issues.map((issue) => `${formatPath(issue.path)}: ${issue.message}`);
  }

  const map = parsed.data;
  const errors: string[] = [];
  const rules = GAME_RULES;

  // Top-level text fields.
  if (!map.id.trim()) errors.push("id: must not be empty");
  const nameLength = visibleLength(map.name);
  if (nameLength < 1 || nameLength > rules.board.nameMax) {
    errors.push(`name: must be 1–${rules.board.nameMax} visible characters after trimming`);
  }
  if (visibleLength(map.description) > rules.board.descriptionMax) {
    errors.push(`description: must be up to ${rules.board.descriptionMax} visible characters after trimming`);
  }
  const themeLength = visibleLength(map.theme);
  if (themeLength < 1 || themeLength > rules.board.themeMax) {
    errors.push(`theme: must be 1–${rules.board.themeMax} visible characters after trimming`);
  }

  // Cash settings.
  const starting = rules.startingCash;
  if (
    map.startingCash < starting.min ||
    map.startingCash > starting.max ||
    !isMultipleOf(map.startingCash, starting.step)
  ) {
    errors.push(
      `startingCash: must be ${starting.min}–${starting.max} in steps of ${starting.step}`,
    );
  }
  const target = rules.targetNetWorth;
  if (
    map.targetNetWorth < target.min ||
    map.targetNetWorth > target.max ||
    !isMultipleOf(map.targetNetWorth, target.step)
  ) {
    errors.push(
      `targetNetWorth: must be ${target.min}–${target.max} in steps of ${target.step}`,
    );
  }
  if (map.targetNetWorth <= map.startingCash) {
    errors.push("targetNetWorth: must be above startingCash");
  }

  // Tile basics.
  if (map.tiles.length < rules.tiles.min || map.tiles.length > rules.tiles.max) {
    errors.push(`tiles: must contain ${rules.tiles.min}–${rules.tiles.max} tiles`);
  }
  const tileIds = new Set<string>();
  const coordinates = new Set<string>();
  let bankCount = 0;
  let ventureCount = 0;
  let brokerCount = 0;
  let arcadeCount = 0;
  const suitCounts: Record<Suit, number> = { spade: 0, heart: 0, diamond: 0, club: 0 };

  for (const tile of map.tiles) {
    if (!tile.id.trim()) errors.push(`tiles: tile id must not be empty`);
    if (tileIds.has(tile.id)) errors.push(`tiles: duplicate tile id "${tile.id}"`);
    tileIds.add(tile.id);
    const coordinate = `${tile.x},${tile.y}`;
    if (coordinates.has(coordinate)) errors.push(`tiles: duplicate coordinate (${coordinate})`);
    coordinates.add(coordinate);
    if (
      tile.x < 0 ||
      tile.x >= rules.tiles.gridWidth ||
      tile.y < 0 ||
      tile.y >= rules.tiles.gridHeight ||
      !Number.isInteger(tile.x) ||
      !Number.isInteger(tile.y)
    ) {
      errors.push(`tiles.${tile.id}: coordinates must be integers inside the 16 × 12 grid`);
    }
    if (tile.type === "bank") bankCount += 1;
    if (tile.type === "venture") ventureCount += 1;
    if (tile.type === "broker") brokerCount += 1;
    if (tile.type === "arcade") arcadeCount += 1;
    if (tile.type === "suit" && tile.suit) suitCounts[tile.suit] += 1;
  }
  if (bankCount !== 1) errors.push(`tiles: exactly one Bank is required (found ${bankCount})`);
  if (ventureCount < rules.tiles.minVentures) {
    errors.push(`tiles: at least ${rules.tiles.minVentures} Venture tiles are required`);
  }
  if (brokerCount < rules.tiles.minBrokers) {
    errors.push(`tiles: at least ${rules.tiles.minBrokers} Broker tile is required`);
  }
  if (arcadeCount < rules.arcade.minPerBoard) {
    errors.push(`tiles: at least ${rules.arcade.minPerBoard} Arcade tile is required`);
  }
  if (arcadeCount > rules.arcade.maxPerBoard) {
    errors.push(`tiles: at most ${rules.arcade.maxPerBoard} Arcade tiles are allowed`);
  }
  for (const suit of SUIT_ORDER) {
    if (suitCounts[suit] < 1) errors.push(`tiles: at least one ${suit} suit tile is required`);
  }

  // Districts.
  if (map.districts.length < rules.districts.min || map.districts.length > rules.districts.max) {
    errors.push(`districts: must contain ${rules.districts.min}–${rules.districts.max} districts`);
  }
  const districtIds = new Set<string>();
  const stockRange = rules.districts.baseStockPrice;
  for (const district of map.districts) {
    if (!district.id.trim()) errors.push("districts: district id must not be empty");
    if (districtIds.has(district.id)) errors.push(`districts: duplicate district id "${district.id}"`);
    districtIds.add(district.id);
    if (!district.name.trim()) errors.push(`districts.${district.id}: name must not be empty`);
    if (!(DISTRICT_PALETTE_HEX as readonly string[]).includes(district.color)) {
      errors.push(
        `districts.${district.id}: color "${district.color}" is not in the accessible district palette`,
      );
    }
    if (
      district.baseStockPrice < stockRange.min ||
      district.baseStockPrice > stockRange.max ||
      !isMultipleOf(district.baseStockPrice, stockRange.step)
    ) {
      errors.push(
        `districts.${district.id}: baseStockPrice must be ${stockRange.min}–${stockRange.max} in steps of ${stockRange.step}`,
      );
    }
  }

  // Shops, vacant plots, and per-type fields. Plots count as property slots in a district.
  const shopNames = new Set<string>();
  const shopCounts = new Map<string, number>();
  const shopPrice = rules.shop.basePrice;
  const shopFee = rules.shop.baseFee;

  for (const tile of map.tiles) {
    const where = `tiles.${tile.id || "(unnamed)"}`;
    const hasDistrict = tile.districtId !== undefined;
    const hasShop = tile.shop !== undefined;
    const hasSuit = tile.suit !== undefined;
    const hasWarp = tile.warpTo !== undefined;

    if (tile.type === "shop") {
      if (!hasDistrict) errors.push(`${where}: shop tiles need districtId`);
      if (!hasShop) errors.push(`${where}: shop tiles need shop data`);
      if (hasSuit) errors.push(`${where}: shop tiles must not set suit`);
      if (hasWarp) errors.push(`${where}: shop tiles must not set warpTo`);
      if (tile.districtId !== undefined) {
        if (!districtIds.has(tile.districtId)) {
          errors.push(`${where}: districtId "${tile.districtId}" does not exist`);
        } else {
          shopCounts.set(tile.districtId, (shopCounts.get(tile.districtId) ?? 0) + 1);
        }
      }
      if (tile.shop) {
        const shopName = tile.shop.name.trim();
        if (!shopName) {
          errors.push(`${where}: shop name must not be empty`);
        } else if (shopNames.has(shopName)) {
          errors.push(`${where}: duplicate shop name "${shopName}"`);
        } else {
          shopNames.add(shopName);
        }
        if (
          tile.shop.basePrice < shopPrice.min ||
          tile.shop.basePrice > shopPrice.max ||
          !isMultipleOf(tile.shop.basePrice, shopPrice.step)
        ) {
          errors.push(
            `${where}: shop basePrice must be ${shopPrice.min}–${shopPrice.max} in steps of ${shopPrice.step}`,
          );
        }
        if (
          tile.shop.baseFee < shopFee.min ||
          tile.shop.baseFee > shopFee.max ||
          !isMultipleOf(tile.shop.baseFee, shopFee.step)
        ) {
          errors.push(
            `${where}: shop baseFee must be ${shopFee.min}–${shopFee.max} in steps of ${shopFee.step}`,
          );
        }
      }
    } else if (tile.type === "plot") {
      if (!hasDistrict) errors.push(`${where}: plot tiles need districtId`);
      if (hasShop) errors.push(`${where}: plot tiles must not set shop`);
      if (hasSuit) errors.push(`${where}: plot tiles must not set suit`);
      if (hasWarp) errors.push(`${where}: plot tiles must not set warpTo`);
      if (tile.districtId !== undefined) {
        if (!districtIds.has(tile.districtId)) {
          errors.push(`${where}: districtId "${tile.districtId}" does not exist`);
        } else {
          shopCounts.set(tile.districtId, (shopCounts.get(tile.districtId) ?? 0) + 1);
        }
      }
    } else if (tile.type === "suit") {
      if (!hasSuit) errors.push(`${where}: suit tiles need suit`);
      if (hasDistrict) errors.push(`${where}: suit tiles must not set districtId`);
      if (hasShop) errors.push(`${where}: suit tiles must not set shop`);
      if (hasWarp) errors.push(`${where}: suit tiles must not set warpTo`);
    } else if (tile.type === "warp") {
      if (!hasWarp) errors.push(`${where}: warp tiles need warpTo`);
      if (hasDistrict) errors.push(`${where}: warp tiles must not set districtId`);
      if (hasShop) errors.push(`${where}: warp tiles must not set shop`);
      if (hasSuit) errors.push(`${where}: warp tiles must not set suit`);
    } else {
      if (hasDistrict) errors.push(`${where}: ${tile.type} tiles must not set districtId`);
      if (hasShop) errors.push(`${where}: ${tile.type} tiles must not set shop`);
      if (hasSuit) errors.push(`${where}: ${tile.type} tiles must not set suit`);
      if (hasWarp) errors.push(`${where}: ${tile.type} tiles must not set warpTo`);
    }
  }

  for (const district of map.districts) {
    if (!district.id.trim()) continue;
    const count = shopCounts.get(district.id) ?? 0;
    if (count < rules.districts.minShops || count > rules.districts.maxShops) {
      errors.push(
        `districts.${district.id}: must have ${rules.districts.minShops}–${rules.districts.maxShops} shops (found ${count})`,
      );
    }
  }

  // Exits and warp links.
  for (const tile of map.tiles) {
    const where = `tiles.${tile.id || "(unnamed)"}`;
    if (tile.exits.length < rules.tiles.minExits || tile.exits.length > rules.tiles.maxExits) {
      errors.push(`${where}: must have ${rules.tiles.minExits}–${rules.tiles.maxExits} exits`);
    }
    const seenExits = new Set<string>();
    for (const exit of tile.exits) {
      if (exit === tile.id) errors.push(`${where}: exit must not point to itself`);
      if (seenExits.has(exit)) errors.push(`${where}: duplicate exit "${exit}"`);
      seenExits.add(exit);
      if (!tileIds.has(exit)) errors.push(`${where}: exit "${exit}" does not exist`);
    }
    if (tile.type === "warp" && tile.warpTo !== undefined) {
      if (!tileIds.has(tile.warpTo)) {
        errors.push(`${where}: warpTo "${tile.warpTo}" does not exist`);
      } else {
        const target = map.tiles.find((candidate) => candidate.id === tile.warpTo);
        if (target && target.type === "warp") {
          errors.push(`${where}: warpTo must not target another warp tile`);
        }
      }
    }
  }

  // Reachability, counting normal exits and warp links.
  const bank = map.tiles.find((tile) => tile.type === "bank");
  if (bank) {
    const forward = new Map<string, string[]>();
    const reverse = new Map<string, string[]>();
    for (const tile of map.tiles) {
      const links = [...tile.exits];
      if (tile.type === "warp" && tile.warpTo && tileIds.has(tile.warpTo)) links.push(tile.warpTo);
      forward.set(tile.id, links.filter((id) => tileIds.has(id)));
      for (const link of links) {
        if (!tileIds.has(link)) continue;
        const incoming = reverse.get(link) ?? [];
        incoming.push(tile.id);
        reverse.set(link, incoming);
      }
    }
    const reachableFromBank = new Set<string>();
    const stack = [bank.id];
    while (stack.length > 0) {
      const current = stack.pop() as string;
      if (reachableFromBank.has(current)) continue;
      reachableFromBank.add(current);
      for (const next of forward.get(current) ?? []) {
        if (!reachableFromBank.has(next)) stack.push(next);
      }
    }
    for (const tile of map.tiles) {
      if (!reachableFromBank.has(tile.id)) {
        errors.push(`tiles.${tile.id}: is not reachable from the Bank`);
      }
    }
    const canReachBank = new Set<string>();
    stack.push(bank.id);
    while (stack.length > 0) {
      const current = stack.pop() as string;
      if (canReachBank.has(current)) continue;
      canReachBank.add(current);
      for (const next of reverse.get(current) ?? []) {
        if (!canReachBank.has(next)) stack.push(next);
      }
    }
    for (const tile of map.tiles) {
      if (!canReachBank.has(tile.id)) {
        errors.push(`tiles.${tile.id}: the Bank is not reachable from this tile`);
      }
    }
  }

  return errors;
}

import clockworkHeights from "./boards/clockwork-heights.json";
import hearthlightRow from "./boards/hearthlight-row.json";
import moonpetalOrchard from "./boards/moonpetal-orchard.json";
import saffronDocks from "./boards/saffron-docks.json";
import type { BoardMap } from "./schemas";
import { validateBoard } from "./validateBoard";

function loadBoard(raw: unknown, fileName: string): BoardMap {
  const errors = validateBoard(raw);
  if (errors.length > 0) {
    throw new Error(`Built-in board ${fileName} is invalid:\n${errors.join("\n")}`);
  }
  return raw as BoardMap;
}

/** Four original built-in boards, in display order. All are validated when this module loads. */
export const BUILT_IN_BOARDS: readonly BoardMap[] = [
  loadBoard(hearthlightRow, "hearthlight-row.json"),
  loadBoard(saffronDocks, "saffron-docks.json"),
  loadBoard(moonpetalOrchard, "moonpetal-orchard.json"),
  loadBoard(clockworkHeights, "clockwork-heights.json"),
];

export function getBuiltInBoard(id: string): BoardMap | undefined {
  return BUILT_IN_BOARDS.find((board) => board.id === id);
}

export function requireBuiltInBoard(id: string): BoardMap {
  const board = getBuiltInBoard(id);
  if (!board) throw new Error(`Unknown built-in board "${id}"`);
  return board;
}

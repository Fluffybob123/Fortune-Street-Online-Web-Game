import {
  describeTile,
  findTile,
  type ArcadePending,
  type ArcadeStage,
  type GameAction,
  type PublicGameView,
} from "@fortune-avenue/engine";
import {
  ARCADE_GAME_LABELS,
  DART_OF_GOLD_ITEMS,
  DART_OF_GOLD_ITEM_META,
  GAME_RULES,
  MEMORY_BLOCK_PRIZES,
  MEMORY_BLOCK_PRIZE_META,
  ROUND_BLOCK_SYMBOLS,
  ROUND_BLOCK_SYMBOL_META,
  SLIME_LANES,
  type BoardTile,
  type RoundBlockSymbol,
} from "@fortune-avenue/shared";
import { Modal } from "../ui/Modal";
import { TileTypeIcon } from "../art/Glyphs";
import { SeatMark } from "../art/SeatMark";
import { formatGold } from "../../lib/format";
import { PAlertNote, PropertyDialogHeader, type PropertyDialogProps } from "./PropertyDialogs";

const SYMBOL_COLOR: Record<RoundBlockSymbol, string> = {
  lantern: "#fbe8bd",
  seven: "#fbe5cc",
  suit: "#e8e0f6",
  stock: "#cfe0f5",
  warp: "#dccaf3",
};

function RoundBlockCell({ symbol }: { symbol: RoundBlockSymbol | null }) {
  if (!symbol) {
    return (
      <div className="flex h-16 flex-col items-center justify-center rounded-xl border-2 border-dashed border-ink/25 bg-cream/70 text-ink-soft">
        <span className="font-display text-2xl font-black leading-none">?</span>
      </div>
    );
  }
  const meta = ROUND_BLOCK_SYMBOL_META[symbol];
  return (
    <div
      className="flex h-16 flex-col items-center justify-center rounded-xl border-2 border-ink bg-[#fffaf0] shadow-[1.5px_1.5px_0_rgba(43,37,35,0.55)]"
      style={{ backgroundColor: SYMBOL_COLOR[symbol] }}
      title={meta.rule}
    >
      <span className="font-display text-2xl font-black leading-none">{meta.short}</span>
      <span className="mt-0.5 text-[0.58rem] font-black uppercase tracking-wide">{meta.name}</span>
    </div>
  );
}

function RoundBlockGrid({ rows }: { rows: (RoundBlockSymbol | null)[][] }) {
  return (
    <div className="mx-auto grid w-full max-w-[280px] grid-cols-3 gap-1.5" aria-label="Round the Blocks 3 by 3 grid">
      {rows.flatMap((row, rowIndex) =>
        row.map((symbol, columnIndex) => (
          <RoundBlockCell key={`${rowIndex}-${columnIndex}`} symbol={symbol} />
        )),
      )}
    </div>
  );
}

function stageLabel(stage: ArcadeStage): string {
  switch (stage) {
    case "spin":
      return "Stop 3 rows";
    case "choose":
      return "Pick a block";
    case "dart-item":
      return "First dart";
    case "dart-player":
      return "Second dart";
    case "pick-slime":
      return "Back a slime";
    case "warp":
      return "Warp prize";
    case "result":
      return "Result";
  }
}

function ResultFooter({
  pending,
  seat,
  busy,
  onAction,
}: {
  pending: ArcadePending;
  seat: number;
  busy: boolean;
  onAction: (action: GameAction) => void;
}) {
  const lines = pending.resultLines ?? [];
  return (
    <div className="space-y-3">
      {pending.resultTitle ? (
        <div className="rounded-2xl border-2 border-ink/20 bg-[#fffaf0] px-3.5 py-3">
          <p className="eyebrow">Result</p>
          <p className="font-display text-lg font-black leading-tight">{pending.resultTitle}</p>
          {lines.length > 0 ? (
            <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto pr-1 text-xs font-semibold leading-relaxed text-ink-soft">
              {lines.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      <div className="flex justify-end">
        <button
          type="button"
          className="ink-button btn-primary"
          onClick={() => onAction({ type: "arcadeContinue", seat })}
          disabled={busy}
          data-autofocus
        >
          {pending.queue.length > 0 ? "Play next game" : "Continue"}
        </button>
      </div>
    </div>
  );
}

function RoundTheBlocksBody({
  view,
  pending,
  player,
  busy,
  onAction,
}: PropertyDialogProps & { pending: ArcadePending }) {
  const rows = pending.rows ?? [];
  const grid: (RoundBlockSymbol | null)[][] = [0, 1, 2].map((rowIndex) => {
    const row = rows[rowIndex];
    return row ? [...row] : [null, null, null];
  });
  return (
    <div className="space-y-3">
      <PAlertNote>
        Stop three rows. Any of the 8 lines of three matching symbols pays. More than one line can pay. Each symbol uses
        your current level {player.level}.
      </PAlertNote>
      <RoundBlockGrid rows={grid} />
      {pending.stage === "spin" ? (
        <div className="space-y-2">
          <p className="text-center text-xs font-extrabold text-ink-soft">
            Rows stopped: {rows.length} / {GAME_RULES.arcade.roundTheBlocks.rows}
          </p>
          <div className="flex justify-center">
            <button
              type="button"
              className="ink-button btn-primary"
              onClick={() => onAction({ type: "arcadeStop", seat: player.seat })}
              disabled={busy}
              data-autofocus
            >
              Stop row {rows.length + 1}
            </button>
          </div>
        </div>
      ) : null}
      {pending.stage === "warp" ? (
        <div className="space-y-3">
          <div className="rounded-2xl border-2 border-ink/20 bg-[#fffaf0] px-3.5 py-2.5">
            <p className="eyebrow">Prizes</p>
            <ul className="mt-1 space-y-1 text-xs font-semibold leading-relaxed text-ink-soft">
              {(pending.resultLines ?? []).map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          </div>
          <div>
            <p className="eyebrow mb-1.5">Choose a tile to warp to</p>
            <div className="thin-scroll grid max-h-64 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
              <WarpDestinations view={view} seat={player.seat} busy={busy} onAction={onAction} />
            </div>
          </div>
        </div>
      ) : null}
      {pending.stage === "result" ? (
        <ResultFooter pending={pending} seat={player.seat} busy={busy} onAction={onAction} />
      ) : null}
      <details className="rounded-xl border-2 border-ink/15 bg-cream/70 px-3 py-2">
        <summary className="cursor-pointer text-xs font-black">Symbol payouts</summary>
        <ul className="mt-2 space-y-1 text-[0.7rem] font-semibold leading-relaxed text-ink-soft">
          {ROUND_BLOCK_SYMBOLS.map((symbol) => (
            <li key={symbol}>
              <strong>{ROUND_BLOCK_SYMBOL_META[symbol].name}:</strong> {ROUND_BLOCK_SYMBOL_META[symbol].rule}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

function WarpDestinations({
  view,
  seat,
  busy,
  onAction,
}: {
  view: PublicGameView;
  seat: number;
  busy: boolean;
  onAction: (action: GameAction) => void;
}) {
  return (
    <>
      {view.board.tiles.map((tile, index) => (
        <button
          key={tile.id}
          type="button"
          className="rounded-xl border-2 border-ink/25 bg-[#fffaf0] px-2.5 py-1.5 text-left text-xs font-extrabold hover:border-ink hover:bg-[#f6e8cf] disabled:opacity-50"
          onClick={() => onAction({ type: "arcadeWarp", seat, destination: tile.id })}
          disabled={busy}
          data-autofocus={index === 0 ? true : undefined}
        >
          {describeTile(view, tile.id)}
        </button>
      ))}
    </>
  );
}

function MemoryBlockBody({
  pending,
  player,
  busy,
  onAction,
}: PropertyDialogProps & { pending: ArcadePending }) {
  if (pending.stage === "choose") {
    const total = GAME_RULES.arcade.memoryBlock.blockCount;
    return (
      <div className="space-y-3">
        <PAlertNote>
          Pick 1 of {total} ? Blocks. The prizes are shuffled in secret before you choose.
        </PAlertNote>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {Array.from({ length: total }, (_, index) => (
            <button
              key={index}
              type="button"
              className="flex h-24 flex-col items-center justify-center rounded-2xl border-2 border-ink bg-[#fffaf0] shadow-[2px_2px_0_rgba(43,37,35,0.55)] transition hover:-translate-y-0.5 hover:bg-[#fbe8bd] disabled:opacity-50"
              onClick={() => onAction({ type: "arcadeChoose", seat: player.seat, choice: index })}
              disabled={busy}
              data-autofocus={index === 0 ? true : undefined}
              aria-label={`Open Memory Block ${index + 1}`}
            >
              <span className="font-display text-4xl font-black leading-none">?</span>
              <span className="mt-1 text-[0.65rem] font-black uppercase tracking-wider text-ink-soft">Block {index + 1}</span>
            </button>
          ))}
        </div>
        <details className="rounded-xl border-2 border-ink/15 bg-cream/70 px-3 py-2">
          <summary className="cursor-pointer text-xs font-black">Possible prizes</summary>
          <ul className="mt-2 space-y-1 text-[0.7rem] font-semibold leading-relaxed text-ink-soft">
            {MEMORY_BLOCK_PRIZES.map((prize) => (
              <li key={prize}>
                <strong>{MEMORY_BLOCK_PRIZE_META[prize].name}:</strong> {MEMORY_BLOCK_PRIZE_META[prize].rule}
              </li>
            ))}
          </ul>
        </details>
      </div>
    );
  }
  const chosen = pending.chosenBlock ?? 0;
  return (
    <div className="space-y-3">
      <div className="mx-auto flex h-24 w-36 flex-col items-center justify-center rounded-2xl border-2 border-ink bg-[#fbe8bd] shadow-[2px_2px_0_rgba(43,37,35,0.55)]">
        <span className="text-[0.6rem] font-black uppercase tracking-wider text-ink-soft">Block {chosen + 1}</span>
        <span className="font-display text-5xl font-black leading-none">?</span>
      </div>
      <ResultFooter pending={pending} seat={player.seat} busy={busy} onAction={onAction} />
    </div>
  );
}

function DartOfGoldBody({
  pending,
  player,
  busy,
  onAction,
  view,
}: PropertyDialogProps & { pending: ArcadePending }) {
  const item = pending.dartItem ? DART_OF_GOLD_ITEM_META[pending.dartItem] : null;
  if (pending.stage === "result") {
    return <ResultFooter pending={pending} seat={player.seat} busy={busy} onAction={onAction} />;
  }
  return (
    <div className="space-y-3">
      <PAlertNote>
        {pending.stage === "dart-item"
          ? "Throw the first dart to pick a random item. The second dart picks the player who receives it, or everyone."
          : "Throw the second dart. It picks one solvent player or everyone at random."}
      </PAlertNote>
      {item ? (
        <div className="rounded-2xl border-2 border-ink/20 bg-[#fffaf0] px-3.5 py-3">
          <p className="eyebrow">First dart hit</p>
          <p className="font-display text-xl font-black leading-tight">{item.name}</p>
          <p className="mt-1 text-xs font-bold text-ink-soft">{item.rule}</p>
        </div>
      ) : null}
      {pending.stage === "dart-player" ? (
        <div className="rounded-2xl border-2 border-ink/15 bg-cream/70 px-3.5 py-2.5">
          <p className="eyebrow">Second dart targets</p>
          <p className="text-xs font-bold leading-relaxed text-ink-soft">
            One of {view.players.filter((candidate) => !candidate.bankrupt).length} solvent players, or everyone.
            Each recipient uses their own level for gold prizes.
          </p>
        </div>
      ) : (
        <details className="rounded-xl border-2 border-ink/15 bg-cream/70 px-3 py-2" open>
          <summary className="cursor-pointer text-xs font-black">Possible items</summary>
          <ul className="mt-2 space-y-1 text-[0.7rem] font-semibold leading-relaxed text-ink-soft">
            {DART_OF_GOLD_ITEMS.map((itemId) => (
              <li key={itemId}>
                <strong>{DART_OF_GOLD_ITEM_META[itemId].name}:</strong> {DART_OF_GOLD_ITEM_META[itemId].rule}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="flex justify-end">
        <button
          type="button"
          className="ink-button btn-primary"
          onClick={() => onAction({ type: "arcadeThrow", seat: player.seat })}
          disabled={busy}
          data-autofocus
        >
          {pending.stage === "dart-item" ? "Throw first dart" : "Throw second dart"}
        </button>
      </div>
    </div>
  );
}

function SlurpodromeBody({
  pending,
  player,
  busy,
  onAction,
  view,
}: PropertyDialogProps & { pending: ArcadePending }) {
  const picks = pending.slimePicks ?? [];
  const picksBySlime = new Map<number, number>();
  picks.forEach((slime, seat) => {
    if (slime !== null && slime !== undefined) picksBySlime.set(slime, seat);
  });
  const lander = view.players[pending.turnSeat];
  if (pending.stage === "pick-slime") {
    return (
      <div className="space-y-3">
        <PAlertNote>
          {player.name}, choose a slime for this race. Players choose in turn order starting with {" "}
          {lander?.name ?? "the lander"}. Chest counts are visible before you pick.
        </PAlertNote>
        <div className="grid gap-2 sm:grid-cols-2">
          {SLIME_LANES.map((lane, index) => {
            const chests = pending.slimeChests?.[index] ?? 0;
            const takenBySeat = picksBySlime.get(index);
            const takenBy = takenBySeat !== undefined ? view.players[takenBySeat] : undefined;
            const canPick = takenBySeat === undefined && pending.slimeChoosers?.[pending.slimeChooserIndex ?? 0] === player.seat;
            return (
              <button
                key={lane.id}
                type="button"
                className="flex items-center gap-2.5 rounded-2xl border-2 border-ink/30 bg-[#fffaf0] px-3 py-2 text-left transition hover:border-ink hover:bg-[#f6e8cf] disabled:cursor-default disabled:opacity-65 disabled:hover:border-ink/30 disabled:hover:bg-[#fffaf0]"
                onClick={() => onAction({ type: "arcadeChoose", seat: player.seat, choice: index })}
                disabled={!canPick || busy}
                data-autofocus={canPick && picksBySlime.size === 0 ? true : undefined}
              >
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-ink text-lg font-black text-white"
                  style={{ backgroundColor: lane.color }}
                  aria-hidden="true"
                >
                  {lane.glyph}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-base font-black leading-tight">{lane.name}</span>
                  <span className="block text-[0.7rem] font-extrabold text-ink-soft">
                    {chests} coin chest{chests === 1 ? "" : "s"}
                  </span>
                </span>
                {takenBy ? (
                  <span className="inline-flex items-center gap-1 text-[0.65rem] font-black">
                    <SeatMark seat={takenBy.seat} size={13} title="" />
                    {takenBy.name.split(" ")[0]}
                  </span>
                ) : (
                  <span className="text-[0.65rem] font-black uppercase tracking-wider text-fern">Choose</span>
                )}
              </button>
            );
          })}
        </div>
        <div className="rounded-2xl border-2 border-ink/15 bg-cream/70 px-3.5 py-2.5 text-xs font-bold leading-relaxed text-ink-soft">
          Each coin chest your slime collects pays you {formatGold(GAME_RULES.arcade.slurpodrome.chestGold)}. The backer of
          the winning slime gets {formatGold(GAME_RULES.arcade.slurpodrome.winnerGoldPerLevel)} × their level. A knocked-out
          slime keeps the coins it already collected.
        </div>
      </div>
    );
  }
  const race = pending.race;
  const slimeResults = race?.slimes ?? [];
  return (
    <div className="space-y-3">
      {race ? (
        <div className="rounded-2xl border-2 border-ink/20 bg-[#fffaf0] p-3">
          <p className="eyebrow mb-2">Race results</p>
          <div className="thin-scroll max-h-56 overflow-y-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-ink/20 text-[0.6rem] font-black uppercase tracking-wider text-ink-soft">
                  <th scope="col" className="py-1 pr-2">Slime</th>
                  <th scope="col" className="py-1 pr-2">Backer</th>
                  <th scope="col" className="py-1 pr-2">Chests</th>
                  <th scope="col" className="py-1 pr-2">Coins</th>
                  <th scope="col" className="py-1">Finish</th>
                </tr>
              </thead>
              <tbody>
                {slimeResults.map((result) => {
                  const lane = SLIME_LANES[result.slime];
                  const backerSeat = picks.findIndex((pick) => pick === result.slime);
                  const backer = backerSeat >= 0 ? view.players[backerSeat] : undefined;
                  return (
                    <tr key={result.slime} className="border-b border-ink/10 last:border-b-0">
                      <th scope="row" className="py-1.5 pr-2 font-extrabold">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-ink text-[0.55rem] font-black text-white"
                            style={{ backgroundColor: lane?.color }}
                            aria-hidden="true"
                          >
                            {lane?.glyph}
                          </span>
                          {lane?.name ?? `Slime ${result.slime + 1}`}
                        </span>
                      </th>
                      <td className="py-1.5 pr-2 font-semibold text-ink-soft">
                        {backer ? (
                          <span className="inline-flex items-center gap-1">
                            <SeatMark seat={backer.seat} size={12} title="" />
                            {backer.name.split(" ")[0]}
                          </span>
                        ) : (
                          "No backer"
                        )}
                      </td>
                      <td className="tab-num py-1.5 pr-2 font-bold">{result.chests}</td>
                      <td className="tab-num py-1.5 pr-2 font-bold">{result.coins}</td>
                      <td className="py-1.5 font-extrabold">
                        {result.winner ? (
                          <span className="text-[#1f6039]">Winner</span>
                        ) : result.knockedOut ? (
                          <span className="text-[#7a2b1c]">Knocked out</span>
                        ) : (
                          <span className="text-ink-soft">
                            {result.progress} / {GAME_RULES.arcade.slurpodrome.trackLength}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
      <ResultFooter pending={pending} seat={player.seat} busy={busy} onAction={onAction} />
    </div>
  );
}

export function ArcadeDialog({
  view,
  player,
  pending,
  busy,
  onAction,
}: PropertyDialogProps & { pending: ArcadePending }) {
  const titleId = "arcade-title";
  const lander = view.players[pending.turnSeat] ?? player;
  const tile = pending.arcadeTileId ? findTile(view.board, pending.arcadeTileId) : undefined;
  const iconTile: BoardTile = tile ?? { id: "arcade-minigame", type: "arcade", x: 0, y: 0, exits: [] };
  const isChoosingSlime =
    pending.game === "slurpodrome" && pending.stage === "pick-slime" && player.seat !== pending.turnSeat;

  return (
    <Modal labelledBy={titleId} panelClassName="max-w-xl overflow-hidden">
      <PropertyDialogHeader
        titleId={titleId}
        eyebrow={`Arcade${pending.cardTitle ? ` · ${pending.cardTitle}` : ""} · ${stageLabel(pending.stage)}`}
        title={ARCADE_GAME_LABELS[pending.game]}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>
              Lander: {lander.name} · Level {lander.level}
            </span>
            {isChoosingSlime ? <span className="font-black text-ink">Now choosing: {player.name}</span> : null}
          </span>
        }
        player={player}
        icon={
          <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-2 border-ink bg-cream shadow-ink-sm">
            <TileTypeIcon tile={iconTile} className="h-8 w-8" />
          </span>
        }
      />
      <div className="thin-scroll max-h-[72vh] space-y-3 overflow-y-auto p-4">
        {pending.game === "roundTheBlocks" ? (
          <RoundTheBlocksBody view={view} player={player} pending={pending} busy={busy} onAction={onAction} />
        ) : null}
        {pending.game === "memoryBlock" ? (
          <MemoryBlockBody view={view} player={player} pending={pending} busy={busy} onAction={onAction} />
        ) : null}
        {pending.game === "dartOfGold" ? (
          <DartOfGoldBody view={view} player={player} pending={pending} busy={busy} onAction={onAction} />
        ) : null}
        {pending.game === "slurpodrome" ? (
          <SlurpodromeBody view={view} player={player} pending={pending} busy={busy} onAction={onAction} />
        ) : null}
      </div>
    </Modal>
  );
}

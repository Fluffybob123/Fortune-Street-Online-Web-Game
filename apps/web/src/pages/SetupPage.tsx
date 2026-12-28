import { useMemo, useState, type CSSProperties } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  BUILT_IN_BOARDS,
  GAME_RULES,
  STARTER_CHARACTERS,
  getBuiltInBoard,
  getSeatDefinition,
  type CpuDifficulty,
  type GameConfig,
  type SeatController,
} from "@fortune-avenue/shared";
import {
  CPU_DIFFICULTIES,
  configFromDraft,
  defaultSetupDraft,
  freshSeed,
  growSeats,
  validateSetupDraft,
  type SetupDraft,
  type SetupSeatDraft,
} from "../lib/setup";
import { useGameStore } from "../store/gameStore";
import { characterForId } from "../lib/characters";
import { controllerLabel, formatGold, formatNumber } from "../lib/format";
import { SiteFooter, SiteHeader } from "../components/ui/SiteHeader";
import { Modal } from "../components/ui/Modal";
import { Avatar } from "../components/art/Avatar";
import { BoardThumbnail } from "../components/art/BoardThumbnail";
import { DistrictEmblem, hexToRgba } from "../components/art/Glyphs";
import { SeatMark } from "../components/art/SeatMark";

function initialDraft(boardParam: string | null): SetupDraft {
  const stored = useGameStore.getState().setupDraft;
  const base: SetupDraft = stored
    ? { ...stored, seats: stored.seats.map((seat) => ({ ...seat })) }
    : defaultSetupDraft();
  const board = boardParam ? getBuiltInBoard(boardParam) : undefined;
  if (board) {
    base.boardId = board.id;
    base.startingCash = board.startingCash;
    base.targetNetWorth = board.targetNetWorth;
  }
  return base;
}

function GoldRangeSetting({
  id,
  label,
  help,
  value,
  min,
  max,
  step,
  onChange,
}: {
  id: string;
  label: string;
  help: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  const progress = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  const setValue = (next: number) => {
    const clamped = Math.max(min, Math.min(max, next));
    onChange(Math.round((clamped - min) / step) * step + min);
  };
  const helpId = `${id}-help`;

  return (
    <div>
      <div className="flex items-start justify-between gap-2">
        <label htmlFor={id} className="field-label">
          {label}
        </label>
        <span className="tab-num -mt-1 rounded-lg border-2 border-ink bg-[#f6d88f] px-2 py-0.5 text-sm font-black shadow-[1.5px_1.5px_0_rgba(43,37,35,0.55)]">
          {formatGold(value)}
        </span>
      </div>
      <p id={helpId} className="mb-2 text-xs font-bold leading-snug text-ink-soft">
        {help}
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="stepper-button"
          onClick={() => setValue(value - step)}
          disabled={value <= min}
          aria-label={`Decrease ${label} by ${formatNumber(step)} gold`}
        >
          −
        </button>
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          className="story-range min-w-0 flex-1"
          style={{ "--range-progress": `${progress}%` } as CSSProperties}
          aria-describedby={helpId}
          aria-valuetext={formatGold(value)}
        />
        <button
          type="button"
          className="stepper-button"
          onClick={() => setValue(value + step)}
          disabled={value >= max}
          aria-label={`Increase ${label} by ${formatNumber(step)} gold`}
        >
          +
        </button>
      </div>
      <div className="mt-1 flex items-center justify-between text-[0.65rem] font-extrabold text-ink-soft">
        <span>{formatGold(min)}</span>
        <span className="hidden sm:inline">Steps of {formatNumber(step)} G</span>
        <span>{formatGold(max)}</span>
      </div>
    </div>
  );
}

export function SetupPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const game = useGameStore((state) => state.game);
  const startGame = useGameStore((state) => state.startGame);
  const setSetupDraft = useGameStore((state) => state.setSetupDraft);

  const [draft, setDraft] = useState<SetupDraft>(() => initialDraft(searchParams.get("board")));
  const [startError, setStartError] = useState<string | null>(null);
  const [pendingStart, setPendingStart] = useState<GameConfig | null>(null);

  const board = getBuiltInBoard(draft.boardId) ?? BUILT_IN_BOARDS[0]!;
  const errors = useMemo(() => validateSetupDraft(draft), [draft]);
  const existingInProgress = game !== null && game.phase !== "gameOver";
  const cashRule = GAME_RULES.startingCash;
  const targetRule = GAME_RULES.targetNetWorth;

  const updateDraft = (next: SetupDraft) => {
    setDraft(next);
    setSetupDraft(next);
    setStartError(null);
  };

  const selectBoard = (boardId: string) => {
    const chosen = getBuiltInBoard(boardId);
    if (!chosen) return;
    updateDraft({
      ...draft,
      boardId: chosen.id,
      startingCash: chosen.startingCash,
      targetNetWorth: chosen.targetNetWorth,
    });
  };

  const setSeatCount = (count: number) => {
    updateDraft({ ...draft, seats: growSeats(draft.seats, count) });
  };

  const updateSeat = (index: number, patch: Partial<SetupSeatDraft>) => {
    updateDraft({
      ...draft,
      seats: draft.seats.map((seat, seatIndex) => (seatIndex === index ? { ...seat, ...patch } : seat)),
    });
  };

  const selectCharacter = (index: number, characterId: string) => {
    const takenByOther = draft.seats.some((seat, seatIndex) => seatIndex !== index && seat.characterId === characterId);
    if (takenByOther) return;
    updateSeat(index, { characterId });
  };

  const launch = (config: GameConfig) => {
    try {
      startGame(config);
      navigate("/game");
    } catch (error) {
      setPendingStart(null);
      setStartError(error instanceof Error ? error.message : "Could not start the game. Check your setup and try again.");
    }
  };

  const handleStart = () => {
    setStartError(null);
    if (errors.length > 0) return;
    const config = configFromDraft(draft, freshSeed());
    if (existingInProgress) {
      setPendingStart(config);
      return;
    }
    launch(config);
  };

  const humanCount = draft.seats.filter((seat) => seat.controller === "human").length;
  const cpuCount = draft.seats.length - humanCount;
  const selectedBoardColor = board.districts[0]?.color ?? "#9a5b17";

  return (
    <div className="min-h-screen">
      <SiteHeader resumeAvailable={!!game} />

      <main className="mx-auto max-w-[1400px] px-3 py-4 sm:px-4 sm:py-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="eyebrow">Local Setup</p>
            <h1 className="mt-0.5 font-display text-3xl font-black leading-[1.02] tracking-tight sm:text-4xl">
              Set the table
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm font-semibold leading-relaxed text-ink-soft">
              Pick an avenue, choose 2–4 starter characters, and decide who is human or CPU. Everything stays on this
              device and saves after each turn.
            </p>
          </div>
          <Link to="/" className="link-underline inline-flex w-fit items-center gap-1.5 text-sm">
            <span aria-hidden="true">←</span> Back to home
          </Link>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-5">
            {/* ---------------------------------------------------- Board picker */}
            <section aria-labelledby="choose-board-heading">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="eyebrow">Step 1</p>
                  <h2 id="choose-board-heading" className="font-display text-xl font-black leading-tight sm:text-2xl">
                    Choose a board
                  </h2>
                </div>
                <span className="chip hidden sm:inline-flex">4 built-in boards</span>
              </div>

              <div className="mt-3 grid gap-3 md:grid-cols-2" role="group" aria-label="Built-in boards">
                {BUILT_IN_BOARDS.map((candidate) => {
                  const selected = candidate.id === draft.boardId;
                  const shopCount = candidate.tiles.filter((tile) => tile.type === "shop").length;
                  const accent = candidate.districts[0]?.color ?? "#9a5b17";
                  return (
                    <button
                      key={candidate.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => selectBoard(candidate.id)}
                      className={`parchment-card group relative flex h-full flex-col overflow-hidden rounded-xl border-2 p-2.5 text-left transition duration-150 ${
                        selected
                          ? "-translate-y-0.5 border-ink bg-[#fffaf0]"
                          : "border-ink/25 bg-cream/75 hover:-translate-y-0.5 hover:border-ink/70 hover:bg-cream"
                      }`}
                      style={
                        selected
                          ? { boxShadow: `0 0 0 3px ${hexToRgba(accent, 0.4)}, 5px 5px 0 0 #2b2523` }
                          : undefined
                      }
                    >
                      <div className="relative">
                        <BoardThumbnail board={candidate} />
                        <span
                          className={`absolute right-2 top-2 inline-flex items-center gap-1 rounded-full border-2 border-ink px-2 py-0.5 text-[0.62rem] font-black uppercase tracking-wider shadow-ink-sm ${
                            selected ? "bg-marigold text-ink" : "bg-cream/95 text-ink-soft"
                          }`}
                        >
                          {selected ? (
                            <>
                              <CheckIcon /> Selected
                            </>
                          ) : (
                            "Choose"
                          )}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-1 flex-col">
                        <p className="text-[0.62rem] font-black uppercase tracking-[0.16em]" style={{ color: accent }}>
                          {candidate.theme}
                        </p>
                        <h3 className="mt-0.5 font-display text-lg font-black leading-tight">{candidate.name}</h3>
                        <p className="mt-1 text-xs font-semibold leading-snug text-ink-soft">
                          {candidate.description}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <span className="chip">{candidate.tiles.length} tiles</span>
                          <span className="chip">{candidate.districts.length} districts</span>
                          <span className="chip">{shopCount} shops</span>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5" aria-label={`${candidate.name} districts`}>
                          {candidate.districts.map((district) => (
                            <span
                              key={district.id}
                              className="inline-flex items-center gap-1 text-[0.65rem] font-extrabold text-ink-soft"
                              title={district.name}
                            >
                              <DistrictEmblem color={district.color} size={15} title="" />
                              {district.name}
                            </span>
                          ))}
                        </div>
                        <p className="mt-2 border-t border-dashed border-ink/15 pt-1.5 text-[0.66rem] font-extrabold text-ink-soft">
                          Board defaults: {formatGold(candidate.startingCash)} start · {formatGold(candidate.targetNetWorth)} target
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* ---------------------------------------------------- Seats */}
            <section aria-labelledby="choose-seats-heading">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="eyebrow">Step 2</p>
                  <h2 id="choose-seats-heading" className="font-display text-xl font-black leading-tight sm:text-2xl">
                    Choose your players
                  </h2>
                </div>
                <div role="group" aria-label="Number of seats" className="flex items-center gap-2">
                  <span className="field-label mb-0">Seats</span>
                  <div className="flex rounded-full border-2 border-ink bg-cream p-1 shadow-ink-sm">
                    {[2, 3, 4].map((count) => {
                      const active = draft.seats.length === count;
                      return (
                        <button
                          key={count}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setSeatCount(count)}
                          className={`h-8 w-10 rounded-full text-sm font-black transition ${
                            active ? "bg-ink text-cream" : "text-ink hover:bg-[#f4ead5]"
                          }`}
                        >
                          {count}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
              <p className="mt-1.5 text-[0.7rem] font-bold text-ink-soft">
                Every seat needs a different starter character. Turn order follows seat numbers in a circle; the starting
                seat is chosen by the seeded roll when the game begins.
              </p>

              <div className="mt-3 space-y-3">
                {draft.seats.map((seat, index) => {
                  const seatDef = getSeatDefinition(index);
                  const character = characterForId(seat.characterId);
                  return (
                    <article
                      key={index}
                      aria-label={`Seat ${index + 1} setup`}
                      className="rounded-xl border-2 border-ink/25 bg-cream p-3 shadow-story transition"
                      style={{ borderLeftColor: seatDef.color, borderLeftWidth: "8px" }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <SeatMark seat={index} size={30} />
                          <div>
                            <h3 className="font-display text-xl font-black leading-none">
                              Seat {index + 1}{" "}
                              <span className="text-base font-extrabold text-ink-soft">
                                · {seatDef.label} {seatDef.glyph}
                              </span>
                            </h3>
                            <p className="mt-1 text-[0.68rem] font-extrabold text-ink-soft">
                              {character.name} · {controllerLabel(seat.controller, seat.controller === "cpu" ? seat.difficulty : null)}
                            </p>
                          </div>
                        </div>
                        {seat.controller === "human" ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-ink/25 bg-[#e4f0de] px-2.5 py-1 text-[0.68rem] font-extrabold text-[#1f6039]">
                            <HumanIcon /> Person at this screen
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-ink/25 bg-sky px-2.5 py-1 text-[0.68rem] font-extrabold text-harbor">
                            <CpuIcon /> CPU rival · {seat.difficulty}
                          </span>
                        )}
                      </div>

                      <div className="mt-2 grid gap-3 lg:grid-cols-[1.2fr_1fr]">
                        <div>
                          <p className="field-label" id={`seat-${index}-character-label`}>
                            Starter character
                          </p>
                          <div
                            className="grid grid-cols-2 gap-2"
                            role="group"
                            aria-labelledby={`seat-${index}-character-label`}
                          >
                            {STARTER_CHARACTERS.map((starter) => {
                              const selected = seat.characterId === starter.id;
                              const takenIndex = draft.seats.findIndex(
                                (otherSeat, otherIndex) => otherIndex !== index && otherSeat.characterId === starter.id,
                              );
                              const taken = takenIndex !== -1;
                              return (
                                <button
                                  key={starter.id}
                                  type="button"
                                  aria-pressed={selected}
                                  disabled={taken}
                                  onClick={() => selectCharacter(index, starter.id)}
                                  title={
                                    taken
                                      ? `${starter.character.name} is already in Seat ${takenIndex + 1}.`
                                      : `Choose ${starter.character.name} for Seat ${index + 1}`
                                  }
                                  className={`flex items-center gap-2 rounded-lg border-2 px-1.5 py-1 text-left transition ${
                                    selected
                                      ? "border-ink bg-[#fffaf0] shadow-[2px_2px_0_#2b2523]"
                                      : "border-ink/15 bg-cream/70 hover:border-ink/50 hover:bg-[#fffaf0]"
                                  } disabled:cursor-not-allowed disabled:border-dashed disabled:opacity-40 disabled:hover:bg-cream/70`}
                                >
                                  <Avatar
                                    character={starter.character}
                                    ringColor={selected ? seatDef.color : undefined}
                                    className="h-8 w-8 shrink-0"
                                  />
                                  <span className="min-w-0">
                                    <span className="block truncate text-xs font-black leading-tight">
                                      {starter.character.name}
                                    </span>
                                    <span className="block text-[0.6rem] font-extrabold text-ink-soft">
                                      {taken ? `In Seat ${takenIndex + 1}` : selected ? "Selected" : "Available"}
                                    </span>
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div>
                          <p className="field-label" id={`seat-${index}-controller-label`}>
                            Controller
                          </p>
                          <div
                            className="grid grid-cols-2 gap-1.5 rounded-xl border-2 border-ink/20 bg-[#f3e7d1] p-1"
                            role="group"
                            aria-labelledby={`seat-${index}-controller-label`}
                          >
                            {(["human", "cpu"] as SeatController[]).map((controller) => {
                              const active = seat.controller === controller;
                              return (
                                <button
                                  key={controller}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() => updateSeat(index, { controller })}
                                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg border-2 px-2 py-2 text-xs font-black transition ${
                                    active
                                      ? "border-ink bg-cream text-ink shadow-[2px_2px_0_rgba(43,37,35,0.45)]"
                                      : "border-transparent text-ink-soft hover:bg-cream/60"
                                  }`}
                                >
                                  {controller === "human" ? <HumanIcon /> : <CpuIcon />}
                                  {controller === "human" ? "Human" : "CPU"}
                                </button>
                              );
                            })}
                          </div>

                          {seat.controller === "cpu" ? (
                            <div className="mt-2">
                              <p className="field-label" id={`seat-${index}-difficulty-label`}>
                                CPU difficulty
                              </p>
                              <div
                                className="grid grid-cols-3 gap-1.5"
                                role="group"
                                aria-labelledby={`seat-${index}-difficulty-label`}
                              >
                                {CPU_DIFFICULTIES.map((difficulty) => {
                                  const active = seat.difficulty === difficulty.id;
                                  return (
                                    <button
                                      key={difficulty.id}
                                      type="button"
                                      aria-pressed={active}
                                      title={difficulty.blurb}
                                      onClick={() => updateSeat(index, { difficulty: difficulty.id as CpuDifficulty })}
                                      className={`rounded-xl border-2 px-1.5 py-1.5 text-center transition ${
                                        active
                                          ? "border-ink bg-harbor text-white shadow-[2px_2px_0_#2b2523]"
                                          : "border-ink/20 bg-cream/70 hover:border-ink/60"
                                      }`}
                                    >
                                      <span className="block text-xs font-black leading-none">{difficulty.label}</span>
                                      <span
                                        className={`mt-0.5 block text-[0.56rem] font-bold leading-tight ${
                                          active ? "text-white/85" : "text-ink-soft"
                                        }`}
                                      >
                                        {difficulty.blurb}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ) : (
                            <p className="mt-2 rounded-lg border border-dashed border-ink/20 bg-cream/50 px-3 py-1.5 text-[0.68rem] font-bold leading-snug text-ink-soft">
                              A person at this screen makes this seat&apos;s choices. Pass the device when the turn moves
                              to the next seat.
                            </p>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          </div>

          {/* ---------------------------------------------------- Sidebar */}
          <aside className="space-y-3 lg:sticky lg:top-16 lg:self-start" aria-label="House rules and summary">
            <section className="paper-panel overflow-hidden" aria-labelledby="house-rules-heading">
              <header className="border-b-2 border-ink/80 bg-[#f6e8cf] px-3 py-2.5">
                <p className="eyebrow">Step 3</p>
                <h2 id="house-rules-heading" className="font-display text-xl font-black leading-tight">
                  House rules
                </h2>
              </header>
              <div className="space-y-3 p-3">
                <GoldRangeSetting
                  id="setup-starting-cash"
                  label="Starting cash"
                  help="Cash each player begins with. The target must be higher than this."
                  value={draft.startingCash}
                  min={cashRule.min}
                  max={cashRule.max}
                  step={cashRule.step}
                  onChange={(startingCash) => updateDraft({ ...draft, startingCash })}
                />
                <div className="h-px bg-ink/10" aria-hidden="true" />
                <GoldRangeSetting
                  id="setup-target-worth"
                  label="Target net worth"
                  help="Reach this net worth at the Bank (or pass it by card) to win."
                  value={draft.targetNetWorth}
                  min={targetRule.min}
                  max={targetRule.max}
                  step={targetRule.step}
                  onChange={(targetNetWorth) => updateDraft({ ...draft, targetNetWorth })}
                />
                <p className="rounded-xl border border-harbor/25 bg-sky/50 px-3 py-2 text-[0.7rem] font-bold leading-snug text-[#21456b]">
                  Net worth = cash + shop values + current market value of shares. Each board starts with its own
                  recommended amounts; changing the board loads its defaults.
                </p>
              </div>
            </section>

            <section className="paper-panel overflow-hidden" aria-labelledby="summary-heading">
              <header className="border-b-2 border-ink/80 bg-[#f6e8cf] px-3 py-2.5">
                <p className="eyebrow">Ready?</p>
                <h2 id="summary-heading" className="font-display text-xl font-black leading-tight">
                  Table summary
                </h2>
              </header>
              <div className="space-y-2.5 p-3">
                <div className="flex items-center gap-2.5 rounded-xl border-2 border-ink/20 bg-cream/70 px-3 py-2">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 border-ink bg-cream"
                    style={{ backgroundColor: hexToRgba(selectedBoardColor, 0.16) }}
                  >
                    <DistrictEmblem color={selectedBoardColor} size={22} title="" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-display text-base font-black leading-tight">{board.name}</p>
                    <p className="text-[0.68rem] font-bold text-ink-soft">
                      {board.tiles.length} tiles · {board.districts.length} districts
                    </p>
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-ink/15 bg-cream/70 px-3 py-2">
                    <dt className="text-[0.6rem] font-extrabold uppercase tracking-wider text-ink-soft">Start cash</dt>
                    <dd className="tab-num text-sm font-black">{formatGold(draft.startingCash)}</dd>
                  </div>
                  <div className="rounded-xl border border-ink/15 bg-cream/70 px-3 py-2">
                    <dt className="text-[0.6rem] font-extrabold uppercase tracking-wider text-ink-soft">Target</dt>
                    <dd className="tab-num text-sm font-black">{formatGold(draft.targetNetWorth)}</dd>
                  </div>
                </dl>

                <ul className="space-y-1.5" aria-label="Seats in this game">
                  {draft.seats.map((seat, index) => {
                    const seatDef = getSeatDefinition(index);
                    return (
                      <li key={index} className="flex items-center gap-2 text-xs font-extrabold">
                        <SeatMark seat={index} size={18} title="" />
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-full border border-ink"
                          style={{ backgroundColor: seatDef.color }}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1 truncate">{characterForId(seat.characterId).name}</span>
                        <span className="shrink-0 text-[0.66rem] font-bold text-ink-soft">
                          {controllerLabel(seat.controller, seat.controller === "cpu" ? seat.difficulty : null)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <p className="text-[0.68rem] font-bold text-ink-soft">
                  {draft.seats.length} seats · {humanCount} human · {cpuCount} CPU
                </p>

                {errors.length > 0 || startError ? (
                  <div role="alert" className="rounded-xl border-2 border-brick/60 bg-[#fbe9dc] px-3 py-2 text-xs font-bold leading-relaxed text-[#7a2b1c]">
                    <p className="font-black">Check your setup:</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {startError ? <li key="start-error">{startError}</li> : null}
                      {errors.map((error) => (
                        <li key={error}>{error}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <button
                  type="button"
                  className="ink-button btn-primary w-full py-2.5 text-sm"
                  onClick={handleStart}
                  disabled={errors.length > 0}
                >
                  Start Local Game
                </button>
                {existingInProgress ? (
                  <p className="rounded-xl border border-[#a23c2a]/35 bg-[#fbe9dc] px-3 py-2 text-[0.68rem] font-bold leading-snug text-[#7a2b1c]">
                    You have a saved game in progress. Starting a new game will ask before it replaces that save.
                  </p>
                ) : null}
                <p className="text-center text-[0.66rem] font-bold text-ink-soft">
                  A fresh random seed is chosen when you press start. The same seed and setup always replay the same game.
                </p>
              </div>
            </section>
          </aside>
        </div>
      </main>

      {pendingStart ? (
        <Modal
          labelledBy="replace-save-title"
          role="alertdialog"
          onEscape={() => setPendingStart(null)}
          panelClassName="max-w-md overflow-hidden"
        >
          <div className="flex items-start gap-3 border-b-2 border-ink/80 bg-[#fbe9dc] px-4 py-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-2 border-ink bg-blush text-brick shadow-ink-sm">
              <ReplaceIcon />
            </span>
            <div>
              <p className="eyebrow text-brick">Saved game</p>
              <h2 id="replace-save-title" className="font-display text-xl font-black leading-tight">
                Replace your saved game?
              </h2>
            </div>
          </div>
          <div className="space-y-3 p-4">
            <p className="text-sm font-semibold leading-relaxed text-ink-soft">
              You have a game in progress on this device. Starting this new game deletes that save. This cannot be
              undone.
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className="ink-button btn-danger" onClick={() => launch(pendingStart)}>
                Replace and start
              </button>
              <button
                type="button"
                className="ink-button btn-primary"
                onClick={() => setPendingStart(null)}
                data-autofocus
              >
                Keep saved game
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      <SiteFooter />
    </div>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3 w-3" aria-hidden="true">
      <path d="M2.5 8.5 L6.3 12 L13.5 4.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function HumanIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
      <circle cx="8" cy="5" r="2.8" fill="currentColor" />
      <path d="M2.5 14 C2.8 10.6 5 9.2 8 9.2 C11 9.2 13.2 10.6 13.5 14 Z" fill="currentColor" />
    </svg>
  );
}

function CpuIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
      <rect x="3" y="4.5" width="10" height="8" rx="2" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="6" cy="8.3" r="1.1" fill="currentColor" />
      <circle cx="10" cy="8.3" r="1.1" fill="currentColor" />
      <path d="M8 4.5 V2 M5.5 12.5 V14 M10.5 12.5 V14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function ReplaceIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true">
      <path d="M5 8 H15 M15 8 L11.5 4.5 M15 8 L11.5 11.5" fill="none" stroke="#2b2523" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M19 16 H9 M9 16 L12.5 12.5 M9 16 L12.5 19.5" fill="none" stroke="#2b2523" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

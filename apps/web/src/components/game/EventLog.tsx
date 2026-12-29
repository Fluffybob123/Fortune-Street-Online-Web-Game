import { useEffect, useRef } from "react";
import type { LogEntry, LogKind, PublicGameView } from "@fortune-avenue/engine";
import { SeatMark } from "../art/SeatMark";
import { formatSignedGold } from "../../lib/format";

const KIND_META: Record<LogKind, { label: string; border: string; badge: string }> = {
  system: { label: "Setup", border: "border-ink/30", badge: "bg-ink/10 text-ink-soft" },
  turn: { label: "Turn", border: "border-harbor/50", badge: "bg-sky text-harbor" },
  move: { label: "Move", border: "border-[#9a8a76]", badge: "bg-[#efe5d2] text-ink-soft" },
  bank: { label: "Bank", border: "border-marigold", badge: "bg-[#fbe8bd] text-[#6b450d]" },
  shop: { label: "Shop", border: "border-fern/70", badge: "bg-[#dcebd5] text-[#1f6039]" },
  stock: { label: "Stocks", border: "border-harbor", badge: "bg-sky text-harbor" },
  fee: { label: "Fee", border: "border-brick/80", badge: "bg-blush text-brick" },
  salary: { label: "Promotion", border: "border-plum", badge: "bg-[#ece2f7] text-plum" },
  venture: { label: "Venture", border: "border-[#c4862a]", badge: "bg-[#fbe5cc] text-[#7c4a0c]" },
  arcade: { label: "Arcade", border: "border-plum", badge: "bg-[#ece2f7] text-plum" },
  debt: { label: "Debt", border: "border-brick", badge: "bg-blush text-brick" },
  bankrupt: { label: "Bankrupt", border: "border-brick", badge: "bg-brick text-white" },
  win: { label: "Win", border: "border-fern", badge: "bg-fern text-white" },
};

function LogRow({ entry, view }: { entry: LogEntry; view: PublicGameView }) {
  const meta = KIND_META[entry.kind];
  return (
    <li className={`border-l-4 ${meta.border} pl-2.5`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`rounded-full px-2 py-0.5 text-[0.58rem] font-black uppercase tracking-wider ${meta.badge}`}>
          {meta.label}
        </span>
        <span className="text-[0.6rem] font-extrabold uppercase tracking-wider text-ink-soft">Round {entry.round}</span>
      </div>
      <p className="mt-0.5 text-[0.78rem] font-bold leading-snug text-ink">{entry.text}</p>
      {entry.lines.map((line, index) => (
        <p key={index} className="mt-0.5 text-[0.7rem] font-semibold leading-snug text-ink-soft">
          {line}
        </p>
      ))}
      {entry.changes.length > 0 ? (
        <ul className="mt-1 space-y-0.5 rounded-lg border border-ink/15 bg-cream/80 px-2 py-1" aria-label="Money changes">
          {entry.changes.map((change, index) => (
            <li key={index} className="flex flex-wrap items-baseline gap-x-1.5 text-[0.7rem] leading-snug">
              {change.seat !== null ? (
                <SeatMark seat={change.seat} size={13} title={view.players[change.seat]?.name ?? ""} />
              ) : null}
              <span className="font-extrabold">{change.seat !== null ? view.players[change.seat]?.name.split(" ")[0] ?? "Player" : "Bank"}</span>
              <span className="min-w-0 flex-1 font-semibold text-ink-soft">{change.label}</span>
              <span className={`tab-num ${change.amount > 0 ? "money-positive" : change.amount < 0 ? "money-negative" : "text-ink-soft"}`}>
                {formatSignedGold(change.amount)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function EventLog({ view }: { view: PublicGameView }) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [view.log.length]);

  return (
    <section aria-label="Event log" className="paper-panel overflow-hidden">
      <header className="flex items-center justify-between gap-2 border-b-2 border-ink/80 bg-[#f6e8cf] px-3 py-2">
        <div>
          <p className="eyebrow">Story so far</p>
          <h2 className="font-display text-base font-black leading-tight">Event log</h2>
        </div>
        <span className="rounded-full border border-ink/30 bg-cream px-2.5 py-1 text-[0.68rem] font-extrabold text-ink-soft">
          {view.log.length} {view.log.length === 1 ? "entry" : "entries"}
        </span>
      </header>
      <div
        ref={scrollRef}
        tabIndex={0}
        aria-label="Event log entries, newest at the bottom"
        className="thin-scroll max-h-[230px] min-h-[96px] space-y-2 overflow-y-auto px-2.5 py-2"
      >
        {view.log.length === 0 ? (
          <p className="text-sm font-semibold text-ink-soft">The story starts with your first roll.</p>
        ) : (
          <ol className="space-y-2.5">
            {view.log.map((entry) => (
              <LogRow key={entry.id} entry={entry} view={view} />
            ))}
          </ol>
        )}
      </div>
      <p className="border-t border-ink/15 bg-cream/70 px-3 py-1.5 text-[0.62rem] font-bold text-ink-soft">
        Every payment, fee, salary, dividend, trade, and card result is listed here.
      </p>
    </section>
  );
}

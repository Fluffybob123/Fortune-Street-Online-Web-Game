import {
  calculateStockPrice,
  districtAverageShopValue,
  stockValueBasePrice,
  type PublicGameView,
} from "@fortune-avenue/engine";
import { DistrictEmblem, hexToRgba } from "../art/Glyphs";
import { SeatMark } from "../art/SeatMark";
import { formatGold } from "../../lib/format";

export function DistrictPanel({ view }: { view: PublicGameView }) {
  return (
    <section aria-label="Districts and stocks" className="paper-panel overflow-hidden">
      <header className="flex items-center justify-between gap-2 border-b-2 border-ink/80 bg-[#f6e8cf] px-3 py-2">
        <div>
          <p className="eyebrow">Market board</p>
          <h2 className="font-display text-base font-black leading-tight">Districts &amp; stocks</h2>
        </div>
        <span className="rounded-full border border-ink/30 bg-cream px-2.5 py-1 text-[0.68rem] font-extrabold text-ink-soft">
          {view.board.districts.length} districts
        </span>
      </header>

      <div className="thin-scroll max-h-[330px] space-y-2 overflow-y-auto p-2.5">
        {view.board.districts.map((district) => {
          const price = calculateStockPrice(view, district.id);
          const basePrice = stockValueBasePrice(view, district.id);
          const averageValue = districtAverageShopValue(view, district.id);
          const stockModifier = view.districts[district.id]?.stockModifier ?? 0;
          const stockOffset = view.districts[district.id]?.stockOffset ?? 0;
          const districtShops = view.board.tiles.filter(
            (tile) => (tile.type === "shop" || tile.type === "plot") && tile.districtId === district.id,
          );
          const ownerCounts = new Map<number | null, number>();
          for (const tile of districtShops) {
            const owner = view.shopStates[tile.id]?.owner ?? null;
            ownerCounts.set(owner, (ownerCounts.get(owner) ?? 0) + 1);
          }
          const ownerSeats = view.players.filter((player) => (ownerCounts.get(player.seat) ?? 0) > 0);

          return (
            <article
              key={district.id}
              className="rounded-xl border-2 border-ink/25 bg-cream/85 p-2.5"
              style={{
                borderLeftColor: district.color,
                borderLeftWidth: "6px",
                backgroundColor: hexToRgba(district.color, 0.04),
              }}
              aria-label={`${district.name} district`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <DistrictEmblem color={district.color} size={26} />
                  <div className="min-w-0">
                    <h3 className="truncate font-display text-base font-black leading-tight">{district.name}</h3>
                    <p className="text-[0.68rem] font-bold text-ink-soft">
                      Base stock {formatGold(basePrice)} · Avg property {formatGold(Math.round(averageValue))}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="rounded-lg border-2 border-ink bg-cream px-1.5 py-0.5 shadow-[1.5px_1.5px_0_#2b2523]">
                    <div className="text-[0.52rem] font-black uppercase tracking-wider text-ink-soft">Stock</div>
                    <div className="tab-num text-[0.8rem] font-black leading-tight">{formatGold(price)}</div>
                  </div>
                </div>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[0.64rem] font-bold">
                <span className="chip" title="Stock baseline = 4% of the average property value in this district">
                  4% of property value
                </span>
                {stockModifier !== 0 ? (
                  <span
                    className="chip border-marigold/60 bg-[#fdf1d6] text-[#7a4a12]"
                    title="Share price shift from venture cards"
                  >
                    Stock {stockModifier > 0 ? "+" : ""}
                    {stockModifier}%
                  </span>
                ) : null}
                {stockOffset !== 0 ? (
                  <span className="chip border-plum/40 bg-[#f0e7fa] text-plum" title="Share price shift from 10+ share trades">
                    Trades {stockOffset > 0 ? "+" : ""}
                    {stockOffset} G
                  </span>
                ) : null}
                <span className="chip" title="Shops and plots owned by each player / unowned">
                  <ShopTinyIcon />
                  Properties: {ownerSeats.length === 0
                    ? `unowned ${ownerCounts.get(null) ?? 0}`
                    : ownerSeats
                        .map((player) => `${player.name.split(" ")[0]} ${ownerCounts.get(player.seat) ?? 0}`)
                        .join(" · ")}
                  {(ownerCounts.get(null) ?? 0) > 0 && ownerSeats.length > 0
                    ? ` · unowned ${ownerCounts.get(null)}`
                    : ""}
                </span>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-dashed border-ink/20 pt-1.5" aria-label={`${district.name} shareholders`}>
                <span className="text-[0.62rem] font-extrabold uppercase tracking-wider text-ink-soft">Shares</span>
                {view.players.map((player) => {
                  const count = player.shares[district.id] ?? 0;
                  return (
                    <span
                      key={player.seat}
                      className={`inline-flex items-center gap-1 text-[0.7rem] font-extrabold tab-num ${
                        count > 0 ? "text-ink" : "text-ink-soft/45"
                      }`}
                      title={`${player.name}: ${count} share${count === 1 ? "" : "s"} of ${district.name}`}
                    >
                      <SeatMark seat={player.seat} size={14} title="" />
                      {player.name.split(" ")[0]} {count}
                    </span>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function ShopTinyIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
      <path d="M2.5 7 L4.5 2.5 H11.5 L13.5 7 Z" fill="#d99a2b" stroke="#2b2523" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M3.5 7 V13.5 H12.5 V7 Z" fill="#fffaf0" stroke="#2b2523" strokeWidth="1.2" strokeLinejoin="round" />
      <rect x="6.5" y="9.5" width="3" height="4" fill="#2f7d4b" stroke="#2b2523" strokeWidth="1" />
    </svg>
  );
}

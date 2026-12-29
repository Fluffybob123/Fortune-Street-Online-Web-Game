import { Link } from "react-router-dom";
import {
  GAME_RULES,
  PLOT_BUILDINGS,
  PLOT_BUILDING_IDS,
  SUIT_META,
  SUIT_ORDER,
  TILE_TYPE_LABELS,
  TILE_TYPES,
  getSeatDefinition,
} from "@fortune-avenue/shared";
import { useGameStore } from "../store/gameStore";
import { SiteFooter, SiteHeader } from "../components/ui/SiteHeader";
import { BrandMark, SuitIcon, suitToneColor } from "../components/art/Glyphs";
import { SeatMark } from "../components/art/SeatMark";
import { StorySwirl } from "../components/art/TownArt";
import { formatGold, formatNumber } from "../lib/format";

const R = GAME_RULES;

const TOC = [
  { id: "overview", label: "Overview & goal" },
  { id: "table", label: "Setup & the table" },
  { id: "turn", label: "A turn, step by step" },
  { id: "tiles", label: "Tiles & landings" },
  { id: "shops", label: "Shops, fees & buyouts" },
  { id: "plots", label: "Vacant plots & buildings" },
  { id: "auctions", label: "Auctions" },
  { id: "arcades", label: "Arcades & minigames" },
  { id: "stocks", label: "Districts & stocks" },
  { id: "suits", label: "Suits & promotion" },
  { id: "cards", label: "Venture cards" },
  { id: "debt", label: "Debt & bankruptcy" },
  { id: "winning", label: "Winning the game" },
  { id: "controls", label: "Local play controls" },
  { id: "reference", label: "Number reference" },
];

const TILE_NOTES: { type: (typeof TILE_TYPES)[number]; color: string; text: string }[] = [
  {
    type: "bank",
    color: "#f3cb6c",
    text: "Promote first if you hold all four suits or enough Suit Yourself cards to fill the missing suits. Then the Bank checks your net worth for a win. If the game continues, a one-district stock purchase opens. Landing here or arriving by warp also lets you choose your direction on your next turn.",
  },
  {
    type: "shop",
    color: "#cfe0f5",
    text: `An unowned shop is offered for sale at its Buy price. Your buying power is cash plus stock value, and stocks sell automatically if cash is short. You can invest only when you land on one of your own shops, and only in that shop. On a rival's shop, you always pay its fee first. After the fee is paid, you may buy out the shop for ${R.forceBuy.multiplier} × value if your cash still covers it. A resting owner charges no fee and offers no buyout.`,
  },
  {
    type: "plot",
    color: "#efe2c8",
    text: `A vacant plot is offered with one building. Each building price includes the land: 200 G each, or 1,000 G for a 3-Star Shop. Limits are 2 each across the board, except Tax Office and 3-Star Shop (1 each). A plot counts as a property slot in its district for shop counts, multipliers, capital limits, and stock averages. Built plots charge their own fee directly to the owner, with no district dividend. Before you roll, you may renovate a building you own on a plot or auction a property.`,
  },
  {
    type: "suit",
    color: "#fffaf0",
    text: "Collect that suit if you do not have it yet. Then pick a face-down panel on the venture card grid. You also collect a suit tile when you pass it.",
  },
  {
    type: "venture",
    color: "#f5c9a4",
    text: "Pick a face-down panel on the 8 × 8 venture card grid. Your seat colour marks the panel, any completed line pays a bonus, then read and apply the card.",
  },
  {
    type: "broker",
    color: "#c9def2",
    text: `Stock purchase opens. Buy 1–${R.stocks.maxSharesPerPurchase} shares in one district, then press Done to end your turn.`,
  },
  {
    type: "rest",
    color: "#cfe4c3",
    text: "Take a rest. Until the start of your next turn, your shops charge no fees and cannot be bought out. Your turn ends.",
  },
  {
    type: "boon",
    color: "#ffe6a3",
    text: "Earn a 20% commission from the Bank on fees other players pay until the start of your next turn. The payer still pays the full fee, and a player never earns commission on their own fee.",
  },
  {
    type: "boom",
    color: "#f3c67a",
    text: "Earn a 50% commission from the Bank on fees other players pay until the start of your next turn. This is the same commission as the Big Commission card.",
  },
  {
    type: "warp",
    color: "#dccaf3",
    text: "Move to the warp's destination and resolve that tile as a landing. A warp is never a final stop. Any warp lets you choose your direction on your next turn.",
  },
  {
    type: "arcade",
    color: "#edc8e6",
    text: "Play one of four minigames chosen at random: Round the Blocks, Memory Block, Dart of Gold, or Slurpodrome. The Arcade has no owner, no fee, and no purchase price. Your turn ends after the minigame. See Arcades & minigames below.",
  },
];

function SectionCard({
  id,
  eyebrow,
  title,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-24">
      <div className="paper-panel overflow-hidden">
        <header className="border-b-2 border-ink/80 bg-[#f6e8cf] px-4 py-2.5 sm:px-5">
          <p className="eyebrow">{eyebrow}</p>
          <h2 id={`${id}-heading`} className="font-display text-xl font-black leading-tight sm:text-2xl">
            {title}
          </h2>
        </header>
        <div className="space-y-2.5 px-4 py-3.5 text-sm font-semibold leading-relaxed text-ink sm:px-5 sm:text-[0.92rem]">
          {children}
        </div>
      </div>
    </section>
  );
}

function Formula({ children, label }: { children: React.ReactNode; label?: string }) {
  return (
    <div className="rounded-xl border-2 border-ink/20 bg-[#fffaf0] px-3.5 py-2.5">
      {label ? <p className="eyebrow mb-1">{label}</p> : null}
      <p className="font-mono text-[0.82rem] font-bold leading-relaxed text-ink sm:text-sm">{children}</p>
    </div>
  );
}

function KeyValue({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-dashed border-ink/15 py-1.5 last:border-b-0">
      <dt className="text-xs font-extrabold uppercase tracking-wider text-ink-soft">{label}</dt>
      <dd className="text-sm font-extrabold text-ink">{children}</dd>
    </div>
  );
}

export function HowToPlayPage() {
  const game = useGameStore((state) => state.game);

  return (
    <div className="min-h-screen">
      <SiteHeader resumeAvailable={!!game} />

      <main className="mx-auto max-w-4xl px-3 py-4 sm:px-5 sm:py-6">
        <header className="relative overflow-hidden rounded-2xl border-2 border-ink bg-ink px-4 py-5 text-cream shadow-story-lg sm:px-6 sm:py-6">
          <div className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full bg-marigold/20 blur-2xl" aria-hidden="true" />
          <div className="relative">
            <p className="text-[0.7rem] font-extrabold uppercase tracking-[0.18em] text-marigold">Rulebook · Local play</p>
            <h1 className="mt-1.5 font-display text-3xl font-black leading-[1.02] tracking-tight text-cream sm:text-4xl">
              How to play Fortune Avenue
            </h1>
            <p className="mt-2 max-w-2xl text-sm font-semibold leading-relaxed text-cream/80">
              Fortune Avenue is a roll-and-move market game. Travel around a board, buy and upgrade shops and plot buildings, trade district
              stocks, collect four suits, and reach the net worth target to win.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-1.5" aria-hidden="true">
              {SUIT_ORDER.map((suit) => (
                <span
                  key={suit}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border-2 border-cream/40 bg-cream"
                >
                  <SuitIcon suit={suit} color={suitToneColor(suit)} className="h-5 w-5" />
                </span>
              ))}
              <span className="ml-1 text-xs font-bold text-cream/65">Collect them all, then return to the Bank to promote.</span>
            </div>
          </div>
        </header>

        <nav aria-label="Rule sections" className="mt-3 rounded-xl border-2 border-ink/20 bg-cream/80 p-3">
          <p className="eyebrow mb-2">On this page</p>
          <ol className="grid list-none grid-cols-1 gap-x-4 gap-y-1.5 text-sm font-bold sm:grid-cols-2 md:grid-cols-3">
            {TOC.map((item, index) => (
              <li key={item.id}>
                <a href={`#${item.id}`} className="link-underline inline-flex items-baseline gap-1.5 decoration-1 underline-offset-2">
                  <span className="tab-num text-[0.68rem] font-black text-ink-soft">{String(index + 1).padStart(2, "0")}</span>
                  {item.label}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="mt-4 space-y-4">
          <SectionCard id="overview" eyebrow="Start here" title="Overview & goal">
            <p>
              The first player to reach the <strong>target net worth</strong> wins. Net worth is everything a player owns:
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              {[
                { title: "Cash", body: "Gold in hand." },
                { title: "Properties", body: "Shops and plot buildings: current property value." },
                { title: "Stocks", body: "Shares × the current price of each district." },
              ].map((item) => (
                <div key={item.title} className="rounded-xl border-2 border-ink/15 bg-cream/70 p-3">
                  <p className="font-display text-lg font-black leading-tight">{item.title}</p>
                  <p className="mt-1 text-xs font-semibold text-ink-soft">{item.body}</p>
                </div>
              ))}
            </div>
            <p>
              Net worth is checked at the Bank. If you hold all four suits when you reach the Bank, you promote first and
              collect a salary. Promotion can push you over the target. Stocks, shops, and plot buildings also add to net
              worth, even when the price changes.
            </p>
            <p>
              If every other player goes bankrupt, the last solvent player wins at once. A game normally lasts{" "}
              {formatNumber(R.targetNetWorth.min)}–{formatNumber(R.targetNetWorth.max)} G of target worth, depending on
              the setup.
            </p>
          </SectionCard>

          <SectionCard id="table" eyebrow="Before the first roll" title="Setup & the table">
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong>Players:</strong> {R.seats.min} to {R.seats.max} seats. Each seat holds a different original
                starter character. A seat can be <strong>Human</strong> or <strong>CPU</strong>.
              </li>
              <li>
                <strong>Seat colours:</strong>{" "}
                {[0, 1, 2, 3].map((seat) => {
                  const def = getSeatDefinition(seat);
                  return (
                    <span
                      key={seat}
                      className="mx-0.5 inline-flex items-center gap-1 rounded-full border border-ink/30 px-2 py-0.5 text-xs font-extrabold"
                      style={{ backgroundColor: def.color, color: def.ink }}
                    >
                      <SeatMark seat={seat} size={12} title="" />
                      {def.label} {def.glyph}
                    </span>
                  );
                })}
              </li>
              <li>
                <strong>House rules:</strong> starting cash is chosen in steps of {formatNumber(R.startingCash.step)} G,
                from {formatNumber(R.startingCash.min)} G to {formatNumber(R.startingCash.max)} G. Target net worth is
                chosen in steps of {formatNumber(R.targetNetWorth.step)} G, from {formatNumber(R.targetNetWorth.min)} G to{" "}
                {formatNumber(R.targetNetWorth.max)} G. The target must be higher than the starting cash.
              </li>
              <li>
                <strong>Starting seat:</strong> turn order follows seat numbers in a circle. At the start of the game, the
                seeded generator shuffles the 125-card venture deck, deals 64 cards into the 8 × 8 grid, and picks the
                starting seat. All players begin on the Bank
                tile.
              </li>
              <li>
                <strong>Same seed, same game:</strong> a game uses one seed for its shuffled deck, starting seat, and every
                die roll. Nothing uses live randomness during play.
              </li>
            </ul>
            <div className="rounded-xl border-2 border-ink/15 bg-cream/70 px-3.5 py-2.5">
              <dl>
                <KeyValue label="Dice">One six-sided die (1–6)</KeyValue>
                <KeyValue label="Starting level">Level 1</KeyValue>
                <KeyValue label="Starting suits">None</KeyValue>
                <KeyValue label="Starting shares">0 in every district</KeyValue>
                <KeyValue label="Starting shops">None</KeyValue>
                <KeyValue label="Starting plot buildings">None</KeyValue>
              </dl>
            </div>
          </SectionCard>

          <SectionCard id="turn" eyebrow="The round" title="A turn, step by step">
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                <strong>Choose a direction (when allowed).</strong> All players start on the Bank. After you land on the
                Bank, arrive by warp, or draw a turning-point card, choose forward or backward before you roll. Otherwise
                you keep your current heading. Forward follows the tile&apos;s exits; backward follows the path you came
                from. At a backward branch, the incoming exits are your choices.
              </li>
              <li>
                <strong>Sell stocks (optional).</strong> After choosing a direction and before you roll, you may sell any
                number of shares from any district you hold. Press <strong>Sell stocks</strong> next to the roll button,
                choose a quantity, then press Done.
              </li>
              <li>
                <strong>Roll the die.</strong> Move that many steps, one tile per step.
              </li>
              <li>
                <strong>Follow the exits.</strong> Forward moves follow the tile&apos;s exits; backward moves follow
                incoming exits. At a branch tile, the active player chooses which exit to take. The token stops on every
                step; you do not skip over tiles.
              </li>
              <li>
                <strong>Resolve passing effects.</strong> When you move through a tile and still have steps left, two
                tiles act: a <strong>Bank</strong> (promotion check, win check, then one-district stock purchase) and a{" "}
                <strong>suit</strong> (collect it if new). All other tiles do nothing when passed.
              </li>
              <li>
                <strong>Resolve the landing.</strong> The tile where your last step ends has its landing effect. A warp
                sends you to its destination and resolves that tile instead.
              </li>
              <li>
                <strong>Finish the turn.</strong> Most actions end your turn at once: buying or declining a shop,
                investing or skipping, paying a rival fee, deciding on a buyout, finishing a stock purchase, picking and
                resolving a venture card, finishing an arcade minigame, and resting. Then play passes to the next solvent
                seat. Resting status, temporary fee changes, and commission cards clear when their owner&apos;s next turn
                begins.
              </li>
            </ol>
            <p className="rounded-xl border border-harbor/25 bg-sky/50 px-3.5 py-2.5 text-xs font-bold leading-relaxed text-[#21456b]">
              A round is one full lap of play. The round number goes up when play returns to the first active seat.
              Bankruptcy can skip a seat; those players are out of the game.
            </p>
          </SectionCard>

          <SectionCard id="tiles" eyebrow="The board" title="Tiles & landings">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-left text-sm">
                <caption className="sr-only">Tile types and their landing effects</caption>
                <thead>
                  <tr className="border-b-2 border-ink/30 text-[0.65rem] font-black uppercase tracking-wider text-ink-soft">
                    <th scope="col" className="py-2 pr-3">Tile</th>
                    <th scope="col" className="py-2">What happens when you land</th>
                  </tr>
                </thead>
                <tbody>
                  {TILE_NOTES.map((note) => (
                    <tr key={note.type} className="border-b border-ink/10 align-top last:border-b-0">
                      <th scope="row" className="py-2.5 pr-3">
                        <span
                          className="inline-flex items-center gap-1.5 rounded-lg border-2 border-ink/70 px-2 py-1 text-xs font-black"
                          style={{ backgroundColor: note.color }}
                        >
                          {TILE_TYPE_LABELS[note.type]}
                        </span>
                      </th>
                      <td className="py-2.5 text-[0.85rem] font-semibold leading-relaxed text-ink">{note.text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs font-bold text-ink-soft">
              Branch tiles have two exits. When you must choose, the board highlights the branch and both exit tiles, and
              the turn banner shows buttons with the name of each destination. Backward moves use incoming paths, so
              their branch choices are the tiles that lead into the current tile.
            </p>
            <p className="text-xs font-bold text-ink-soft">
              Every shop tile shows a badge. Blue <strong>Buy</strong> is the price to buy an unowned shop. Red{" "}
              <strong>Rent</strong> is the fee a visitor pays on an owned shop (0 G while the owner rests). <strong>L#</strong>{" "}
              is the visual expansion step. Invested capital and the ownership multiplier set the fee. On a plot, blue{" "}
              <strong>Build</strong> shows 200 G, and red <strong>Fee</strong> shows the current building fee. The band mark{" "}
              <strong>LOT</strong> means vacant, <strong>★#</strong> is a 3-Star Shop step, <strong>C#</strong> is Circus
              expansion, and <strong>T#</strong> is the Checkpoint toll.
            </p>
          </SectionCard>

          <SectionCard id="shops" eyebrow="The high street" title="Shops, fees & buyouts">
            <h3 className="font-display text-xl font-black">Buying an unowned shop</h3>
            <p>
              If you land on an unowned shop, you may buy it for its <strong>base price</strong> (shown on its blue Buy
              badge), or decline. Your <strong>buying power</strong> is ready cash plus the market value of your stocks. If
              cash is short, stocks are sold automatically after purchase in district order until the shortfall is
              covered. A newly bought shop has base value and no invested capital. Buying or declining ends your turn.
            </p>
            <p>
              <strong>Owning more shops in one district does not change shop prices.</strong> It raises the fee multiplier
              and the maximum capital for every shop you own in that district. The fee multipliers by shops owned are:
              4-shop district 1 / 1.25 / 2.5 / 5; 5-shop district 1 / 1.25 / 2 / 3.25 / 6; 6-shop district 1 / 1.25 / 2 /
              2.75 / 4.25 / 6.75; 7-shop district 1 / 1.25 / 1.75 / 2.75 / 3.75 / 5.25 / 7.5; 8-shop district 1 / 1.25 /
              1.75 / 2.5 / 3.5 / 4.5 / 6 / 8; 3-shop district 1 / 2 / 3.75. Official Wii boards normally use 4–6 shops; the
              7- and 8-shop rows come from the Wii game data. A 2-shop custom district uses 1 / 2 from the CSMM
              tiny-district patch because the vanilla Wii table has no valid 2-shop data.
            </p>

            <h3 className="pt-1 font-display text-xl font-black">Shop value &amp; capital</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              <Formula label="Shop value">base price + invested capital + venture card value change</Formula>
              <Formula label="Visual expansion step">1 + floor(invested capital ÷ base price)</Formula>
            </div>
            <p>
              Maximum capital is the uninvested room above the base value, as a multiple of the base price. For 4–6 shop
              districts the multiplier by shops owned is 0.5 / 1 / 3 / 9 / 11 / 13. A 7-shop district uses 0.5 / 1 / 3 / 9
              / 11 / 13 / 15, an 8-shop district uses 0.5 / 1 / 3 / 9 / 11 / 13 / 15 / 18, and a 3-shop district uses 1 / 2
              / 5. A 2-shop custom district uses 0.5 / 2 from the CSMM tiny-district patch. Venture card value changes count
              toward the ceiling, so they reduce the room left for investment. So a 4-shop monopoly (9 × base price) with
              full investment raises the base fee to 95 × its starting value: fee multiplier 5 × (1 + 2 × 9).
            </p>

            <h3 className="pt-1 font-display text-xl font-black">Investing in your own shop</h3>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                You can invest only when you land on one of your own shops. You may invest only in the shop you landed on,
                from 1 G up to the maximum.
              </li>
              <li>
                The maximum for one choice is the smallest of: your cash, the room left under the ownership-based maximum
                capital, and the {formatNumber(R.investment.turnLimit)} G per-turn budget (with the budget left after
                earlier investments).
              </li>
              <li>
                Investment adds to the shop's value and raises the fee that rivals pay. Investing half of the base price
                adds one full base fee before ownership multipliers are applied. Investing ends your turn.
              </li>
              <li>You may skip investment. Your turn then ends.</li>
            </ul>

            <h3 className="pt-1 font-display text-xl font-black">Fees on a rival's shop</h3>
            <Formula label="Fee for landing">
              fee = floor( baseFee × ownership multiplier × (base price + 2 × invested capital) ÷ base price )
            </Formula>
            <p>
              Fractions are truncated (rounded down), as in the Wii game. Each extra shop the owner holds in the same
              district raises the ownership multiplier. The owner always receives the full fee.
            </p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong>Pay the fee first:</strong> you always pay the full fee before anything else. If you do not have
                enough cash, you must sell stocks or shops first (see Debt &amp; bankruptcy). The fee must be paid even
                when a buyout is not possible.
              </li>
              <li>
                <strong>Dividends:</strong> the Bank pays shareholders a dividend of{" "}
                {R.fee.dividendPerSharePercent}% of the fee per share, capped at {R.fee.maxDividendPercent}% at{" "}
                {R.fee.maxDividendShares} shares. For 5 or more shares, the total {R.fee.maxDividendPercent}% pool is
                split in proportion to shares. The pool is rounded down; leftover gold goes to the largest remainders,
                with ties to the lowest seat number. The owner receives the full fee plus any dividend on their own
                shares.
              </li>
              <li>
                <strong>Your own dividend is a discount.</strong> If you hold shares in the district, your dividend from
                the Bank reduces your net cost. Sum of your shares below 5 gives 4% per share.
              </li>
              <li>
                If no one holds shares in the district, the owner receives the full fee and no dividend is paid.
              </li>
              <li>
                <strong>Resting owner:</strong> if the owner is resting, the shop charges no fee and offers no buyout.
                Your turn ends with no payment.
              </li>
              <li>
                <strong>Temporary fee cards:</strong> some venture cards raise or lower every shop&apos;s fee by 30% or
                50% for one round, or set every shop&apos;s fee to a flat 100 G. A percent change applies to the normal
                fee and is rounded down; a flat fee replaces the formula. Each owner&apos;s change (or flat fee) lasts
                until that owner&apos;s next turn starts. Resting still means no fee, and buyout cost does not change.
              </li>
              <li>
                <strong>Commission cards:</strong> a holder earns a 50% or 75% commission from the Bank on fees other
                players pay, rounded down, until the holder&apos;s next turn starts. The payer still pays the full fee,
                the owner still receives it, and the Bank pays the commission on top. A player never earns commission on
                their own fee, and a resting shop pays no commission.
              </li>
            </ul>

            <h3 className="pt-1 font-display text-xl font-black">Buying out a rival's shop (after the fee)</h3>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong>The fee always comes first.</strong> After the fee is paid in full, the buyout offer opens only
                if your remaining cash still covers <strong>{R.forceBuy.multiplier} × shop value</strong>. If it does not,
                or the fee was paid through debt, the offer still opens only when the cash left after the fee is enough.
              </li>
              <li>
                You may buy out the shop for <strong>{R.forceBuy.multiplier} × shop value</strong> or decline. Declining
                keeps the fee paid and ends your turn.
              </li>
              <li>
                The rival owner receives <strong>{R.forceBuy.sellerMultiplier} × shop value</strong> and the Bank keeps
                the other <strong>{R.forceBuy.bankMultiplier} × shop value</strong>. No dividend is paid on a buyout.
                A buyout from a venture card pays the full card price to the rival owner with no Bank cut.
              </li>
              <li>
                You receive the shop at its current expansion step and value, including invested capital and venture card
                value changes. Your turn ends. You cannot invest in it on that same turn.
              </li>
            </ul>
          </SectionCard>

          <SectionCard id="plots" eyebrow="Land and landmarks" title="Vacant plots & buildings">
            <h3 className="font-display text-xl font-black">Buying a vacant plot</h3>
            <p>
              A vacant plot is a property tile with a land value of <strong>{formatGold(R.vacantPlot.landValue)}</strong>.
              It counts as a property slot in its district for shop counts, fee multipliers, capital limits, and stock
              averages. Landing on one offers seven buildings. The building price includes the land. Limits are counted
              across the whole board. A plot holds only one building.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-left text-sm">
                <caption className="sr-only">Plot buildings, costs, limits, and effects</caption>
                <thead>
                  <tr className="border-b-2 border-ink/30 text-[0.65rem] font-black uppercase tracking-wider text-ink-soft">
                    <th scope="col" className="py-2 pr-3">Building</th>
                    <th scope="col" className="py-2 pr-3">Cost</th>
                    <th scope="col" className="py-2 pr-3">Limit</th>
                    <th scope="col" className="py-2">Rules</th>
                  </tr>
                </thead>
                <tbody>
                  {PLOT_BUILDING_IDS.map((id) => {
                    const meta = PLOT_BUILDINGS[id];
                    return (
                      <tr key={id} className="border-b border-ink/10 align-top last:border-b-0">
                        <th scope="row" className="py-2 pr-3 text-xs font-black">{meta.name}</th>
                        <td className="tab-num py-2 pr-3 text-xs font-extrabold">{formatNumber(meta.cost)} G</td>
                        <td className="tab-num py-2 pr-3 text-xs font-extrabold">{meta.limit}</td>
                        <td className="py-2 text-[0.82rem] font-semibold leading-relaxed">
                          {meta.summary} <strong>Owner:</strong> {meta.ownerEffect} <strong>Rival:</strong> {meta.visitorEffect}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Formula label="Plot property value">
                building cost + Circus upgrades (100 G each) + 3-Star invested capital + card value change
              </Formula>
              <Formula label="Vacant plot value">land value only = {formatNumber(R.vacantPlot.landValue)} G</Formula>
            </div>
            <p>
              <strong>3-Star Shop:</strong> it works like a normal shop with base value 1,000 G and base fee 200 G. It
              uses the normal shop fee, dividend, investment, and buyout rules. On its owner&apos;s landing, the owner
              may invest in any shop they own. <strong>Other buildings</strong> charge their own fee directly to the owner
              and pay no district dividend or stock-price change from fees. Commission cards still apply to these fees.
              After paying a building fee, a buyout is offered at {R.forceBuy.multiplier} × property value where the fee
              applies; Estate Agency charges no fee and offers no buyout.
            </p>
            <p>
              <strong>Estate Agency:</strong> the owner may buy any unowned normal shop at its base price, using cash and
              automatic stock sales, or skip. <strong>Checkpoint:</strong> the toll starts at 10 G and rises by 10 G each
              time a rival passes or lands. A rival who cannot pay enters debt, and movement resumes after the debt is
              settled. <strong>Home:</strong> the owner gathers every other player on the Home tile with no landing
              effects. <strong>Balloonport:</strong> the owner flies to any other tile and resolves that landing.
              <strong>Tax Office:</strong> the owner takes 5% of their own net worth from the Bank when landing; a rival
              pays 10% of their net worth to the owner and may enter debt.
            </p>
            <h3 className="pt-1 font-display text-xl font-black">Renovating before you roll</h3>
            <p>
              Before you roll, press <strong>Manage properties</strong> to renovate a plot building you own. Choose a
              different building type, a building that is still under its limit, and enough cash with the refund. The old
              building sells to the Bank for {R.vacantPlot.renovationSalePercent}% of its value. The new building costs
              full price. Level, toll, invested capital, and card value changes reset. You cannot renovate to the same
              building type.
            </p>
            <p>
              <strong>Debt sale:</strong> selling a plot building gives 75% of its value and leaves a vacant plot. The
              plot can be bought again later. A shop sale instead resets the shop and starts a foreclosure auction.
            </p>
          </SectionCard>

          <SectionCard id="auctions" eyebrow="Going, going, gone" title="Auctions">
            <p>
              Auctions use {formatGold(R.auction.bidIncrement)} bid steps. The bidders are the other solvent seats in
              seat order after the seller. Each bidder may bid up to their cash plus stock market value. At settlement,
              stocks sell automatically if cash is short. If your buying power cannot cover the next bid, you can only
              pass. Use <strong>Manage properties</strong> before you roll to start a voluntary auction.
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="rounded-xl border-2 border-ink/15 bg-cream/70 p-3">
                <p className="font-display text-base font-black leading-tight">Voluntary auction</p>
                <p className="mt-1 text-xs font-semibold leading-relaxed text-ink-soft">
                  You choose an owned property before rolling. The starting bid is its current value. The highest bidder
                  pays you. If no one bids, the Bank pays you the starting value and the property resets to unowned. You
                  then return to your turn before rolling.
                </p>
              </div>
              <div className="rounded-xl border-2 border-ink/15 bg-cream/70 p-3">
                <p className="font-display text-base font-black leading-tight">Card #74 Forced Auction</p>
                <p className="mt-1 text-xs font-semibold leading-relaxed text-ink-soft">
                  Choose an owned property to auction. The starting bid is 2 × its current value. The winner keeps the
                  property and pays you. If no one bids, the Bank pays you 2 × value and the property resets to unowned.
                  The card then ends your turn.
                </p>
              </div>
              <div className="rounded-xl border-2 border-ink/15 bg-cream/70 p-3">
                <p className="font-display text-base font-black leading-tight">Debt foreclosure</p>
                <p className="mt-1 text-xs font-semibold leading-relaxed text-ink-soft">
                  When you sell a shop to cover debt, you get 75% of its value at once. The shop then resets to base and
                  is auctioned starting at its base price. The winning bid goes to the Bank. If no one bids, it stays
                  unowned at base. Your debt resumes after the auction.
                </p>
              </div>
            </div>
            <p className="text-xs font-bold text-ink-soft">
              Bids alternate between the remaining bidders. A bidder leaves the auction when they pass. When one bidder
              remains and that bidder has the highest bid, they win. The auction dialog shows the seller, current bid,
              next bid, your buying power, and the bidders still in the auction.
            </p>
          </SectionCard>

          <SectionCard id="arcades" eyebrow="Step right up" title="Arcades & minigames">
            <p>
              Each built-in board has 1–2 <strong>Arcade</strong> tiles. An Arcade is a neutral tile: it has no owner,
              no fee, and no purchase price. Landing on it starts one of four minigames, picked at random by the seeded
              generator. Resolving the minigame always ends your turn. Arcade venture cards can also start a minigame
              without moving your token; direct-play arcade cards do not resolve the tile you stand on and do not move
              you on the board.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl border-2 border-ink/15 bg-cream/70 p-3">
                <p className="font-display text-base font-black leading-tight">Round the Blocks</p>
                <p className="mt-1 text-xs font-semibold leading-relaxed text-ink-soft">
                  You stop {R.arcade.roundTheBlocks.rows} rows of {R.arcade.roundTheBlocks.columns} symbols, one row at a
                  time. All {8} lines count: 3 rows, 3 columns, and 2 diagonals. More than one winning line can pay on the
                  same grid. The five symbols are equally likely.
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs font-semibold leading-relaxed text-ink-soft">
                  <li>
                    <strong>3 Lanterns:</strong> {formatGold(R.arcade.roundTheBlocks.lanternGoldPerLevel)} × your level per
                    line.
                  </li>
                  <li>
                    <strong>3 Lucky 7s:</strong> {formatGold(R.arcade.roundTheBlocks.sevenGoldPerLevel)} × your level per
                    line.
                  </li>
                  <li>
                    <strong>3 Stock symbols:</strong> {R.arcade.roundTheBlocks.stockSharesPerLevel} × your level shares of
                    the most valuable district per line.
                  </li>
                  <li>
                    <strong>3 Suit Yourself:</strong> 1 Suit Yourself card per line, up to the 9-card limit.
                  </li>
                  <li>
                    <strong>3 Warp symbols:</strong> warp to any tile you choose and resolve that landing. Any later
                    lines still pay before you warp. You may choose direction on your next turn.
                  </li>
                </ul>
              </div>
              <div className="rounded-xl border-2 border-ink/15 bg-cream/70 p-3">
                <p className="font-display text-base font-black leading-tight">Memory Block</p>
                <p className="mt-1 text-xs font-semibold leading-relaxed text-ink-soft">
                  Pick 1 of {R.arcade.memoryBlock.blockCount} face-down ? Blocks. The prizes are shuffled in secret, so
                  the public game view never shows which block holds which prize. The documented prize list has five
                  prizes; the six-block pool uses one extra Coin block to fill the sixth block. This adaptation follows
                  in-game text for Coin and stocks where fan prose is inconsistent.
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs font-semibold leading-relaxed text-ink-soft">
                  <li>
                    <strong>Shop Boost:</strong> every shop you own grows by {R.arcade.memoryBlock.growPercent}%.
                  </li>
                  <li>
                    <strong>Coin:</strong> take {formatGold(R.arcade.memoryBlock.coinGoldPerLevel)} × your level from the
                    Bank.
                  </li>
                  <li>
                    <strong>Suit Yourself:</strong> take 1 Suit Yourself card (maximum 9).
                  </li>
                  <li>
                    <strong>Blue Chips:</strong> take {R.arcade.memoryBlock.mostValuableShares} shares of the most valuable
                    district.
                  </li>
                  <li>
                    <strong>Market Dip:</strong> every shop you own loses {R.arcade.memoryBlock.shrinkPercent}% of its
                    value.
                  </li>
                </ul>
              </div>
              <div className="rounded-xl border-2 border-ink/15 bg-cream/70 p-3">
                <p className="font-display text-base font-black leading-tight">Dart of Gold</p>
                <p className="mt-1 text-xs font-semibold leading-relaxed text-ink-soft">
                  Throw two darts. The first picks one of six items at random. The second picks one solvent player or
                  <strong> everyone</strong> at random. Each recipient uses their own level for gold prizes.
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs font-semibold leading-relaxed text-ink-soft">
                  <li>
                    <strong>Coin:</strong> {formatGold(R.arcade.dartOfGold.singleCoinPerLevel)} × the recipient&apos;s
                    level.
                  </li>
                  <li>
                    <strong>Three Coins:</strong> {formatGold(R.arcade.dartOfGold.tripleCoinPerLevel)} × the
                    recipient&apos;s level.
                  </li>
                  <li>
                    <strong>Treasure Chest:</strong> {formatGold(R.arcade.dartOfGold.chestGoldPerLevel)} × the
                    recipient&apos;s level.
                  </li>
                  <li>
                    <strong>Stock Cards:</strong> {R.arcade.dartOfGold.stockShares} shares in one random district. If the
                    dart hits everyone, all recipients receive shares in the same district.
                  </li>
                  <li>
                    <strong>Shop Boost:</strong> the recipient&apos;s owned shops grow by {R.arcade.dartOfGold.growPercent}%.
                  </li>
                  <li>
                    <strong>Market Dip:</strong> the recipient&apos;s owned shops lose {R.arcade.dartOfGold.shrinkPercent}%
                    of their value.
                  </li>
                </ul>
              </div>
              <div className="rounded-xl border-2 border-ink/15 bg-cream/70 p-3">
                <p className="font-display text-base font-black leading-tight">Slurpodrome</p>
                <p className="mt-1 text-xs font-semibold leading-relaxed text-ink-soft">
                  Five slimes race, and each lane shows {R.arcade.slurpodrome.minChests}–{R.arcade.slurpodrome.maxChests}{" "}
                  coin chests before anyone picks. The player who landed picks a slime first, then every other solvent
                  player picks in turn order. Every player backs one slime. The race uses the seeded generator; Standard
                  rules apply.
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs font-semibold leading-relaxed text-ink-soft">
                  <li>
                    Each coin chest a slime opens pays its backer {formatGold(R.arcade.slurpodrome.chestGold)}.
                  </li>
                  <li>
                    The backer of the winning slime gets {formatGold(R.arcade.slurpodrome.winnerGoldPerLevel)} × their
                    level. If no player backed the winner, no winner bonus is paid.
                  </li>
                  <li>Coins already collected stay with the backer even if their slime is knocked out.</li>
                </ul>
              </div>
            </div>
            <p className="text-xs font-bold text-ink-soft">
              <strong>Arcade cards:</strong> #45 and #125 roll the die and warp by parity. Odd (1, 3, or 5) warps to the
              first Rest or Boon tile and resolves that landing. Even (2, 4, or 6) warps to the first Arcade tile, grants
              direction choice, and starts a random minigame. #68 plays Memory Block; #76 plays Round the Blocks; #127
              plays Round the Blocks and then Memory Block without moving. If a Round the Blocks Warp prize happens during
              a queued card game, the warp landing replaces the rest of the queue.
            </p>
          </SectionCard>

          <SectionCard id="stocks" eyebrow="The market board" title="Districts & stocks">
            <p>
              Every board has districts. Each district has property slots (shops and plots) and a stock price that tracks
              their value. Investments, buyouts, building changes, sales, venture card value changes, card price shifts,
              and large trades all move it.
            </p>
            <Formula label="Stock price">
              base = max({R.stocks.minPrice}, round( {R.stocks.valuePercent}% × average property value in the district ))
            </Formula>
            <Formula label="Price with card and trades">
              price = max(1, round(base × (100 + card percent) ÷ 100) + trade offset)
            </Formula>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong>Property values set the baseline:</strong> the average includes every shop and plot in the
                district, owned or unowned, counting plots toward the district property count. A vacant plot counts as
                200 G. When any property gains value through investment, building, upgrade, renovation, or a card, the
                share price follows. Building fees other than the 3-Star Shop do not change stock prices.
              </li>
              <li>
                <strong>Large trades move the price:</strong> buying or selling{" "}
                <strong>{R.stocks.tradeImpactShares} or more shares</strong> at once moves the price by{" "}
                <strong>floor(price ÷ {R.stocks.tradeImpactDivisor}) + 1</strong> up for a buy or down for a sale. A sale
                never pushes the price below the shop-value baseline (after card modifiers).
              </li>
              <li>
                <strong>Card price shifts:</strong> venture cards can raise or lower a district&apos;s share price by a
                percent. The shift stays for the rest of the game.
              </li>
              <li>
                <strong>Stock purchase opens</strong> when you land on the Bank, pass the Bank, arrive at the Bank by
                venture card, or land on the Broker. You may buy from <strong>one district per visit</strong>.
              </li>
              <li>
                Choose 1–{R.stocks.maxSharesPerPurchase} shares at the current price, then press Buy. After that purchase,
                press <strong>Done</strong>; you cannot buy in another district during the same visit. The limit is per
                purchase, not a cap on total shares held.
              </li>
              <li>
                <strong>Sell stocks before you roll:</strong> at the start of your turn, press <strong>Sell stocks</strong>{" "}
                next to the roll button. You may sell any number of shares from any district you hold at the current price,
                then press Done.
              </li>
              <li>
                Press <strong>Done</strong> to close a bank or broker purchase. If you passed the Bank with steps left,
                your move continues from the Bank. Otherwise your turn ends. (If promotion or a win happens at the Bank,
                the game resolves that before the purchase screen opens.)
              </li>
              <li>Stocks add their market value to net worth. Price changes apply to every player at once. Trades are final.</li>
            </ul>
          </SectionCard>

          <SectionCard id="suits" eyebrow="Promotion day" title="Suits & promotion">
            <p>
              Four suit tiles sit on each board. Collect a suit by <strong>landing on or passing</strong> its tile. If you
              already hold that suit, nothing changes on the tile, but landing on a suit tile still draws a venture card.
            </p>
            <p>
              A <strong>Suit Yourself</strong> card fills one missing suit at the Bank. You can hold up to 9. At the Bank,
              missing suits are filled automatically with Suit Yourself cards when you have enough, then you promote and
              return all four suits. Venture cards can give, sell, or award Suit Yourself cards.
            </p>
            <div className="flex flex-wrap items-center gap-2" aria-label="The four suits">
              {SUIT_ORDER.map((suit) => (
                <span
                  key={suit}
                  className="inline-flex items-center gap-1.5 rounded-full border-2 border-ink/20 bg-cream px-3 py-1 text-xs font-extrabold"
                >
                  <SuitIcon suit={suit} color={suitToneColor(suit)} className="h-4 w-4" />
                  {SUIT_META[suit].label}
                </span>
              ))}
            </div>
            <p>
              When you reach the Bank with all four suits, or enough Suit Yourself cards to fill the missing suits, you{" "}
              <strong>promote</strong> before anything else at the Bank:
            </p>
            <Formula label="Salary on promotion">
              salary = {R.promotion.baseSalary} + {R.promotion.perLevel} × level before promotion + floor(total shop value
              ÷ {R.promotion.shopValueDivisor})
            </Formula>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                Missing suits are filled with Suit Yourself cards first. Your level goes up by 1, you collect that salary
                in cash, and all four suits are returned.
              </li>
              <li>Then the Bank checks your net worth. If you have reached the target, you win.</li>
              <li>
                If the game continues, the one-district stock purchase opens. If you passed the Bank with steps left,
                your move continues after you press Done.
              </li>
              <li>Your level also counts for venture cards that pay per level, and is shown on your player panel.</li>
            </ul>
          </SectionCard>

          <SectionCard id="cards" eyebrow="The venture deck" title="Venture cards">
            <p>
              The venture deck has <strong>125 cards</strong> from the 128-card Fortune Street Wii set. It includes all
              23 Standard-only cards from the Wii set (district growth and dips, extra stock cards, share tax, closing
              time, and more), the auction card #74, and all 5 arcade cards (#45, #68, #76, #125, #127). The other 3 Wii
              cards are left out because this game does not have cameo characters yet: the 3 cameo cards (#28, #91,
              #92). At the start of the game, the
              seeded generator shuffles the deck and deals{" "}
              <strong>{R.venture.cardsInGrid} distinct cards</strong> face down into an{" "}
              <strong>{R.venture.gridColumns} × {R.venture.gridRows} grid</strong>. Landing on a Venture tile or a Suit
              tile opens the grid so you can pick a panel; there is no top-card draw pile.
            </p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong>Picking a panel:</strong> your seat colour marks the panel, the card turns face up, and its effect
                resolves. Picked panels cannot be picked again. Hidden card faces are secret and are not shown in the
                public game view.
              </li>
              <li>
                <strong>Line bonuses:</strong> when your new mark completes a line of your colour in a row, column, or
                diagonal through that panel, you earn extra gold: {([4, 5, 6, 7, 8] as const).map((count) => `${count} in a row = ${R.venture.lineBonus[count]} G`).join(", ")}.
                Each completed line pays on its own; crossing lines both pay.
              </li>
              <li>
                <strong>Fresh grid:</strong> when all {R.venture.cardsInGrid} panels have been picked, the next landing deals
                a fresh {R.venture.cardsInGrid}-card grid and clears all marks.
              </li>
              <li>
                <strong>Optional cards:</strong> cards that say “You may” list the safe decline button first. Cards that
                name no eligible target resolve with no effect.
              </li>
            </ul>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-left text-sm">
                <caption className="sr-only">Venture card effects</caption>
                <thead>
                  <tr className="border-b-2 border-ink/30 text-[0.65rem] font-black uppercase tracking-wider text-ink-soft">
                    <th scope="col" className="py-2 pr-3">Card effect</th>
                    <th scope="col" className="py-2">What it does</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ["Shop and roll gold", "Take gold per shop (27–100 G), or roll the die for gold (50 or 85 G × roll; roll × level × 20 or 40 G), or take half your salary."],
                    ["Promotion day", "Promote at once, take your salary, and lose all suits. Win checks wait for the Bank."],
                    ["Suits and Suit Yourself", "Take one named suit (100 G instead if you hold it), take all four suits or a Suit Yourself card when all four are already held, or roll the die: 2–6 takes all four suits (100 G if all four are held), 1 loses all suits. Buy, gain, or roll Suit Yourself cards: the cap is 9, #100 pays 100 G at the cap, #99 pays 100 G when all four suits and 9 cards are held, and #89/#106 simply stop at 9."],
                    ["Cash and share losses", "Lose 10% or 20% of ready cash, or pay 2 G per share held. A shortfall opens the debt step."],
                    ["Shop value changes", "All your shops, one random district, or three random district picks grow by 7–30%; picks can repeat, so one district can grow twice or three times. Dips shrink one random district by 10% or 20%. All your shops can also shrink by 13% or 25%. Optional cards grow one shop by 20–75%."],
                    ["Roll growth and shop gamble", "Roll the die: odd grows your shops (2–20%), even grows other shops by 5% or takes/pays 20 G per shop."],
                    ["Sell a shop to the Bank", "Sell for 2–4 × value or value + 200/500 G. Forced cards require a shop; optional cards can be declined."],
                    ["Buy a shop by card", "Buy an unowned shop at base price, 2 × value, or value + 200 G, or buy any rival shop for 3–5 × value. A rival seller receives the full card price; the Bank takes no cut."],
                    ["Auction a property", "#74 Forced Auction: choose one owned property and auction it at 2 × value. The winner keeps it and pays you; with no bids the Bank pays 2 × value and resets it."],
                    ["Invest by card", "Choose one of your shops and invest your own cash. Paid Capital first takes a 100 G fee. Two cards invest up to 200 G or 400 G of the Bank's money at no cost to you. Optional."],
                    ["Shares and dividends", "Receive 20 random shares, 5 shares in every district, or 10 shares of the most valuable district. Take 10% or 20% of your share value in cash."],
                    ["Share price shifts and offers", "A random district rises 10–30% or falls 10–20%; Chosen Rise picks a district for +20%. Buy shares in one district at 90%, 100%, or 110% of market price. Sell stocks at 20% or 35% above market price. A stock sale does not move the price."],
                    ["Extra moves and warps", "Roll again, repeat your roll, move 1–2 more squares, or roll 7–8. Two extra-roll cards make the next owned-shop landing free or half price. Zoom to the Bank for free or for 100 G, a shop, a Suit/Venture tile, any non-card tile for 100 G, or any tile."],
                    ["Arcade minigames", "#45 and #125 roll the die: odd warps to the first Rest/Boon tile and resolves it; even warps to the first Arcade tile and plays a random minigame (with direction choice next turn). #68 plays Memory Block, #76 plays Round the Blocks, and #127 plays Round the Blocks then Memory Block. Direct-play cards do not move you."],
                    ["Direction, fees, and commissions", "Choose which direction to move on your next turn (one player or every player). Raise or lower shop fees by 30% or 50% until each owner's next turn, set every shop fee to a flat 100 G, or close every shop until each owner's next turn; some cards also roll again and move. Earn a 50% or 75% commission from the Bank on fees other players pay until your next turn."],
                    ["Other players", "Odd/even roll closes your shops or all other shops. Force every other player's next roll to 1 or 7. Pull every other player to your tile, swap other players, scramble everyone to one player's tile, or send warps to random tiles; moved players may choose direction next turn. Roll-based transfers collect from or pay first place, last place, or every other player. Transfer cards pay up to each payer's ready cash; cards that make you pay several players enter debt if your cash is short."],
                  ].map(([effect, detail]) => (
                    <tr key={effect} className="border-b border-ink/10 align-top last:border-b-0">
                      <th scope="row" className="w-48 py-2.5 pr-3 text-xs font-black">{effect}</th>
                      <td className="py-2.5 text-[0.85rem] font-semibold leading-relaxed text-ink">{detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs font-bold text-ink-soft">
              The card always prints its exact effect. Choices are listed as buttons in the card dialog.
            </p>
          </SectionCard>

          <SectionCard id="debt" eyebrow="When cash runs short" title="Debt & bankruptcy">
            <p>
              If you must pay a fee, a building fee, or a card loss and do not have enough cash, you enter the <strong>debt</strong> step.
              You must raise enough cash to pay the full amount due. A fee debt uses the full fee before your own
              dividend is credited; your dividend is recalculated from the shares you still hold when the fee settles:
            </p>
            <ol className="list-decimal space-y-1.5 pl-5">
              <li>
                <strong>Sell stocks</strong> at the current market price. Pick any district you hold and choose how many
                shares to sell, from 1 up to your holding. The default amount covers the shortfall; change it to any
                amount you want.
              </li>
              <li>
                <strong>Sell properties.</strong> A shop is bought by the Bank for 75% of its value: floor(shop value ×{" "}
                {R.sale.numerator} ÷ {R.sale.denominator}). The shop resets to base and is then auctioned starting at its
                base price; the winning bid goes to the Bank, and your debt resumes after the auction. A plot building
                gives 75% of its value and leaves a vacant plot; it is not auctioned. Ownership multipliers and stock
                prices follow the new property values. Properties can be bought again later.
              </li>
              <li>
                You may sell stocks and properties in any order. A foreclosure auction finishes before the debt resumes.
                As soon as your cash covers the amount due, the debt is paid and your turn ends. If you raise more cash
                than you need, the extra cash stays with you.
              </li>
              <li>
                If you sell every stock and property and your cash is still short, you go <strong>bankrupt</strong>.
              </li>
            </ol>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl border-2 border-brick/30 bg-[#fbe9dc] p-3">
                <p className="font-display text-base font-black leading-tight text-[#7a2b1c]">Fee debt bankruptcy</p>
                <p className="mt-1 text-xs font-semibold leading-relaxed text-[#7a2b1c]">
                  Your properties reset to unowned or vacant, your stocks are lost, and your remaining cash goes to the
                  property owner toward the unpaid fee. No dividend is paid.
                </p>
              </div>
              <div className="rounded-xl border-2 border-brick/30 bg-[#fbe9dc] p-3">
                <p className="font-display text-base font-black leading-tight text-[#7a2b1c]">Card loss bankruptcy</p>
                <p className="mt-1 text-xs font-semibold leading-relaxed text-[#7a2b1c]">
                  Your properties reset to unowned or vacant, your stocks are lost, and your remaining cash goes to the
                  Bank.
                </p>
              </div>
            </div>
            <p>
              A bankrupt player leaves the game: their token is removed and their seats are skipped in turn order. If only
              one solvent player remains, that player wins immediately.
            </p>
          </SectionCard>

          <SectionCard id="winning" eyebrow="The finish line" title="Winning the game">
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong>Reach the target at the Bank.</strong> After any promotion at the Bank, compare your net worth
                (cash + shop and plot building values + stock market value) with the target. If it is equal or higher, you win. This applies
                when you land on the Bank, pass it, or arrive by a venture card. The stock purchase screen does not open
                after a win.
              </li>
              <li>
                <strong>Be the last solvent player.</strong> If all other players are bankrupt, you win at once.
              </li>
              <li>Net worth is not checked on other tiles. Use the Bank as your finish line.</li>
            </ul>
            <p>
              The game-over dialog shows the winner and final standings. From there you can view the full Results screen,
              play again with the same table, or go home. The Results screen lets you start a rematch, change setup, or
              return home.
            </p>
          </SectionCard>

          <SectionCard id="controls" eyebrow="At the device" title="Local play controls">
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong>Hot-seat:</strong> human seats share this screen. Only the active human seat gets action buttons
                and dialogs. Pass the device when the turn banner shows another player&apos;s name.
              </li>
              <li>
                <strong>CPU seats:</strong> the banner shows when a CPU is thinking. The CPU uses only public game
                information and the same legal actions as a human. It cannot see hidden card faces, picked card values,
                or the generator state.
              </li>
              <li>
                <strong>Direction, roll &amp; exits:</strong> when your turn starts with a direction choice (all first
                turns, Bank landings, warps, and turning-point cards), press <strong>Go forward</strong> or{" "}
                <strong>Move backward</strong> before rolling. Before rolling, press <strong>Sell stocks</strong> if you
                want to sell shares, or <strong>Manage properties</strong> to renovate a plot building or start a
                voluntary auction. If you reach a branch, press an exit button in the banner or click a highlighted exit
                tile on the board.
              </li>
              <li>
                <strong>Dialogs:</strong> choices open in a dialog: shop offers, vacant plot building, investment (slider,
                presets, Max, and a live preview), investment target, Circus expansion, Balloonport travel, Estate Agency
                purchase, rival fees, the optional buyout after the fee, auction bidding, manage properties (renovation
                and voluntary auction), one-district stock purchase (including card prices), the {"8 × 8"} venture card
                grid, venture card choices, debt sales, and game over. Stock
                quantities use − / + buttons, a number field, and Max. Choices are blocked until you finish them. Escape
                closes only optional dialogs.
              </li>
              <li>
                <strong>Panels:</strong> the player panels show cash, net worth progress, level, shops, suit slots, shares,
                Suit Yourself count, resting status, direction choice, temporary fee modifiers, and commission. The
                district panel shows stock prices, average property value,
                venture card price shifts, trade price shifts, owners, and shareholders. The event log lists every action and money change. All three stay on the Game
                screen.
              </li>
              <li>
                <strong>Autosave &amp; resume:</strong> the game saves in this browser after every action. Refresh the page
                or open <strong>Resume Local Game</strong> from Home to continue exactly where you stopped. Starting a new
                game over an unfinished save asks for confirmation first.
              </li>
              <li>
                <strong>Abandon:</strong> press <strong>Abandon game</strong> on the Game screen. A confirmation dialog
                explains that the local save will be deleted. Nothing is deleted until you confirm.
              </li>
              <li>
                <strong>Keyboard:</strong> all buttons, dialogs, and sliders work with the keyboard. Tab moves through a
                dialog and Escape closes only optional dialogs, such as the pre-roll stock sale or abandon confirmation.
                The board tiles have text titles and the exit buttons name their destinations.
              </li>
            </ul>
          </SectionCard>

          <SectionCard id="reference" eyebrow="Quick sheet" title="Number reference">
            <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
              <dl>
                <KeyValue label="Dice">1 × d{R.dice.sides} (results 1–6)</KeyValue>
                <KeyValue label="Seats">{R.seats.min}–{R.seats.max}</KeyValue>
                <KeyValue label="Starting cash">
                  {formatNumber(R.startingCash.min)}–{formatNumber(R.startingCash.max)} G · step{" "}
                  {formatNumber(R.startingCash.step)} G · default {formatNumber(R.startingCash.default)} G
                </KeyValue>
                <KeyValue label="Target net worth">
                  {formatNumber(R.targetNetWorth.min)}–{formatNumber(R.targetNetWorth.max)} G · step{" "}
                  {formatNumber(R.targetNetWorth.step)} G · default {formatNumber(R.targetNetWorth.default)} G
                </KeyValue>
                <KeyValue label="Max capital per shop">
                  uninvested room = multiplier × base price (4–6 shops: 0.5 / 1 / 3 / 9 / 11 / 13; 7 shops: 0.5 / 1 / 3 /
                  9 / 11 / 13 / 15; 8 shops: same with 18; 3 shops: 1 / 2 / 5; 2 shops: CSMM 0.5 / 2)
                </KeyValue>
                <KeyValue label="Per-turn investment budget">{formatNumber(R.investment.turnLimit)} G</KeyValue>
                <KeyValue label="Vacant plot land value">{R.vacantPlot.landValue} G</KeyValue>
                <KeyValue label="Plot buildings">
                  {PLOT_BUILDING_IDS.filter((id) => id !== "threeStarShop").length} types at 200 G · limit 2 each · Tax Office max 1 · 3-Star Shop 1,000 G max 1
                </KeyValue>
                <KeyValue label="Circus fees / expansion">
                  {R.vacantPlot.circus.fees.join(" / ")} G · expand {R.vacantPlot.circus.upgradeCost} G up to {R.vacantPlot.circus.maxUpgrades} times
                </KeyValue>
                <KeyValue label="Checkpoint toll">{R.vacantPlot.checkpoint.startToll} G · +10 G each rival pass or landing</KeyValue>
                <KeyValue label="Home fee">{R.vacantPlot.home.perOwnerLevel} G × owner level</KeyValue>
                <KeyValue label="Balloonport / Tax Office">
                  floor({R.vacantPlot.balloonport.percentOfSalary}% of owner salary) · tax owner +{R.vacantPlot.taxOffice.ownerNetWorthPercent}% / rival −{R.vacantPlot.taxOffice.visitorNetWorthPercent}% of net worth
                </KeyValue>
                <KeyValue label="Renovation sale">{R.vacantPlot.renovationSalePercent}% of old building value · new building full price</KeyValue>
              </dl>
              <dl>
                <KeyValue label="Buyout cost (after the fee)">{R.forceBuy.multiplier} × shop value</KeyValue>
                <KeyValue label="Buyout split">owner {R.forceBuy.sellerMultiplier} × value · Bank {R.forceBuy.bankMultiplier} × value</KeyValue>
                <KeyValue label="Venture card grid">{R.venture.gridColumns} × {R.venture.gridRows} = {R.venture.cardsInGrid} panels</KeyValue>
                <KeyValue label="Card line bonus">4/5/6/7/8 in a row → {([4, 5, 6, 7, 8] as const).map((count) => `${R.venture.lineBonus[count]} G`).join(" / ")}</KeyValue>
                <KeyValue label="Debt shop sale value">
                  floor(value × {R.sale.numerator} ÷ {R.sale.denominator}) · then auction starts at base price
                </KeyValue>
                <KeyValue label="Debt plot building sale value">
                  floor(value × {R.sale.numerator} ÷ {R.sale.denominator}) · plot becomes vacant, no auction
                </KeyValue>
                <KeyValue label="Auction bids">
                  +{R.auction.bidIncrement} G steps · voluntary starts at value · card #74 starts at {R.auction.cardStartingMultiplier} × value · foreclosure starts at base price
                </KeyValue>
                <KeyValue label="Fee dividends">
                  {R.fee.dividendPerSharePercent}% per share · max {R.fee.maxDividendPercent}% · paid by the Bank
                </KeyValue>
                <KeyValue label="Temporary fee cards">
                  +30% / −50% or flat 100 G until each owner&apos;s next turn
                </KeyValue>
                <KeyValue label="Commission cards">
                  50% / 75% of fees other players pay, paid by the Bank until your next turn
                </KeyValue>
                <KeyValue label="Commission squares">
                  Boon 20% · Boom 50% · same rule until your next turn
                </KeyValue>
                <KeyValue label="Fee formula">
                  floor(baseFee × ownership multiplier × (base price + 2 × invested) ÷ base price)
                </KeyValue>
                <KeyValue label="Salary">
                  {R.promotion.baseSalary} + {R.promotion.perLevel} × level before promotion + floor(total property value ÷{" "}
                  {R.promotion.shopValueDivisor})
                </KeyValue>
                <KeyValue label="Stock price">
                  round({R.stocks.valuePercent}% × average property value), adjusted by card % and 10+ share trades
                </KeyValue>
                <KeyValue label="Stock trade impact">
                  {R.stocks.tradeImpactShares}+ shares → ±(floor(price ÷ {R.stocks.tradeImpactDivisor}) + 1)
                </KeyValue>
                <KeyValue label="Stock buy limit">
                  {R.stocks.maxSharesPerPurchase} shares per district per visit
                </KeyValue>
                <KeyValue label="Gold limit">{formatNumber(R.maxGold)} G</KeyValue>
              </dl>
            </div>
            <p className="text-xs font-bold text-ink-soft">
              All of these numbers come from one shared rules file. If a number changes there, the rules, engine, tests,
              and this page use the same value.
            </p>
          </SectionCard>
        </div>

        <div className="mt-5 flex flex-col items-center gap-3 text-center">
          <StorySwirl className="h-8 w-28 text-marigold" />
          <div className="flex items-center gap-2">
            <BrandMark size={38} />
            <p className="font-display text-2xl font-black leading-tight">Ready to roll?</p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Link to="/setup" className="ink-button btn-primary">
              Set up a local game
            </Link>
            {game ? (
              <Link to="/game" className="ink-button btn-secondary">
                Resume Local Game
              </Link>
            ) : null}
            <Link to="/" className="ink-button btn-secondary">
              Back to home
            </Link>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}

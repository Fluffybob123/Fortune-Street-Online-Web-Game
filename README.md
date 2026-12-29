# Fortune Avenue

Fortune Avenue is an original, local hot-seat browser board game for 2–4 players (human and CPU seats). Stage 1 ships a deterministic rules engine, shared data package, four built-in boards, four starter characters, 125 venture cards from the Fortune Street Wii set dealt into an 8 × 8 card grid, and a complete React interface with autosave and resume.

Everything runs in the browser. There is no server, database, account system, or external runtime asset.

## Quick start

Requirements: Node.js 20 or newer and npm.

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.

To play the production build locally:

```bash
npm run build
npm run preview
```

`npm run preview` serves the built app at `http://localhost:4173`.

## Deploy to Netlify

The repository includes `netlify.toml`. Connect the Git repository to Netlify and use the default build settings from that file:

- Build command: `npm run build`
- Publish directory: `apps/web/dist`
- Node.js: 22

Netlify runs the root workspace build and publishes the web app. The rewrite rule sends every path to `/index.html`, so direct links and page refreshes on `/setup`, `/game`, `/results`, and `/how-to-play` work. No environment variables, server, or functions are needed.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the Vite dev server for `apps/web` on port 5173. |
| `npm run build` | Typechecks the web app and writes the production bundle to `apps/web/dist`. |
| `npm run preview` | Serves the production bundle on port 4173. |
| `npm test` | Runs the Vitest suite once (shared data tests and engine rule tests). |
| `npm run test:watch` | Runs Vitest in watch mode. |
| `npm run typecheck` | Runs strict TypeScript checks in all workspaces. |
| `npm run lint` | Runs ESLint over the repository. |

## Workspace layout

```
apps/web              React 18 + Vite + React Router + Tailwind + Zustand UI
  src/App.tsx         Routes: /, /setup, /game, /results, /how-to-play
  src/pages           Home, Local Setup, Game, Results, How to Play
  src/components      Board, action banner, dialogs, panels, modal, SVG art
  src/store           Zustand store and localStorage save/load
  src/lib             Setup draft, player display helpers, formatting
packages/shared       Zod schemas, GAME_RULES, catalogs, starter characters,
                      venture cards, board format validator, 4 board JSON files
packages/engine       Pure deterministic rules engine and CPU players
  src/engine.ts       createGame, getPublicView, getStandings
  src/actions.ts      getLegalActions, getDefaultAction, applyAction
  src/flow.ts         Movement, landings, bank, payments, debt, turns
  src/selectors.ts    Derived values (prices, fees, net worth, levels)
  src/bot.ts          getBotAction (easy, normal, hard)
  src/rng.ts          Seeded mulberry32 generator
  tests/              Rule, flow, shop, stock/debt, venture, and bot tests
```

## How to play

- **Home** explains the game and shows a saved game banner when a local save exists.
- **Play Local** (`/setup`) chooses a board, 2–4 seats, a different starter character for each seat, and Human/CPU with a difficulty for each CPU. Starting cash and target net worth come from the selected board and can be adjusted in the sidebar.
- **Game** (`/game`) shows the turn banner, board, player panel, district and stock panel, and event log. Sell stocks before you roll if you want, choose a direction when asked, roll the die, choose exits when a tile branches, then answer the dialogs (buy or decline a shop, buy and build a vacant plot, invest or expand a building, pay a rival fee, decide on a buyout after the fee, bid at an auction, play an arcade minigame (Round the Blocks, Memory Block, Dart of Gold, or Slurpodrome), choose a Balloonport destination or Estate Agency shop, buy stocks in one district, pick a venture card grid panel and resolve the card, sell assets to cover a debt). Before you roll, use Manage properties to renovate a plot building or start a voluntary auction.
- **Results** (`/results`) shows the winner, game stats, and net-worth breakdown. You can play again with the same setup and a fresh seed, or go back to setup with the table settings prefilled.
- **How to Play** (`/how-to-play`) is the full rules reference, including tile tables, venture card tables, and rule numbers read from `GAME_RULES`.

Controls are mouse, touch, and keyboard. Dialogs trap focus, close on Escape only when closing is safe, and never close required decisions by accident. Abandoning a game or replacing an in-progress save asks for confirmation first. The board scrolls sideways on narrow screens so tiles and text stay large enough to read.

### Rule summary

- Players start at the Bank with a direction choice. On your turn, choose forward or backward when asked, then you may sell stocks at the current price before rolling. Roll one die and move; forward moves follow tile exits, backward moves follow incoming exits. Passing a suit tile collects that suit, and passing the Bank resolves promotion, a win check, and then a one-district stock purchase. Landing on the Bank, arriving by a warp, or drawing a turning-point card grants direction choice for your next turn; passing the Bank does not.
- Landing on an unowned shop offers it at its base price (shown on its tile as a blue Buy badge). Your buying power is cash plus stock market value; if cash is short, stocks sell automatically in district order after purchase. You can invest only when you land on one of your own shops, and only in that shop. The 999 G per-turn budget and the ownership-based capital cap limit investment. Landing on a rival shop always means paying its fee first: fee = floor(baseFee × ownership multiplier × (basePrice + 2 × invested) ÷ basePrice), matching the Wii integer truncation. After the fee is paid in full, you may buy out the shop for 5 × shop value if your remaining cash still covers it; the rival owner receives 3 × value and the Bank keeps 2 × value. A card buyout pays the full card price to the rival owner.
- Fees use the Wii district-size table (shops owned 1, 2, …): 4-shop: 1 / 1.25 / 2.5 / 5; 5-shop: 1 / 1.25 / 2 / 3.25 / 6; 6-shop: 1 / 1.25 / 2 / 2.75 / 4.25 / 6.75; 7-shop: 1 / 1.25 / 1.75 / 2.75 / 3.75 / 5.25 / 7.5; 8-shop: 1 / 1.25 / 1.75 / 2.5 / 3.5 / 4.5 / 6 / 8. The owner receives the full fee. The Bank pays dividends of 4% per share, capped at 20% for 5 or more shares; the payer's own dividend lowers their net cost. A full 4-shop monopoly at 9 × base price invested reaches 95 × base fee.
- Temporary fee cards change shop fees until each owner's next turn: +30% or −50% (applied to the normal fee and rounded down), a flat 100 G fee, or all shops closed (resting). Commission cards (50% or 75%) pay the holder from the Bank on fees other players pay, rounded down, on top of the full fee. Boon squares grant the same kind of 20% commission and Boom squares grant 50% until the holder's next turn. A player never earns commission on their own fee, a resting shop pays no fee or commission, and buyout prices do not change.
- A district's stock price is max(10, round(4% × average shop value)), then adjusted by percent card modifiers and an additive trade offset. Buying or selling 10 or more shares at once moves the price by floor(price ÷ 16) + 1; a sale stops at the value-based floor. Passing or landing on the Bank, arriving there by card, or landing on the Stock Broker opens stock purchase: buy 1–99 shares in one district per visit, then press Done.
- Vacant plots are property tiles with a 200 G land value. They count as district property slots for shop counts, fee multipliers, capital limits, and stock averages. Landing on a vacant plot offers seven buildings: Checkpoint, Circus, Home, Balloonport, Tax Office, Estate Agency (200 G each), and 3-Star Shop (1,000 G). The price includes the land. Limits are global: max 2 of each building, except Tax Office and 3-Star Shop (max 1). A plot holds one building. Plot property value = building cost + Circus upgrades (100 G each) + 3-Star invested capital + card value changes; a vacant plot is worth 200 G. 3-Star Shop acts as a normal shop (base value 1,000 G, base fee 200 G) with fees, dividends, investment, and buyout. Other buildings charge their own fees directly to the owner with no district dividend: Checkpoint toll starts at 10 G and rises 10 G on each rival pass or landing; Circus fees are 100 / 500 / 1,000 / 2,000 G (owner expands on landing for 100 G, up to 3 times); Home charges 30 G × owner level and pulls all other players to the owner's tile with no landing effects; Balloonport charges floor(10% of owner salary) and lets the owner fly to any tile and resolve that landing; Tax Office pays the owner floor(5% of own net worth) from the Bank on owner landing and charges rivals floor(10% of visitor net worth), which can enter debt; Estate Agency charges no fee, rests rivals, and lets the owner buy any unowned normal shop at base price. Commission cards apply to building fees. After paying a building fee, a buyout is offered at 5 × property value where the fee applies (not Estate Agency). Before rolling, the active player may renovate an owned plot building: the old building sells to the Bank for 75% of its value and the new building costs full price, resetting level, toll, invested capital, and card value changes. Same-building renovation is not allowed.
- Auctions use 10 G bid steps. Bidders are the other solvent seats in order after the seller. A bidder may bid up to cash plus stock market value; stocks sell automatically if cash is short at settlement. A voluntary auction starts before rolling at the current property value. The winner pays the seller; if no one bids, the Bank pays that starting value to the seller and the property resets. Card #74 forces an auction of a chosen owned property at 2 × value: the winner keeps the property and pays the seller, and with no bids the Bank pays 2 × value and resets it. In a debt foreclosure, a shop sells for 75% of value at once and is auctioned starting at base price; the winning bid goes to the Bank, and with no bids it stays unowned at base. Debt sale of a plot building gives 75% of its value and leaves a vacant plot. The remaining debt resumes after a foreclosure auction.
- Arcade tiles are neutral: no owner, fee, or purchase price. Landing on one starts a random minigame from the seeded generator: Round the Blocks (stop three rows of three symbols; eight 3-in-a-row lines, multiple lines pay; Lanterns 50 G × level, Lucky 7s 500 G × level, Stock 5 × level shares of the most valuable district, Suit Yourself 1 card per line up to 9, Warp to any tile), Memory Block (pick 1 of 6 ? blocks; +10% all owned shops, 50 G × level, Suit Yourself card, 10 shares of the most valuable district, or −5% all owned shops), Dart of Gold (first dart picks one of six items: 10/30/100 G × recipient level, 10 random-district shares, +5% shops, or −5% shops; second dart picks one solvent player or everyone), or Slurpodrome (five slimes with 1–3 visible coin chests; lander picks first, then other solvent players in turn order; each coin chest pays its backer 20 G, the winner's backer gets 100 G × level, knocked-out slimes keep collected coins). Resolving the minigame ends the turn. Built-in boards have 1–2 Arcade tiles.
- Debt lets you choose how many shares to sell in each district you hold (1 up to your holding), at the full current price. Shops sell for 75% of value and are then auctioned at base price; plot buildings sell for 75% and the plot becomes vacant. Bankruptcy resets properties, clears stocks, suits, and Suit Yourself cards, and pays remaining cash to the fee creditor or Bank.
- Four suits raise a player's level. Suit Yourself cards fill one missing suit each at the Bank (maximum 9). Salary is 250 + 150 × level before promotion + floor(total shop value ÷ 10).
- Reach the target net worth at the Bank to win, or be the last solvent player.
- Exact numbers for every rule live in `packages/shared/src/constants.ts` (`GAME_RULES`).

### Fortune Street reference and rule choices

This version follows the Fortune Street Wii turn structure where it fits the existing engine:

- Turn order: direction choice when granted, optional stock sale before the roll, roll and move, passing/landing effects, then the landing action and next seat.
- Direction choice: all players start on the Bank and pick a direction before their first roll. Landing on the Bank, arriving at the Bank by warp, landing on a Warp tile, every warping card, and turning-point cards grant direction choice for the next turn. Passing the Bank does not. Forward movement follows tile exits; backward movement follows incoming exits, with incoming exits offered at backward branches.
- Shop investment is optional only when you land on your own shop, and only for the shop you landed on.
- Bank pass, Bank landing, card arrival at the Bank, and Stock Broker each allow one stock purchase in one district, from 1 to 99 shares. The 99-share limit is per purchase, not a total holding cap.
- Stocks can be sold at the start of your turn before rolling, in any district and any quantity up to your holding.
- During debt you choose the number of shares to sell in each district, up to your holding, at the full current price.
- Rival shops always require the fee first. After the fee is paid in full, the player may buy out the shop for 5 × shop value if the cash left after the fee covers it. The rival owner receives 3 × value and the Bank keeps 2 × value. A resting owner charges no fee and offers no buyout.
- The venture card system: an 8 × 8 grid of 64 distinct cards dealt from a 125-card pool drawn from the 128-card Fortune Street Wii deck. The pool includes all 23 Standard-only cards, card #74 Forced Auction, and all 5 arcade cards (#45/#68/#76/#125/#127). The 3 omitted cards need cameo characters (#28/#91/#92). Landing on a Venture or Suit tile opens the grid; the picked panel gets the player's seat colour, lines of 4–8 same-colour marks pay 40/50/60/70/200 G per line, the card is revealed, then it resolves. The grid resets when all 64 panels are picked.
- Shop value changes from cards (growth and dips) are kept as an extra value on the shop, so buyouts, sales, net worth, salary, stock prices, and capital room use the current value. Card value changes do not change the fee formula.
- Card rules verified against Wii sources: District Growth (#16) makes three +10% picks and may pick the same district more than once. Card buyouts (#65/#79/#98) pay the rival the full card price. Extra-move cards #55 and #56 make the bonus-roll landing fee free or half price. Zoom cards to the Bank (#54) or to a non-suit/non-venture tile (#58) cost 100 G; #53 zooms to the Bank for free. Bank-funded Capital cards (#71/#121) invest Bank money up to 200 G or 400 G. Stock Exit cards (#35/#69) sell shares in one district at 35% or 20% above market without moving the price. Suit Yourself awards cap at 9 cards: #100 pays 100 G at the cap, #99 gives a Suit Yourself card when all four suits are held and 100 G if 9 cards are also held, and #89/#106 simply stop at 9 because sources do not document a gold payout for them. Direction cards #1 and #117 grant direction choice to the drawer or to every player. Temporary fee cards are #8 (+30% all, roll again), #10 (−50% all, roll again), #30 (flat 100 G all, roll again), #9 (all shops closed, roll again), #19 (+30% own), #25 (−50% own), and #90 (+30% all). Card #90's printed Wii text says "until your next turn", but GameFAQs reports that each shop's +30% actually ends at its owner's next turn, which the engine follows. Commission cards #26 (50%) and #118 (75%) pay the holder from the Bank on fees other players pay, rounded down, on top of the full fee, until the holder's next turn. Transfer cards #4/#116 (first place) and #84/#122 (first-place cash cut) skip a drawer who is already first; tie handling applies to every tied leader. Cards #11/#102 take from every other player, #86 takes 100 G from each, and #114 takes 40 G × level from each; payments cap at each payer's ready cash. Cards #14/#104 give every other player 30/80 G; #40/#119 give 10%/20% of ready cash to last place; #44 rolls and pays 44 G × roll to last place. When the drawer is short, the payment enters debt and the recipients are paid when the loss is settled. #83 rolls odd/even for a random self-warp (landing resolves) or random warps for everyone else (landings do not resolve). #88 rotates other players' positions in seat order; #96 gathers everyone except one random other player at that player's tile. Boon squares grant 20% commission and Boom squares grant 50%, matching the Boom-square note on #26. All 125 cards map to real Wii cards; the unverified duplicate all-four-suits card was replaced with #53. Card #74 Forced Auction auctions a chosen owned property at 2 × value; the winner keeps it and pays the seller, and with no bids the Bank pays 2 × value and the property resets.
- Shop tiles show the buy cost before purchase and the rent fee for owned shops. Vacant plots show Build 200 G and the LOT mark; built plots show their Fee and owner. In the pre-roll panel you can manage properties to renovate or auction.

Not yet implemented from Fortune Street Wii: card shops and other new tile types, cameo characters, the 3 cameo cards, and some card-specific edge cases. Official Wii boards normally have 4–6 shops per district; Moonpetal Orchard has 7-shop districts, which use the real 7-shop table row (fee 7.5× and 15 × base value extra capital room at full ownership). The internal Wii tables also include an 8-shop row, which the engine uses for custom boards; a 2-shop district uses the CSMM tiny-district patch values because the vanilla table has no valid 2-shop data. Fee and capital tables follow the Wii game data published by the Fortune Street Modding project; card details follow Super Mario Wiki, GameFAQs, and IGN notes. Every card text prints its exact effect.

The in-app **How to Play** screen is the authoritative, complete rules text.

## Built-in data

### Boards

| Board | Theme | Default start / target | Tiles | Districts |
| --- | --- | --- | --- | --- |
| Hearthlight Row | Cosy Market Town | 2,000 G / 12,000 G | 37 | 4 |
| Saffron Docks | Sunlit Harbor | 2,500 G / 15,000 G | 36 | 5 |
| Moonpetal Orchard | Moonlit Garden | 3,000 G / 16,000 G | 44 | 4 |
| Clockwork Heights | Sky Tram City | 2,000 G / 15,000 G | 41 | 4 |

Every board is stored as JSON in `packages/shared/src/boards/` and is checked by `validateBoard()` when the shared package loads. A valid board uses the version 1 `BoardMap` format: text fields within limits, starting cash 1,000–10,000 G in 500 G steps, target net worth 5,000–50,000 G in 1,000 G steps and above starting cash, 16–64 tiles on a 16 × 12 grid, exactly one Bank, at least two Venture tiles, one Broker tile, 1–2 Arcade tiles, at least one of each suit, 2–6 districts using the accessible palette with 2–8 shops each, 1–2 exits per tile, valid warp links, and full reachability (every tile reachable from the Bank and the Bank reachable from every tile, using normal exits and warp links). All coordinate, exit, and palette checks return a list of readable errors instead of throwing.

### Starter characters and catalogs

Stage 1 includes four original starter characters in `packages/shared/src/characters.ts`: Mira Quill, Bram Oakes, Tessa Fen, and Coro Wren. Their looks are built from the shared catalog ids in `packages/shared/src/catalogs.ts` (skin tones, hair styles, hair colours, eye colours, outfits, outfit colours, accessories, emblems), so the same data can support a Stage 2 character creator. Stage 1 does not include a creator UI.

### Venture cards

The 125 cards live in `packages/shared/src/cards.ts`. Each card has a stable id, title, original player-facing text, and one of 51 typed effects (shop gold, roll gold, suits and Suit Yourself, promotion, cash and share losses, shop value changes, sales, purchases, card investment and Bank-funded investment, shares and dividends, share-price shifts, card stock buy/sell offers, extra moves with optional fee discounts, paid warps, direction choice, temporary fee modifiers, commissions, player-to-player transfers, swaps, scrambles, random warps, arcade dice warps, direct-play arcade minigames, and other effects on players). Every card maps to one of the 128 Fortune Street Wii cards; the pool includes all 23 Standard-only cards and the 5 arcade cards. Card text always states the exact numbers used by the engine.

At setup, the seeded generator shuffles the deck and deals 64 distinct cards into `secret.cardGrid`. `ventureMarks` holds the public seat colour (or null) for each of the 64 panels. Landing on a Venture or Suit tile opens the grid (`venturePick`); picking a panel marks it, pays any line bonus, reveals the card, and opens the card pending. When every panel is picked, the next landing deals a fresh grid and clears the marks. Old saves with a draw pile are upgraded on load by `upgradeSavedGame`.

Memory Block deals six hidden prize cards into `secret.arcadeBlocks` for the current arcade visit; the public view strips this, so hidden block contents never leak to the UI or CPU seats.

Some card effects are permanent or long-lasting changes: `ShopState.extraValue` holds percent-based shop growth or dips, `DistrictState.stockModifier` holds share-price percent changes, `DistrictState.stockOffset` holds the additive price change from 10+ share trades, `PlayerState.suitYourself` holds Suit Yourself cards, and `PlayerState.forcedRoll` holds a forced next roll. `PlayerState.heading` and `PlayerState.directionChoice` hold the current travel direction and a pending direction choice; `PlayerState.shopFeePercent`, `shopFeeFlat`, and `commissionPercent` hold temporary card modifiers that clear at the owner's next turn. Missing fields on old saves count as zero or none.

## Engine contract

`packages/engine` is pure TypeScript. It does not import React, DOM APIs, Node APIs, or any network or storage code.

| Export | Purpose |
| --- | --- |
| `createGame(config, boardOverride?)` | Validates config and returns a complete new `GameState`. Same config + seed → same card grid, first seat, and state. |
| `getLegalActions(state, seat)` | Returns legal `GameAction` objects for the active seat in the current phase. |
| `getDefaultAction(state, seat)` | Returns a safe default action for the current phase (used as the CPU fallback). |
| `applyAction(state, action)` | Checks phase, active seat, and legality, then returns `{ ok: true, state }` with a new state or `{ ok: false, error }` without changing the input. |
| `getPublicView(state)` | Returns the state with the `secret` field removed. |
| `upgradeSavedGame(state)` | Brings an older local save up to the current shape (for example, a missing 8 × 8 card grid or an old pending card) without changing visible game data. |
| `getBotAction(state, seat, difficulty)` | Chooses an action for a CPU seat using easy, normal, or hard strategy. |
| `getStandings(state)` | Ranks players by final net worth with bankrupt players last. |

### Determinism and RNG

- Every random choice goes through the mulberry32 generator in `packages/engine/src/rng.ts`, driven by the game seed. No unseeded `Math.random()`, `crypto`, dates, or platform APIs are used by the engine.
- `createGame` shuffles the 125-card deck, deals 64 cards into the 8 × 8 grid, and picks the first seat from the seeded generator. The setup screen picks a fresh seed for each new game and passes it to the engine; tests and replays pass an explicit seed.
- `getLegalActions` + `applyAction` are the only way the UI changes a game. All money, stock, shop, debt, and win checks live in the engine so the UI cannot drift from the rules.

### State, secrecy, and saves

- `GameState` is plain JSON: setup, board snapshot, players, shop states, district modifiers, public `ventureMarks`, turn/phase, pending decision, movement path, log entries, and a separate `secret` object.
- `secret` holds the seed, RNG state, the face-down 64-card `cardGrid`, and hidden Memory Block prizes (`arcadeBlocks`) during a Memory Block visit. `getPublicView` strips it, so hidden card faces and block contents never reach the UI or CPU seats. The UI renders only the public view returned by `getPublicView` and never reads `.secret` for display.
- Local saves use the key `fortune-avenue:local-save:v1` in `localStorage` and store `{ version: 1, savedAt, game }`. The saved game includes the secret state so a reload can continue the same deck and turn. A save is written after every applied action and reloaded on refresh.
- A saved game stays available until the player abandons it (with confirmation) or starts a replacement game (with confirmation). A finished game stays saved until a new game starts.

## Adding content

### Add a board

1. Add `packages/shared/src/boards/<board-id>.json` using an existing board as a template for the `BoardMap` shape.
2. Import it in `packages/shared/src/boards.ts`, add it to `BUILT_IN_BOARDS`, and pass it through `loadBoard(raw, fileName)` so it is validated at load.
3. Run `npm test`; shared tests verify every built-in board, and `validateBoard()` reports exact field and tile errors.
4. Board thumbnails on Home and Setup are drawn from board tile coordinates and district colours, so no extra art file is required.

### Add a venture card

1. Append a card to `VENTURE_CARDS` in `packages/shared/src/cards.ts` with a unique id, short title, exact text, and an existing effect type. Keep the text and effect numbers in sync.
2. Add the card to the pool through `VENTURE_CARD_IDS` (derived from `VENTURE_CARDS`). The pool must hold at least 64 cards for the 8 × 8 grid deal.
3. Run `npm test`. Engine tests reveal every card through the grid; add a focused test for any new effect type in `packages/engine/tests/venture.test.ts`. A new effect type also needs a schema entry, engine handling, bot scoring, and dialog text.

### Add a starter character

1. Append an entry to `STARTER_CHARACTERS` in `packages/shared/src/characters.ts` using ids from `CHARACTER_CATALOG`.
2. The character picker, Setup summary, player panels, and avatars read from `STARTER_CHARACTERS`, so it appears automatically.
3. `validateStarterCharacter()` checks the name length (1–14 visible characters) and that every look id exists in the catalog. Setup requires each seat to use a different character.

## Testing

`npm test` runs 334 tests across 12 files:

- **Shared (28 tests):** schemas, `GAME_RULES`, starter characters, the 125 venture cards and their text, accessible palette, and all four boards through `validateBoard` (including the 1–2 Arcade tile rule), plus invalid board cases.
- **Engine (306 tests):** deterministic setup, movement and exits, warps, passing and landing effects, bank promotion/salary/Suit Yourself/win checks, shops, investments, rival fees and ownership multipliers, dividends, optional buyouts with the 3×/2× split, stock prices and 10+ share trade impact, one-district 1–99 share purchases, pre-roll sales, 75% debt sales, bankruptcy cleanup, vacancy plot purchases and all seven plot buildings, renovation, Checkpoint toll, Circus expansion, Home gather, Balloonport travel, Tax Office, Estate Agency, 3-Star Shop investment, voluntary/card/debt auctions with stock auto-sale, foreclosure, old-save upgrade for plots, the 8 × 8 venture card grid, line bonuses, old-save upgrades, card effects, paid warps, landing discounts, card stock sales, Bank-funded investment, direction choice and backward movement, temporary fee modifiers and commissions, player-transfer cards, swaps, scrambles, random warps, Boon and Boom squares, new cards, arcade tiles and all four minigames (Round the Blocks, Memory Block, Dart of Gold, Slurpodrome), arcade cards and queued games, arcade old-save defaults, turn rotation, public view secrecy, and bot behaviour across difficulties.

`npm run typecheck` uses strict TypeScript across all workspaces. `npm run lint` uses ESLint with TypeScript, React Hooks, and React Refresh rules.

## Stage 1 scope

Included:

- Local hot-seat play for 2–4 seats with any mix of human and CPU players.
- Four built-in boards with 1–2 Arcade tiles each, four starter characters, 125 venture cards dealt into an 8 × 8 grid.
- Complete rules engine with legal-action checking, defaults, and CPU players.
- Home, Local Setup, Game, Results, and How to Play screens.
- Buy/decline, vacant plot building, 3-Star/Checkpoint investment target, Circus expansion, Balloonport travel, Estate Agency shop purchase, invest, rival fee, rival buyout, auction bidding, arcade minigame dialogs (Round the Blocks, Memory Block, Dart of Gold, Slurpodrome), manage properties (renovation and voluntary auction), one-district stock buy, pre-roll stock sale, 8 × 8 venture card grid, venture card choices, debt, game-over, abandon-confirm, and replace-save dialogs.
- Autosave/resume, hop-by-hop token animation, persistent player/district/event-log panels, keyboard-accessible modals.
- Original branding and characters, inline SVG/CSS art, and locally bundled fonts (`@fontsource/fraunces` and `@fontsource/nunito`).

Not included (left for later stages):

- Online play, accounts, cloud saves, or any server.
- Character creator UI and custom board editor.
- Stage 2 features of any kind.

All art is original SVG/CSS drawn in the app. All brand names, board names, shop names, characters, and card text are original to Fortune Avenue.

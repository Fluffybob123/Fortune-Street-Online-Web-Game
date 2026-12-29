import { VentureCardSchema, type VentureCard } from "./schemas";

/**
 * Venture cards for the Standard rules deck. Every card is one of the 128 Fortune Street Wii
 * cards; titles and wording are original to Fortune Avenue. Text always states the exact
 * numbers used by the engine. The 3 cameo cards are left out, so this is a 125-card subset
 * of the Wii deck.
 */
export const VENTURE_CARDS: readonly VentureCard[] = [
  {
    id: "roll-again",
    title: "Venture On",
    text: "Roll the die again and move forward.",
    effect: { type: "extra-move", mode: "roll" },
  },
  {
    id: "space-hop",
    title: "Space Hop",
    text: "Zoom to any tile that is not a Suit or Venture tile.",
    effect: { type: "warp", target: "non-venture-non-suit" },
  },
  {
    id: "shop-hop",
    title: "Shop Hop",
    text: "Zoom to any shop tile.",
    effect: { type: "warp", target: "shop" },
  },
  {
    id: "card-hop",
    title: "Card Hop",
    text: "Zoom to any Suit or Venture tile, then resolve that tile.",
    effect: { type: "warp", target: "venture-or-suit" },
  },
  {
    id: "small-bloom",
    title: "Small Bloom",
    text: "All of your shops grow by 7%.",
    effect: { type: "expand-shops", scope: "yours", percent: 7 },
  },
  {
    id: "capital-boost",
    title: "Capital Boost",
    text: "Choose one of your shops and invest your own cash in it.",
    effect: { type: "invest-capital", fee: 0 },
  },
  {
    id: "market-chill",
    title: "Market Chill",
    text: "The value of all your shops drops by 13%.",
    effect: { type: "shrink-shops", scope: "yours", percent: 13 },
  },
  {
    id: "piggy-bank",
    title: "Piggy Bank",
    text: "Roll the die and take 50 times the number rolled from the Bank.",
    effect: { type: "gain-roll-bank", perRoll: 50 },
  },
  {
    id: "district-growth",
    title: "District Growth",
    text: "Shops grow by 10% in three random district picks. A district picked more than once grows again.",
    effect: { type: "expand-shops", scope: "random-three-districts", percent: 10 },
  },
  {
    id: "half-pay",
    title: "Half Pay",
    text: "Take half of your current salary from the Bank.",
    effect: { type: "gain-half-salary" },
  },
  {
    id: "bank-buyback",
    title: "Bank Buyback",
    text: "The Bank buys one of your shops for 2 × its value. Choose the shop.",
    effect: { type: "sell-shop", payout: "x2", forced: true },
  },
  {
    id: "small-expansion",
    title: "Small Expansion",
    text: "You may choose one of your shops. It grows by 20%.",
    effect: { type: "expand-shop", percent: 20 },
  },
  {
    id: "share-gift",
    title: "Share Gift",
    text: "Receive 20 shares in a district picked at random.",
    effect: { type: "gain-stocks-random", shares: 20 },
  },
  {
    id: "cash-out",
    title: "Cash Out",
    text: "You may sell one of your shops to the Bank for 2 × its value.",
    effect: { type: "sell-shop", payout: "x2", forced: false },
  },
  {
    id: "big-expansion",
    title: "Big Expansion",
    text: "You may choose one of your shops. It grows by 50%.",
    effect: { type: "expand-shop", percent: 50 },
  },
  {
    id: "bank-buyback-bonus",
    title: "Bank Buyback Bonus",
    text: "The Bank buys one of your shops for its value + 200 G. Choose the shop.",
    effect: { type: "sell-shop", payout: "plus200", forced: true },
  },
  {
    id: "shop-stipend",
    title: "Shop Stipend",
    text: "Take 27 G from the Bank for each shop you own.",
    effect: { type: "gain-per-shop", amountPerShop: 27 },
  },
  {
    id: "heart-gift",
    title: "Heart Gift",
    text: "Take a Heart. If you already have one, take 100 G instead.",
    effect: { type: "gain-suit", suit: "heart", fallbackCash: 100 },
  },
  {
    id: "district-rumor",
    title: "District Rumor",
    text: "Shops grow by 10% in one district picked at random.",
    effect: { type: "expand-shops", scope: "random-district", percent: 10 },
  },
  {
    id: "district-windfall",
    title: "District Windfall",
    text: "Shops grow by 20% in one district picked at random.",
    effect: { type: "expand-shops", scope: "random-district", percent: 20 },
  },
  {
    id: "good-cash-out",
    title: "Good Cash Out",
    text: "You may sell one of your shops to the Bank for 3 × its value.",
    effect: { type: "sell-shop", payout: "x3", forced: false },
  },
  {
    id: "closing-time",
    title: "Closing Time",
    text: "Roll the die. Roll 1, 3, or 5: your shops close. Roll 2, 4, or 6: all other shops close.",
    effect: { type: "close-shops-by-roll" },
  },
  {
    id: "paid-capital",
    title: "Paid Capital",
    text: "Pay 100 G, then choose one of your shops and invest your own cash in it.",
    effect: { type: "invest-capital", fee: 100 },
  },
  {
    id: "district-boom",
    title: "District Boom",
    text: "Shops grow by 30% in one district picked at random.",
    effect: { type: "expand-shops", scope: "random-district", percent: 30 },
  },
  {
    id: "premium-shares",
    title: "Premium Shares",
    text: "Buy shares in one district of your choice at 10% above the market price.",
    effect: { type: "open-stock-buy", pricePercent: 110 },
  },
  {
    id: "stock-slide",
    title: "Stock Slide",
    text: "Share prices fall by 10% in a district picked at random.",
    effect: { type: "shift-stock-percent", percent: -10, district: "random" },
  },
  {
    id: "stock-tumble",
    title: "Stock Tumble",
    text: "Share prices fall by 20% in a district picked at random.",
    effect: { type: "shift-stock-percent", percent: -20, district: "random" },
  },
  {
    id: "share-tax",
    title: "Share Tax",
    text: "Pay 2 G into the Bank for each share you hold.",
    effect: { type: "lose-per-stock", perShare: 2 },
  },
  {
    id: "dropped-purse",
    title: "Dropped Purse",
    text: "Lose 10% of your ready cash.",
    effect: { type: "lose-percent-cash", percent: 10 },
  },
  {
    id: "suit-roll",
    title: "Suit Roll",
    text: "Roll the die. Roll 2–6: take all four suits, or 100 G if you already hold all four. Roll 1: lose all your suits.",
    effect: { type: "roll-suits" },
  },
  {
    id: "district-dip",
    title: "District Dip",
    text: "All shops in one district picked at random fall in value by 10%.",
    effect: { type: "shrink-shops", scope: "random-district", percent: 10 },
  },
  {
    id: "district-slump",
    title: "District Slump",
    text: "All shops in one district picked at random fall in value by 20%.",
    effect: { type: "shrink-shops", scope: "random-district", percent: 20 },
  },
  {
    id: "same-pace",
    title: "Same Pace",
    text: "Move forward the same number of squares you rolled.",
    effect: { type: "extra-move", mode: "same-roll" },
  },
  {
    id: "one-more-step",
    title: "One More Step",
    text: "Move forward 1 square.",
    effect: { type: "extra-move", mode: "fixed", amount: 1 },
  },
  {
    id: "two-more-steps",
    title: "Two More Steps",
    text: "Move forward 2 squares.",
    effect: { type: "extra-move", mode: "fixed", amount: 2 },
  },
  {
    id: "bank-zoom",
    title: "Bank Zoom",
    text: "Zoom straight to the Bank.",
    effect: { type: "warp", target: "bank" },
  },
  {
    id: "bank-hop",
    title: "Bank Hop",
    text: "Pay 100 G to zoom straight to the Bank.",
    effect: { type: "warp", target: "bank", fee: 100 },
  },
  {
    id: "grand-tour",
    title: "Grand Tour",
    text: "Zoom to any tile you like.",
    effect: { type: "warp", target: "any" },
  },
  {
    id: "discount-shares",
    title: "Discount Shares",
    text: "Buy shares in one district of your choice at 10% below the market price.",
    effect: { type: "open-stock-buy", pricePercent: 90 },
  },
  {
    id: "stock-rise",
    title: "Stock Rise",
    text: "Share prices rise by 10% in a district picked at random.",
    effect: { type: "shift-stock-percent", percent: 10, district: "random" },
  },
  {
    id: "share-dividend",
    title: "Share Dividend",
    text: "Take 10% of the market value of your shares in cash.",
    effect: { type: "stock-dividend", percent: 10 },
  },
  {
    id: "big-dividend",
    title: "Big Dividend",
    text: "Take 20% of the market value of your shares in cash.",
    effect: { type: "stock-dividend", percent: 20 },
  },
  {
    id: "stock-surge",
    title: "Stock Surge",
    text: "Share prices rise by 20% in a district picked at random.",
    effect: { type: "shift-stock-percent", percent: 20, district: "random" },
  },
  {
    id: "stock-rally",
    title: "Stock Rally",
    text: "Share prices rise by 30% in a district picked at random.",
    effect: { type: "shift-stock-percent", percent: 30, district: "random" },
  },
  {
    id: "grand-buyout",
    title: "Grand Buyout",
    text: "You may buy any shop, owned or unowned, for 5 × its value.",
    effect: { type: "buy-shop", target: "any", price: "x5" },
  },
  {
    id: "blue-chips",
    title: "Blue Chips",
    text: "Receive 10 shares of the most valuable district.",
    effect: { type: "gain-most-valuable-stocks", shares: 10 },
  },
  {
    id: "stock-errand",
    title: "Stock Errand",
    text: "Buy shares in one district of your choice at the market price.",
    effect: { type: "open-stock-buy", pricePercent: 100 },
  },
  {
    id: "promotion-day",
    title: "Promotion Day",
    text: "Promote at once, take your salary, and lose all suits.",
    effect: { type: "sudden-promotion" },
  },
  {
    id: "shop-gamble",
    title: "Shop Gamble",
    text: "Roll the die. Roll 1, 3, or 5: take 20 G per shop from the Bank. Roll 2, 4, or 6: pay 20 G per shop.",
    effect: { type: "roll-gain-or-lose-per-shop", perShop: 20 },
  },
  {
    id: "property-deal",
    title: "Property Deal",
    text: "You may buy any unowned shop for its base price.",
    effect: { type: "buy-shop", target: "unowned", price: "base" },
  },
  {
    id: "double-price-deal",
    title: "Double Price Deal",
    text: "You may buy any unowned shop for 2 × its value.",
    effect: { type: "buy-shop", target: "unowned", price: "x2" },
  },
  {
    id: "five-each",
    title: "Five Each",
    text: "Receive 5 shares in each district.",
    effect: { type: "gain-stocks-all", shares: 5 },
  },
  {
    id: "late-fee-deal",
    title: "Late Fee Deal",
    text: "You may buy any unowned shop for its value + 200 G.",
    effect: { type: "buy-shop", target: "unowned", price: "plus200" },
  },
  {
    id: "cut-price-buyout",
    title: "Cut-Price Buyout",
    text: "You may buy any shop, owned or unowned, for 3 × its value.",
    effect: { type: "buy-shop", target: "any", price: "x3" },
  },
  {
    id: "spade-gift",
    title: "Spade Gift",
    text: "Take a Spade. If you already have one, take 100 G instead.",
    effect: { type: "gain-suit", suit: "spade", fallbackCash: 100 },
  },
  {
    id: "slow-go",
    title: "Slow Go",
    text: "All other players can only roll 1 on their next turn.",
    effect: { type: "force-others-roll", value: 1 },
  },
  {
    id: "club-gift",
    title: "Club Gift",
    text: "Take a Club. If you already have one, take 100 G instead.",
    effect: { type: "gain-suit", suit: "club", fallbackCash: 100 },
  },
  {
    id: "bank-bonus",
    title: "Bank Bonus",
    text: "Roll the die and take 85 times the number rolled from the Bank.",
    effect: { type: "gain-roll-bank", perRoll: 85 },
  },
  {
    id: "high-roll",
    title: "High Roll",
    text: "Roll a special die that shows only 7 or 8, then move forward again.",
    effect: { type: "extra-move", mode: "7-or-8" },
  },
  {
    id: "growth-roll",
    title: "Growth Roll",
    text: "Roll the die. Roll 1, 3, or 5: your shops grow by 10%. Roll 2, 4, or 6: all other shops grow by 5%.",
    effect: { type: "roll-expand-shops", oddOwnPercent: 10, evenOthersPercent: 5 },
  },
  {
    id: "diamond-gift",
    title: "Diamond Gift",
    text: "Take a Diamond. If you already have one, take 100 G instead.",
    effect: { type: "gain-suit", suit: "diamond", fallbackCash: 100 },
  },
  {
    id: "party-time",
    title: "Party Time",
    text: "All other players move to your tile.",
    effect: { type: "warp-others-here" },
  },
  {
    id: "chosen-rise",
    title: "Chosen Rise",
    text: "Choose a district. Its share price rises by 20%.",
    effect: { type: "shift-stock-percent", percent: 20, district: "choice" },
  },
  {
    id: "bargain-buyout",
    title: "Bargain Buyout",
    text: "You may buy any shop, owned or unowned, for 4 × its value.",
    effect: { type: "buy-shop", target: "any", price: "x4" },
  },
  {
    id: "grand-bloom",
    title: "Grand Bloom",
    text: "All of your shops grow by 21%.",
    effect: { type: "expand-shops", scope: "yours", percent: 21 },
  },
  {
    id: "market-crash",
    title: "Market Crash",
    text: "The value of all your shops drops by 25%.",
    effect: { type: "shrink-shops", scope: "yours", percent: 25 },
  },
  {
    id: "level-payout",
    title: "Level Payout",
    text: "Roll the die and take the number rolled × your level × 40 G from the Bank.",
    effect: { type: "gain-roll-level-bank", perRollPerLevel: 40 },
  },
  {
    id: "steady-expansion",
    title: "Steady Expansion",
    text: "You may choose one of your shops. It grows by 30%.",
    effect: { type: "expand-shop", percent: 30 },
  },
  {
    id: "top-dollar",
    title: "Top Dollar",
    text: "You may sell one of your shops to the Bank for 4 × its value.",
    effect: { type: "sell-shop", payout: "x4", forced: false },
  },
  {
    id: "grand-expansion",
    title: "Grand Expansion",
    text: "You may choose one of your shops. It grows by 75%.",
    effect: { type: "expand-shop", percent: 75 },
  },
  {
    id: "shop-windfall",
    title: "Shop Windfall",
    text: "Take 77 G from the Bank for each shop you own.",
    effect: { type: "gain-per-shop", amountPerShop: 77 },
  },
  {
    id: "bonus-sale",
    title: "Bonus Sale",
    text: "You may sell one of your shops to the Bank for its value + 500 G.",
    effect: { type: "sell-shop", payout: "plus500", forced: false },
  },
  {
    id: "shop-jackpot",
    title: "Shop Jackpot",
    text: "Take 100 G from the Bank for each shop you own.",
    effect: { type: "gain-per-shop", amountPerShop: 100 },
  },
  {
    id: "small-level-payout",
    title: "Small Level Payout",
    text: "Roll the die and take the number rolled × your level × 20 G from the Bank.",
    effect: { type: "gain-roll-level-bank", perRollPerLevel: 20 },
  },
  {
    id: "long-go",
    title: "Long Go",
    text: "All other players must roll 7 on their next turn.",
    effect: { type: "force-others-roll", value: 7 },
  },
  {
    id: "lost-wallet",
    title: "Lost Wallet",
    text: "Lose 20% of your ready cash.",
    effect: { type: "lose-percent-cash", percent: 20 },
  },
  {
    id: "growth-gamble",
    title: "Growth Gamble",
    text: "Roll the die. Roll 1, 3, or 5: your shops grow by 20%. Roll 2, 4, or 6: all other shops grow by 5%.",
    effect: { type: "roll-expand-shops", oddOwnPercent: 20, evenOthersPercent: 5 },
  },
  {
    id: "lucky-growth",
    title: "Lucky Growth",
    text: "Roll the die. All of your shops grow by 2% for each number rolled.",
    effect: { type: "roll-expand-own-die", perPip: 2 },
  },
  {
    id: "shop-fortune",
    title: "Shop Fortune",
    text: "Take 55 G from the Bank for each shop you own.",
    effect: { type: "gain-per-shop", amountPerShop: 55 },
  },
  {
    id: "premium-stock-exit",
    title: "Premium Stock Exit",
    text: "You may sell stocks you own at 35% above the market value.",
    effect: { type: "sell-stock-offer", pricePercent: 135 },
  },
  {
    id: "quick-stock-exit",
    title: "Quick Stock Exit",
    text: "You may sell stocks you own at 20% above the market value.",
    effect: { type: "sell-stock-offer", pricePercent: 120 },
  },
  {
    id: "wild-deal",
    title: "Wild Deal",
    text: "You may buy a Suit Yourself card for 100 G. You can hold at most 9.",
    effect: { type: "buy-suit-yourself", cost: 100 },
  },
  {
    id: "wild-bargain",
    title: "Wild Bargain",
    text: "You may buy a Suit Yourself card for 50 G. You can hold at most 9.",
    effect: { type: "buy-suit-yourself", cost: 50 },
  },
  {
    id: "lucky-wild",
    title: "Lucky Wild",
    text: "Take a Suit Yourself card. If you already hold 9, take 100 G instead.",
    effect: { type: "gain-suit-yourself", count: 1, fallbackCash: 100 },
  },
  {
    id: "wild-gift",
    title: "Wild Gift",
    text: "All players take a Suit Yourself card. Each player can hold at most 9.",
    effect: { type: "gain-suit-yourself", count: 1, allPlayers: true },
  },
  {
    id: "wild-roll",
    title: "Wild Roll",
    text: "Roll the die and take half the number rolled in Suit Yourself cards, rounded down. You can hold at most 9.",
    effect: { type: "gain-suit-yourself", halfRoll: true },
  },
  {
    id: "wild-hand",
    title: "Wild Hand",
    text: "Take all four suits. If you already hold all four, take a Suit Yourself card instead (100 G if you hold 9).",
    effect: { type: "gain-all-suits-or-wild" },
  },
  {
    id: "paid-shortcut",
    title: "Paid Shortcut",
    text: "Pay 100 G to zoom to any tile that is not a Suit or Venture tile.",
    effect: { type: "warp", target: "non-venture-non-suit", fee: 100 },
  },
  {
    id: "browse-roll",
    title: "Browse Invitation",
    text: "Roll the die again and move forward. You pay no fee if you land on an owned shop.",
    effect: { type: "extra-move", mode: "roll", discount: "free" },
  },
  {
    id: "half-price-roll",
    title: "Half-Price Roll",
    text: "Roll the die again and move forward. You pay half the fee if you land on an owned shop.",
    effect: { type: "extra-move", mode: "roll", discount: "half" },
  },
  {
    id: "bank-capital-200",
    title: "Bank Capital 200",
    text: "You may choose one of your shops and invest up to 200 G of the Bank's money in it.",
    effect: { type: "invest-capital", fee: 0, bankFunded: true, cap: 200 },
  },
  {
    id: "bank-capital-400",
    title: "Bank Capital 400",
    text: "You may choose one of your shops and invest up to 400 G of the Bank's money in it.",
    effect: { type: "invest-capital", fee: 0, bankFunded: true, cap: 400 },
  },
  {
    id: "turning-point",
    title: "Turning Point",
    text: "Choose which direction to move on your next turn.",
    effect: { type: "choose-direction" },
  },
  {
    id: "shared-turning-point",
    title: "Shared Turning Point",
    text: "Every player chooses which direction to move on their next turn.",
    effect: { type: "choose-direction", allPlayers: true },
  },
  {
    id: "price-hike-rush",
    title: "Price Hike Rush",
    text: "All shops charge 30% more until each owner's next turn. Roll the die again and move.",
    effect: { type: "adjust-fees", scope: "all", percent: 30, rollAgain: true },
  },
  {
    id: "half-price-rush",
    title: "Half-Price Rush",
    text: "All shops charge 50% less until each owner's next turn. Roll the die again and move.",
    effect: { type: "adjust-fees", scope: "all", percent: -50, rollAgain: true },
  },
  {
    id: "price-hike",
    title: "Price Hike",
    text: "All of your shops charge 30% more until your next turn.",
    effect: { type: "adjust-fees", scope: "yours", percent: 30 },
  },
  {
    id: "half-price-sale",
    title: "Half-Price Sale",
    text: "All of your shops charge 50% less until your next turn.",
    effect: { type: "adjust-fees", scope: "yours", percent: -50 },
  },
  {
    id: "flat-rate-rush",
    title: "Flat-Rate Rush",
    text: "Every shop charges a flat 100 G until each owner's next turn. Roll the die again and move.",
    effect: { type: "flat-fees", fee: 100, rollAgain: true },
  },
  {
    id: "closed-for-day",
    title: "Closed for the Day",
    text: "All shops close until each owner's next turn. Roll the die again and move.",
    effect: { type: "close-all-shops", rollAgain: true },
  },
  {
    id: "big-commission",
    title: "Big Commission",
    text: "You earn a 50% commission from the Bank on fees other players pay until your next turn.",
    effect: { type: "gain-commission", percent: 50 },
  },
  {
    id: "huge-commission",
    title: "Huge Commission",
    text: "You earn a 75% commission from the Bank on fees other players pay until your next turn.",
    effect: { type: "gain-commission", percent: 75 },
  },
  {
    id: "market-hike",
    title: "Market Hike",
    text: "All shops charge 30% more until each owner's next turn.",
    effect: { type: "adjust-fees", scope: "all", percent: 30 },
  },
  {
    id: "roll-from-first-40",
    title: "Leader's Roll",
    text: "Roll the die. If you are not in first place, each player tied for first pays you 40 G × the number rolled. If you are tied for first, each other tied player pays instead.",
    effect: { type: "gain-roll-from-first", perRoll: 40 },
  },
  {
    id: "roll-from-all-11",
    title: "Group Roll",
    text: "Roll the die. Every other player pays you 11 G × the number rolled.",
    effect: { type: "gain-roll-from-all", perRoll: 11 },
  },
  {
    id: "give-30-each",
    title: "Small Treats",
    text: "Give every other player 30 G.",
    effect: { type: "give-gold-all", amount: 30 },
  },
  {
    id: "give-10-percent-last",
    title: "Last-Place Gift",
    text: "Give 10% of your ready cash to the player in last place. If you are in last place, nothing happens.",
    effect: { type: "give-percent-to-last", percent: 10 },
  },
  {
    id: "roll-pay-last-44",
    title: "Last-Place Toll",
    text: "Roll the die. Pay 44 G × the number rolled to the player in last place. If you are in last place, nothing happens.",
    effect: { type: "roll-pay-last", perRoll: 44 },
  },
  {
    id: "take-10-percent-leader",
    title: "Leader's Cut",
    text: "The player in first place pays you 10% of their ready cash. If you are in first place, nothing happens.",
    effect: { type: "gain-percent-from-first", percent: 10 },
  },
  {
    id: "take-100-each",
    title: "Everyone's Tip",
    text: "Take 100 G from every other player.",
    effect: { type: "take-gold-all", amount: 100 },
  },
  {
    id: "random-warp-roll",
    title: "Random Warp Roll",
    text: "Roll the die. Roll 1, 3, or 5: you warp to a random tile. Roll 2, 4, or 6: every other player warps to a random tile.",
    effect: { type: "roll-warp" },
  },
  {
    id: "swap-others",
    title: "Swap Around",
    text: "All other players swap places. Each moved player may choose direction next turn.",
    effect: { type: "warp-others-swap" },
  },
  {
    id: "roll-from-all-33",
    title: "Grand Group Roll",
    text: "Roll the die. Every other player pays you 33 G × the number rolled.",
    effect: { type: "gain-roll-from-all", perRoll: 33 },
  },
  {
    id: "give-80-each",
    title: "Grand Treats",
    text: "Give every other player 80 G.",
    effect: { type: "give-gold-all", amount: 80 },
  },
  {
    id: "take-level-40",
    title: "Level Collection",
    text: "Take 40 G × your level from every other player.",
    effect: { type: "take-gold-all", amount: 40, perLevel: true },
  },
  {
    id: "roll-from-first-60",
    title: "Leader's Big Roll",
    text: "Roll the die. If you are not in first place, each player tied for first pays you 60 G × the number rolled. If you are tied for first, each other tied player pays instead.",
    effect: { type: "gain-roll-from-first", perRoll: 60 },
  },
  {
    id: "give-20-percent-last",
    title: "Grand Last-Place Gift",
    text: "Give 20% of your ready cash to the player in last place. If you are in last place, nothing happens.",
    effect: { type: "give-percent-to-last", percent: 20 },
  },
  {
    id: "take-20-percent-leader",
    title: "Leader's Deep Cut",
    text: "The player in first place pays you 20% of their ready cash. If you are in first place, nothing happens.",
    effect: { type: "gain-percent-from-first", percent: 20 },
  },
  {
    id: "emergency-meetup",
    title: "Emergency Meetup",
    text: "One random other player stays put. Every other player warps to that player's tile. No landing effects resolve.",
    effect: { type: "warp-all-scramble" },
  },
  // Card 74 (auction-shop).
  {
    id: "forced-auction",
    title: "Forced Auction",
    text: "Choose one of your shops or plot buildings to auction. Bidding starts at 2 × its value. The highest bid pays you; if no one bids, the Bank buys it for the starting price and it resets to its base state.",
    effect: { type: "auction-shop" },
  },
  // Arcade cards 45, 68, 76, 125, and 127.
  {
    id: "dicey-rest-arcade",
    title: "Dicey Adventure: Rest or Arcade",
    text: "Roll the die. Roll 1, 3, or 5 to warp to a Rest square. Roll 2, 4, or 6 to warp to an Arcade and play a random arcade minigame.",
    effect: { type: "arcade-dice-warp", oddTarget: "rest", evenTarget: "arcade" },
  },
  {
    id: "arcade-memory-block",
    title: "Memory Block Invitation",
    text: "Play the Memory Block arcade minigame now. You do not move on the board.",
    effect: { type: "play-arcade", games: ["memoryBlock"] },
  },
  {
    id: "arcade-round-the-blocks",
    title: "Round the Blocks Invitation",
    text: "Play the Round the Blocks arcade minigame now. You do not move on the board.",
    effect: { type: "play-arcade", games: ["roundTheBlocks"] },
  },
  {
    id: "dicey-boon-arcade",
    title: "Dicey Adventure: Boon or Arcade",
    text: "Roll the die. Roll 1, 3, or 5 to warp to a Boon square. Roll 2, 4, or 6 to warp to an Arcade and play a random arcade minigame.",
    effect: { type: "arcade-dice-warp", oddTarget: "boon", evenTarget: "arcade" },
  },
  {
    id: "arcade-double-feature",
    title: "Arcade Double Feature",
    text: "Play Round the Blocks, then play Memory Block. You do not move on the board between games.",
    effect: { type: "play-arcade", games: ["roundTheBlocks", "memoryBlock"] },
  },
] as const;

export const VENTURE_CARD_IDS: readonly string[] = VENTURE_CARDS.map((card) => card.id);

export function getVentureCard(id: string): VentureCard | undefined {
  return VENTURE_CARDS.find((card) => card.id === id);
}

export function validateVentureCards(cards: readonly unknown[] = VENTURE_CARDS): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  cards.forEach((card, index) => {
    const parsed = VentureCardSchema.safeParse(card);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push(`cards[${index}].${issue.path.join(".")}: ${issue.message}`);
      }
      return;
    }
    if (ids.has(parsed.data.id)) errors.push(`cards[${index}].id: duplicate id "${parsed.data.id}"`);
    ids.add(parsed.data.id);
    if (!parsed.data.id.trim()) errors.push(`cards[${index}].id: must not be empty`);
    if (!parsed.data.title.trim()) errors.push(`cards[${index}].title: must not be empty`);
    if (!parsed.data.text.trim()) errors.push(`cards[${index}].text: must not be empty`);
  });
  return errors;
}

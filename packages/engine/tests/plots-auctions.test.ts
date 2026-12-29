import { describe, expect, it } from "vitest";
import {
  GAME_RULES,
  PLOT_BUILDINGS,
  PLOT_BUILDING_IDS,
  getBuiltInBoard,
  validateBoard,
  type BoardMap,
  type PlotBuildingId,
} from "@fortune-avenue/shared";
import {
  calculateFeeAmount,
  calculateNetWorth,
  calculatePlotFee,
  calculateSalary,
  calculateShopFee,
  canBuildPlotBuilding,
  countDistrictShops,
  districtShopValueTotal,
  getLegalActions,
  upgradeSavedGame,
  type GameConfig,
  type GameState,
} from "../src/index";
import { act, asActive, clone, expectError, moveFrom, newGame } from "./helpers";

function multiGame(seats: number, overrides: Partial<GameConfig> = {}): GameState {
  const characters = ["mira-quill", "bram-oakes", "tessa-fen", "coro-wren"];
  return newGame({
    seed: 2718,
    startingCash: 2000,
    targetNetWorth: 50000,
    seats: characters.slice(0, seats).map((characterId) => ({
      characterId,
      controller: "human",
      difficulty: null,
    })),
    ...overrides,
  });
}

function setPlot(
  state: GameState,
  tileId: string,
  building: PlotBuildingId,
  owner: number,
  overrides: Partial<GameState["shopStates"][string]> = {},
): void {
  state.shopStates[tileId] = {
    owner,
    invested: 0,
    extraValue: 0,
    building,
    buildingLevel: 0,
    toll: GAME_RULES.vacantPlot.checkpoint.startToll,
    ...overrides,
  };
}

describe("vacant plots and buildings", () => {
  it("validates built-in plot tiles and rejects a plot without a district", () => {
    for (const board of [
      getBuiltInBoard("hearthlight-row")!,
      getBuiltInBoard("saffron-docks")!,
      getBuiltInBoard("moonpetal-orchard")!,
      getBuiltInBoard("clockwork-heights")!,
    ]) {
      expect(board.tiles.some((tile) => tile.type === "plot")).toBe(true);
      expect(validateBoard(board)).toEqual([]);
    }
    const broken = clone(getBuiltInBoard("hearthlight-row")!) as BoardMap;
    const plot = broken.tiles.find((tile) => tile.type === "plot")!;
    delete plot.districtId;
    expect(validateBoard(broken).some((error) => error.includes("plot tiles need districtId"))).toBe(true);
  });

  it("lands on a vacant plot, buys a building, and updates value and district property count", () => {
    const start = asActive(newGame(), 0);
    const offered = moveFrom(start, "hr-27", 1);
    expect(offered.phase).toBe("plotOffer");
    expect(offered.pending).toEqual({ type: "plotOffer", tileId: "hr-28" });
    const buys = getLegalActions(offered, 0).filter((action) => action.type === "buyPlot");
    expect(buys).toHaveLength(7);

    const bought = act(offered, { type: "buyPlot", seat: 0, tileId: "hr-28", building: "checkpoint" });
    expect(bought.players[0]!.cash).toBe(1800);
    expect(bought.shopStates["hr-28"]).toMatchObject({
      owner: 0,
      building: "checkpoint",
      buildingLevel: 0,
      toll: 10,
      invested: 0,
    });
    expect(calculateNetWorth(bought, 0)).toBe(1800 + 200);
    expect(countDistrictShops(bought, "greenroot")).toBe(6);
    expect(districtShopValueTotal(bought, "greenroot")).toBeGreaterThan(400);
    expect(bought.activeSeat).toBe(1);
    expect(bought.phase).toBe("awaitRoll");
  });

  it("charges different building costs, including 200 G buildings and the 1,000 G 3-Star Shop", () => {
    const start = asActive(newGame(), 0);
    const offered = moveFrom(start, "hr-27", 1);
    const bought = act(offered, { type: "buyPlot", seat: 0, tileId: "hr-28", building: "threeStarShop" });
    expect(bought.players[0]!.cash).toBe(1000);
    expect(bought.shopStates["hr-28"]).toMatchObject({ owner: 0, building: "threeStarShop", invested: 0 });
    expect(calculateNetWorth(bought, 0)).toBe(2000);
    expect(PLOT_BUILDINGS.threeStarShop.cost).toBe(1000);
    for (const building of PLOT_BUILDING_IDS.filter((id) => id !== "threeStarShop")) {
      expect(PLOT_BUILDINGS[building].cost).toBe(200);
    }
  });

  it("enforces global building limits: max 2 normally, max 1 Tax Office and 3-Star Shop", () => {
    const start = asActive(newGame(), 0);
    setPlot(start, "hr-29", "taxOffice", 1);
    const offered = moveFrom(start, "hr-27", 1);
    expect(getLegalActions(offered, 0).some((action) => action.type === "buyPlot" && action.building === "taxOffice")).toBe(false);
    expectError(offered, { type: "buyPlot", seat: 0, tileId: "hr-28", building: "taxOffice" }, "BUILDING_LIMIT");

    const threeStarBlocked = asActive(newGame(), 0);
    setPlot(threeStarBlocked, "hr-29", "threeStarShop", 1);
    const threeStarOffer = moveFrom(threeStarBlocked, "hr-27", 1);
    expectError(
      threeStarOffer,
      { type: "buyPlot", seat: 0, tileId: "hr-28", building: "threeStarShop" },
      "BUILDING_LIMIT",
    );

    const saffron = newGame({ boardId: "saffron-docks" });
    setPlot(saffron, "sd-06", "checkpoint", 1);
    setPlot(saffron, "sd-12", "checkpoint", 1);
    expect(canBuildPlotBuilding(saffron, "checkpoint", "sd-18")).toBe(false);
    expect(canBuildPlotBuilding(saffron, "circus", "sd-18")).toBe(true);
    setPlot(saffron, "sd-18", "estateAgency", 0);
    saffron.activeSeat = 0;
    saffron.phase = "awaitRoll";
    expectError(
      saffron,
      { type: "renovatePlot", seat: 0, tileId: "sd-18", building: "checkpoint" },
      "BUILDING_LIMIT",
    );
  });

  it("charges and raises the Checkpoint toll on passes and landing, and allows owner investment", () => {
    const passState = asActive(newGame(), 0);
    setPlot(passState, "hr-28", "checkpoint", 1, { toll: 10 });
    const passed = moveFrom(passState, "hr-27", 2);
    expect(passed.players[0]!.cash).toBe(1990);
    expect(passed.players[1]!.cash).toBe(2010);
    expect(passed.shopStates["hr-28"]!.toll).toBe(20);
    expect(passed.phase).toBe("plotOffer");
    expect(passed.log.some((entry) => entry.text.includes("passes Bram Oakes's Checkpoint and pays the 10 G toll"))).toBe(true);

    const resting = asActive(newGame(), 1);
    setPlot(resting, "hr-28", "checkpoint", 0, { toll: 40 });
    resting.players[0]!.resting = true;
    const freePass = moveFrom(resting, "hr-27", 2);
    expect(freePass.players[1]!.cash).toBe(2000);
    expect(freePass.shopStates["hr-28"]!.toll).toBe(40);

    const landing = moveFrom(passState, "hr-27", 1);
    expect(landing.phase).toBe("rivalShop");
    expect(landing.pending).toMatchObject({ type: "rivalShop", tileId: "hr-28", fee: 10, forceBuyCost: 1000 });
    const paid = act(landing, { type: "payFee", seat: 0, tileId: "hr-28" });
    expect(paid.players[0]!.cash).toBe(1990);
    expect(paid.players[1]!.cash).toBe(2010);
    expect(paid.shopStates["hr-28"]!.toll).toBe(20);
    expect(paid.phase).toBe("rivalBuyout");

    const ownerState = asActive(newGame(), 0);
    setPlot(ownerState, "hr-28", "checkpoint", 0);
    ownerState.shopStates["hr-01"] = { owner: 0, invested: 0 };
    const ownerLanding = moveFrom(ownerState, "hr-27", 1);
    expect(ownerLanding.phase).toBe("investTarget");
    expect(ownerLanding.pending).toEqual({ type: "investTarget", sourceTileId: "hr-28" });
    expect(getLegalActions(ownerLanding, 0).map((action) => action.type)).toEqual(["chooseInvestTarget"]);
    const chosen = act(ownerLanding, {
      type: "chooseInvestTarget",
      seat: 0,
      sourceTileId: "hr-28",
      tileId: "hr-01",
    });
    expect(chosen.phase).toBe("ownShopInvest");
    const invested = act(chosen, { type: "invest", seat: 0, tileId: "hr-01", amount: 100 });
    expect(invested.players[0]!.cash).toBe(1900);
    expect(invested.shopStates["hr-01"]!.invested).toBe(100);
  });

  it("resumes movement after a Checkpoint pass debt is settled", () => {
    const draft = asActive(newGame(), 0);
    setPlot(draft, "hr-28", "checkpoint", 1, { toll: 10 });
    draft.players[0]!.cash = 0;
    draft.players[0]!.shares = { "lantern-lane": 0, "bakers-court": 0, "quill-quarter": 0, greenroot: 5 };
    const debt = moveFrom(draft, "hr-27", 2);
    expect(debt.phase).toBe("debt");
    expect(debt.pending).toMatchObject({
      type: "debt",
      reason: "buildingFee",
      amountDue: 10,
      tileId: "hr-28",
      resumeMove: true,
    });
    expect(debt.movement?.stepsRemaining).toBe(1);
    const paid = act(debt, { type: "sellStock", seat: 0, districtId: "greenroot", shares: 1 });
    // Movement resumes, lands on hr-29, and the unaffordable vacant plot ends the turn.
    expect(paid.players[0]!.position).toBe("hr-29");
    expect(paid.players[0]!.cash).toBe(10);
    expect(paid.players[1]!.cash).toBe(2010);
    expect(paid.activeSeat).toBe(1);
    expect(paid.phase).toBe("awaitRoll");
  });

  it("expands a Circus up to level 3 and uses the 100/500/1,000/2,000 G fee tiers", () => {
    const ownerState = asActive(newGame(), 0);
    setPlot(ownerState, "hr-28", "circus", 0);
    const offered = moveFrom(ownerState, "hr-27", 1);
    expect(offered.phase).toBe("circusOffer");
    expect(getLegalActions(offered, 0).map((action) => action.type)).toEqual(["expandCircus", "skipCircus"]);
    const expanded = act(offered, { type: "expandCircus", seat: 0, tileId: "hr-28" });
    expect(expanded.players[0]!.cash).toBe(1900);
    expect(expanded.shopStates["hr-28"]!.buildingLevel).toBe(1);
    expect(expanded.shopStates["hr-28"]).toMatchObject({ owner: 0, building: "circus" });
    expect(calculatePlotFee(expanded, "hr-28", 1)).toBe(500);
    expect(districtShopValueTotal(expanded, "greenroot")).toBeGreaterThan(0);

    for (const [level, fee] of GAME_RULES.vacantPlot.circus.fees.entries()) {
      const probe = asActive(newGame(), 0);
      setPlot(probe, "hr-28", "circus", 0, { buildingLevel: level });
      expect(calculatePlotFee(probe, "hr-28", 1)).toBe(fee);
    }

    const maxed = asActive(newGame(), 0);
    setPlot(maxed, "hr-28", "circus", 0, { buildingLevel: 3 });
    const noOffer = moveFrom(maxed, "hr-27", 1);
    expect(noOffer.phase).toBe("awaitRoll");
    expect(noOffer.activeSeat).toBe(1);
    expect(noOffer.shopStates["hr-28"]!.buildingLevel).toBe(3);

    const rival = asActive(newGame(), 1);
    setPlot(rival, "hr-28", "circus", 0, { buildingLevel: 1 });
    const landing = moveFrom(rival, "hr-27", 1);
    expect(landing.pending).toMatchObject({ type: "rivalShop", tileId: "hr-28", fee: 500, forceBuyCost: 1500 });
    const paid = act(landing, { type: "payFee", seat: 1, tileId: "hr-28" });
    expect(paid.players[1]!.cash).toBe(1500);
    expect(paid.players[0]!.cash).toBe(2500);
    expect(paid.phase).toBe("rivalBuyout");
  });

  it("gathers every other player at Home with no landing effects", () => {
    const draft = multiGame(3);
    setPlot(draft, "hr-28", "home", 0);
    draft.players[1]!.position = "hr-01";
    draft.players[2]!.position = "hr-05";
    const ownerLanding = moveFrom(asActive(draft, 0), "hr-27", 1);
    expect(ownerLanding.activeSeat).toBe(1);
    expect(ownerLanding.players[1]!.position).toBe("hr-28");
    expect(ownerLanding.players[2]!.position).toBe("hr-28");
    expect(ownerLanding.players[1]!.directionChoice).toBe(true);
    expect(ownerLanding.players[2]!.directionChoice).toBe(true);

    const rivalDraft = multiGame(3);
    setPlot(rivalDraft, "hr-28", "home", 0);
    rivalDraft.players[0]!.level = 3;
    rivalDraft.players[2]!.position = "hr-01";
    const landing = moveFrom(rivalDraft, "hr-27", 1);
    expect(landing.pending).toMatchObject({ type: "rivalShop", tileId: "hr-28", fee: 90, forceBuyCost: 1000 });
    const paid = act(landing, { type: "payFee", seat: 1, tileId: "hr-28" });
    expect(paid.players[0]!.cash).toBe(2090);
    expect(paid.players[2]!.position).toBe("hr-28");
    expect(paid.players[2]!.directionChoice).toBe(true);
    expect(paid.phase).toBe("rivalBuyout");
    const declined = act(paid, { type: "declineBuyout", seat: 1, tileId: "hr-28" });
    expect(declined.activeSeat).toBe(2);
    expect(declined.phase).toBe("awaitDirection");
  });

  it("charges Balloonport 10% of the owner's salary and lets the owner fly to any other tile", () => {
    const ownerState = asActive(newGame(), 0);
    setPlot(ownerState, "hr-28", "balloonport", 0);
    const travel = moveFrom(ownerState, "hr-27", 1);
    expect(travel.phase).toBe("balloonTravel");
    const flights = getLegalActions(travel, 0).filter((action) => action.type === "travelBalloon");
    expect(flights.some((action) => action.type === "travelBalloon" && action.destination === "hr-28")).toBe(false);
    expect(flights).toHaveLength(travel.board.tiles.length - 1);
    const flew = act(travel, {
      type: "travelBalloon",
      seat: 0,
      tileId: "hr-28",
      destination: "hr-30",
    });
    expect(flew.players[0]!.position).toBe("hr-30");
    expect(flew.phase).toBe("shopOffer");
    expect(flew.pending).toEqual({ type: "shopOffer", tileId: "hr-30" });

    const rival = asActive(newGame(), 1);
    setPlot(rival, "hr-28", "balloonport", 0);
    rival.players[0]!.level = 3;
    rival.shopStates["hr-01"] = { owner: 0, invested: 0 };
    const salary = calculateSalary(3, 400);
    expect(salary).toBe(740);
    const landing = moveFrom(rival, "hr-27", 1);
    expect(landing.pending).toMatchObject({
      type: "rivalShop",
      tileId: "hr-28",
      fee: Math.floor(salary * 0.1),
      forceBuyCost: 1000,
    });
    const paid = act(landing, { type: "payFee", seat: 1, tileId: "hr-28" });
    expect(paid.players[0]!.cash).toBe(2074);
    expect(paid.players[1]!.cash).toBe(1926);
    expect(paid.phase).toBe("rivalBuyout");
  });

  it("resolves Tax Office owner gains and visitor debt, then offers a buyout", () => {
    const ownerState = asActive(newGame(), 0);
    setPlot(ownerState, "hr-28", "taxOffice", 0);
    ownerState.players[0]!.cash = 1000;
    const landing = moveFrom(ownerState, "hr-27", 1);
    // Net worth before the refund: 1000 cash + 200 building = 1200; 5% = 60.
    expect(landing.players[0]!.cash).toBe(1060);
    expect(landing.log.some((entry) => entry.text.includes("takes 60 G from the Bank"))).toBe(true);
    expect(landing.activeSeat).toBe(1);

    const rival = asActive(newGame(), 1);
    setPlot(rival, "hr-28", "taxOffice", 0);
    rival.players[1]!.cash = 50;
    rival.players[1]!.shares = { "lantern-lane": 0, "bakers-court": 0, "quill-quarter": 0, greenroot: 100 };
    rival.shopStates["hr-01"] = { owner: 1, invested: 0 };
    expect(calculateNetWorth(rival, 1)).toBe(2250);
    const visitor = moveFrom(rival, "hr-27", 1);
    expect(visitor.pending).toMatchObject({ type: "rivalShop", tileId: "hr-28", fee: 225, forceBuyCost: 1000 });
    const debt = act(visitor, { type: "payFee", seat: 1, tileId: "hr-28" });
    expect(debt.phase).toBe("debt");
    expect(debt.pending).toMatchObject({
      type: "debt",
      reason: "buildingFee",
      amountDue: 225,
      creditorSeat: 0,
      tileId: "hr-28",
    });
    const paid = act(debt, { type: "sellStock", seat: 1, districtId: "greenroot", shares: 9 });
    expect(paid.players[1]!.cash).toBe(5);
    expect(paid.players[1]!.shares["greenroot"]).toBe(91);
    expect(paid.players[0]!.cash).toBe(2225);
    expect(paid.shopStates["hr-01"]!.owner).toBe(1);
    expect(paid.phase).toBe("awaitRoll");
    expect(paid.activeSeat).toBe(0);
  });

  it("lets an Estate Agency owner buy an unowned shop with cash and stocks, and makes visitors rest", () => {
    const ownerState = asActive(newGame(), 0);
    setPlot(ownerState, "hr-28", "estateAgency", 0);
    ownerState.players[0]!.cash = 50;
    ownerState.players[0]!.shares = { "lantern-lane": 0, "bakers-court": 0, "quill-quarter": 0, greenroot: 10 };
    const offered = moveFrom(ownerState, "hr-27", 1);
    expect(offered.phase).toBe("estateOffer");
    const buys = getLegalActions(offered, 0).filter((action) => action.type === "buyEstate");
    expect(buys.some((action) => action.type === "buyEstate" && action.targetTileId === "hr-01")).toBe(true);
    const bought = act(offered, { type: "buyEstate", seat: 0, tileId: "hr-28", targetTileId: "hr-01" });
    expect(bought.players[0]!.cash).toBe(10);
    expect(bought.players[0]!.shares["greenroot"]).toBe(2);
    expect(bought.shopStates["hr-01"]!.owner).toBe(0);
    expect(bought.log.some((entry) => entry.kind === "stock" && entry.text.includes("sells stocks"))).toBe(true);
    expect(bought.pending).toBeNull();
    expect(bought.activeSeat).toBe(1);

    const rival = asActive(newGame(), 1);
    setPlot(rival, "hr-28", "estateAgency", 0);
    const visitor = moveFrom(rival, "hr-27", 1);
    expect(visitor.players[1]!.resting).toBe(true);
    expect(visitor.players[1]!.cash).toBe(2000);
    expect(visitor.pending).toBeNull();
    expect(visitor.activeSeat).toBe(0);
    expect(visitor.log.some((entry) => entry.text.includes("Estate Agency and rests"))).toBe(true);
  });

  it("runs the 3-Star Shop as a normal shop, lets the owner invest in any owned shop, and renovates with invested value", () => {
    const ownerState = asActive(newGame(), 0);
    setPlot(ownerState, "hr-28", "threeStarShop", 0);
    ownerState.shopStates["hr-01"] = { owner: 0, invested: 0 };
    const landing = moveFrom(ownerState, "hr-27", 1);
    expect(landing.phase).toBe("investTarget");
    const targets = getLegalActions(landing, 0)
      .filter((action) => action.type === "chooseInvestTarget")
      .map((action) => (action.type === "chooseInvestTarget" ? action.tileId : ""));
    expect(targets).toEqual(expect.arrayContaining(["hr-01", "hr-28"]));
    const chosen = act(landing, {
      type: "chooseInvestTarget",
      seat: 0,
      sourceTileId: "hr-28",
      tileId: "hr-28",
    });
    expect(chosen.phase).toBe("ownShopInvest");
    const maxAction = getLegalActions(chosen, 0).find((action) => action.type === "invest");
    expect(maxAction).toBeDefined();
    const invested = act(chosen, { type: "invest", seat: 0, tileId: "hr-28", amount: 200 });
    expect(invested.shopStates["hr-28"]).toMatchObject({ owner: 0, building: "threeStarShop", invested: 200 });
    expect(calculateNetWorth(invested, 0)).toBe(1800 + 1000 + 200 + 200);
    const syntheticShop = { name: "3-Star Shop", basePrice: 1000, baseFee: 200 };
    const ownedInDistrict = 1; // hr-01 is in Bakers Court, so only the 3-Star Shop is owned in Greenroot
    const totalInDistrict = countDistrictShops(invested, "greenroot");
    expect(calculateShopFee(invested, "hr-28")).toBe(
      calculateFeeAmount(syntheticShop, 200, totalInDistrict, ownedInDistrict),
    );
    expect(calculateShopFee(invested, "hr-28")).toBe(280);

    const rival = asActive(newGame(), 1);
    setPlot(rival, "hr-28", "threeStarShop", 0, { invested: 200 });
    const visitor = moveFrom(rival, "hr-27", 1);
    const fee = calculateShopFee(rival, "hr-28");
    expect(visitor.pending).toMatchObject({ type: "rivalShop", tileId: "hr-28", fee, forceBuyCost: 6000 });
    const paid = act(visitor, { type: "payFee", seat: 1, tileId: "hr-28" });
    expect(paid.players[0]!.cash).toBe(2000 + fee);
    expect(paid.players[1]!.cash).toBe(2000 - fee);
    // 6,000 G buyout is unaffordable after the fee, so the turn ends.
    expect(paid.phase).toBe("awaitRoll");
    expect(paid.shopStates["hr-28"]!.owner).toBe(0);

    const renovate = asActive(rival, 0);
    setPlot(renovate, "hr-28", "threeStarShop", 0, { invested: 200 });
    const before = renovate.players[0]!.cash;
    // Value 1,200 G sells at 75% = 900 G; Checkpoint costs 200 G, net +700 G.
    const done = act(renovate, { type: "renovatePlot", seat: 0, tileId: "hr-28", building: "checkpoint" });
    expect(done.players[0]!.cash).toBe(before + 700);
    expect(done.shopStates["hr-28"]).toMatchObject({
      owner: 0,
      building: "checkpoint",
      invested: 0,
      buildingLevel: 0,
      toll: 10,
      extraValue: 0,
    });
    expect(done.phase).toBe("awaitRoll");
  });

  it("renovates before rolling: 75% sale, full new cost, reset upgrades, and validation", () => {
    const draft = asActive(newGame(), 0);
    setPlot(draft, "hr-28", "checkpoint", 0, { toll: 30 });
    const legal = getLegalActions(draft, 0);
    expect(legal).toContainEqual({ type: "renovatePlot", seat: 0, tileId: "hr-28", building: "circus" });
    const same = act(draft, { type: "renovatePlot", seat: 0, tileId: "hr-28", building: "circus" });
    // 200 G old building sells for 150 G; Circus costs 200 G: net -50 G.
    expect(same.players[0]!.cash).toBe(1950);
    expect(same.shopStates["hr-28"]).toMatchObject({ building: "circus", toll: 10, buildingLevel: 0 });

    const circus = asActive(same, 0);
    circus.shopStates["hr-28"] = { ...circus.shopStates["hr-28"]!, buildingLevel: 2 };
    const before = circus.players[0]!.cash;
    const toHome = act(circus, { type: "renovatePlot", seat: 0, tileId: "hr-28", building: "home" });
    // Circus value 400 G sells for 300 G; Home costs 200 G: net +100 G.
    expect(toHome.players[0]!.cash).toBe(before + 100);
    expect(toHome.shopStates["hr-28"]).toMatchObject({ building: "home", buildingLevel: 0, toll: 10 });

    expectError(draft, { type: "renovatePlot", seat: 0, tileId: "hr-28", building: "checkpoint" }, "INVALID_BUILDING");
    const poor = clone(draft);
    poor.players[0]!.cash = 500;
    // 500 cash + 150 refund = 650 G is less than the 1,000 G 3-Star Shop.
    expectError(poor, { type: "renovatePlot", seat: 0, tileId: "hr-28", building: "threeStarShop" }, "INSUFFICIENT_CASH");
    poor.players[0]!.cash = 0;
    // 0 cash + 150 refund = 150 G is less than the 200 G Circus.
    expectError(poor, { type: "renovatePlot", seat: 0, tileId: "hr-28", building: "circus" }, "INSUFFICIENT_CASH");

    const midMove = clone(draft);
    midMove.phase = "shopOffer";
    midMove.pending = { type: "shopOffer", tileId: "hr-01" };
    expectError(midMove, { type: "renovatePlot", seat: 0, tileId: "hr-28", building: "circus" }, "WRONG_PHASE");
  });
});

describe("shop and property auctions", () => {
  it("runs a voluntary auction with 10 G increments, winner pays seller, and property keeps value", () => {
    const draft = asActive(newGame(), 0);
    draft.shopStates["hr-01"] = { owner: 0, invested: 60 };
    expect(getLegalActions(draft, 0)).toContainEqual({ type: "auctionShop", seat: 0, tileId: "hr-01" });
    const auction = act(draft, { type: "auctionShop", seat: 0, tileId: "hr-01" });
    expect(auction.phase).toBe("auction");
    expect(auction.activeSeat).toBe(1);
    expect(auction.pending).toMatchObject({
      type: "auction",
      kind: "voluntary",
      tileId: "hr-01",
      sellerSeat: 0,
      startingBid: 260,
      currentBid: 260,
      highBidderSeat: null,
    });
    expect(getLegalActions(auction, 1).map((action) => action.type)).toEqual(["auctionBid", "auctionPass"]);
    const won = act(auction, { type: "auctionBid", seat: 1 });
    expect(won.players[0]!.cash).toBe(2270);
    expect(won.players[1]!.cash).toBe(1730);
    expect(won.shopStates["hr-01"]).toEqual({ owner: 1, invested: 60 });
    expect(won.activeSeat).toBe(0);
    expect(won.phase).toBe("awaitRoll");
    expect(won.pending).toBeNull();
    expect(won.log.some((entry) => entry.text.includes("Bram Oakes bids 270 G for Glow & Wick."))).toBe(true);
  });

  it("lets the Bank buy a voluntary auction at the starting bid and resets the property for both shops and plots", () => {
    const shopState = asActive(newGame(), 0);
    shopState.shopStates["hr-01"] = { owner: 0, invested: 60 };
    const auction = act(shopState, { type: "auctionShop", seat: 0, tileId: "hr-01" });
    const noBids = act(auction, { type: "auctionPass", seat: 1 });
    expect(noBids.players[0]!.cash).toBe(2260);
    expect(noBids.players[1]!.cash).toBe(2000);
    expect(noBids.shopStates["hr-01"]).toEqual({ owner: null, invested: 0 });
    expect(noBids.activeSeat).toBe(0);
    expect(noBids.phase).toBe("awaitRoll");

    const plotState = asActive(newGame(), 0);
    setPlot(plotState, "hr-28", "checkpoint", 0, { toll: 30 });
    const plotAuction = act(plotState, { type: "auctionShop", seat: 0, tileId: "hr-28" });
    expect(plotAuction.pending).toMatchObject({ startingBid: 200, currentBid: 200, tileId: "hr-28" });
    const bankBought = act(plotAuction, { type: "auctionPass", seat: 1 });
    expect(bankBought.players[0]!.cash).toBe(2200);
    expect(bankBought.shopStates["hr-28"]).toMatchObject({
      owner: null,
      building: null,
      buildingLevel: 0,
      invested: 0,
      toll: 10,
    });
  });

  it("round-robins bids among several bidders and finishes when only the high bidder remains", () => {
    const draft = asActive(multiGame(3), 0);
    draft.shopStates["hr-01"] = { owner: 0, invested: 0 };
    const auction = act(draft, { type: "auctionShop", seat: 0, tileId: "hr-01" });
    expect(auction.activeSeat).toBe(1);
    const bidOne = act(auction, { type: "auctionBid", seat: 1 });
    expect(bidOne.pending).toMatchObject({ currentBid: 210, highBidderSeat: 1 });
    expect(bidOne.activeSeat).toBe(2);
    const bidTwo = act(bidOne, { type: "auctionBid", seat: 2 });
    expect(bidTwo.pending).toMatchObject({ currentBid: 220, highBidderSeat: 2 });
    expect(bidTwo.activeSeat).toBe(1);
    const passed = act(bidTwo, { type: "auctionPass", seat: 1 });
    expect(passed.phase).toBe("awaitRoll");
    expect(passed.activeSeat).toBe(0);
    expect(passed.players[0]!.cash).toBe(2220);
    expect(passed.players[1]!.cash).toBe(2000);
    expect(passed.players[2]!.cash).toBe(1780);
    expect(passed.shopStates["hr-01"]!.owner).toBe(2);
  });

  it("auto-sells stocks to cover a winning bid and respects the cash plus stock cap", () => {
    const draft = asActive(newGame(), 0);
    draft.shopStates["hr-01"] = { owner: 0, invested: 0 };
    draft.players[1]!.cash = 100;
    draft.players[1]!.shares = { "lantern-lane": 0, "bakers-court": 0, "quill-quarter": 0, greenroot: 20 };
    const auction = act(draft, { type: "auctionShop", seat: 0, tileId: "hr-01" });
    expect(getLegalActions(auction, 1).some((action) => action.type === "auctionBid")).toBe(true);
    const won = act(auction, { type: "auctionBid", seat: 1 });
    // Winning bid 210 G; shortfall 110 G; 6 Greenroot shares at 20 G = 120 G sold.
    expect(won.players[1]!.cash).toBe(10);
    expect(won.players[1]!.shares["greenroot"]).toBe(14);
    expect(won.players[0]!.cash).toBe(2210);
    expect(won.shopStates["hr-01"]!.owner).toBe(1);
    expect(won.log.some((entry) => entry.kind === "stock" && entry.text.includes("winning bid"))).toBe(true);

    const capped = asActive(newGame(), 0);
    capped.shopStates["hr-01"] = { owner: 0, invested: 0 };
    capped.players[1]!.cash = 0;
    capped.players[1]!.shares = { "lantern-lane": 0, "bakers-court": 0, "quill-quarter": 0, greenroot: 0 };
    const cappedAuction = act(capped, { type: "auctionShop", seat: 0, tileId: "hr-01" });
    expect(getLegalActions(cappedAuction, 1).map((action) => action.type)).toEqual(["auctionPass"]);
    expectError(cappedAuction, { type: "auctionBid", seat: 1 }, "AUCTION_BID_TOO_LOW");
    expectError(cappedAuction, { type: "auctionPass", seat: 0 }, "NOT_ACTIVE_SEAT");
  });

  it("auctions a chosen owned property through Forced Auction with a 2× starting bid and Bank fallback", () => {
    const cardState = asActive(newGame(), 0);
    cardState.shopStates["hr-01"] = { owner: 0, invested: 40 }; // value 240
    setPlot(cardState, "hr-28", "checkpoint", 0, { toll: 30 });
    cardState.phase = "ventureCard";
    cardState.pending = {
      type: "venture",
      cardId: "forced-auction",
      panelIndex: 0,
      choiceKind: "shop",
      options: ["hr-01", "hr-28"],
      optional: false,
    };
    expect(getLegalActions(cardState, 0).map((action) => (action.type === "resolveVenture" ? action.choice : ""))).toEqual([
      "hr-01",
      "hr-28",
    ]);
    const auction = act(cardState, {
      type: "resolveVenture",
      seat: 0,
      cardId: "forced-auction",
      choice: "hr-28",
    });
    expect(auction.phase).toBe("auction");
    expect(auction.activeSeat).toBe(1);
    expect(auction.pending).toMatchObject({
      kind: "card",
      tileId: "hr-28",
      startingBid: 400,
      currentBid: 400,
      cardTitle: "Forced Auction",
    });
    const won = act(auction, { type: "auctionBid", seat: 1 });
    expect(won.players[0]!.cash).toBe(2410);
    expect(won.players[1]!.cash).toBe(1590);
    expect(won.shopStates["hr-28"]).toMatchObject({ owner: 1, building: "checkpoint", toll: 30 });
    expect(won.activeSeat).toBe(1);
    expect(won.phase).toBe("awaitRoll");

    const noBidState = asActive(newGame(), 0);
    setPlot(noBidState, "hr-28", "checkpoint", 0);
    noBidState.phase = "ventureCard";
    noBidState.pending = {
      type: "venture",
      cardId: "forced-auction",
      panelIndex: 0,
      choiceKind: "shop",
      options: ["hr-28"],
      optional: false,
    };
    const forced = act(noBidState, {
      type: "resolveVenture",
      seat: 0,
      cardId: "forced-auction",
      choice: "hr-28",
    });
    const bank = act(forced, { type: "auctionPass", seat: 1 });
    // No bids: the Bank pays 2 × 200 G and the plot resets to vacant.
    expect(bank.players[0]!.cash).toBe(2400);
    expect(bank.players[1]!.cash).toBe(2000);
    expect(bank.shopStates["hr-28"]).toMatchObject({ owner: null, building: null });
    expect(bank.activeSeat).toBe(1);
    expect(bank.phase).toBe("awaitRoll");

    const empty = asActive(newGame(), 0);
    empty.phase = "ventureCard";
    empty.pending = {
      type: "venture",
      cardId: "forced-auction",
      panelIndex: 0,
      choiceKind: "shop",
      options: [],
      optional: false,
    };
    expect(getLegalActions(empty, 0).map((action) => action.type)).toEqual(["resolveVenture"]);
    const none = act(empty, { type: "resolveVenture", seat: 0, cardId: "forced-auction" });
    expect(none.log.some((entry) => entry.text.includes("owns no property to auction"))).toBe(true);
    expect(none.activeSeat).toBe(1);
  });

  it("forecloses a shop for debt, sends the winning bid to the Bank, and resumes the debt", () => {
    const draft = asActive(newGame(), 1);
    draft.players[1]!.cash = 0;
    draft.shopStates["hr-02"] = { owner: 1, invested: 0 }; // value 240, base price 240
    draft.phase = "debt";
    draft.pending = {
      type: "debt",
      reason: "loss",
      amountDue: 150,
      creditorSeat: null,
      tileId: null,
      cardTitle: "Test debt",
    };
    const auction = act(draft, { type: "sellShop", seat: 1, tileId: "hr-02" });
    expect(auction.players[1]!.cash).toBe(180); // 75% of 240
    expect(auction.shopStates["hr-02"]).toEqual({ owner: null, invested: 0 });
    expect(auction.pending).toMatchObject({
      kind: "debt",
      tileId: "hr-02",
      startingBid: 240,
      resumeDebt: { type: "debt", amountDue: 150 },
    });
    expect(auction.activeSeat).toBe(0);
    const won = act(auction, { type: "auctionBid", seat: 0 });
    // Winner pays 250 G to the Bank; seller gets only the 180 G debt sale.
    // The 150 G debt then settles from the sale cash, leaving 30 G.
    expect(won.players[0]!.cash).toBe(1750);
    expect(won.players[1]!.cash).toBe(30);
    expect(won.players[1]!.bankrupt).toBe(false);
    expect(won.shopStates["hr-02"]!.owner).toBe(0);
    expect(won.activeSeat).toBe(0);
    expect(won.phase).toBe("awaitRoll");
  });
});

describe("plot and auction save compatibility", () => {
  it("upgrades old saves with missing plot state and leaves normal shops untouched", () => {
    const draft = clone(newGame());
    delete draft.shopStates["hr-28"];
    draft.shopStates["hr-01"] = { owner: 0, invested: 40 };
    const upgraded = upgradeSavedGame(draft);
    expect(upgraded.shopStates["hr-01"]).toEqual({ owner: 0, invested: 40, extraValue: 0 });
    expect(upgraded.shopStates["hr-28"]).toMatchObject({
      owner: null,
      invested: 0,
      building: null,
      buildingLevel: 0,
      toll: 10,
    });
    expect(upgraded.players[0]!.cash).toBe(2000);
  });
});

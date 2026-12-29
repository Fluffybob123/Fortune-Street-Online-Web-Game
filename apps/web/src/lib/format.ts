import type { CpuDifficulty, SeatController } from "@fortune-avenue/shared";

const numberFormatter = new Intl.NumberFormat("en-US");

export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

export function formatGold(value: number): string {
  return `${numberFormatter.format(value)} G`;
}

export function formatSignedGold(value: number): string {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${numberFormatter.format(Math.abs(value))} G`;
}

export function controllerLabel(controller: SeatController, difficulty: CpuDifficulty | null): string {
  if (controller === "human") return "Human";
  const label = difficulty ? difficulty.charAt(0).toUpperCase() + difficulty.slice(1) : "Normal";
  return `CPU · ${label}`;
}

export function phaseWaitingLabel(phase: string): string {
  switch (phase) {
    case "awaitDirection":
      return "is choosing a direction…";
    case "shopOffer":
      return "is looking at a shop…";
    case "ownShopInvest":
      return "is planning an investment…";
    case "rivalShop":
      return "is counting out a fee…";
    case "rivalBuyout":
      return "is deciding on a buyout…";
    case "stockTrading":
      return "is buying stocks…";
    case "venturePick":
      return "is picking a venture card…";
    case "ventureCard":
      return "is reading a venture card…";
    case "debt":
      return "is selling assets to cover a debt…";
    case "plotOffer":
      return "is looking at a vacant plot…";
    case "investTarget":
      return "is choosing a shop to invest in…";
    case "circusOffer":
      return "is deciding whether to expand a Circus…";
    case "balloonTravel":
      return "is choosing a Balloonport destination…";
    case "estateOffer":
      return "is browsing the Estate Agency…";
    case "auction":
      return "is bidding at auction…";
    case "arcade":
      return "is playing an arcade minigame…";
    default:
      return "is thinking…";
  }
}

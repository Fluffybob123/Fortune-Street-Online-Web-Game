import { getStarterCharacter, type Character } from "@fortune-avenue/shared";

export function characterForId(characterId: string): Character {
  const starter = getStarterCharacter(characterId);
  if (starter) return starter.character;
  // Saved games always contain valid starter IDs. This fallback keeps rendering safe if storage was edited.
  return {
    name: "Traveller",
    look: {
      skinTone: "honey",
      hairStyle: "tousled",
      hairColor: "chestnut",
      eyeColor: "hazel",
      outfit: "tunic",
      outfitPrimary: "harbor",
      outfitSecondary: "cream",
      accessory: "none",
      emblem: "star",
    },
  };
}

export function characterForPlayer(player: { characterId: string }): Character {
  return characterForId(player.characterId);
}

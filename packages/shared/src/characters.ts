import { z } from "zod";
import { CHARACTER_CATALOG, LOOK_TO_CATALOG } from "./catalogs";
import { GAME_RULES } from "./constants";
import { CharacterSchema, StarterCharacterSchema, type Character, type StarterCharacter } from "./schemas";
import { visibleLength } from "./text";

/** Fixed, original starter characters. Stage 2 will add a creator UI and a larger catalog. */
export const STARTER_CHARACTERS: readonly StarterCharacter[] = [
  {
    id: "mira-quill",
    character: {
      name: "Mira Quill",
      look: {
        skinTone: "porcelain",
        hairStyle: "tousled",
        hairColor: "copper",
        eyeColor: "hazel",
        outfit: "vest",
        outfitPrimary: "marigold",
        outfitSecondary: "cream",
        accessory: "beret",
        emblem: "feather",
      },
    },
  },
  {
    id: "bram-oakes",
    character: {
      name: "Bram Oakes",
      look: {
        skinTone: "umber",
        hairStyle: "curls",
        hairColor: "ink",
        eyeColor: "amber",
        outfit: "coat",
        outfitPrimary: "fern",
        outfitSecondary: "rust",
        accessory: "scarf",
        emblem: "leaf",
      },
    },
  },
  {
    id: "tessa-fen",
    character: {
      name: "Tessa Fen",
      look: {
        skinTone: "honey",
        hairStyle: "bun",
        hairColor: "plum",
        eyeColor: "tide",
        outfit: "apron",
        outfitPrimary: "harbor",
        outfitSecondary: "cream",
        accessory: "glasses",
        emblem: "lantern",
      },
    },
  },
  {
    id: "coro-wren",
    character: {
      name: "Coro Wren",
      look: {
        skinTone: "amber",
        hairStyle: "braids",
        hairColor: "chestnut",
        eyeColor: "moss",
        outfit: "tunic",
        outfitPrimary: "berry",
        outfitSecondary: "butter",
        accessory: "flower",
        emblem: "sun",
      },
    },
  },
] as const;

export function getStarterCharacter(id: string): StarterCharacter | undefined {
  return STARTER_CHARACTERS.find((entry) => entry.id === id);
}

export function validateCharacter(value: unknown): string[] {
  const errors: string[] = [];
  const parsed = CharacterSchema.safeParse(value);
  if (!parsed.success) {
    return parsed.error.issues.map((issue) => `${issue.path.join(".") || "character"}: ${issue.message}`);
  }
  const character = parsed.data;
  const nameLength = visibleLength(character.name);
  const { nameMin, nameMax } = GAME_RULES.character;
  if (nameLength < nameMin || nameLength > nameMax) {
    errors.push(`name: must be ${nameMin}–${nameMax} visible characters after trimming`);
  }
  for (const [lookKey, catalogKey] of Object.entries(LOOK_TO_CATALOG) as [
    keyof typeof character.look,
    keyof typeof CHARACTER_CATALOG,
  ][]) {
    const id = character.look[lookKey];
    if (!(CHARACTER_CATALOG[catalogKey] as readonly { id: string }[]).some((entry) => entry.id === id)) {
      errors.push(`look.${lookKey}: unknown id "${id}"`);
    }
  }
  return errors;
}

/** Runtime checks for the starter data itself (used by tests). */
export function validateStarterCharacter(value: unknown): string[] {
  const parsed = StarterCharacterSchema.safeParse(value);
  if (!parsed.success) {
    return parsed.error.issues.map((issue) => `${issue.path.join(".") || "starter"}: ${issue.message}`);
  }
  return validateCharacter(parsed.data.character);
}

export const StarterCharacterListSchema = z.array(StarterCharacterSchema);
export type { Character, StarterCharacter };

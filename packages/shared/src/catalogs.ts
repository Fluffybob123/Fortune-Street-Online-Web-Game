export type CatalogEntry = { id: string; label: string; color?: string };

export const CHARACTER_CATALOG = {
  skinTones: [
    { id: "porcelain", label: "Porcelain", color: "#f3d3b8" },
    { id: "honey", label: "Honey", color: "#e2b184" },
    { id: "amber", label: "Amber", color: "#c48a5c" },
    { id: "cocoa", label: "Cocoa", color: "#9a6647" },
    { id: "umber", label: "Umber", color: "#6e4835" },
    { id: "rose", label: "Rose", color: "#e7bfae" },
  ],
  hairStyles: [
    { id: "tousled", label: "Tousled" },
    { id: "bob", label: "Bob" },
    { id: "braids", label: "Braids" },
    { id: "curls", label: "Curls" },
    { id: "bun", label: "Bun" },
    { id: "swoop", label: "Swoop" },
  ],
  hairColors: [
    { id: "ink", label: "Ink", color: "#2b2523" },
    { id: "chestnut", label: "Chestnut", color: "#6e3d25" },
    { id: "flax", label: "Flax", color: "#d8b36a" },
    { id: "copper", label: "Copper", color: "#b4532a" },
    { id: "plum", label: "Plum", color: "#5b2f5a" },
    { id: "silver", label: "Silver", color: "#c8c6c1" },
  ],
  eyeColors: [
    { id: "hazel", label: "Hazel", color: "#7a5a2b" },
    { id: "moss", label: "Moss", color: "#4c6b36" },
    { id: "tide", label: "Tide", color: "#2f6f8f" },
    { id: "slate", label: "Slate", color: "#4a5568" },
    { id: "amber", label: "Amber", color: "#b86a1f" },
  ],
  outfits: [
    { id: "tunic", label: "Tunic" },
    { id: "vest", label: "Vest" },
    { id: "coat", label: "Coat" },
    { id: "apron", label: "Apron" },
  ],
  outfitPrimary: [
    { id: "marigold", label: "Marigold", color: "#d99a2b" },
    { id: "fern", label: "Fern", color: "#3f7d55" },
    { id: "berry", label: "Berry", color: "#a63d5a" },
    { id: "harbor", label: "Harbor", color: "#2f68a0" },
    { id: "plum", label: "Plum", color: "#70448f" },
    { id: "clay", label: "Clay", color: "#b65f3d" },
    { id: "teal", label: "Teal", color: "#257f7c" },
  ],
  outfitSecondary: [
    { id: "cream", label: "Cream", color: "#f4ead2" },
    { id: "ink", label: "Ink", color: "#2c2a2a" },
    { id: "butter", label: "Butter", color: "#e9c46a" },
    { id: "mist", label: "Mist", color: "#b9cdd0" },
    { id: "rust", label: "Rust", color: "#9b4b2f" },
    { id: "violet", label: "Violet", color: "#5d4a8a" },
  ],
  accessories: [
    { id: "none", label: "None" },
    { id: "glasses", label: "Round glasses" },
    { id: "beret", label: "Beret" },
    { id: "scarf", label: "Scarf" },
    { id: "flower", label: "Flower" },
    { id: "headband", label: "Headband" },
  ],
  emblems: [
    { id: "sun", label: "Sun" },
    { id: "leaf", label: "Leaf" },
    { id: "wave", label: "Wave" },
    { id: "star", label: "Star" },
    { id: "lantern", label: "Lantern" },
    { id: "feather", label: "Feather" },
    { id: "key", label: "Key" },
    { id: "moon", label: "Moon" },
  ],
} as const satisfies Record<string, readonly CatalogEntry[]>;

export type CharacterCatalog = typeof CHARACTER_CATALOG;
export type CharacterCatalogKey = keyof CharacterCatalog;

export const CHARACTER_LOOK_KEYS: CharacterCatalogKey[] = [
  "skinTones",
  "hairStyles",
  "hairColors",
  "eyeColors",
  "outfits",
  "outfitPrimary",
  "outfitSecondary",
  "accessories",
  "emblems",
];

/** Maps a CharacterLook key to its catalog key. */
export const LOOK_TO_CATALOG: Record<keyof import("./schemas").CharacterLook, CharacterCatalogKey> = {
  skinTone: "skinTones",
  hairStyle: "hairStyles",
  hairColor: "hairColors",
  eyeColor: "eyeColors",
  outfit: "outfits",
  outfitPrimary: "outfitPrimary",
  outfitSecondary: "outfitSecondary",
  accessory: "accessories",
  emblem: "emblems",
};

export function findCatalogEntry(catalogKey: CharacterCatalogKey, id: string): CatalogEntry | undefined {
  return (CHARACTER_CATALOG[catalogKey] as readonly CatalogEntry[]).find((entry) => entry.id === id);
}

export function catalogColor(catalogKey: CharacterCatalogKey, id: string, fallback = "#8a8178"): string {
  return findCatalogEntry(catalogKey, id)?.color ?? fallback;
}

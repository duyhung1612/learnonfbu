export type PetAnimationState = "idle" | "wave" | "happy" | "sad" | "sleep";

export interface PetSpriteStateSpec {
  row: number;
  frames: number;
  fps: number;
  loop: boolean;
}

export interface PetSpriteEntry {
  src: string;
  cols: number;
  rows: number;
  frameSize: number;
  states: Record<PetAnimationState, PetSpriteStateSpec>;
}

const STANDARD_PET_STATES: Record<PetAnimationState, PetSpriteStateSpec> = {
  idle: { row: 0, frames: 4, fps: 2.4, loop: true },
  wave: { row: 1, frames: 4, fps: 6, loop: true },
  happy: { row: 2, frames: 4, fps: 7, loop: true },
  sad: { row: 3, frames: 4, fps: 3.5, loop: true },
  sleep: { row: 4, frames: 4, fps: 1.8, loop: true },
};

function makePetSpriteEntry(petKey: string): PetSpriteEntry {
  return {
    src: `/pets/sprites/${petKey}.webp`,
    cols: 4,
    rows: 5,
    frameSize: 192,
    states: STANDARD_PET_STATES,
  };
}

export const SPRITE_ENABLED_PET_KEYS = [
  "pet_cat",
  "pet_owl",
  "pet_dog",
  "pet_barn_owl",
  "pet_corgi",
  "pet_panda",
  "pet_reindeer",
  "pet_tet_lucky_cat",
  "pet_halloween_bat",
  "pet_dragon",
  "pet_phoenix",
  "pet_bunny",
  "pet_premium_dragon",
  "pet_premium_bunny",
] as const;

export const PET_SPRITE_MANIFEST: Record<string, PetSpriteEntry> =
  Object.fromEntries(
    SPRITE_ENABLED_PET_KEYS.map((petKey) => [petKey, makePetSpriteEntry(petKey)])
  );

export const FLYING_PET_KEYS = new Set<string>([
  "pet_owl",
  "pet_barn_owl",
  "pet_halloween_bat",
  "pet_dragon",
  "pet_phoenix",
  "pet_premium_dragon",
]);

/** Trả về true nếu thú cưng thuộc nhóm có cánh (cú, dơi, rồng, phượng hoàng) để bay lượn khi tự di chuyển. */
export function isFlyingPet(petKey: string | null | undefined): boolean {
  if (!petKey) return false;
  return FLYING_PET_KEYS.has(petKey);
}

/**
 * Trả về cấu hình sprite sheet WebP cho pet nếu đã có;
 * pet chưa có sprite (hoặc `pet_none`) trả về `null` để tự fallback về SVG cũ.
 */
export function getPetSpriteEntry(petKey: string | null | undefined): PetSpriteEntry | null {
  if (!petKey || petKey === "pet_none") return null;
  return PET_SPRITE_MANIFEST[petKey] ?? null;
}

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

export type PetLocomotionKind = "walk" | "hop" | "fly" | "swim" | "crawl";

export interface PetLocomotionProfile {
  kind: PetLocomotionKind;
  maxSpeedDesktop: number;
  maxSpeedMobile: number;
  accel: number;
  decel: number;
  strideFrequency: number;
  bobAmplitude: number;
  leanMaxDeg: number;
  wingFlapDeg: number;
  stepLengthSvg: number;
  stepLiftSvg: number;
  minWalkPx: number;
  maxWalkPx: number;
  pauseMinMs: number;
  pauseMaxMs: number;
}

const HOP_PET_KEYS = new Set<string>(["pet_bunny", "pet_premium_bunny"]);

const PROFILE_BY_KEY: Record<string, PetLocomotionProfile> = {
  pet_cat: {
    kind: "walk",
    maxSpeedDesktop: 42,
    maxSpeedMobile: 34,
    accel: 68,
    decel: 92,
    strideFrequency: 0.145,
    bobAmplitude: 1.9,
    leanMaxDeg: 4.5,
    wingFlapDeg: 0,
    stepLengthSvg: 4.2,
    stepLiftSvg: 2.8,
    minWalkPx: 110,
    maxWalkPx: 230,
    pauseMinMs: 1600,
    pauseMaxMs: 3100,
  },
  pet_dog: {
    kind: "walk",
    maxSpeedDesktop: 46,
    maxSpeedMobile: 37,
    accel: 76,
    decel: 98,
    strideFrequency: 0.155,
    bobAmplitude: 2.2,
    leanMaxDeg: 5,
    wingFlapDeg: 0,
    stepLengthSvg: 4.5,
    stepLiftSvg: 3.1,
    minWalkPx: 120,
    maxWalkPx: 240,
    pauseMinMs: 1500,
    pauseMaxMs: 2800,
  },
  pet_corgi: {
    kind: "walk",
    maxSpeedDesktop: 44,
    maxSpeedMobile: 35,
    accel: 72,
    decel: 95,
    strideFrequency: 0.175,
    bobAmplitude: 2.1,
    leanMaxDeg: 4.5,
    wingFlapDeg: 0,
    stepLengthSvg: 3.8,
    stepLiftSvg: 2.6,
    minWalkPx: 105,
    maxWalkPx: 215,
    pauseMinMs: 1600,
    pauseMaxMs: 2900,
  },
  pet_panda: {
    kind: "walk",
    maxSpeedDesktop: 34,
    maxSpeedMobile: 28,
    accel: 52,
    decel: 76,
    strideFrequency: 0.135,
    bobAmplitude: 2.4,
    leanMaxDeg: 5.5,
    wingFlapDeg: 0,
    stepLengthSvg: 3.6,
    stepLiftSvg: 2.3,
    minWalkPx: 90,
    maxWalkPx: 185,
    pauseMinMs: 2000,
    pauseMaxMs: 3400,
  },
  pet_reindeer: {
    kind: "walk",
    maxSpeedDesktop: 45,
    maxSpeedMobile: 36,
    accel: 70,
    decel: 92,
    strideFrequency: 0.145,
    bobAmplitude: 2.0,
    leanMaxDeg: 4.5,
    wingFlapDeg: 0,
    stepLengthSvg: 4.4,
    stepLiftSvg: 3.0,
    minWalkPx: 115,
    maxWalkPx: 235,
    pauseMinMs: 1600,
    pauseMaxMs: 3000,
  },
  pet_tet_lucky_cat: {
    kind: "walk",
    maxSpeedDesktop: 38,
    maxSpeedMobile: 31,
    accel: 60,
    decel: 84,
    strideFrequency: 0.14,
    bobAmplitude: 1.8,
    leanMaxDeg: 4,
    wingFlapDeg: 0,
    stepLengthSvg: 3.9,
    stepLiftSvg: 2.5,
    minWalkPx: 100,
    maxWalkPx: 205,
    pauseMinMs: 1800,
    pauseMaxMs: 3200,
  },
  pet_bunny: {
    kind: "hop",
    maxSpeedDesktop: 44,
    maxSpeedMobile: 35,
    accel: 74,
    decel: 98,
    strideFrequency: 0.15,
    bobAmplitude: 5.2,
    leanMaxDeg: 7.5,
    wingFlapDeg: 0,
    stepLengthSvg: 4.0,
    stepLiftSvg: 3.6,
    minWalkPx: 105,
    maxWalkPx: 215,
    pauseMinMs: 1700,
    pauseMaxMs: 3200,
  },
  pet_premium_bunny: {
    kind: "hop",
    maxSpeedDesktop: 44,
    maxSpeedMobile: 35,
    accel: 74,
    decel: 98,
    strideFrequency: 0.15,
    bobAmplitude: 5.2,
    leanMaxDeg: 7.5,
    wingFlapDeg: 0,
    stepLengthSvg: 4.0,
    stepLiftSvg: 3.6,
    minWalkPx: 105,
    maxWalkPx: 215,
    pauseMinMs: 1700,
    pauseMaxMs: 3200,
  },
  pet_owl: {
    kind: "fly",
    maxSpeedDesktop: 48,
    maxSpeedMobile: 38,
    accel: 72,
    decel: 88,
    strideFrequency: 0.16,
    bobAmplitude: 3.4,
    leanMaxDeg: 8.5,
    wingFlapDeg: 28,
    stepLengthSvg: 1.5,
    stepLiftSvg: 1.2,
    minWalkPx: 120,
    maxWalkPx: 245,
    pauseMinMs: 1600,
    pauseMaxMs: 3000,
  },
  pet_barn_owl: {
    kind: "fly",
    maxSpeedDesktop: 48,
    maxSpeedMobile: 38,
    accel: 72,
    decel: 88,
    strideFrequency: 0.16,
    bobAmplitude: 3.4,
    leanMaxDeg: 8.5,
    wingFlapDeg: 28,
    stepLengthSvg: 1.5,
    stepLiftSvg: 1.2,
    minWalkPx: 120,
    maxWalkPx: 245,
    pauseMinMs: 1600,
    pauseMaxMs: 3000,
  },
  pet_halloween_bat: {
    kind: "fly",
    maxSpeedDesktop: 54,
    maxSpeedMobile: 42,
    accel: 82,
    decel: 96,
    strideFrequency: 0.19,
    bobAmplitude: 3.8,
    leanMaxDeg: 10,
    wingFlapDeg: 34,
    stepLengthSvg: 1.2,
    stepLiftSvg: 1.0,
    minWalkPx: 130,
    maxWalkPx: 255,
    pauseMinMs: 1500,
    pauseMaxMs: 2800,
  },
  pet_dragon: {
    kind: "fly",
    maxSpeedDesktop: 52,
    maxSpeedMobile: 40,
    accel: 76,
    decel: 90,
    strideFrequency: 0.155,
    bobAmplitude: 3.6,
    leanMaxDeg: 9.5,
    wingFlapDeg: 30,
    stepLengthSvg: 1.6,
    stepLiftSvg: 1.2,
    minWalkPx: 125,
    maxWalkPx: 250,
    pauseMinMs: 1700,
    pauseMaxMs: 3100,
  },
  pet_premium_dragon: {
    kind: "fly",
    maxSpeedDesktop: 52,
    maxSpeedMobile: 40,
    accel: 76,
    decel: 90,
    strideFrequency: 0.155,
    bobAmplitude: 3.6,
    leanMaxDeg: 9.5,
    wingFlapDeg: 30,
    stepLengthSvg: 1.6,
    stepLiftSvg: 1.2,
    minWalkPx: 125,
    maxWalkPx: 250,
    pauseMinMs: 1700,
    pauseMaxMs: 3100,
  },
  pet_phoenix: {
    kind: "fly",
    maxSpeedDesktop: 54,
    maxSpeedMobile: 42,
    accel: 78,
    decel: 92,
    strideFrequency: 0.15,
    bobAmplitude: 3.8,
    leanMaxDeg: 10,
    wingFlapDeg: 33,
    stepLengthSvg: 1.5,
    stepLiftSvg: 1.2,
    minWalkPx: 130,
    maxWalkPx: 260,
    pauseMinMs: 1600,
    pauseMaxMs: 3000,
  },
};

const SWIM_DEFAULT_PROFILE: PetLocomotionProfile = {
  kind: "swim",
  maxSpeedDesktop: 44,
  maxSpeedMobile: 35,
  accel: 58,
  decel: 74,
  strideFrequency: 0.14,
  bobAmplitude: 2.8,
  leanMaxDeg: 7,
  wingFlapDeg: 22,
  stepLengthSvg: 2.5,
  stepLiftSvg: 1.5,
  minWalkPx: 115,
  maxWalkPx: 230,
  pauseMinMs: 1500,
  pauseMaxMs: 2800,
};

const CRAWL_DEFAULT_PROFILE: PetLocomotionProfile = {
  kind: "crawl",
  maxSpeedDesktop: 28,
  maxSpeedMobile: 23,
  accel: 46,
  decel: 70,
  strideFrequency: 0.13,
  bobAmplitude: 1.1,
  leanMaxDeg: 2.5,
  wingFlapDeg: 0,
  stepLengthSvg: 3.4,
  stepLiftSvg: 1.6,
  minWalkPx: 85,
  maxWalkPx: 170,
  pauseMinMs: 1800,
  pauseMaxMs: 3400,
};

const SWIM_KEY_RE = /(fish|whale|dolphin|seal|shark|koi|duck|octopus|swim)/i;
const CRAWL_KEY_RE = /(turtle|crab|snail|frog|lizard|gecko|snake|caterpillar|crawl)/i;

/** Trả về true nếu thú cưng thuộc nhóm có cánh (cú, dơi, rồng, phượng hoàng) để bay lượn khi tự di chuyển. */
export function isFlyingPet(petKey: string | null | undefined): boolean {
  if (!petKey) return false;
  return FLYING_PET_KEYS.has(petKey);
}

/** Trả về hồ sơ chuyển động vật lý & nhịp điệu theo đúng loài thú cưng. */
export function getPetLocomotionProfile(
  petKey: string | null | undefined
): PetLocomotionProfile {
  if (petKey && PROFILE_BY_KEY[petKey]) {
    return PROFILE_BY_KEY[petKey];
  }
  if (petKey && SWIM_KEY_RE.test(petKey)) {
    return SWIM_DEFAULT_PROFILE;
  }
  if (petKey && CRAWL_KEY_RE.test(petKey)) {
    return CRAWL_DEFAULT_PROFILE;
  }
  if (petKey && HOP_PET_KEYS.has(petKey)) {
    return PROFILE_BY_KEY.pet_bunny;
  }
  if (petKey && FLYING_PET_KEYS.has(petKey)) {
    return PROFILE_BY_KEY.pet_owl;
  }
  return PROFILE_BY_KEY.pet_cat;
}

/**
 * Trả về cấu hình sprite sheet WebP cho pet nếu đã có;
 * pet chưa có sprite (hoặc `pet_none`) trả về `null` để tự fallback về SVG cũ.
 */
export function getPetSpriteEntry(petKey: string | null | undefined): PetSpriteEntry | null {
  if (!petKey || petKey === "pet_none") return null;
  return PET_SPRITE_MANIFEST[petKey] ?? null;
}

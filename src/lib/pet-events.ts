"use client";

import type { PetAnimationState } from "./pet-sprites";

export const PET_EQUIPPED_EVENT = "fbu-pet-equipped-changed";
export const PET_REACTION_EVENT = "fbu-pet-reaction";

export type PetEmotionMode = "normal" | "joy" | "sulk" | "sleep" | "hiding";

export interface PetEquippedEventDetail {
  petKey: string;
  petName: string;
  isPremiumPet: boolean;
}

export interface PetReactionEventDetail {
  mood: PetAnimationState;
  emotion?: PetEmotionMode;
  message?: string | null;
  durationMs?: number;
  celebrate?: boolean;
  hearts?: boolean;
  clearSulk?: boolean;
}

/** Thông báo tới thú cưng nổi toàn trang ngay khi đổi trang bị trong cửa hàng. */
export function dispatchPetEquippedChange(detail: PetEquippedEventDetail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<PetEquippedEventDetail>(PET_EQUIPPED_EVENT, { detail })
  );
}

/** Kích hoạt phản ứng cảm xúc của thú cưng (trả lời đúng/sai, điểm cao, dỗi, vui nhảy múa, quà Xu Chăm). */
export function dispatchPetReaction(detail: PetReactionEventDetail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<PetReactionEventDetail>(PET_REACTION_EVENT, { detail })
  );
}

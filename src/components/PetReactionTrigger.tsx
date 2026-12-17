"use client";

import { useEffect } from "react";
import type { PetAnimationState } from "@/lib/pet-sprites";
import { dispatchPetReaction, type PetEmotionMode } from "@/lib/pet-events";

export function PetReactionTrigger({
  mood,
  emotion,
  message,
  celebrate = false,
  hearts = false,
  clearSulk = false,
  durationMs = 4500,
}: {
  mood: PetAnimationState;
  emotion?: PetEmotionMode;
  message: string;
  celebrate?: boolean;
  hearts?: boolean;
  clearSulk?: boolean;
  durationMs?: number;
}) {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      dispatchPetReaction({
        mood,
        emotion,
        message,
        celebrate,
        hearts,
        clearSulk,
        durationMs,
      });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [mood, emotion, message, celebrate, hearts, clearSulk, durationMs]);

  return null;
}

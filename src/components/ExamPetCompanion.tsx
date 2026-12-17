"use client";

import { useState } from "react";
import { ChevronDown, Sparkles } from "lucide-react";
import type { PetAnimationState } from "@/lib/pet-sprites";
import { PetSprite } from "./PetSprite";

export function ExamPetCompanion({
  petKey,
  petName = "Thú cưng",
  mood = "idle",
  moodNonce = 0,
  message = null,
  allowSleep = true,
  variant = "floating",
}: {
  petKey: string;
  petName?: string;
  mood?: PetAnimationState;
  moodNonce?: number;
  message?: string | null;
  allowSleep?: boolean;
  variant?: "floating" | "inline";
}) {
  const [minimized, setMinimized] = useState(false);

  if (!petKey || petKey === "pet_none") return null;

  const badgeTone =
    mood === "happy"
      ? "border-emerald-300 bg-emerald-50 text-emerald-800"
      : mood === "sad"
      ? "border-sky-300 bg-sky-50 text-sky-900"
      : mood === "wave"
      ? "border-amber-300 bg-amber-50 text-amber-900"
      : "border-slate-200 bg-white text-slate-700";

  if (variant === "inline") {
    return (
      <div
        className={`flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 shadow-xs ${badgeTone}`}
      >
        <PetSprite
          petKey={petKey}
          state={mood}
          reactionNonce={moodNonce}
          allowSleepAfterMs={allowSleep ? 45_000 : null}
          sizeClass="h-14 w-14 sm:h-16 sm:w-16 shrink-0"
          alt={petName}
          interactive
          showSpeechBubble
          speechText={message}
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1 text-xs font-extrabold text-slate-900">
            <Sparkles className="h-3.5 w-3.5 text-amber-500 shrink-0" />
            <span className="truncate">{petName}</span>
          </div>
          <p className="mt-0.5 text-xs text-slate-600 leading-snug">
            {message || "Chạm vào thú cưng để cổ vũ tinh thần nhé!"}
          </p>
        </div>
      </div>
    );
  }

  if (minimized) {
    return (
      <button
        type="button"
        onClick={() => setMinimized(false)}
        title={`Hiện bạn đồng hành ${petName}`}
        className="no-print fixed bottom-4 left-4 z-30 inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-white/95 px-2.5 py-1.5 text-xs font-bold text-slate-800 shadow-lg backdrop-blur-xs transition hover:scale-105"
      >
        <PetSprite
          petKey={petKey}
          state={mood}
          reactionNonce={moodNonce}
          sizeClass="h-8 w-8"
          alt={petName}
          interactive={false}
          animate={false}
        />
        <span className="hidden sm:inline">{petName}</span>
      </button>
    );
  }

  return (
    <div
      aria-live="polite"
      className={`no-print fixed bottom-4 left-4 z-30 flex max-w-[calc(100vw-6rem)] items-center gap-2 rounded-2xl border p-2 pr-3 shadow-xl backdrop-blur-xs transition-colors ${badgeTone}`}
    >
      <PetSprite
        petKey={petKey}
        state={mood}
        reactionNonce={moodNonce}
        allowSleepAfterMs={allowSleep ? 45_000 : null}
        sizeClass="h-14 w-14 sm:h-16 sm:w-16 shrink-0"
        alt={petName}
        interactive
        showSpeechBubble={false}
      />

      <div className="min-w-0 max-w-[165px] sm:max-w-[200px]">
        <div className="flex items-center justify-between gap-1">
          <span className="truncate text-[11px] font-extrabold text-slate-900">
            {petName}
          </span>
          <button
            type="button"
            onClick={() => setMinimized(true)}
            aria-label="Thu gọn thú cưng"
            title="Thu gọn"
            className="rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>
        <p className="mt-0.5 text-[11px] leading-snug text-slate-700">
          {message || "Chạm vào mình nhé!"}
        </p>
      </div>
    </div>
  );
}

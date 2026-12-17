"use client";

import React, { forwardRef, useImperativeHandle, useMemo, useRef } from "react";
import type { PetPartTransform, PetRigPose } from "@/lib/pet-motion";
import { getPetLocomotionProfile, type PetLocomotionKind } from "@/lib/pet-sprites";

export interface ArticulatedPetSvgHandle {
  applyPose: (pose: PetRigPose) => void;
}

interface RigPivots {
  tail: [number, number];
  leftEar: [number, number];
  rightEar: [number, number];
  leftWing: [number, number];
  rightWing: [number, number];
  leftLeg: [number, number];
  rightLeg: [number, number];
  head: [number, number];
  body: [number, number];
  eyeY: number;
}

const DEFAULT_PIVOTS: RigPivots = {
  tail: [43, 47],
  leftEar: [21, 18],
  rightEar: [43, 18],
  leftWing: [20, 38],
  rightWing: [44, 38],
  leftLeg: [25, 53],
  rightLeg: [39, 53],
  head: [32, 28],
  body: [32, 48],
  eyeY: 26,
};

const PIVOTS_BY_KEY: Record<string, Partial<RigPivots>> = {
  pet_cat: { tail: [42, 47], leftEar: [21, 18], rightEar: [43, 18], eyeY: 26 },
  pet_dog: { tail: [43, 46], leftEar: [21, 17], rightEar: [43, 17], eyeY: 24.5 },
  pet_corgi: { tail: [44, 46], leftEar: [21, 18], rightEar: [43, 18], eyeY: 25.5 },
  pet_panda: { tail: [43, 48], leftEar: [19, 17], rightEar: [45, 17], eyeY: 25.2 },
  pet_reindeer: { tail: [44, 47], leftEar: [18, 21], rightEar: [46, 21], eyeY: 24.5 },
  pet_tet_lucky_cat: { tail: [43, 47], leftEar: [21, 18], rightEar: [43, 18], eyeY: 25.5 },
  pet_bunny: { tail: [44, 49], leftEar: [24, 21], rightEar: [40, 21], head: [32, 30], eyeY: 28.5 },
  pet_premium_bunny: { tail: [44, 49], leftEar: [24, 21], rightEar: [40, 21], head: [32, 30], eyeY: 29 },
  pet_owl: { tail: [32, 52], leftEar: [20, 19], rightEar: [44, 19], leftWing: [19, 36], rightWing: [45, 36], eyeY: 27 },
  pet_barn_owl: { tail: [32, 52], leftEar: [21, 18], rightEar: [43, 18], leftWing: [19, 36], rightWing: [45, 36], eyeY: 24.5 },
  pet_halloween_bat: { tail: [32, 51], leftEar: [22, 18], rightEar: [42, 18], leftWing: [22, 37], rightWing: [42, 37], eyeY: 26.5 },
  pet_dragon: { tail: [43, 48], leftEar: [22, 16], rightEar: [42, 16], leftWing: [20, 38], rightWing: [44, 38], eyeY: 24.5 },
  pet_premium_dragon: { tail: [43, 48], leftEar: [24, 17], rightEar: [40, 17], leftWing: [20, 38], rightWing: [44, 38], eyeY: 25.5 },
  pet_phoenix: { tail: [32, 49], leftEar: [28, 14], rightEar: [36, 14], leftWing: [21, 38], rightWing: [43, 38], eyeY: 25.5 },
};

function getPivots(petKey: string): RigPivots {
  return {
    ...DEFAULT_PIVOTS,
    ...(PIVOTS_BY_KEY[petKey] ?? {}),
  };
}

function fmtPartTransform(
  t: PetPartTransform,
  pivot: [number, number]
): string {
  const [px, py] = pivot;
  const sx = t.sx ?? 1;
  const sy = t.sy ?? 1;
  const parts: string[] = [];
  if (Math.abs(t.tx) > 0.01 || Math.abs(t.ty) > 0.01) {
    parts.push(`translate(${t.tx.toFixed(2)} ${t.ty.toFixed(2)})`);
  }
  if (Math.abs(t.rot) > 0.02 || Math.abs(sx - 1) > 0.002 || Math.abs(sy - 1) > 0.002) {
    parts.push(`translate(${px} ${py})`);
    if (Math.abs(t.rot) > 0.02) {
      parts.push(`rotate(${t.rot.toFixed(2)})`);
    }
    if (Math.abs(sx - 1) > 0.002 || Math.abs(sy - 1) > 0.002) {
      parts.push(`scale(${sx.toFixed(3)} ${sy.toFixed(3)})`);
    }
    parts.push(`translate(${-px} ${-py})`);
  }
  return parts.join(" ");
}

const OUTLINE = "#334155";
const WARM_OUTLINE = "#78350f";

function EyePair({
  lx = 24.5,
  rx = 39.5,
  y = 25,
  r = 4.1,
  irisColor = "#0f172a",
  blushY = 30.5,
}: {
  lx?: number;
  rx?: number;
  y?: number;
  r?: number;
  irisColor?: string;
  blushY?: number;
}) {
  return (
    <g>
      <ellipse cx={lx - 3.6} cy={blushY} rx="3.4" ry="2.1" fill="#fda4af" opacity="0.72" />
      <ellipse cx={rx + 3.6} cy={blushY} rx="3.4" ry="2.1" fill="#fda4af" opacity="0.72" />
      <circle cx={lx} cy={y} r={r} fill={irisColor} />
      <circle cx={lx - 1.3} cy={y - 1.4} r={r * 0.36} fill="#ffffff" />
      <circle cx={lx + 1.2} cy={y + 1.1} r={r * 0.19} fill="#ffffff" />
      <circle cx={rx} cy={y} r={r} fill={irisColor} />
      <circle cx={rx - 1.3} cy={y - 1.4} r={r * 0.36} fill="#ffffff" />
      <circle cx={rx + 1.2} cy={y + 1.1} r={r * 0.19} fill="#ffffff" />
    </g>
  );
}

function CuteBell({ cx = 32, cy = 41.5 }: { cx?: number; cy?: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r="3.8" fill="#fbbf24" stroke="#b45309" strokeWidth="1.1" />
      <path
        d={`M${cx - 2} ${cy - 1.4} Q${cx} ${cy - 2.6} ${cx + 2} ${cy - 1.4}`}
        stroke="#fef08a"
        strokeWidth="1"
        fill="none"
        strokeLinecap="round"
      />
      <circle cx={cx} cy={cy + 1.1} r="0.9" fill="#92400e" />
    </g>
  );
}

function RibbonBow({
  cx = 32,
  cy = 40,
  fill = "#f43f5e",
  stroke = "#be123c",
  centerFill = "#fda4af",
  scale = 1,
}: {
  cx?: number;
  cy?: number;
  fill?: string;
  stroke?: string;
  centerFill?: string;
  scale?: number;
}) {
  return (
    <g transform={`translate(${cx}, ${cy}) scale(${scale})`}>
      <path
        d="M-1.5 0 L-8.5 -4.5 Q-10 0 -8.5 4.5 Z"
        fill={fill}
        stroke={stroke}
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <path
        d="M1.5 0 L8.5 -4.5 Q10 0 8.5 4.5 Z"
        fill={fill}
        stroke={stroke}
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <circle cx="0" cy="0" r="2.4" fill={centerFill} stroke={stroke} strokeWidth="0.9" />
    </g>
  );
}

function MiniGoldCrown({ x = 32, y = 10, scale = 1 }: { x?: number; y?: number; scale?: number }) {
  return (
    <g transform={`translate(${x}, ${y}) scale(${scale})`}>
      <polygon
        points="-10,4 -11,-5 -5,0 0,-8 5,0 11,-5 10,4"
        fill="#fbbf24"
        stroke="#92400e"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <rect x="-10" y="2.5" width="20" height="3.2" rx="1.4" fill="#d97706" stroke="#92400e" strokeWidth="0.9" />
      <circle cx="0" cy="-1.2" r="1.8" fill="#ef4444" />
      <circle cx="-5.5" cy="0.2" r="1.2" fill="#38bdf8" />
      <circle cx="5.5" cy="0.2" r="1.2" fill="#38bdf8" />
    </g>
  );
}

function PremiumGoldAura() {
  return (
    <g>
      <circle cx="32" cy="33" r="26.5" fill="rgba(254, 240, 138, 0.34)" />
      <circle
        cx="32"
        cy="33"
        r="24.5"
        fill="none"
        stroke="#fbbf24"
        strokeWidth="1.5"
        strokeDasharray="4 3"
        opacity="0.88"
      />
      <path d="M8 14 L9.2 17 L12.2 18.2 L9.2 19.4 L8 22.4 L6.8 19.4 L3.8 18.2 L6.8 17 Z" fill="#facc15" stroke="#d97706" strokeWidth="0.6" />
      <path d="M56 15 L57 17.4 L59.4 18.4 L57 19.4 L56 21.8 L55 19.4 L52.6 18.4 L55 17.4 Z" fill="#fef08a" stroke="#d97706" strokeWidth="0.6" />
    </g>
  );
}

interface RigLayerRefs {
  tailRef: React.RefObject<SVGGElement | null>;
  leftWingRef: React.RefObject<SVGGElement | null>;
  rightWingRef: React.RefObject<SVGGElement | null>;
  leftLegRef: React.RefObject<SVGGElement | null>;
  rightLegRef: React.RefObject<SVGGElement | null>;
  bodyRef: React.RefObject<SVGGElement | null>;
  headRef: React.RefObject<SVGGElement | null>;
  leftEarRef: React.RefObject<SVGGElement | null>;
  rightEarRef: React.RefObject<SVGGElement | null>;
  eyesRef: React.RefObject<SVGGElement | null>;
}

function renderArticulatedSpecies(
  petKey: string,
  locomotionKind: PetLocomotionKind,
  refs: RigLayerRefs
) {
  const {
    tailRef,
    leftWingRef,
    rightWingRef,
    leftLegRef,
    rightLegRef,
    bodyRef,
    headRef,
    leftEarRef,
    rightEarRef,
    eyesRef,
  } = refs;

  if (locomotionKind === "swim" && petKey !== "pet_owl" && !PIVOTS_BY_KEY[petKey]) {
    return (
      <>
        <g ref={tailRef}>
          <path d="M16 34 L5 24 Q9 34 5 44 Z" fill="#0ea5e9" stroke="#0369a1" strokeWidth="1.4" strokeLinejoin="round" />
        </g>
        <g ref={leftWingRef}>
          <path d="M29 41 Q21 49 28 50 Q33 48 34 42 Z" fill="#38bdf8" stroke="#0369a1" strokeWidth="1.2" />
        </g>
        <g ref={bodyRef}>
          <ellipse cx="33" cy="34" rx="18" ry="12" fill="#38bdf8" stroke="#0369a1" strokeWidth="1.5" />
          <ellipse cx="35" cy="37" rx="12" ry="6.5" fill="#e0f2fe" />
          <path d="M29 22 Q34 14 39 22 Z" fill="#0284c7" stroke="#0369a1" strokeWidth="1.2" />
        </g>
        <g ref={headRef}>
          <g ref={eyesRef}>
            <circle cx="43" cy="31" r="3.4" fill="#0f172a" />
            <circle cx="44" cy="29.8" r="1.2" fill="#ffffff" />
            <ellipse cx="40" cy="35" rx="2.6" ry="1.6" fill="#fda4af" opacity="0.7" />
          </g>
          <path d="M46 35 Q49 37 46 38.5" stroke="#0369a1" strokeWidth="1.3" fill="none" strokeLinecap="round" />
        </g>
      </>
    );
  }

  if (locomotionKind === "crawl" && !PIVOTS_BY_KEY[petKey]) {
    return (
      <>
        <g ref={tailRef}>
          <path d="M15 47 L8 49 L14 51 Z" fill="#4ade80" stroke="#166534" strokeWidth="1.2" />
        </g>
        <g ref={leftLegRef}>
          <ellipse cx="22" cy="54" rx="4.2" ry="3.2" fill="#22c55e" stroke="#166534" strokeWidth="1.3" />
          <ellipse cx="38" cy="54" rx="4.2" ry="3.2" fill="#22c55e" stroke="#166534" strokeWidth="1.3" />
        </g>
        <g ref={rightLegRef}>
          <ellipse cx="27" cy="55" rx="4.2" ry="3.2" fill="#4ade80" stroke="#166534" strokeWidth="1.3" />
          <ellipse cx="43" cy="55" rx="4.2" ry="3.2" fill="#4ade80" stroke="#166534" strokeWidth="1.3" />
        </g>
        <g ref={bodyRef}>
          <path d="M15 47 Q17 28 33 28 Q49 28 50 47 Z" fill="#15803d" stroke="#14532d" strokeWidth="1.5" />
          <ellipse cx="33" cy="48" rx="18" ry="4" fill="#fde047" stroke="#854d0e" strokeWidth="1.2" />
        </g>
        <g ref={headRef}>
          <circle cx="51" cy="41" r="7.5" fill="#4ade80" stroke="#166534" strokeWidth="1.3" />
          <g ref={eyesRef}>
            <circle cx="53" cy="39.5" r="2.2" fill="#0f172a" />
            <circle cx="53.6" cy="38.8" r="0.8" fill="#ffffff" />
          </g>
        </g>
      </>
    );
  }

  switch (petKey) {
    case "pet_cat":
      return (
        <>
          <g ref={tailRef}>
            <path
              d="M44 49 Q57 46 55 34 Q53 29 48 33 Q49 41 42 44"
              fill="#fb923c"
              stroke={OUTLINE}
              strokeWidth="1.35"
              strokeLinecap="round"
            />
            <path d="M51.5 32 Q55 33 54.5 37 L50.5 37 Z" fill="#1e293b" />
          </g>
          <g ref={bodyRef}>
            <ellipse cx="32" cy="46" rx="14.5" ry="12" fill="#fff7ed" stroke={OUTLINE} strokeWidth="1.4" />
            <ellipse cx="32" cy="48" rx="9" ry="8" fill="#ffffff" />
            <path d="M20 42 Q26 39 27 47 Q22 49 18 46 Z" fill="#fb923c" opacity="0.92" />
            <path d="M21 37.5 Q32 41 43 37.5" stroke="#dc2626" strokeWidth="3.2" fill="none" strokeLinecap="round" />
            <CuteBell cx={32} cy={40.5} />
          </g>
          <g ref={leftLegRef}>
            <ellipse cx="25.5" cy="55" rx="4.2" ry="3.4" fill="#fff7ed" stroke={OUTLINE} strokeWidth="1.3" />
            <circle cx="25.5" cy="55.3" r="1.4" fill="#fda4af" />
          </g>
          <g ref={rightLegRef}>
            <ellipse cx="38.5" cy="55" rx="4.2" ry="3.4" fill="#fff7ed" stroke={OUTLINE} strokeWidth="1.3" />
            <circle cx="38.5" cy="55.3" r="1.4" fill="#fda4af" />
          </g>
          <g ref={headRef}>
            <g ref={leftEarRef}>
              <polygon points="15,22 18,7 28,16" fill="#fb923c" stroke={OUTLINE} strokeWidth="1.4" strokeLinejoin="round" />
              <polygon points="17.5,19 19.5,10.5 25.5,16" fill="#fda4af" />
            </g>
            <g ref={rightEarRef}>
              <polygon points="49,22 46,7 36,16" fill="#1e293b" stroke={OUTLINE} strokeWidth="1.4" strokeLinejoin="round" />
              <polygon points="46.5,19 44.5,10.5 38.5,16" fill="#fda4af" />
            </g>
            <ellipse cx="32" cy="26.5" rx="17" ry="13.5" fill="#fffaf0" stroke={OUTLINE} strokeWidth="1.4" />
            <path d="M16.5 22 Q24 13 31 19 Q25 24 17 24 Z" fill="#fb923c" />
            <path d="M35 14.5 Q45 14 48 23 Q41 24 35 18 Z" fill="#334155" />
            <g ref={eyesRef}>
              <EyePair lx={25} rx={39} y={26} r={3.9} blushY={30.5} />
            </g>
            <polygon points="32,29.5 29.8,27.2 34.2,27.2" fill="#f43f5e" />
            <path d="M28.5 32 Q30.5 34.5 32 32 Q33.5 34.5 35.5 32" stroke={OUTLINE} strokeWidth="1.4" fill="none" strokeLinecap="round" />
            <line x1="12" y1="27" x2="19.5" y2="28.5" stroke="#64748b" strokeWidth="1.2" strokeLinecap="round" />
            <line x1="12" y1="31" x2="19.5" y2="30.8" stroke="#64748b" strokeWidth="1.2" strokeLinecap="round" />
            <line x1="52" y1="27" x2="44.5" y2="28.5" stroke="#64748b" strokeWidth="1.2" strokeLinecap="round" />
            <line x1="52" y1="31" x2="44.5" y2="30.8" stroke="#64748b" strokeWidth="1.2" strokeLinecap="round" />
          </g>
        </>
      );

    case "pet_dog":
      return (
        <>
          <g ref={tailRef}>
            <path
              d="M44 47 C56 45, 57 30, 48 31 C44 31.5, 44 38, 49 38"
              fill="#f59e0b"
              stroke={WARM_OUTLINE}
              strokeWidth="1.35"
              strokeLinecap="round"
            />
          </g>
          <g ref={bodyRef}>
            <ellipse cx="32" cy="46" rx="14.5" ry="12" fill="#f59e0b" stroke={WARM_OUTLINE} strokeWidth="1.4" />
            <ellipse cx="32" cy="47.5" rx="9" ry="8.5" fill="#fffbeb" />
            <path d="M21 38 Q32 41.5 43 38" stroke="#ef4444" strokeWidth="3.2" fill="none" strokeLinecap="round" />
            <CuteBell cx={32} cy={41} />
          </g>
          <g ref={leftLegRef}>
            <ellipse cx="25" cy="55" rx="4.2" ry="3.3" fill="#fffbeb" stroke={WARM_OUTLINE} strokeWidth="1.3" />
          </g>
          <g ref={rightLegRef}>
            <ellipse cx="39" cy="55" rx="4.2" ry="3.3" fill="#fffbeb" stroke={WARM_OUTLINE} strokeWidth="1.3" />
          </g>
          <g ref={headRef}>
            <g ref={leftEarRef}>
              <polygon points="15.5,21 17,7 27.5,15.5" fill="#d97706" stroke={WARM_OUTLINE} strokeWidth="1.4" strokeLinejoin="round" />
              <polygon points="18,18.5 19,10.5 25,15.5" fill="#fef3c7" />
            </g>
            <g ref={rightEarRef}>
              <polygon points="48.5,21 47,7 36.5,15.5" fill="#d97706" stroke={WARM_OUTLINE} strokeWidth="1.4" strokeLinejoin="round" />
              <polygon points="46,18.5 45,10.5 39,15.5" fill="#fef3c7" />
            </g>
            <ellipse cx="32" cy="26.5" rx="17" ry="13.5" fill="#f59e0b" stroke={WARM_OUTLINE} strokeWidth="1.4" />
            <path d="M15.5 29 Q22 25 32 29 Q42 25 48.5 29 Q46 39.5 32 40 Q18 39.5 15.5 29 Z" fill="#fffbeb" />
            <ellipse cx="24" cy="19.5" rx="2.5" ry="1.4" fill="#fef3c7" />
            <ellipse cx="40" cy="19.5" rx="2.5" ry="1.4" fill="#fef3c7" />
            <g ref={eyesRef}>
              <EyePair lx={24.5} rx={39.5} y={24.5} r={3.8} blushY={29.5} />
            </g>
            <ellipse cx="32" cy="29.5" rx="2.6" ry="2" fill="#0f172a" />
            <path d="M28 32.5 Q32 36 36 32.5" stroke="#0f172a" strokeWidth="1.4" fill="none" strokeLinecap="round" />
            <path d="M30 34 Q32 39 34 34 Z" fill="#fb7185" />
          </g>
        </>
      );

    case "pet_corgi":
      return (
        <>
          <g ref={tailRef}>
            <circle cx="46.5" cy="46" r="4.5" fill="#fffbeb" stroke={WARM_OUTLINE} strokeWidth="1.2" />
          </g>
          <g ref={bodyRef}>
            <ellipse cx="32" cy="46" rx="15" ry="12" fill="#f97316" stroke={WARM_OUTLINE} strokeWidth="1.4" />
            <ellipse cx="32" cy="47.5" rx="9.5" ry="8.5" fill="#ffffff" />
            <RibbonBow cx={32} cy={40} fill="#2563eb" stroke="#1e3a8a" centerFill="#93c5fd" scale={0.95} />
          </g>
          <g ref={leftLegRef}>
            <ellipse cx="24.5" cy="55" rx="4.5" ry="3.3" fill="#ffffff" stroke={WARM_OUTLINE} strokeWidth="1.3" />
          </g>
          <g ref={rightLegRef}>
            <ellipse cx="39.5" cy="55" rx="4.5" ry="3.3" fill="#ffffff" stroke={WARM_OUTLINE} strokeWidth="1.3" />
          </g>
          <g ref={headRef}>
            <g ref={leftEarRef}>
              <ellipse cx="18" cy="14" rx="5.5" ry="10.5" transform="rotate(-18 18 14)" fill="#ea580c" stroke={WARM_OUTLINE} strokeWidth="1.4" />
              <ellipse cx="18.3" cy="14.5" rx="3" ry="6.8" transform="rotate(-18 18.3 14.5)" fill="#fda4af" />
            </g>
            <g ref={rightEarRef}>
              <ellipse cx="46" cy="14" rx="5.5" ry="10.5" transform="rotate(18 46 14)" fill="#ea580c" stroke={WARM_OUTLINE} strokeWidth="1.4" />
              <ellipse cx="45.7" cy="14.5" rx="3" ry="6.8" transform="rotate(18 45.7 14.5)" fill="#fda4af" />
            </g>
            <ellipse cx="32" cy="27" rx="16.5" ry="13" fill="#f97316" stroke={WARM_OUTLINE} strokeWidth="1.4" />
            <path d="M29 14.5 Q32 14 35 14.5 L36.5 27 Q44 26 47 32 Q43 39.5 32 39.5 Q21 39.5 17 32 Q20 26 27.5 27 Z" fill="#ffffff" />
            <g ref={eyesRef}>
              <EyePair lx={24.5} rx={39.5} y={25.5} r={3.8} blushY={30.5} />
            </g>
            <ellipse cx="32" cy="30" rx="2.7" ry="2" fill="#0f172a" />
            <path d="M28 33 Q32 36.5 36 33" stroke="#0f172a" strokeWidth="1.4" fill="none" strokeLinecap="round" />
          </g>
        </>
      );

    case "pet_panda":
      return (
        <>
          <g ref={tailRef}>
            <circle cx="46" cy="49" r="3.4" fill="#0f172a" />
          </g>
          <g ref={bodyRef}>
            <ellipse cx="32" cy="46.5" rx="15" ry="12" fill="#ffffff" stroke={OUTLINE} strokeWidth="1.4" />
            <path d="M18.5 41 Q32 45 45.5 41 L44 37 Q32 40 20 37 Z" fill="#0f172a" />
            <g transform="translate(49, 24) rotate(12)">
              <rect x="0" y="0" width="4.8" height="30" rx="2" fill="#22c55e" stroke="#15803d" strokeWidth="1" />
              <line x1="0" y1="10" x2="4.8" y2="10" stroke="#15803d" strokeWidth="1.2" />
              <line x1="0" y1="20" x2="4.8" y2="20" stroke="#15803d" strokeWidth="1.2" />
              <ellipse cx="7.5" cy="5" rx="4.5" ry="2" transform="rotate(-25 7.5 5)" fill="#4ade80" stroke="#15803d" strokeWidth="0.8" />
            </g>
            <ellipse cx="44" cy="45" rx="4.2" ry="3.2" fill="#0f172a" />
            <ellipse cx="20" cy="45" rx="4.2" ry="3.2" fill="#0f172a" />
          </g>
          <g ref={leftLegRef}>
            <ellipse cx="23.5" cy="54.5" rx="4.6" ry="3.6" fill="#0f172a" />
            <circle cx="23.5" cy="54.8" r="1.4" fill="#64748b" />
          </g>
          <g ref={rightLegRef}>
            <ellipse cx="40.5" cy="54.5" rx="4.6" ry="3.6" fill="#0f172a" />
            <circle cx="40.5" cy="54.8" r="1.4" fill="#64748b" />
          </g>
          <g ref={headRef}>
            <g ref={leftEarRef}>
              <circle cx="17" cy="15" r="6.2" fill="#0f172a" stroke="#020617" strokeWidth="1.2" />
              <circle cx="17" cy="15" r="2.6" fill="#334155" />
            </g>
            <g ref={rightEarRef}>
              <circle cx="47" cy="15" r="6.2" fill="#0f172a" stroke="#020617" strokeWidth="1.2" />
              <circle cx="47" cy="15" r="2.6" fill="#334155" />
            </g>
            <ellipse cx="32" cy="26.5" rx="17" ry="13.5" fill="#ffffff" stroke={OUTLINE} strokeWidth="1.4" />
            <ellipse cx="24" cy="25.5" rx="5.2" ry="6.2" transform="rotate(-18 24 25.5)" fill="#0f172a" />
            <ellipse cx="40" cy="25.5" rx="5.2" ry="6.2" transform="rotate(18 40 25.5)" fill="#0f172a" />
            <g ref={eyesRef}>
              <ellipse cx="20" cy="31.5" rx="3.3" ry="2" fill="#fda4af" opacity="0.72" />
              <ellipse cx="44" cy="31.5" rx="3.3" ry="2" fill="#fda4af" opacity="0.72" />
              <circle cx="24.5" cy="25.2" r="2.7" fill="#ffffff" />
              <circle cx="39.5" cy="25.2" r="2.7" fill="#ffffff" />
              <circle cx="24.8" cy="25.4" r="1.4" fill="#0f172a" />
              <circle cx="39.2" cy="25.4" r="1.4" fill="#0f172a" />
              <circle cx="25.6" cy="24.4" r="0.8" fill="#ffffff" />
              <circle cx="40" cy="24.4" r="0.8" fill="#ffffff" />
            </g>
            <ellipse cx="32" cy="30" rx="2.5" ry="1.8" fill="#0f172a" />
            <path d="M28.5 32.5 Q32 35.5 35.5 32.5" stroke="#0f172a" strokeWidth="1.35" fill="none" strokeLinecap="round" />
          </g>
        </>
      );

    case "pet_reindeer":
      return (
        <>
          <g ref={tailRef}>
            <ellipse cx="46.5" cy="47" rx="3.5" ry="2.8" fill="#fef3c7" stroke={WARM_OUTLINE} strokeWidth="1.1" />
          </g>
          <g ref={bodyRef}>
            <ellipse cx="32" cy="46.5" rx="14" ry="11.5" fill="#b45309" stroke={WARM_OUTLINE} strokeWidth="1.4" />
            <ellipse cx="32" cy="48" rx="8.5" ry="8" fill="#fef3c7" />
            <path d="M20 38 Q32 42 44 38 L44 42 Q32 45.5 20 42 Z" fill="#dc2626" stroke="#991b1b" strokeWidth="1" />
            <rect x="26" y="38.5" width="4" height="3.2" rx="1" fill="#ffffff" />
            <rect x="34" y="38.5" width="4" height="3.2" rx="1" fill="#ffffff" />
            <CuteBell cx={32} cy={43} />
          </g>
          <g ref={leftLegRef}>
            <ellipse cx="25" cy="55.5" rx="3.8" ry="2.8" fill="#451a03" />
          </g>
          <g ref={rightLegRef}>
            <ellipse cx="39" cy="55.5" rx="3.8" ry="2.8" fill="#451a03" />
          </g>
          <g ref={headRef}>
            <g ref={leftEarRef}>
              <path d="M22 17 L16 5 M19 11 L13 9 M20.5 13 L23 7" stroke="#78350f" strokeWidth="2.6" strokeLinecap="round" fill="none" />
              <ellipse cx="15" cy="21.5" rx="5" ry="3" transform="rotate(-20 15 21.5)" fill="#b45309" stroke={WARM_OUTLINE} strokeWidth="1.2" />
            </g>
            <g ref={rightEarRef}>
              <path d="M42 17 L48 5 M45 11 L51 9 M43.5 13 L41 7" stroke="#78350f" strokeWidth="2.6" strokeLinecap="round" fill="none" />
              <ellipse cx="49" cy="21.5" rx="5" ry="3" transform="rotate(20 49 21.5)" fill="#b45309" stroke={WARM_OUTLINE} strokeWidth="1.2" />
            </g>
            <ellipse cx="32" cy="27" rx="15.5" ry="12.5" fill="#b45309" stroke={WARM_OUTLINE} strokeWidth="1.4" />
            <ellipse cx="32" cy="32.5" rx="9" ry="6.2" fill="#fde68a" />
            <g ref={eyesRef}>
              <EyePair lx={25} rx={39} y={24.5} r={3.6} blushY={29} />
            </g>
            <circle cx="32" cy="30.5" r="3.6" fill="#ef4444" stroke="#991b1b" strokeWidth="1" />
            <circle cx="30.8" cy="29.3" r="1.1" fill="#fecaca" />
            <path d="M28.5 34.5 Q32 37 35.5 34.5" stroke={WARM_OUTLINE} strokeWidth="1.3" fill="none" strokeLinecap="round" />
          </g>
        </>
      );

    case "pet_tet_lucky_cat":
      return (
        <>
          <g ref={tailRef}>
            <path d="M45 48 Q56 44 53 34" stroke="#ef4444" strokeWidth="4" fill="none" strokeLinecap="round" />
          </g>
          <g ref={bodyRef}>
            <ellipse cx="32" cy="46.5" rx="14.5" ry="12" fill="#ffffff" stroke="#b45309" strokeWidth="1.4" />
            <path d="M19 42 Q12 31 16 25 Q20 22 23 28 L23 41" fill="#ffffff" stroke="#b45309" strokeWidth="1.3" strokeLinejoin="round" />
            <circle cx="18.2" cy="27.2" r="1.7" fill="#fda4af" />
            <path d="M21 37.5 Q32 41 43 37.5" stroke="#dc2626" strokeWidth="3.2" fill="none" strokeLinecap="round" />
            <CuteBell cx={32} cy={40} />
            <rect x="25.5" y="45" width="13" height="9.5" rx="3" fill="#fde047" stroke="#d97706" strokeWidth="1.2" />
            <circle cx="32" cy="49.8" r="2.2" fill="#f59e0b" />
          </g>
          <g ref={leftLegRef}>
            <ellipse cx="25" cy="55" rx="4.2" ry="3.2" fill="#ffffff" stroke="#b45309" strokeWidth="1.2" />
          </g>
          <g ref={rightLegRef}>
            <ellipse cx="39" cy="55" rx="4.2" ry="3.2" fill="#ffffff" stroke="#b45309" strokeWidth="1.2" />
          </g>
          <g ref={headRef}>
            <g ref={leftEarRef}>
              <polygon points="16,21 18,7 28,15.5" fill="#ef4444" stroke="#b45309" strokeWidth="1.4" strokeLinejoin="round" />
              <polygon points="18.5,18.5 19.5,10.5 25.5,15.5" fill="#fde047" />
            </g>
            <g ref={rightEarRef}>
              <polygon points="48,21 46,7 36,15.5" fill="#ef4444" stroke="#b45309" strokeWidth="1.4" strokeLinejoin="round" />
              <polygon points="45.5,18.5 44.5,10.5 38.5,15.5" fill="#fde047" />
            </g>
            <ellipse cx="32" cy="26.5" rx="16.5" ry="13" fill="#ffffff" stroke="#b45309" strokeWidth="1.4" />
            <g ref={eyesRef}>
              <EyePair lx={25} rx={39} y={25.5} r={3.8} blushY={30} />
            </g>
            <polygon points="32,29 29.8,26.8 34.2,26.8" fill="#ef4444" />
            <path d="M28.5 31.5 Q30.5 34 32 31.5 Q33.5 34 35.5 31.5" stroke="#b45309" strokeWidth="1.3" fill="none" strokeLinecap="round" />
          </g>
        </>
      );

    case "pet_bunny":
    case "pet_premium_bunny": {
      const isPrem = petKey === "pet_premium_bunny";
      const stroke = isPrem ? WARM_OUTLINE : OUTLINE;
      const fur = isPrem ? "#fffdf7" : "#ffffff";
      const belly = isPrem ? "#fef3c7" : "#fff1f2";
      const innerEar = isPrem ? "#fda4af" : "#fbcfe8";
      return (
        <>
          {isPrem && <PremiumGoldAura />}
          <g ref={tailRef}>
            <circle cx="46" cy="49" r="4.5" fill={isPrem ? "#fffbeb" : "#ffffff"} stroke={isPrem ? "#d97706" : "#cbd5e1"} strokeWidth="1.2" />
          </g>
          <g ref={bodyRef}>
            <ellipse cx="32" cy="46.8" rx="14" ry="11.4" fill={fur} stroke={stroke} strokeWidth="1.4" />
            <ellipse cx="32" cy="48.2" rx="8.5" ry="7.4" fill={belly} />
            <g transform="translate(33, 42) rotate(-22)">
              <path d="M0 0 Q4 -5 9 0 Q10 6 0 13 Q-3 6 0 0 Z" fill="#f97316" stroke="#c2410c" strokeWidth="1.1" />
              <path d="M3 -2 L1 -7 M5 -2 L6 -8 M7 -1 L10 -6" stroke="#16a34a" strokeWidth="1.7" strokeLinecap="round" />
            </g>
            <circle cx="24" cy="48.5" r="3" fill={fur} stroke={stroke} strokeWidth="1.1" />
            <circle cx="40" cy="48.5" r="3" fill={fur} stroke={stroke} strokeWidth="1.1" />
            {isPrem && (
              <RibbonBow cx={32} cy={41.5} fill="#fbbf24" stroke="#92400e" centerFill="#fef08a" scale={0.95} />
            )}
          </g>
          <g ref={leftLegRef}>
            <ellipse cx="25" cy="55" rx="4.2" ry="3.2" fill={fur} stroke={stroke} strokeWidth="1.25" />
          </g>
          <g ref={rightLegRef}>
            <ellipse cx="39" cy="55" rx="4.2" ry="3.2" fill={fur} stroke={stroke} strokeWidth="1.25" />
          </g>
          <g ref={headRef}>
            <g ref={leftEarRef}>
              <ellipse cx="22.8" cy="15.2" rx="4.7" ry="11.8" transform="rotate(-11 22.8 15.2)" fill={fur} stroke={stroke} strokeWidth="1.35" />
              <ellipse cx="22.8" cy="15.8" rx="2.3" ry="7.8" transform="rotate(-11 22.8 15.8)" fill={innerEar} />
              {!isPrem && (
                <RibbonBow cx={20} cy={21} fill="#f472b6" stroke="#be185d" centerFill="#fdf2f8" scale={0.78} />
              )}
            </g>
            <g ref={rightEarRef}>
              <ellipse cx="41.2" cy="15.2" rx="4.7" ry="11.8" transform="rotate(12 41.2 15.2)" fill={fur} stroke={stroke} strokeWidth="1.35" />
              <ellipse cx="41.2" cy="15.8" rx="2.3" ry="7.8" transform="rotate(12 41.2 15.8)" fill={innerEar} />
            </g>
            {isPrem && <MiniGoldCrown x={32} y={16} scale={0.78} />}
            <ellipse cx="32" cy="29.8" rx="15.5" ry="11.9" fill={fur} stroke={stroke} strokeWidth="1.4" />
            <g ref={eyesRef}>
              <EyePair lx={25.5} rx={38.5} y={28.8} r={3.8} blushY={33.2} />
            </g>
            <ellipse cx="32" cy="32.2" rx="2" ry="1.4" fill={isPrem ? "#f43f5e" : "#fb7185"} />
            <path d="M29 34.2 Q30.5 36.4 32 34.2 Q33.5 36.4 35 34.2" stroke={stroke} strokeWidth="1.3" fill="none" strokeLinecap="round" />
          </g>
        </>
      );
    }

    case "pet_owl":
      return (
        <>
          <g ref={tailRef}>
            <path d="M24 52 L21 57 L29 55 L32 58 L35 55 L43 57 L40 52 Z" fill="#78350f" stroke={WARM_OUTLINE} strokeWidth="1.1" />
          </g>
          <g ref={leftWingRef}>
            <ellipse cx="16.5" cy="40" rx="6" ry="12" transform="rotate(14 16.5 40)" fill="#78350f" stroke={WARM_OUTLINE} strokeWidth="1.35" />
          </g>
          <g ref={rightWingRef}>
            <ellipse cx="47.5" cy="40" rx="6" ry="12" transform="rotate(-14 47.5 40)" fill="#78350f" stroke={WARM_OUTLINE} strokeWidth="1.35" />
          </g>
          <g ref={leftLegRef}>
            <path d="M23 56 L21 59 M25 56 L25 59.5 M27 56 L29 59" stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round" />
          </g>
          <g ref={rightLegRef}>
            <path d="M37 56 L35 59 M39 56 L39 59.5 M41 56 L43 59" stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round" />
          </g>
          <g ref={bodyRef}>
            <ellipse cx="32" cy="37" rx="16" ry="18.5" fill="#92400e" stroke={WARM_OUTLINE} strokeWidth="1.4" />
            <ellipse cx="32" cy="43" rx="11.5" ry="11.5" fill="#fef3c7" />
            <path d="M25 39 Q28 42 31 39 M33 39 Q36 42 39 39 M27 44 Q30 47 33 44 M31 44 Q34 47 37 44" stroke="#d97706" strokeWidth="1.2" fill="none" strokeLinecap="round" />
            <rect x="23" y="46" width="18" height="9.5" rx="1.8" fill="#2563eb" stroke="#1e3a8a" strokeWidth="1.1" />
            <line x1="32" y1="46.5" x2="32" y2="55" stroke="#eff6ff" strokeWidth="1.4" />
          </g>
          <g ref={headRef}>
            <g ref={leftEarRef}>
              <polygon points="17,22 14,13 24,18" fill="#78350f" stroke={WARM_OUTLINE} strokeWidth="1.2" strokeLinejoin="round" />
            </g>
            <g ref={rightEarRef}>
              <polygon points="47,22 50,13 40,18" fill="#78350f" stroke={WARM_OUTLINE} strokeWidth="1.2" strokeLinejoin="round" />
            </g>
            <circle cx="25" cy="27" r="7.5" fill="#fef3c7" stroke="#d97706" strokeWidth="1" />
            <circle cx="39" cy="27" r="7.5" fill="#fef3c7" stroke="#d97706" strokeWidth="1" />
            <g ref={eyesRef}>
              <EyePair lx={25} rx={39} y={27} r={4} blushY={32.5} />
            </g>
            <polygon points="32,27.5 29,32 35,32" fill="#f59e0b" stroke="#b45309" strokeWidth="1" strokeLinejoin="round" />
            <polygon points="32,4 16,10.5 32,16.5 48,10.5" fill="#1e293b" stroke="#0f172a" strokeWidth="1.1" />
            <rect x="24" y="13" width="16" height="4.5" rx="1.5" fill="#0f172a" />
            <line x1="45.5" y1="11" x2="45.5" y2="19.5" stroke="#fbbf24" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="45.5" cy="20.2" r="1.8" fill="#f59e0b" />
          </g>
        </>
      );

    case "pet_barn_owl":
      return (
        <>
          <g ref={tailRef}>
            <path d="M25 53 L23 58 L32 56 L41 58 L39 53 Z" fill="#854d0e" />
          </g>
          <g ref={leftWingRef}>
            <ellipse cx="17" cy="40" rx="5.8" ry="12" transform="rotate(12 17 40)" fill="#a16207" stroke={WARM_OUTLINE} strokeWidth="1.35" />
          </g>
          <g ref={rightWingRef}>
            <ellipse cx="47" cy="40" rx="5.8" ry="12" transform="rotate(-12 47 40)" fill="#a16207" stroke={WARM_OUTLINE} strokeWidth="1.35" />
          </g>
          <g ref={leftLegRef}>
            <path d="M25 55.5 L23 59 M27 55.5 L27 59.5" stroke="#ea580c" strokeWidth="1.8" strokeLinecap="round" />
          </g>
          <g ref={rightLegRef}>
            <path d="M37 55.5 L37 59.5 M39 55.5 L41 59" stroke="#ea580c" strokeWidth="1.8" strokeLinecap="round" />
          </g>
          <g ref={bodyRef}>
            <ellipse cx="32" cy="37" rx="15.5" ry="18.5" fill="#ca8a04" stroke={WARM_OUTLINE} strokeWidth="1.4" />
            <ellipse cx="32" cy="44" rx="11" ry="11" fill="#fef9c3" />
            <RibbonBow cx={32} cy={38.5} fill="#e11d48" stroke="#9f1239" centerFill="#fda4af" scale={0.95} />
          </g>
          <g ref={headRef}>
            <g ref={leftEarRef}>
              <polygon points="18,20 16,10 25,16" fill="#854d0e" stroke={WARM_OUTLINE} strokeWidth="1.2" />
            </g>
            <g ref={rightEarRef}>
              <polygon points="46,20 48,10 39,16" fill="#854d0e" stroke={WARM_OUTLINE} strokeWidth="1.2" />
            </g>
            <path d="M32 16 Q20 14 19 25 Q19 34 32 36 Q45 34 45 25 Q44 14 32 16 Z" fill="#fffbeb" stroke="#d97706" strokeWidth="1.2" />
            <g ref={eyesRef}>
              <EyePair lx={25.5} rx={38.5} y={24.5} r={3.8} irisColor="#451a03" blushY={29.5} />
            </g>
            <circle cx="25.5" cy="24.5" r="5.6" fill="none" stroke="#92400e" strokeWidth="1.1" />
            <circle cx="38.5" cy="24.5" r="5.6" fill="none" stroke="#92400e" strokeWidth="1.1" />
            <line x1="31.1" y1="24.5" x2="32.9" y2="24.5" stroke="#92400e" strokeWidth="1.1" />
            <polygon points="32,26.5 29.5,30.5 34.5,30.5" fill="#ea580c" stroke="#9a3412" strokeWidth="0.9" />
          </g>
        </>
      );

    case "pet_halloween_bat":
      return (
        <>
          <g ref={tailRef} />
          <g ref={leftWingRef}>
            <path
              d="M22 33 Q8 17 4 30 Q9 34 8 40 Q14 38 15 44 Q21 40 24 44 Z"
              fill="#6b21a8"
              stroke="#3b0764"
              strokeWidth="1.35"
              strokeLinejoin="round"
            />
          </g>
          <g ref={rightWingRef}>
            <path
              d="M42 33 Q56 17 60 30 Q55 34 56 40 Q50 38 49 44 Q43 40 40 44 Z"
              fill="#6b21a8"
              stroke="#3b0764"
              strokeWidth="1.35"
              strokeLinejoin="round"
            />
          </g>
          <g ref={leftLegRef}>
            <path d="M27 54 L25 58 M29 54 L29 58" stroke="#f97316" strokeWidth="1.8" strokeLinecap="round" />
          </g>
          <g ref={rightLegRef}>
            <path d="M35 54 L35 58 M37 54 L39 58" stroke="#f97316" strokeWidth="1.8" strokeLinecap="round" />
          </g>
          <g ref={bodyRef}>
            <ellipse cx="32" cy="44" rx="12" ry="11" fill="#4c1d95" stroke="#2e1065" strokeWidth="1.35" />
            <ellipse cx="32" cy="46" rx="7.5" ry="7.5" fill="#7e22ce" />
            <RibbonBow cx={32} cy={40} fill="#f97316" stroke="#9a3412" centerFill="#fde047" scale={0.95} />
          </g>
          <g ref={headRef}>
            <g ref={leftEarRef}>
              <polygon points="18,22 17,6 28,16" fill="#581c87" stroke="#3b0764" strokeWidth="1.35" strokeLinejoin="round" />
              <polygon points="20,19 19,10 25.5,16" fill="#fb923c" opacity="0.85" />
            </g>
            <g ref={rightEarRef}>
              <polygon points="46,22 47,6 36,16" fill="#581c87" stroke="#3b0764" strokeWidth="1.35" strokeLinejoin="round" />
              <polygon points="44,19 45,10 38.5,16" fill="#fb923c" opacity="0.85" />
            </g>
            <ellipse cx="32" cy="27.5" rx="15" ry="12.5" fill="#581c87" stroke="#2e1065" strokeWidth="1.4" />
            <g ref={eyesRef}>
              <EyePair lx={25.5} rx={38.5} y={26.5} r={3.9} irisColor="#0f172a" blushY={31} />
            </g>
            <ellipse cx="32" cy="30" rx="1.8" ry="1.2" fill="#f43f5e" />
            <path d="M27 32.5 Q32 35.5 37 32.5" stroke="#fde047" strokeWidth="1.3" fill="none" strokeLinecap="round" />
            <polygon points="28.5,33 29.8,36 31,33" fill="#ffffff" />
            <polygon points="33,33 34.2,36 35.5,33" fill="#ffffff" />
          </g>
        </>
      );

    case "pet_dragon":
    case "pet_premium_dragon": {
      const isPrem = petKey === "pet_premium_dragon";
      const stroke = isPrem ? WARM_OUTLINE : "#155e75";
      const bodyFill = isPrem ? "#f59e0b" : "#0891b2";
      const headFill = isPrem ? "#fbbf24" : "#06b6d4";
      const wingFill = isPrem ? "#fef08a" : "#22d3ee";
      const wingStroke = isPrem ? "#b45309" : "#0e7490";
      const bellyFill = isPrem ? "#fef3c7" : "#cffafe";
      return (
        <>
          {isPrem && <PremiumGoldAura />}
          <g ref={tailRef}>
            <path d="M44 48 Q56 46 56 36" stroke={isPrem ? "#d97706" : "#0891b2"} strokeWidth="4.2" fill="none" strokeLinecap="round" />
            <polygon points="56,31 53,37 59,37" fill={isPrem ? "#fde047" : "#67e8f9"} stroke={wingStroke} strokeWidth="0.9" />
          </g>
          <g ref={leftWingRef}>
            <path d="M19 36 Q6 24 8 38 Q13 38 14 44 L21 43 Z" fill={wingFill} stroke={wingStroke} strokeWidth="1.3" strokeLinejoin="round" />
          </g>
          <g ref={rightWingRef}>
            <path d="M45 36 Q58 24 56 38 Q51 38 50 44 L43 43 Z" fill={wingFill} stroke={wingStroke} strokeWidth="1.3" strokeLinejoin="round" />
          </g>
          <g ref={leftLegRef}>
            <ellipse cx="25" cy="55" rx="4.2" ry="3.2" fill={headFill} stroke={stroke} strokeWidth="1.2" />
          </g>
          <g ref={rightLegRef}>
            <ellipse cx="39" cy="55" rx="4.2" ry="3.2" fill={headFill} stroke={stroke} strokeWidth="1.2" />
          </g>
          <g ref={bodyRef}>
            <ellipse cx="32" cy="45.8" rx="14" ry="11.8" fill={bodyFill} stroke={stroke} strokeWidth="1.4" />
            <ellipse cx="32" cy="47.8" rx="8.5" ry="8.2" fill={bellyFill} />
            <line x1="25" y1="45" x2="39" y2="45" stroke={isPrem ? "#fbbf24" : "#67e8f9"} strokeWidth="1.2" />
            <line x1="25" y1="49" x2="39" y2="49" stroke={isPrem ? "#fbbf24" : "#67e8f9"} strokeWidth="1.2" />
          </g>
          <g ref={headRef}>
            <g ref={leftEarRef}>
              {!isPrem && (
                <polygon points="20,17 17,6 26,14" fill="#fbbf24" stroke="#b45309" strokeWidth="1.2" strokeLinejoin="round" />
              )}
            </g>
            <g ref={rightEarRef}>
              {!isPrem && (
                <polygon points="44,17 47,6 38,14" fill="#fbbf24" stroke="#b45309" strokeWidth="1.2" strokeLinejoin="round" />
              )}
            </g>
            {isPrem && <MiniGoldCrown x={32} y={13.5} scale={0.95} />}
            <ellipse cx="32" cy="27" rx="16" ry="12.5" fill={headFill} stroke={stroke} strokeWidth="1.4" />
            <ellipse cx="32" cy="31.2" rx="9" ry="5.5" fill={isPrem ? "#fef9c3" : "#a5f3fc"} />
            <g ref={eyesRef}>
              <EyePair lx={25} rx={39} y={25} r={3.9} blushY={29.8} />
            </g>
            <circle cx="29" cy="30.4" r="1.2" fill={stroke} />
            <circle cx="35" cy="30.4" r="1.2" fill={stroke} />
            <path d="M27.5 33.2 Q32 36.2 36.5 33.2" stroke={stroke} strokeWidth="1.35" fill="none" strokeLinecap="round" />
          </g>
        </>
      );
    }

    case "pet_phoenix":
      return (
        <>
          <g ref={tailRef}>
            <path d="M26 50 Q16 56 14 48 Q20 46 25 47" fill="#facc15" stroke="#c2410c" strokeWidth="1.1" />
            <path d="M38 50 Q48 56 50 48 Q44 46 39 47" fill="#facc15" stroke="#c2410c" strokeWidth="1.1" />
          </g>
          <g ref={leftWingRef}>
            <path d="M20 35 Q5 19 8 36 Q13 38 14 45 L22 43 Z" fill="#f97316" stroke="#9a3412" strokeWidth="1.3" strokeLinejoin="round" />
            <path d="M18 36 Q10 27 11 36 L17 41 Z" fill="#fde047" />
          </g>
          <g ref={rightWingRef}>
            <path d="M44 35 Q59 19 56 36 Q51 38 50 45 L42 43 Z" fill="#f97316" stroke="#9a3412" strokeWidth="1.3" strokeLinejoin="round" />
            <path d="M46 36 Q54 27 53 36 L47 41 Z" fill="#fde047" />
          </g>
          <g ref={leftLegRef}>
            <path d="M25 56 L23 59 M27 56 L27 59.5" stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round" />
          </g>
          <g ref={rightLegRef}>
            <path d="M37 56 L37 59.5 M39 56 L41 59" stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round" />
          </g>
          <g ref={bodyRef}>
            <ellipse cx="32" cy="45" rx="13" ry="12" fill="#ea580c" stroke="#9a3412" strokeWidth="1.4" />
            <ellipse cx="32" cy="46.5" rx="8" ry="8.5" fill="#fef08a" />
          </g>
          <g ref={headRef}>
            <g ref={leftEarRef}>
              <polygon points="27,15 24,7 30,12 32,4 34,12 40,7 37,15" fill="#facc15" stroke="#c2410c" strokeWidth="1.1" strokeLinejoin="round" />
            </g>
            <g ref={rightEarRef} />
            <ellipse cx="32" cy="26.5" rx="14.5" ry="12" fill="#ea580c" stroke="#9a3412" strokeWidth="1.4" />
            <g ref={eyesRef}>
              <EyePair lx={25.5} rx={38.5} y={25.5} r={3.8} blushY={30} />
            </g>
            <polygon points="32,27 29.2,31.5 34.8,31.5" fill="#facc15" stroke="#9a3412" strokeWidth="1" strokeLinejoin="round" />
          </g>
        </>
      );

    default:
      return null;
  }
}

export const ArticulatedPetSvg = forwardRef<
  ArticulatedPetSvgHandle,
  {
    petKey: string;
    alt?: string;
    className?: string;
  }
>(function ArticulatedPetSvg({ petKey, alt = "Thú cưng đồng hành", className = "h-full w-full" }, ref) {
  const profile = useMemo(() => getPetLocomotionProfile(petKey), [petKey]);
  const pivots = useMemo(() => getPivots(petKey), [petKey]);

  const rootRef = useRef<SVGGElement | null>(null);
  const shadowRef = useRef<SVGEllipseElement | null>(null);
  const tailRef = useRef<SVGGElement | null>(null);
  const leftWingRef = useRef<SVGGElement | null>(null);
  const rightWingRef = useRef<SVGGElement | null>(null);
  const leftLegRef = useRef<SVGGElement | null>(null);
  const rightLegRef = useRef<SVGGElement | null>(null);
  const bodyRef = useRef<SVGGElement | null>(null);
  const headRef = useRef<SVGGElement | null>(null);
  const leftEarRef = useRef<SVGGElement | null>(null);
  const rightEarRef = useRef<SVGGElement | null>(null);
  const eyesRef = useRef<SVGGElement | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      applyPose: (pose: PetRigPose) => {
        if (rootRef.current) {
          const sx = pose.visualScaleX.toFixed(3);
          const lean = pose.rootLeanDeg.toFixed(2);
          rootRef.current.setAttribute(
            "transform",
            `translate(32 36) scale(${sx} 1) rotate(${lean}) translate(-32 -36)`
          );
        }
        if (shadowRef.current) {
          shadowRef.current.setAttribute(
            "transform",
            `translate(32 58.5) scale(${pose.shadow.sx.toFixed(3)} ${pose.shadow.sy.toFixed(3)}) translate(-32 -58.5)`
          );
          shadowRef.current.setAttribute(
            "opacity",
            pose.shadow.opacity.toFixed(3)
          );
        }
        if (tailRef.current) {
          tailRef.current.setAttribute(
            "transform",
            fmtPartTransform(pose.tail, pivots.tail)
          );
        }
        if (leftWingRef.current) {
          leftWingRef.current.setAttribute(
            "transform",
            fmtPartTransform(pose.leftWing, pivots.leftWing)
          );
        }
        if (rightWingRef.current) {
          rightWingRef.current.setAttribute(
            "transform",
            fmtPartTransform(pose.rightWing, pivots.rightWing)
          );
        }
        if (leftLegRef.current) {
          leftLegRef.current.setAttribute(
            "transform",
            fmtPartTransform(pose.leftLeg, pivots.leftLeg)
          );
        }
        if (rightLegRef.current) {
          rightLegRef.current.setAttribute(
            "transform",
            fmtPartTransform(pose.rightLeg, pivots.rightLeg)
          );
        }
        if (bodyRef.current) {
          bodyRef.current.setAttribute(
            "transform",
            fmtPartTransform(pose.body, pivots.body)
          );
        }
        if (headRef.current) {
          headRef.current.setAttribute(
            "transform",
            fmtPartTransform(pose.head, pivots.head)
          );
        }
        if (leftEarRef.current) {
          leftEarRef.current.setAttribute(
            "transform",
            fmtPartTransform(pose.leftEar, pivots.leftEar)
          );
        }
        if (rightEarRef.current) {
          rightEarRef.current.setAttribute(
            "transform",
            fmtPartTransform(pose.rightEar, pivots.rightEar)
          );
        }
        if (eyesRef.current) {
          const etx = pose.eyes.tx.toFixed(2);
          const ety = pose.eyes.ty.toFixed(2);
          const bsy = pose.eyes.blinkScaleY.toFixed(3);
          const perspectiveSx =
            Math.abs(pose.faceShiftX) > 1.5 ? "0.90" : "0.96";
          eyesRef.current.setAttribute(
            "transform",
            `translate(${etx} ${ety}) translate(32 ${pivots.eyeY}) scale(${perspectiveSx} ${bsy}) translate(-32 ${-pivots.eyeY})`
          );
        }
      },
    }),
    [pivots]
  );

  return (
    <svg
      viewBox="-12 -14 88 88"
      preserveAspectRatio="xMidYMid meet"
      className={className}
      role="img"
      aria-label={alt}
    >
      <ellipse
        ref={shadowRef}
        cx="32"
        cy="58.5"
        rx="16.5"
        ry="3.2"
        fill="#0f172a"
        opacity="0.16"
      />
      <g ref={rootRef}>
        {renderArticulatedSpecies(petKey, profile.kind, {
          tailRef,
          leftWingRef,
          rightWingRef,
          leftLegRef,
          rightLegRef,
          bodyRef,
          headRef,
          leftEarRef,
          rightEarRef,
          eyesRef,
        })}
      </g>
    </svg>
  );
});

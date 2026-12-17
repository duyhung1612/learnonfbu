import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs/promises";
import path from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import { renderPetArtworkSvg } from "../src/components/PetArtwork";
import {
  PET_SPRITE_MANIFEST,
  type PetAnimationState,
} from "../src/lib/pet-sprites";

interface FrameTransformSpec {
  tx: number;
  ty: number;
  sx: number;
  sy: number;
  rot: number;
  opacity?: number;
}

const FRAME_POSES: Record<PetAnimationState, FrameTransformSpec[]> = {
  idle: [
    { tx: 0, ty: 0, sx: 1, sy: 1, rot: 0 },
    { tx: 0, ty: -1.6, sx: 1.02, sy: 0.985, rot: -1.5 },
    { tx: 0, ty: -3, sx: 0.99, sy: 1.02, rot: 0 },
    { tx: 0, ty: -1.4, sx: 1.015, sy: 0.99, rot: 1.5 },
  ],
  wave: [
    { tx: -1.5, ty: -2, sx: 1, sy: 1.01, rot: -5 },
    { tx: 1.5, ty: -5, sx: 1.02, sy: 1.02, rot: 5 },
    { tx: -1.5, ty: -3.5, sx: 1.01, sy: 1.01, rot: -4 },
    { tx: 1.2, ty: -1.5, sx: 1, sy: 1, rot: 3 },
  ],
  happy: [
    { tx: 0, ty: 2.2, sx: 1.07, sy: 0.91, rot: 0 },
    { tx: 0, ty: -8.5, sx: 0.96, sy: 1.06, rot: -4 },
    { tx: 0, ty: -10.5, sx: 0.98, sy: 1.05, rot: 4 },
    { tx: 0, ty: -1.5, sx: 1.04, sy: 0.96, rot: 0 },
  ],
  sad: [
    { tx: -1, ty: 2.5, sx: 1.03, sy: 0.95, rot: -4 },
    { tx: -1.8, ty: 4, sx: 1.05, sy: 0.92, rot: -6 },
    { tx: -1.2, ty: 4.5, sx: 1.06, sy: 0.91, rot: -5 },
    { tx: -0.6, ty: 3.2, sx: 1.04, sy: 0.94, rot: -3 },
  ],
  sleep: [
    { tx: 0, ty: 4.5, sx: 1.06, sy: 0.9, rot: -2.5 },
    { tx: 0, ty: 5.2, sx: 1.08, sy: 0.88, rot: -2.5 },
    { tx: 0, ty: 4.8, sx: 1.07, sy: 0.89, rot: -2 },
    { tx: 0, ty: 4.2, sx: 1.05, sy: 0.91, rot: -2.5 },
  ],
};

function renderStateOverlaySvg(
  state: PetAnimationState,
  frameIdx: number
): React.ReactNode {
  if (state === "idle") {
    const twinkleScale = frameIdx === 2 ? 1.15 : frameIdx === 0 ? 0.75 : 0.95;
    return (
      <g opacity={frameIdx === 1 || frameIdx === 2 ? 0.9 : 0.45}>
        <g transform={`translate(57, 11) scale(${twinkleScale})`}>
          <path
            d="M0 -4 L1.1 -1.1 L4 0 L1.1 1.1 L0 4 L-1.1 1.1 L-4 0 L-1.1 -1.1 Z"
            fill="#fde047"
            stroke="#d97706"
            strokeWidth="0.6"
          />
        </g>
      </g>
    );
  }

  if (state === "wave") {
    const waveOffsetY = [0, -3.5, -2, -0.5][frameIdx] ?? 0;
    const waveRot = [-14, 16, -12, 10][frameIdx] ?? 0;
    return (
      <g>
        {/* Bàn tay vẫy dễ thương bên phải */}
        <g transform={`translate(58, ${31 + waveOffsetY}) rotate(${waveRot})`}>
          <ellipse cx="0" cy="0" rx="5.2" ry="4.2" fill="#fff7ed" stroke="#334155" strokeWidth="1.3" />
          <circle cx="-1.5" cy="-0.3" r="1.1" fill="#fda4af" />
          <circle cx="1.2" cy="-0.3" r="1.1" fill="#fda4af" />
        </g>
        {/* Trái tim & tia sáng chào */}
        <path
          d="M9 11 C9 8.2 12.8 8.2 12.8 11 C12.8 8.2 16.6 8.2 16.6 11 C16.6 14.3 12.8 16.8 12.8 16.8 C12.8 16.8 9 14.3 9 11 Z"
          fill="#fb7185"
          stroke="#be123c"
          strokeWidth="0.8"
          transform={`translate(0, ${-frameIdx * 1.4})`}
        />
        <path
          d="M54 5 L55 7.4 L57.4 8.4 L55 9.4 L54 11.8 L53 9.4 L50.6 8.4 L53 7.4 Z"
          fill="#facc15"
        />
      </g>
    );
  }

  if (state === "happy") {
    const burstScale = [0.7, 1.05, 1.22, 0.9][frameIdx] ?? 1;
    const dy = [2, -2, -4.5, -1][frameIdx] ?? 0;
    return (
      <g transform={`translate(0, ${dy})`}>
        <g transform={`translate(9, 10) scale(${burstScale})`}>
          <path
            d="M0 -4.5 L1.3 -1.3 L4.5 0 L1.3 1.3 L0 4.5 L-1.3 1.3 L-4.5 0 L-1.3 -1.3 Z"
            fill="#facc15"
            stroke="#b45309"
            strokeWidth="0.6"
          />
        </g>
        <g transform={`translate(56, 9) scale(${burstScale})`}>
          <path
            d="M0 -4.5 L1.3 -1.3 L4.5 0 L1.3 1.3 L0 4.5 L-1.3 1.3 L-4.5 0 L-1.3 -1.3 Z"
            fill="#34d399"
            stroke="#047857"
            strokeWidth="0.6"
          />
        </g>
        <circle cx="16" cy="2" r="2.1" fill="#fb7185" />
        <circle cx="48" cy="1" r="2.1" fill="#38bdf8" />
        <path
          d="M30 -2 L30 -9 L36 -10.5 L36 -4"
          stroke="#6366f1"
          strokeWidth="1.6"
          fill="none"
          strokeLinecap="round"
        />
        <circle cx="28.5" cy="-1.5" r="2" fill="#6366f1" />
        <circle cx="34.5" cy="-3" r="2" fill="#6366f1" />
      </g>
    );
  }

  if (state === "sad") {
    const tearY = [24, 28, 33, 38][frameIdx] ?? 26;
    const tearOpacity = [0.75, 0.95, 0.85, 0.4][frameIdx] ?? 0.8;
    return (
      <g>
        {/* Đám mây xám nhẹ phía trên */}
        <g transform={`translate(0, ${frameIdx % 2 === 0 ? 0 : 1})`}>
          <path
            d="M44 6 C41.5 6 39.5 7.7 39.5 10 C37.2 10.3 35.5 12 35.5 14.3 C35.5 16.8 37.5 18.6 40 18.6 L55 18.6 C57.2 18.6 59 16.9 59 14.7 C59 12.6 57.5 11 55.5 10.7 C54.9 7.9 52.3 6 49.4 6 C47.7 6 46 6.7 45 7.9 C44.7 6.8 44.4 6 44 6 Z"
            fill="#cbd5e1"
            stroke="#64748b"
            strokeWidth="1"
          />
          <line x1="42" y1="20.5" x2="40.5" y2="23.5" stroke="#60a5fa" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="48" y1="20.5" x2="46.5" y2="23.5" stroke="#60a5fa" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="54" y1="20.5" x2="52.5" y2="23.5" stroke="#60a5fa" strokeWidth="1.2" strokeLinecap="round" />
        </g>
        {/* Giọt nước mắt long lanh rơi */}
        <path
          d={`M18 ${tearY} C18 ${tearY} 14.5 ${tearY + 5} 14.5 ${tearY + 7.2} C14.5 ${tearY + 9.2} 16.1 ${tearY + 10.6} 18 ${tearY + 10.6} C19.9 ${tearY + 10.6} 21.5 ${tearY + 9.2} 21.5 ${tearY + 7.2} C21.5 ${tearY + 5} 18 ${tearY} 18 ${tearY} Z`}
          fill="#60a5fa"
          stroke="#1d4ed8"
          strokeWidth="0.9"
          opacity={tearOpacity}
        />
      </g>
    );
  }

  // sleep
  const zRise = frameIdx * 2.2;
  return (
    <g>
      {/* Dải mắt nhắm thiu thiu */}
      <path d="M21 29 Q25 32 29 29" stroke="#334155" strokeWidth="1.6" fill="none" strokeLinecap="round" opacity="0.65" />
      <path d="M35 29 Q39 32 43 29" stroke="#334155" strokeWidth="1.6" fill="none" strokeLinecap="round" opacity="0.65" />
      {/* Chữ Zzz bay lên */}
      <text
        x="48"
        y={16 - zRise * 0.4}
        fontSize="8.5"
        fontWeight="900"
        fontFamily="Arial, sans-serif"
        fill="#6366f1"
        opacity={frameIdx === 3 ? 0.4 : 0.9}
      >
        z
      </text>
      <text
        x="55"
        y={8 - zRise * 0.65}
        fontSize="11.5"
        fontWeight="900"
        fontFamily="Arial, sans-serif"
        fill="#4f46e5"
        opacity={frameIdx === 0 ? 0.45 : 0.95}
      >
        Z
      </text>
    </g>
  );
}

function buildFrameSvgMarkup(
  petKey: string,
  state: PetAnimationState,
  frameIdx: number,
  frameSize: number
): string {
  const pose = FRAME_POSES[state][frameIdx] ?? FRAME_POSES.idle[0];
  // Neo tại (32, 58) dưới chân pet để bóp dãn/nhảy tự nhiên và không cắt tai/mũ
  const bodyTransform = [
    `translate(32, 58)`,
    `translate(${pose.tx}, ${pose.ty})`,
    `rotate(${pose.rot})`,
    `scale(${pose.sx}, ${pose.sy})`,
    `translate(-32, -58)`,
  ].join(" ");

  const svgElement = (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={frameSize}
      height={frameSize}
      viewBox="-14 -16 92 92"
    >
      <g transform={bodyTransform}>{renderPetArtworkSvg(petKey)}</g>
      {renderStateOverlaySvg(state, frameIdx)}
    </svg>
  );

  return renderToStaticMarkup(svgElement);
}

async function main() {
  const outDir = path.join(process.cwd(), "public", "pets", "sprites");
  await fs.mkdir(outDir, { recursive: true });

  const entries = Object.entries(PET_SPRITE_MANIFEST);
  const stateKeys: PetAnimationState[] = ["idle", "wave", "happy", "sad", "sleep"];

  for (const [petKey, entry] of entries) {
    const sheetWidth = entry.cols * entry.frameSize;
    const sheetHeight = entry.rows * entry.frameSize;
    const compositeInputs: OverlayOptions[] = [];

    for (const state of stateKeys) {
      const spec = entry.states[state];
      for (let col = 0; col < spec.frames; col++) {
        const svgStr = buildFrameSvgMarkup(petKey, state, col, entry.frameSize);
        const framePng = await sharp(Buffer.from(svgStr), { density: 144 })
          .resize(entry.frameSize, entry.frameSize, {
            fit: "contain",
            background: { r: 0, g: 0, b: 0, alpha: 0 },
          })
          .png()
          .toBuffer();

        compositeInputs.push({
          input: framePng,
          left: col * entry.frameSize,
          top: spec.row * entry.frameSize,
        });
      }
    }

    const outPath = path.join(outDir, `${petKey}.webp`);
    await sharp({
      create: {
        width: sheetWidth,
        height: sheetHeight,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite(compositeInputs)
      .webp({ quality: 90, alphaQuality: 100, effort: 5 })
      .toFile(outPath);

    const stat = await fs.stat(outPath);
    const meta = await sharp(outPath).metadata();
    console.log(
      `${petKey}.webp -> ${meta.width}x${meta.height} alpha=${meta.hasAlpha} size=${(
        stat.size / 1024
      ).toFixed(1)}KB`
    );
  }
}

main().catch((err) => {
  console.error("Failed to generate pet sprites:", err);
  process.exit(1);
});

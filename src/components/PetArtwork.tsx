"use client";

import React from "react";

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
      <circle
        cx={cx}
        cy={cy}
        r="3.8"
        fill="#fbbf24"
        stroke="#b45309"
        strokeWidth="1.1"
      />
      <path d={`M${cx - 2} ${cy - 1.4} Q${cx} ${cy - 2.6} ${cx + 2} ${cy - 1.4}`} stroke="#fef08a" strokeWidth="1" fill="none" strokeLinecap="round" />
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
      <path d="M-1.5 0 L-8.5 -4.5 Q-10 0 -8.5 4.5 Z" fill={fill} stroke={stroke} strokeWidth="1" strokeLinejoin="round" />
      <path d="M1.5 0 L8.5 -4.5 Q10 0 8.5 4.5 Z" fill={fill} stroke={stroke} strokeWidth="1" strokeLinejoin="round" />
      <circle cx="0" cy="0" r="2.4" fill={centerFill} stroke={stroke} strokeWidth="0.9" />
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
      <circle cx="11" cy="49" r="1.6" fill="#fde047" />
      <circle cx="53" cy="48" r="1.8" fill="#fbbf24" />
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

/**
 * Vẽ toàn bộ thú cưng đồng hành bằng SVG nhiều lớp sắc nét trên khung chuẩn 64x64.
 * Rõ trên thẻ cửa hàng nhỏ lẫn khi đứng cạnh nhân vật, không dùng chấm màu thay hình.
 */
export function renderPetArtworkSvg(petKey: string): React.ReactNode {
  switch (petKey) {
    case "pet_cat":
      return (
        <g>
          <ellipse cx="32" cy="58.5" rx="17" ry="3.2" fill="rgba(15,23,42,0.14)" />
          {/* Đuôi tam thể cong mềm */}
          <path
            d="M44 49 Q57 46 55 34 Q53 29 48 33 Q49 41 42 44"
            fill="#fb923c"
            stroke={OUTLINE}
            strokeWidth="1.35"
            strokeLinecap="round"
          />
          <path d="M51.5 32 Q55 33 54.5 37 L50.5 37 Z" fill="#1e293b" />
          {/* Thân & bụng kem */}
          <ellipse cx="32" cy="46" rx="14.5" ry="12" fill="#fff7ed" stroke={OUTLINE} strokeWidth="1.4" />
          <ellipse cx="32" cy="48" rx="9" ry="8" fill="#ffffff" />
          {/* Mảng màu tam thể trên lưng */}
          <path d="M20 42 Q26 39 27 47 Q22 49 18 46 Z" fill="#fb923c" opacity="0.92" />
          {/* Chân trước & đệm chân hồng */}
          <ellipse cx="25.5" cy="55" rx="4.2" ry="3.4" fill="#fff7ed" stroke={OUTLINE} strokeWidth="1.3" />
          <ellipse cx="38.5" cy="55" rx="4.2" ry="3.4" fill="#fff7ed" stroke={OUTLINE} strokeWidth="1.3" />
          <circle cx="25.5" cy="55.3" r="1.4" fill="#fda4af" />
          <circle cx="38.5" cy="55.3" r="1.4" fill="#fda4af" />
          {/* Tai ngoài & tai trong */}
          <polygon points="15,22 18,7 28,16" fill="#fb923c" stroke={OUTLINE} strokeWidth="1.4" strokeLinejoin="round" />
          <polygon points="17.5,19 19.5,10.5 25.5,16" fill="#fda4af" />
          <polygon points="49,22 46,7 36,16" fill="#1e293b" stroke={OUTLINE} strokeWidth="1.4" strokeLinejoin="round" />
          <polygon points="46.5,19 44.5,10.5 38.5,16" fill="#fda4af" />
          {/* Đầu mèo */}
          <ellipse cx="32" cy="26.5" rx="17" ry="13.5" fill="#fffaf0" stroke={OUTLINE} strokeWidth="1.4" />
          {/* Mảng tam thể trên trán */}
          <path d="M16.5 22 Q24 13 31 19 Q25 24 17 24 Z" fill="#fb923c" />
          <path d="M35 14.5 Q45 14 48 23 Q41 24 35 18 Z" fill="#334155" />
          <EyePair lx={25} rx={39} y={26} r={3.9} blushY={30.5} />
          {/* Mũi & miệng :3 + ria */}
          <polygon points="32,29.5 29.8,27.2 34.2,27.2" fill="#f43f5e" />
          <path d="M28.5 32 Q30.5 34.5 32 32 Q33.5 34.5 35.5 32" stroke={OUTLINE} strokeWidth="1.4" fill="none" strokeLinecap="round" />
          <line x1="12" y1="27" x2="19.5" y2="28.5" stroke="#64748b" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="12" y1="31" x2="19.5" y2="30.8" stroke="#64748b" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="52" y1="27" x2="44.5" y2="28.5" stroke="#64748b" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="52" y1="31" x2="44.5" y2="30.8" stroke="#64748b" strokeWidth="1.2" strokeLinecap="round" />
          {/* Vòng cổ đỏ & chuông vàng */}
          <path d="M21 37.5 Q32 41 43 37.5" stroke="#dc2626" strokeWidth="3.2" fill="none" strokeLinecap="round" />
          <CuteBell cx={32} cy={40.5} />
        </g>
      );

    case "pet_owl":
      return (
        <g>
          <ellipse cx="32" cy="58.5" rx="16.5" ry="3.2" fill="rgba(15,23,42,0.14)" />
          {/* Đuôi lông */}
          <path d="M24 52 L21 57 L29 55 L32 58 L35 55 L43 57 L40 52 Z" fill="#78350f" stroke={WARM_OUTLINE} strokeWidth="1.1" />
          {/* Cánh hai bên */}
          <ellipse cx="16.5" cy="40" rx="6" ry="12" transform="rotate(14 16.5 40)" fill="#78350f" stroke={WARM_OUTLINE} strokeWidth="1.35" />
          <ellipse cx="47.5" cy="40" rx="6" ry="12" transform="rotate(-14 47.5 40)" fill="#78350f" stroke={WARM_OUTLINE} strokeWidth="1.35" />
          {/* Thân cú & mảng lông ngực xếp lớp */}
          <ellipse cx="32" cy="37" rx="16" ry="18.5" fill="#92400e" stroke={WARM_OUTLINE} strokeWidth="1.4" />
          <ellipse cx="32" cy="43" rx="11.5" ry="11.5" fill="#fef3c7" />
          <path d="M25 39 Q28 42 31 39 M33 39 Q36 42 39 39 M27 44 Q30 47 33 44 M31 44 Q34 47 37 44" stroke="#d97706" strokeWidth="1.2" fill="none" strokeLinecap="round" />
          {/* Túm tai cú */}
          <polygon points="17,22 14,13 24,18" fill="#78350f" stroke={WARM_OUTLINE} strokeWidth="1.2" strokeLinejoin="round" />
          <polygon points="47,22 50,13 40,18" fill="#78350f" stroke={WARM_OUTLINE} strokeWidth="1.2" strokeLinejoin="round" />
          {/* Vòng mặt kem & mắt to */}
          <circle cx="25" cy="27" r="7.5" fill="#fef3c7" stroke="#d97706" strokeWidth="1" />
          <circle cx="39" cy="27" r="7.5" fill="#fef3c7" stroke="#d97706" strokeWidth="1" />
          <EyePair lx={25} rx={39} y={27} r={4} blushY={32.5} />
          {/* Mỏ vàng */}
          <polygon points="32,27.5 29,32 35,32" fill="#f59e0b" stroke="#b45309" strokeWidth="1" strokeLinejoin="round" />
          {/* Quyển sách nhỏ ôm trước ngực */}
          <rect x="23" y="46" width="18" height="9.5" rx="1.8" fill="#2563eb" stroke="#1e3a8a" strokeWidth="1.1" />
          <line x1="32" y1="46.5" x2="32" y2="55" stroke="#eff6ff" strokeWidth="1.4" />
          <line x1="25.5" y1="49.5" x2="30" y2="49.5" stroke="#bfdbfe" strokeWidth="1" />
          <line x1="34" y1="49.5" x2="38.5" y2="49.5" stroke="#bfdbfe" strokeWidth="1" />
          {/* Móng chân */}
          <path d="M23 56 L21 59 M25 56 L25 59.5 M27 56 L29 59" stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M37 56 L35 59 M39 56 L39 59.5 M41 56 L43 59" stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round" />
          {/* Mũ học giả */}
          <polygon points="32,4 16,10.5 32,16.5 48,10.5" fill="#1e293b" stroke="#0f172a" strokeWidth="1.1" />
          <rect x="24" y="13" width="16" height="4.5" rx="1.5" fill="#0f172a" />
          <line x1="45.5" y1="11" x2="45.5" y2="19.5" stroke="#fbbf24" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="45.5" cy="20.2" r="1.8" fill="#f59e0b" />
        </g>
      );

    case "pet_dog":
      return (
        <g>
          <ellipse cx="32" cy="58.5" rx="17" ry="3.2" fill="rgba(15,23,42,0.14)" />
          {/* Đuôi Shiba cuộn */}
          <path
            d="M44 47 C56 45, 57 30, 48 31 C44 31.5, 44 38, 49 38"
            fill="#f59e0b"
            stroke={WARM_OUTLINE}
            strokeWidth="1.35"
            strokeLinecap="round"
          />
          {/* Thân & ngực trắng kem */}
          <ellipse cx="32" cy="46" rx="14.5" ry="12" fill="#f59e0b" stroke={WARM_OUTLINE} strokeWidth="1.4" />
          <ellipse cx="32" cy="47.5" rx="9" ry="8.5" fill="#fffbeb" />
          {/* Chân trước */}
          <ellipse cx="25" cy="55" rx="4.2" ry="3.3" fill="#fffbeb" stroke={WARM_OUTLINE} strokeWidth="1.3" />
          <ellipse cx="39" cy="55" rx="4.2" ry="3.3" fill="#fffbeb" stroke={WARM_OUTLINE} strokeWidth="1.3" />
          {/* Tai nhọn Shiba */}
          <polygon points="15.5,21 17,7 27.5,15.5" fill="#d97706" stroke={WARM_OUTLINE} strokeWidth="1.4" strokeLinejoin="round" />
          <polygon points="18,18.5 19,10.5 25,15.5" fill="#fef3c7" />
          <polygon points="48.5,21 47,7 36.5,15.5" fill="#d97706" stroke={WARM_OUTLINE} strokeWidth="1.4" strokeLinejoin="round" />
          <polygon points="46,18.5 45,10.5 39,15.5" fill="#fef3c7" />
          {/* Đầu & má trắng Shiba */}
          <ellipse cx="32" cy="26.5" rx="17" ry="13.5" fill="#f59e0b" stroke={WARM_OUTLINE} strokeWidth="1.4" />
          <path d="M15.5 29 Q22 25 32 29 Q42 25 48.5 29 Q46 39.5 32 40 Q18 39.5 15.5 29 Z" fill="#fffbeb" />
          {/* Đốm lông mày trắng đặc trưng Shiba */}
          <ellipse cx="24" cy="19.5" rx="2.5" ry="1.4" fill="#fef3c7" />
          <ellipse cx="40" cy="19.5" rx="2.5" ry="1.4" fill="#fef3c7" />
          <EyePair lx={24.5} rx={39.5} y={24.5} r={3.8} blushY={29.5} />
          {/* Mũi & miệng cười thè lưỡi hồng */}
          <ellipse cx="32" cy="29.5" rx="2.6" ry="2" fill="#0f172a" />
          <path d="M28 32.5 Q32 36 36 32.5" stroke="#0f172a" strokeWidth="1.4" fill="none" strokeLinecap="round" />
          <path d="M30 34 Q32 39 34 34 Z" fill="#fb7185" />
          {/* Vòng cổ đỏ & chuông vàng */}
          <path d="M21 38 Q32 41.5 43 38" stroke="#ef4444" strokeWidth="3.2" fill="none" strokeLinecap="round" />
          <CuteBell cx={32} cy={41} />
        </g>
      );

    case "pet_barn_owl":
      return (
        <g>
          <ellipse cx="32" cy="58.5" rx="16" ry="3.2" fill="rgba(15,23,42,0.14)" />
          {/* Cánh lốm đốm */}
          <ellipse cx="17" cy="40" rx="5.8" ry="12" transform="rotate(12 17 40)" fill="#a16207" stroke={WARM_OUTLINE} strokeWidth="1.35" />
          <ellipse cx="47" cy="40" rx="5.8" ry="12" transform="rotate(-12 47 40)" fill="#a16207" stroke={WARM_OUTLINE} strokeWidth="1.35" />
          {/* Thân */}
          <ellipse cx="32" cy="37" rx="15.5" ry="18.5" fill="#ca8a04" stroke={WARM_OUTLINE} strokeWidth="1.4" />
          <ellipse cx="32" cy="44" rx="11" ry="11" fill="#fef9c3" />
          <circle cx="27" cy="44" r="1.2" fill="#b45309" opacity="0.6" />
          <circle cx="37" cy="44" r="1.2" fill="#b45309" opacity="0.6" />
          <circle cx="32" cy="49" r="1.2" fill="#b45309" opacity="0.6" />
          {/* Túm tai */}
          <polygon points="18,20 16,10 25,16" fill="#854d0e" stroke={WARM_OUTLINE} strokeWidth="1.2" />
          <polygon points="46,20 48,10 39,16" fill="#854d0e" stroke={WARM_OUTLINE} strokeWidth="1.2" />
          {/* Đĩa mặt trái tim */}
          <path
            d="M32 16 Q20 14 19 25 Q19 34 32 36 Q45 34 45 25 Q44 14 32 16 Z"
            fill="#fffbeb"
            stroke="#d97706"
            strokeWidth="1.2"
          />
          <EyePair lx={25.5} rx={38.5} y={24.5} r={3.8} irisColor="#451a03" blushY={29.5} />
          {/* Kính tròn tri thức */}
          <circle cx="25.5" cy="24.5" r="5.6" fill="none" stroke="#92400e" strokeWidth="1.1" />
          <circle cx="38.5" cy="24.5" r="5.6" fill="none" stroke="#92400e" strokeWidth="1.1" />
          <line x1="31.1" y1="24.5" x2="32.9" y2="24.5" stroke="#92400e" strokeWidth="1.1" />
          <polygon points="32,26.5 29.5,30.5 34.5,30.5" fill="#ea580c" stroke="#9a3412" strokeWidth="0.9" />
          {/* Chân */}
          <path d="M25 55.5 L23 59 M27 55.5 L27 59.5 M37 55.5 L37 59.5 M39 55.5 L41 59" stroke="#ea580c" strokeWidth="1.8" strokeLinecap="round" />
          {/* Nơ đỏ */}
          <RibbonBow cx={32} cy={38.5} fill="#e11d48" stroke="#9f1239" centerFill="#fda4af" scale={0.95} />
        </g>
      );

    case "pet_corgi":
      return (
        <g>
          <ellipse cx="32" cy="58.5" rx="17" ry="3.2" fill="rgba(15,23,42,0.14)" />
          {/* Đuôi xù */}
          <circle cx="46.5" cy="46" r="4.5" fill="#fffbeb" stroke={WARM_OUTLINE} strokeWidth="1.2" />
          {/* Thân Corgi cam & yếm trắng */}
          <ellipse cx="32" cy="46" rx="15" ry="12" fill="#f97316" stroke={WARM_OUTLINE} strokeWidth="1.4" />
          <ellipse cx="32" cy="47.5" rx="9.5" ry="8.5" fill="#ffffff" />
          {/* Chân ngắn mũm mĩm */}
          <ellipse cx="24.5" cy="55" rx="4.5" ry="3.3" fill="#ffffff" stroke={WARM_OUTLINE} strokeWidth="1.3" />
          <ellipse cx="39.5" cy="55" rx="4.5" ry="3.3" fill="#ffffff" stroke={WARM_OUTLINE} strokeWidth="1.3" />
          {/* Tai Corgi lớn đặc trưng */}
          <ellipse cx="18" cy="14" rx="5.5" ry="10.5" transform="rotate(-18 18 14)" fill="#ea580c" stroke={WARM_OUTLINE} strokeWidth="1.4" />
          <ellipse cx="18.3" cy="14.5" rx="3" ry="6.8" transform="rotate(-18 18.3 14.5)" fill="#fda4af" />
          <ellipse cx="46" cy="14" rx="5.5" ry="10.5" transform="rotate(18 46 14)" fill="#ea580c" stroke={WARM_OUTLINE} strokeWidth="1.4" />
          <ellipse cx="45.7" cy="14.5" rx="3" ry="6.8" transform="rotate(18 45.7 14.5)" fill="#fda4af" />
          {/* Đầu & dải trắng giữa trán Corgi */}
          <ellipse cx="32" cy="27" rx="16.5" ry="13" fill="#f97316" stroke={WARM_OUTLINE} strokeWidth="1.4" />
          <path d="M29 14.5 Q32 14 35 14.5 L36.5 27 Q44 26 47 32 Q43 39.5 32 39.5 Q21 39.5 17 32 Q20 26 27.5 27 Z" fill="#ffffff" />
          <EyePair lx={24.5} rx={39.5} y={25.5} r={3.8} blushY={30.5} />
          <ellipse cx="32" cy="30" rx="2.7" ry="2" fill="#0f172a" />
          <path d="M28 33 Q32 36.5 36 33" stroke="#0f172a" strokeWidth="1.4" fill="none" strokeLinecap="round" />
          {/* Nơ xanh hoàng gia */}
          <RibbonBow cx={32} cy={40} fill="#2563eb" stroke="#1e3a8a" centerFill="#93c5fd" scale={0.95} />
        </g>
      );

    case "pet_panda":
      return (
        <g>
          <ellipse cx="32" cy="58.5" rx="17" ry="3.2" fill="rgba(15,23,42,0.14)" />
          {/* Tai tròn đen */}
          <circle cx="17" cy="15" r="6.2" fill="#0f172a" stroke="#020617" strokeWidth="1.2" />
          <circle cx="47" cy="15" r="6.2" fill="#0f172a" stroke="#020617" strokeWidth="1.2" />
          <circle cx="17" cy="15" r="2.6" fill="#334155" />
          <circle cx="47" cy="15" r="2.6" fill="#334155" />
          {/* Thân gấu trúc & đai đen */}
          <ellipse cx="32" cy="46.5" rx="15" ry="12" fill="#ffffff" stroke={OUTLINE} strokeWidth="1.4" />
          <path d="M18.5 41 Q32 45 45.5 41 L44 37 Q32 40 20 37 Z" fill="#0f172a" />
          {/* Chân đen */}
          <ellipse cx="23.5" cy="54.5" rx="4.6" ry="3.6" fill="#0f172a" />
          <ellipse cx="40.5" cy="54.5" rx="4.6" ry="3.6" fill="#0f172a" />
          <circle cx="23.5" cy="54.8" r="1.4" fill="#64748b" />
          <circle cx="40.5" cy="54.8" r="1.4" fill="#64748b" />
          {/* Đầu */}
          <ellipse cx="32" cy="26.5" rx="17" ry="13.5" fill="#ffffff" stroke={OUTLINE} strokeWidth="1.4" />
          {/* Vết mắt đen nghiêng */}
          <ellipse cx="24" cy="25.5" rx="5.2" ry="6.2" transform="rotate(-18 24 25.5)" fill="#0f172a" />
          <ellipse cx="40" cy="25.5" rx="5.2" ry="6.2" transform="rotate(18 40 25.5)" fill="#0f172a" />
          {/* Mắt to sáng trên nền đen */}
          <ellipse cx="20" cy="31.5" rx="3.3" ry="2" fill="#fda4af" opacity="0.72" />
          <ellipse cx="44" cy="31.5" rx="3.3" ry="2" fill="#fda4af" opacity="0.72" />
          <circle cx="24.5" cy="25.2" r="2.7" fill="#ffffff" />
          <circle cx="39.5" cy="25.2" r="2.7" fill="#ffffff" />
          <circle cx="24.8" cy="25.4" r="1.4" fill="#0f172a" />
          <circle cx="39.2" cy="25.4" r="1.4" fill="#0f172a" />
          <circle cx="25.6" cy="24.4" r="0.8" fill="#ffffff" />
          <circle cx="40" cy="24.4" r="0.8" fill="#ffffff" />
          <ellipse cx="32" cy="30" rx="2.5" ry="1.8" fill="#0f172a" />
          <path d="M28.5 32.5 Q32 35.5 35.5 32.5" stroke="#0f172a" strokeWidth="1.35" fill="none" strokeLinecap="round" />
          {/* Cây trúc xanh + tay ôm */}
          <g transform="translate(49, 24) rotate(12)">
            <rect x="0" y="0" width="4.8" height="30" rx="2" fill="#22c55e" stroke="#15803d" strokeWidth="1" />
            <line x1="0" y1="10" x2="4.8" y2="10" stroke="#15803d" strokeWidth="1.2" />
            <line x1="0" y1="20" x2="4.8" y2="20" stroke="#15803d" strokeWidth="1.2" />
            <ellipse cx="7.5" cy="5" rx="4.5" ry="2" transform="rotate(-25 7.5 5)" fill="#4ade80" stroke="#15803d" strokeWidth="0.8" />
          </g>
          <ellipse cx="44" cy="45" rx="4.2" ry="3.2" fill="#0f172a" />
          <ellipse cx="20" cy="45" rx="4.2" ry="3.2" fill="#0f172a" />
        </g>
      );

    case "pet_reindeer":
      return (
        <g>
          <ellipse cx="32" cy="58.5" rx="16.5" ry="3.2" fill="rgba(15,23,42,0.14)" />
          {/* Đuôi nhỏ */}
          <ellipse cx="46.5" cy="47" rx="3.5" ry="2.8" fill="#fef3c7" stroke={WARM_OUTLINE} strokeWidth="1.1" />
          {/* Sừng nhánh */}
          <path d="M22 17 L16 5 M19 11 L13 9 M20.5 13 L23 7" stroke="#78350f" strokeWidth="2.6" strokeLinecap="round" fill="none" />
          <path d="M42 17 L48 5 M45 11 L51 9 M43.5 13 L41 7" stroke="#78350f" strokeWidth="2.6" strokeLinecap="round" fill="none" />
          {/* Tai */}
          <ellipse cx="15" cy="21.5" rx="5" ry="3" transform="rotate(-20 15 21.5)" fill="#b45309" stroke={WARM_OUTLINE} strokeWidth="1.2" />
          <ellipse cx="49" cy="21.5" rx="5" ry="3" transform="rotate(20 49 21.5)" fill="#b45309" stroke={WARM_OUTLINE} strokeWidth="1.2" />
          {/* Thân tuần lộc */}
          <ellipse cx="32" cy="46.5" rx="14" ry="11.5" fill="#b45309" stroke={WARM_OUTLINE} strokeWidth="1.4" />
          <ellipse cx="32" cy="48" rx="8.5" ry="8" fill="#fef3c7" />
          {/* Móng guốc */}
          <ellipse cx="25" cy="55.5" rx="3.8" ry="2.8" fill="#451a03" />
          <ellipse cx="39" cy="55.5" rx="3.8" ry="2.8" fill="#451a03" />
          {/* Đầu & mõm kem */}
          <ellipse cx="32" cy="27" rx="15.5" ry="12.5" fill="#b45309" stroke={WARM_OUTLINE} strokeWidth="1.4" />
          <ellipse cx="32" cy="32.5" rx="9" ry="6.2" fill="#fde68a" />
          <EyePair lx={25} rx={39} y={24.5} r={3.6} blushY={29} />
          {/* Mũi đỏ phát sáng + nụ cười */}
          <circle cx="32" cy="30.5" r="3.6" fill="#ef4444" stroke="#991b1b" strokeWidth="1" />
          <circle cx="30.8" cy="29.3" r="1.1" fill="#fecaca" />
          <path d="M28.5 34.5 Q32 37 35.5 34.5" stroke={WARM_OUTLINE} strokeWidth="1.3" fill="none" strokeLinecap="round" />
          {/* Khăn choàng Noel đỏ trắng + chuông vàng */}
          <path d="M20 38 Q32 42 44 38 L44 42 Q32 45.5 20 42 Z" fill="#dc2626" stroke="#991b1b" strokeWidth="1" />
          <rect x="26" y="38.5" width="4" height="3.2" rx="1" fill="#ffffff" />
          <rect x="34" y="38.5" width="4" height="3.2" rx="1" fill="#ffffff" />
          <CuteBell cx={32} cy={43} />
        </g>
      );

    case "pet_tet_lucky_cat":
      return (
        <g>
          <ellipse cx="32" cy="58.5" rx="17" ry="3.2" fill="rgba(15,23,42,0.14)" />
          {/* Đuôi đỏ */}
          <path d="M45 48 Q56 44 53 34" stroke="#ef4444" strokeWidth="4" fill="none" strokeLinecap="round" />
          {/* Thân mèo trắng thần tài */}
          <ellipse cx="32" cy="46.5" rx="14.5" ry="12" fill="#ffffff" stroke="#b45309" strokeWidth="1.4" />
          {/* Chân */}
          <ellipse cx="25" cy="55" rx="4.2" ry="3.2" fill="#ffffff" stroke="#b45309" strokeWidth="1.2" />
          <ellipse cx="39" cy="55" rx="4.2" ry="3.2" fill="#ffffff" stroke="#b45309" strokeWidth="1.2" />
          {/* Tay giơ vẫy gọi tài lộc */}
          <path d="M19 42 Q12 31 16 25 Q20 22 23 28 L23 41" fill="#ffffff" stroke="#b45309" strokeWidth="1.3" strokeLinejoin="round" />
          <circle cx="18.2" cy="27.2" r="1.7" fill="#fda4af" />
          {/* Tai đỏ may mắn */}
          <polygon points="16,21 18,7 28,15.5" fill="#ef4444" stroke="#b45309" strokeWidth="1.4" strokeLinejoin="round" />
          <polygon points="18.5,18.5 19.5,10.5 25.5,15.5" fill="#fde047" />
          <polygon points="48,21 46,7 36,15.5" fill="#ef4444" stroke="#b45309" strokeWidth="1.4" strokeLinejoin="round" />
          <polygon points="45.5,18.5 44.5,10.5 38.5,15.5" fill="#fde047" />
          {/* Đầu */}
          <ellipse cx="32" cy="26.5" rx="16.5" ry="13" fill="#ffffff" stroke="#b45309" strokeWidth="1.4" />
          <EyePair lx={25} rx={39} y={25.5} r={3.8} blushY={30} />
          <polygon points="32,29 29.8,26.8 34.2,26.8" fill="#ef4444" />
          <path d="M28.5 31.5 Q30.5 34 32 31.5 Q33.5 34 35.5 31.5" stroke="#b45309" strokeWidth="1.3" fill="none" strokeLinecap="round" />
          {/* Vòng cổ đỏ + chuông vàng + đồng tiền vàng */}
          <path d="M21 37.5 Q32 41 43 37.5" stroke="#dc2626" strokeWidth="3.2" fill="none" strokeLinecap="round" />
          <CuteBell cx={32} cy={40} />
          <rect x="25.5" y="45" width="13" height="9.5" rx="3" fill="#fde047" stroke="#d97706" strokeWidth="1.2" />
          <circle cx="32" cy="49.8" r="2.2" fill="#f59e0b" />
        </g>
      );

    case "pet_halloween_bat":
      return (
        <g>
          <ellipse cx="32" cy="58.5" rx="15" ry="3" fill="rgba(15,23,42,0.16)" />
          {/* Cánh dơi có khía lượn */}
          <path
            d="M22 33 Q8 17 4 30 Q9 34 8 40 Q14 38 15 44 Q21 40 24 44 Z"
            fill="#6b21a8"
            stroke="#3b0764"
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <path
            d="M42 33 Q56 17 60 30 Q55 34 56 40 Q50 38 49 44 Q43 40 40 44 Z"
            fill="#6b21a8"
            stroke="#3b0764"
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          {/* Tai nhọn cao */}
          <polygon points="18,22 17,6 28,16" fill="#581c87" stroke="#3b0764" strokeWidth="1.35" strokeLinejoin="round" />
          <polygon points="20,19 19,10 25.5,16" fill="#fb923c" opacity="0.85" />
          <polygon points="46,22 47,6 36,16" fill="#581c87" stroke="#3b0764" strokeWidth="1.35" strokeLinejoin="round" />
          <polygon points="44,19 45,10 38.5,16" fill="#fb923c" opacity="0.85" />
          {/* Thân tròn dơi */}
          <ellipse cx="32" cy="44" rx="12" ry="11" fill="#4c1d95" stroke="#2e1065" strokeWidth="1.35" />
          <ellipse cx="32" cy="46" rx="7.5" ry="7.5" fill="#7e22ce" />
          {/* Chân nhỏ */}
          <path d="M27 54 L25 58 M29 54 L29 58 M35 54 L35 58 M37 54 L39 58" stroke="#f97316" strokeWidth="1.8" strokeLinecap="round" />
          {/* Đầu dơi */}
          <ellipse cx="32" cy="27.5" rx="15" ry="12.5" fill="#581c87" stroke="#2e1065" strokeWidth="1.4" />
          <EyePair lx={25.5} rx={38.5} y={26.5} r={3.9} irisColor="#0f172a" blushY={31} />
          {/* Miệng & răng nanh nhỏ dễ thương */}
          <ellipse cx="32" cy="30" rx="1.8" ry="1.2" fill="#f43f5e" />
          <path d="M27 32.5 Q32 35.5 37 32.5" stroke="#fde047" strokeWidth="1.3" fill="none" strokeLinecap="round" />
          <polygon points="28.5,33 29.8,36 31,33" fill="#ffffff" />
          <polygon points="33,33 34.2,36 35.5,33" fill="#ffffff" />
          {/* Nơ bí ngô cam */}
          <RibbonBow cx={32} cy={40} fill="#f97316" stroke="#9a3412" centerFill="#fde047" scale={0.95} />
        </g>
      );

    case "pet_dragon":
      return (
        <g>
          <ellipse cx="32" cy="58.5" rx="17" ry="3.2" fill="rgba(15,23,42,0.14)" />
          {/* Cánh rồng xanh */}
          <path d="M19 36 Q6 24 8 38 Q13 38 14 44 L21 43 Z" fill="#22d3ee" stroke="#0e7490" strokeWidth="1.3" strokeLinejoin="round" />
          <path d="M45 36 Q58 24 56 38 Q51 38 50 44 L43 43 Z" fill="#22d3ee" stroke="#0e7490" strokeWidth="1.3" strokeLinejoin="round" />
          {/* Đuôi có tia lửa xanh */}
          <path d="M44 48 Q56 46 56 36" stroke="#0891b2" strokeWidth="4.2" fill="none" strokeLinecap="round" />
          <polygon points="56,31 53,37 59,37" fill="#67e8f9" stroke="#0284c7" strokeWidth="0.9" />
          {/* Thân & bụng ngọc xếp ngấn */}
          <ellipse cx="32" cy="45.5" rx="14" ry="12" fill="#0891b2" stroke="#155e75" strokeWidth="1.4" />
          <ellipse cx="32" cy="47.5" rx="8.5" ry="8.5" fill="#cffafe" />
          <line x1="25" y1="45" x2="39" y2="45" stroke="#67e8f9" strokeWidth="1.2" />
          <line x1="25" y1="49" x2="39" y2="49" stroke="#67e8f9" strokeWidth="1.2" />
          {/* Chân */}
          <ellipse cx="25" cy="55" rx="4.2" ry="3.2" fill="#06b6d4" stroke="#155e75" strokeWidth="1.2" />
          <ellipse cx="39" cy="55" rx="4.2" ry="3.2" fill="#06b6d4" stroke="#155e75" strokeWidth="1.2" />
          {/* Sừng vàng */}
          <polygon points="20,17 17,6 26,14" fill="#fbbf24" stroke="#b45309" strokeWidth="1.2" strokeLinejoin="round" />
          <polygon points="44,17 47,6 38,14" fill="#fbbf24" stroke="#b45309" strokeWidth="1.2" strokeLinejoin="round" />
          {/* Đầu rồng */}
          <ellipse cx="32" cy="26.5" rx="16" ry="12.5" fill="#06b6d4" stroke="#155e75" strokeWidth="1.4" />
          <ellipse cx="32" cy="31" rx="9" ry="5.5" fill="#a5f3fc" />
          <EyePair lx={25} rx={39} y={24.5} r={3.9} blushY={29.5} />
          <circle cx="29" cy="30" r="1.2" fill="#155e75" />
          <circle cx="35" cy="30" r="1.2" fill="#155e75" />
          <path d="M27.5 33 Q32 36 36.5 33" stroke="#155e75" strokeWidth="1.35" fill="none" strokeLinecap="round" />
        </g>
      );

    case "pet_phoenix":
      return (
        <g>
          <ellipse cx="32" cy="58.5" rx="16.5" ry="3" fill="rgba(15,23,42,0.14)" />
          {/* Lông đuôi phượng hoàng 3 nhánh */}
          <path d="M26 50 Q16 56 14 48 Q20 46 25 47" fill="#facc15" stroke="#c2410c" strokeWidth="1.1" />
          <path d="M38 50 Q48 56 50 48 Q44 46 39 47" fill="#facc15" stroke="#c2410c" strokeWidth="1.1" />
          {/* Cánh lửa hai lớp */}
          <path d="M20 35 Q5 19 8 36 Q13 38 14 45 L22 43 Z" fill="#f97316" stroke="#9a3412" strokeWidth="1.3" strokeLinejoin="round" />
          <path d="M18 36 Q10 27 11 36 L17 41 Z" fill="#fde047" />
          <path d="M44 35 Q59 19 56 36 Q51 38 50 45 L42 43 Z" fill="#f97316" stroke="#9a3412" strokeWidth="1.3" strokeLinejoin="round" />
          <path d="M46 36 Q54 27 53 36 L47 41 Z" fill="#fde047" />
          {/* Mào lửa 3 đỉnh */}
          <polygon points="27,15 24,7 30,12 32,4 34,12 40,7 37,15" fill="#facc15" stroke="#c2410c" strokeWidth="1.1" strokeLinejoin="round" />
          {/* Thân & ngực vàng */}
          <ellipse cx="32" cy="45" rx="13" ry="12" fill="#ea580c" stroke="#9a3412" strokeWidth="1.4" />
          <ellipse cx="32" cy="46.5" rx="8" ry="8.5" fill="#fef08a" />
          {/* Đầu phượng hoàng */}
          <ellipse cx="32" cy="26.5" rx="14.5" ry="12" fill="#ea580c" stroke="#9a3412" strokeWidth="1.4" />
          <EyePair lx={25.5} rx={38.5} y={25.5} r={3.8} blushY={30} />
          <polygon points="32,27 29.2,31.5 34.8,31.5" fill="#facc15" stroke="#9a3412" strokeWidth="1" strokeLinejoin="round" />
          {/* Chân */}
          <path d="M25 56 L23 59 M27 56 L27 59.5 M37 56 L37 59.5 M39 56 L41 59" stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="11" cy="14" r="1.5" fill="#fde047" />
          <circle cx="53" cy="14" r="1.5" fill="#fde047" />
        </g>
      );

    case "pet_bunny":
      return (
        <g>
          <ellipse cx="32" cy="58.5" rx="16.5" ry="3.2" fill="rgba(15,23,42,0.14)" />
          {/* Đuôi bông tròn */}
          <circle cx="46" cy="49" r="4.5" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.2" />
          {/* Tai thỏ trắng dài có tai trong hồng */}
          <ellipse cx="23" cy="15" rx="4.8" ry="12" transform="rotate(-10 23 15)" fill="#ffffff" stroke={OUTLINE} strokeWidth="1.35" />
          <ellipse cx="23" cy="15.5" rx="2.4" ry="8" transform="rotate(-10 23 15.5)" fill="#fbcfe8" />
          <ellipse cx="41" cy="15" rx="4.8" ry="12" transform="rotate(12 41 15)" fill="#ffffff" stroke={OUTLINE} strokeWidth="1.35" />
          <ellipse cx="41" cy="15.5" rx="2.4" ry="8" transform="rotate(12 41 15.5)" fill="#fbcfe8" />
          {/* Nơ hồng bên tai */}
          <RibbonBow cx={20} cy={21} fill="#f472b6" stroke="#be185d" centerFill="#fdf2f8" scale={0.78} />
          {/* Thân thỏ trắng & chân */}
          <ellipse cx="32" cy="46.5" rx="14" ry="11.5" fill="#ffffff" stroke={OUTLINE} strokeWidth="1.4" />
          <ellipse cx="32" cy="48" rx="8.5" ry="7.5" fill="#fff1f2" />
          <ellipse cx="25" cy="55" rx="4.2" ry="3.2" fill="#ffffff" stroke={OUTLINE} strokeWidth="1.25" />
          <ellipse cx="39" cy="55" rx="4.2" ry="3.2" fill="#ffffff" stroke={OUTLINE} strokeWidth="1.25" />
          {/* Đầu thỏ */}
          <ellipse cx="32" cy="29.5" rx="15.5" ry="12" fill="#ffffff" stroke={OUTLINE} strokeWidth="1.4" />
          <EyePair lx={25.5} rx={38.5} y={28.5} r={3.8} blushY={33} />
          <ellipse cx="32" cy="32" rx="2" ry="1.4" fill="#fb7185" />
          <path d="M29 34 Q30.5 36.2 32 34 Q33.5 36.2 35 34" stroke={OUTLINE} strokeWidth="1.3" fill="none" strokeLinecap="round" />
          {/* Ôm củ cà rốt giòn */}
          <g transform="translate(33, 41) rotate(-22)">
            <path d="M0 0 Q4 -5 9 0 Q10 6 0 13 Q-3 6 0 0 Z" fill="#f97316" stroke="#c2410c" strokeWidth="1.1" />
            <path d="M3 -2 L1 -7 M5 -2 L6 -8 M7 -1 L10 -6" stroke="#16a34a" strokeWidth="1.7" strokeLinecap="round" />
          </g>
          <circle cx="24" cy="48" r="3" fill="#ffffff" stroke={OUTLINE} strokeWidth="1.1" />
          <circle cx="40" cy="48" r="3" fill="#ffffff" stroke={OUTLINE} strokeWidth="1.1" />
        </g>
      );

    case "pet_premium_dragon":
      return (
        <g>
          <PremiumGoldAura />
          <ellipse cx="32" cy="58.5" rx="17" ry="3.2" fill="rgba(180,83,9,0.22)" />
          {/* Cánh rồng vàng phát sáng */}
          <path d="M19 37 Q5 24 8 38 Q13 39 14 45 L21 44 Z" fill="#fef08a" stroke="#b45309" strokeWidth="1.3" strokeLinejoin="round" />
          <path d="M45 37 Q59 24 56 38 Q51 39 50 45 L43 44 Z" fill="#fef08a" stroke="#b45309" strokeWidth="1.3" strokeLinejoin="round" />
          {/* Đuôi có ngôi sao vàng */}
          <path d="M44 48 Q56 46 56 36" stroke="#d97706" strokeWidth="4.2" fill="none" strokeLinecap="round" />
          <polygon points="56,30 53,36 59,36" fill="#fde047" stroke="#b45309" strokeWidth="0.9" />
          {/* Thân rồng vảy vàng & bụng kem */}
          <ellipse cx="32" cy="46" rx="14" ry="11.5" fill="#f59e0b" stroke={WARM_OUTLINE} strokeWidth="1.4" />
          <ellipse cx="32" cy="48" rx="8.5" ry="8" fill="#fef3c7" />
          <line x1="25.5" y1="45.5" x2="38.5" y2="45.5" stroke="#fbbf24" strokeWidth="1.2" />
          <line x1="25.5" y1="49.5" x2="38.5" y2="49.5" stroke="#fbbf24" strokeWidth="1.2" />
          {/* Chân */}
          <ellipse cx="25" cy="55" rx="4.2" ry="3.2" fill="#fbbf24" stroke={WARM_OUTLINE} strokeWidth="1.2" />
          <ellipse cx="39" cy="55" rx="4.2" ry="3.2" fill="#fbbf24" stroke={WARM_OUTLINE} strokeWidth="1.2" />
          {/* Đầu rồng vàng */}
          <ellipse cx="32" cy="27.5" rx="16" ry="12.5" fill="#fbbf24" stroke={WARM_OUTLINE} strokeWidth="1.4" />
          <ellipse cx="32" cy="31.5" rx="9" ry="5.5" fill="#fef9c3" />
          <EyePair lx={25} rx={39} y={25.5} r={3.9} blushY={30} />
          <circle cx="29" cy="30.8" r="1.1" fill={WARM_OUTLINE} />
          <circle cx="35" cy="30.8" r="1.1" fill={WARM_OUTLINE} />
          <path d="M27.5 33.5 Q32 36.5 36.5 33.5" stroke={WARM_OUTLINE} strokeWidth="1.35" fill="none" strokeLinecap="round" />
          {/* Vương miện vàng hoàng gia trên đầu */}
          <MiniGoldCrown x={32} y={13.5} scale={0.95} />
        </g>
      );

    case "pet_premium_bunny":
      return (
        <g>
          <PremiumGoldAura />
          <ellipse cx="32" cy="58.5" rx="16.5" ry="3.2" fill="rgba(180,83,9,0.22)" />
          {/* Đuôi bông tròn */}
          <circle cx="46" cy="49" r="4.5" fill="#fffbeb" stroke="#d97706" strokeWidth="1.2" />
          {/* Tai thỏ trắng ngọc & tai trong hồng */}
          <ellipse cx="22.5" cy="15.5" rx="4.7" ry="11.5" transform="rotate(-12 22.5 15.5)" fill="#fffdf7" stroke={WARM_OUTLINE} strokeWidth="1.35" />
          <ellipse cx="22.5" cy="16" rx="2.3" ry="7.6" transform="rotate(-12 22.5 16)" fill="#fda4af" />
          <ellipse cx="41.5" cy="15.5" rx="4.7" ry="11.5" transform="rotate(12 41.5 15.5)" fill="#fffdf7" stroke={WARM_OUTLINE} strokeWidth="1.35" />
          <ellipse cx="41.5" cy="16" rx="2.3" ry="7.6" transform="rotate(12 41.5 16)" fill="#fda4af" />
          {/* Thân thỏ */}
          <ellipse cx="32" cy="47" rx="14" ry="11.2" fill="#fffdf7" stroke={WARM_OUTLINE} strokeWidth="1.4" />
          <ellipse cx="32" cy="48.5" rx="8.5" ry="7.2" fill="#fef3c7" />
          <ellipse cx="25" cy="55" rx="4.2" ry="3.2" fill="#fffdf7" stroke={WARM_OUTLINE} strokeWidth="1.2" />
          <ellipse cx="39" cy="55" rx="4.2" ry="3.2" fill="#fffdf7" stroke={WARM_OUTLINE} strokeWidth="1.2" />
          {/* Đầu thỏ */}
          <ellipse cx="32" cy="30" rx="15.5" ry="11.8" fill="#fffdf7" stroke={WARM_OUTLINE} strokeWidth="1.4" />
          <EyePair lx={25.5} rx={38.5} y={29} r={3.8} blushY={33.2} />
          <ellipse cx="32" cy="32.2" rx="2" ry="1.4" fill="#f43f5e" />
          <path d="M29 34.2 Q30.5 36.4 32 34.2 Q33.5 36.4 35 34.2" stroke={WARM_OUTLINE} strokeWidth="1.3" fill="none" strokeLinecap="round" />
          {/* Nơ vàng ánh kim ở cổ & vương miện nhỏ */}
          <RibbonBow cx={32} cy={41.5} fill="#fbbf24" stroke="#92400e" centerFill="#fef08a" scale={0.95} />
          <MiniGoldCrown x={32} y={16} scale={0.78} />
          {/* Ôm củ cà rốt */}
          <g transform="translate(34, 43) rotate(-22)">
            <path d="M0 0 Q4 -5 8.5 0 Q9.5 6 0 12 Q-3 6 0 0 Z" fill="#f97316" stroke="#c2410c" strokeWidth="1.1" />
            <path d="M3 -2 L1 -6 M5 -2 L6 -7 M7 -1 L9 -5" stroke="#16a34a" strokeWidth="1.6" strokeLinecap="round" />
          </g>
          <circle cx="24" cy="49" r="3" fill="#fffdf7" stroke={WARM_OUTLINE} strokeWidth="1.1" />
          <circle cx="40" cy="49" r="3" fill="#fffdf7" stroke={WARM_OUTLINE} strokeWidth="1.1" />
        </g>
      );

    default:
      return null;
  }
}

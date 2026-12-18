"use client";

import { Snowflake, Sparkles, Zap } from "lucide-react";

export type ExamTicketSeasonTheme =
  | "tet"
  | "christmas"
  | "black_friday"
  | "halloween"
  | "mid_autumn"
  | "opening"
  | "summer"
  | "fbu_birthday"
  | null;

const SNOW_PARTICLES = Array.from({ length: 10 }, (_, idx) => idx);
const TET_PARTICLES = Array.from({ length: 10 }, (_, idx) => idx);

function PeachBlossom({
  cx,
  cy,
  scale = 1,
  variant = "peach",
}: {
  cx: number;
  cy: number;
  scale?: number;
  variant?: "peach" | "apricot";
}) {
  const outer = variant === "peach" ? "#fb7185" : "#facc15";
  const mid = variant === "peach" ? "#fda4af" : "#fde047";
  const inner = variant === "peach" ? "#fff1f2" : "#fef9c3";
  const stamen = variant === "peach" ? "#facc15" : "#dc2626";
  const r = 13 * scale;
  const dist = 11 * scale;

  return (
    <g transform={`translate(${cx} ${cy})`}>
      {[0, 72, 144, 216, 288].map((deg) => {
        const rad = (deg * Math.PI) / 180;
        const px = Math.cos(rad) * dist;
        const py = Math.sin(rad) * dist;
        return (
          <g key={deg}>
            <circle cx={px} cy={py} r={r} fill={outer} opacity="0.92" />
            <circle cx={px * 0.86} cy={py * 0.86} r={r * 0.65} fill={mid} opacity="0.9" />
          </g>
        );
      })}
      <circle cx={0} cy={0} r={r * 0.52} fill={inner} />
      <circle cx={0} cy={0} r={r * 0.34} fill={stamen} />
      {[0, 60, 120, 180, 240, 300].map((deg) => {
        const rad = (deg * Math.PI) / 180;
        return (
          <line
            key={deg}
            x1={0}
            y1={0}
            x2={Math.cos(rad) * 7.5 * scale}
            y2={Math.sin(rad) * 7.5 * scale}
            stroke={stamen}
            strokeWidth={1.3 * scale}
            strokeLinecap="round"
          />
        );
      })}
    </g>
  );
}

function CrystalSnowflake({
  cx,
  cy,
  r,
  opacity = 0.72,
}: {
  cx: number;
  cy: number;
  r: number;
  opacity?: number;
}) {
  return (
    <g transform={`translate(${cx} ${cy})`} opacity={opacity} stroke="#ffffff" strokeLinecap="round">
      {[0, 60, 120].map((deg) => (
        <g key={deg} transform={`rotate(${deg})`}>
          <line x1={-r} y1={0} x2={r} y2={0} strokeWidth={Math.max(1.4, r * 0.09)} />
          <path
            d={`M ${r * 0.45} ${-r * 0.25} L ${r * 0.7} 0 L ${r * 0.45} ${r * 0.25}`}
            fill="none"
            strokeWidth={Math.max(1.2, r * 0.075)}
          />
          <path
            d={`M ${-r * 0.45} ${-r * 0.25} L ${-r * 0.7} 0 L ${-r * 0.45} ${r * 0.25}`}
            fill="none"
            strokeWidth={Math.max(1.2, r * 0.075)}
          />
        </g>
      ))}
      <circle cx={0} cy={0} r={Math.max(2, r * 0.14)} fill="#ffffff" stroke="none" />
    </g>
  );
}

export function SeasonalTicketChip({
  season,
}: {
  season: ExamTicketSeasonTheme;
}) {
  if (!season) return null;
  switch (season) {
    case "tet":
      return (
        <span
          data-testid="ticket-season-badge-tet"
          className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-red-700/95 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200 shadow-xs"
        >
          <span aria-hidden="true">🌸</span>
          <span>Tết Nguyên Đán</span>
        </span>
      );
    case "christmas":
      return (
        <span
          data-testid="ticket-season-badge-christmas"
          className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-700/95 px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow-xs"
        >
          <Snowflake className="h-3 w-3 shrink-0" />
          <span>Giáng sinh</span>
        </span>
      );
    case "black_friday":
      return (
        <span
          data-testid="ticket-season-badge-black_friday"
          className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-slate-950 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-300 shadow-xs"
        >
          <Zap className="h-3 w-3 shrink-0 fill-amber-300 text-amber-300" />
          <span>Black Friday</span>
        </span>
      );
    case "halloween":
      return (
        <span
          data-testid="ticket-season-badge-halloween"
          className="inline-flex items-center gap-1 rounded-full border border-orange-300 bg-purple-900/95 px-2.5 py-0.5 text-[10px] font-extrabold text-orange-200 shadow-xs"
        >
          <span aria-hidden="true">🎃</span>
          <span>Halloween</span>
        </span>
      );
    case "mid_autumn":
      return (
        <span
          data-testid="ticket-season-badge-mid_autumn"
          className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-blue-950/95 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200 shadow-xs"
        >
          <span aria-hidden="true">🏮</span>
          <span>Trung thu</span>
        </span>
      );
    case "opening":
      return (
        <span
          data-testid="ticket-season-badge-opening"
          className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-700/95 px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow-xs"
        >
          <Sparkles className="h-3 w-3 shrink-0" />
          <span>Khai giảng</span>
        </span>
      );
    case "summer":
      return (
        <span
          data-testid="ticket-season-badge-summer"
          className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-sky-600/95 px-2.5 py-0.5 text-[10px] font-extrabold text-yellow-100 shadow-xs"
        >
          <span aria-hidden="true">☀️</span>
          <span>Mùa hè</span>
        </span>
      );
    case "fbu_birthday":
      return (
        <span
          data-testid="ticket-season-badge-fbu_birthday"
          className="inline-flex items-center gap-1 rounded-full border border-pink-200 bg-fuchsia-700/95 px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow-xs"
        >
          <span aria-hidden="true">🎂</span>
          <span>Sinh nhật FBU</span>
        </span>
      );
    default:
      return null;
  }
}

export function ExamTicketSeasonalBackdrop({
  season,
  reducedMotion,
}: {
  season: ExamTicketSeasonTheme;
  reducedMotion: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      data-testid="ticket-seasonal-backdrop"
      data-season={season ?? "default"}
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {/* Họa tiết SVG lớn phủ toàn nền đoạn giữa */}
      <svg
        viewBox="0 0 760 230"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full"
      >
        {season === "tet" && (
          <g>
            {/* Vòng ánh sáng & hoa văn tròn Tết */}
            <circle cx="670" cy="48" r="98" fill="#facc15" opacity="0.22" />
            <circle cx="110" cy="185" r="78" fill="#fef08a" opacity="0.14" />
            <circle cx="620" cy="165" r="56" fill="#fb7185" opacity="0.2" />

            {/* Cành đào lớn vươn chéo phủ khắp nền phải & trên */}
            <path
              d="M 760 32 C 675 56, 610 92, 520 76 C 455 64, 410 34, 325 46"
              fill="none"
              stroke="#451a03"
              strokeWidth="8"
              strokeLinecap="round"
            />
            <path
              d="M 655 66 C 632 108, 608 148, 565 186"
              fill="none"
              stroke="#451a03"
              strokeWidth="5.5"
              strokeLinecap="round"
            />
            <path
              d="M 520 76 C 495 112, 470 132, 430 148"
              fill="none"
              stroke="#78350f"
              strokeWidth="4.2"
              strokeLinecap="round"
            />
            <path
              d="M -10 185 C 65 162, 125 148, 190 172"
              fill="none"
              stroke="#451a03"
              strokeWidth="5"
              strokeLinecap="round"
              opacity="0.72"
            />

            {/* Nụ & cánh hoa đào rơi nhẹ */}
            <circle cx="332" cy="44" r="6" fill="#fda4af" />
            <circle cx="445" cy="54" r="6.5" fill="#fb7185" />
            <circle cx="268" cy="36" r="4.5" fill="#fecdd3" opacity="0.85" />
            <circle cx="395" cy="176" r="4" fill="#fde047" opacity="0.8" />
            <circle cx="515" cy="198" r="5" fill="#fda4af" opacity="0.85" />

            {/* Các bông hoa đào lớn & hoa mai vàng rực rỡ */}
            <PeachBlossom cx={692} cy={48} scale={1.55} variant="peach" />
            <PeachBlossom cx={596} cy={78} scale={1.32} variant="peach" />
            <PeachBlossom cx={632} cy={146} scale={1.42} variant="peach" />
            <PeachBlossom cx={506} cy={66} scale={1.12} variant="apricot" />
            <PeachBlossom cx={562} cy={184} scale={1.08} variant="peach" />
            <PeachBlossom cx={434} cy={146} scale={0.96} variant="apricot" />
            <PeachBlossom cx={74} cy={166} scale={1.18} variant="peach" />
            <PeachBlossom cx={175} cy={176} scale={0.92} variant="apricot" />

            {/* Bao lì xì nhỏ & đồng tiền may mắn góc phải dưới */}
            <g transform="translate(684 148) rotate(-10)" opacity="0.88">
              <rect x="0" y="0" width="42" height="58" rx="6" fill="#b91c1c" stroke="#facc15" strokeWidth="2.5" />
              <path d="M 0 18 L 21 31 L 42 18" fill="none" stroke="#facc15" strokeWidth="2.2" />
              <circle cx="21" cy="39" r="8" fill="#facc15" />
              <rect x="18" y="36" width="6" height="6" rx="1" fill="#b91c1c" />
            </g>
          </g>
        )}

        {season === "christmas" && (
          <g>
            {/* Dây đèn ấm phía trên */}
            <path
              d="M 0 16 Q 190 42 380 18 T 760 22"
              fill="none"
              stroke="rgba(254, 240, 138, 0.55)"
              strokeWidth="2.2"
            />
            {[60, 145, 245, 340, 445, 535, 650].map((lx, idx) => (
              <circle
                key={lx}
                cx={lx}
                cy={idx % 2 === 0 ? 25 : 21}
                r="5.5"
                fill={idx % 3 === 0 ? "#facc15" : idx % 3 === 1 ? "#ef4444" : "#38bdf8"}
                opacity="0.92"
              />
            ))}

            {/* Cây thông Noel lớn rực rỡ phủ phía phải */}
            <g transform="translate(556 14)">
              <rect x="82" y="176" width="24" height="36" rx="3" fill="#78350f" />
              <polygon points="94,20 34,94 154,94" fill="#16a34a" stroke="#dcfce7" strokeWidth="1.5" />
              <polygon points="94,54 22,134 166,134" fill="#15803d" stroke="#dcfce7" strokeWidth="1.5" />
              <polygon points="94,92 10,180 178,180" fill="#14532d" stroke="#bbf7d0" strokeWidth="1.6" />
              {/* Ngôi sao vàng đỉnh cây */}
              <polygon
                points="94,4 98,14 109,14 100,20 103,31 94,24 85,31 88,20 79,14 90,14"
                fill="#facc15"
              />
              {/* Dây kim tuyến & quả châu */}
              <path d="M 54 78 Q 94 98 134 78" fill="none" stroke="#fde047" strokeWidth="3" opacity="0.88" />
              <path d="M 38 122 Q 94 146 150 122" fill="none" stroke="#fef08a" strokeWidth="3.2" opacity="0.88" />
              <circle cx="72" cy="72" r="5.5" fill="#ef4444" />
              <circle cx="114" cy="64" r="5.5" fill="#facc15" />
              <circle cx="62" cy="116" r="6.5" fill="#38bdf8" />
              <circle cx="122" cy="118" r="6.5" fill="#ef4444" />
              <circle cx="48" cy="158" r="7" fill="#facc15" />
              <circle cx="96" cy="154" r="7" fill="#f43f5e" />
              <circle cx="138" cy="160" r="7" fill="#38bdf8" />
            </g>

            {/* Hộp quà Giáng sinh */}
            <g transform="translate(492 162)">
              <rect x="0" y="10" width="46" height="40" rx="5" fill="#dc2626" stroke="#fef08a" strokeWidth="2" />
              <rect x="19" y="10" width="8" height="40" fill="#facc15" />
              <rect x="0" y="26" width="46" height="8" fill="#facc15" />
              <circle cx="19" cy="7" r="5" fill="none" stroke="#facc15" strokeWidth="2.4" />
              <circle cx="27" cy="7" r="5" fill="none" stroke="#facc15" strokeWidth="2.4" />
            </g>

            {/* Bông tuyết tinh thể lớn phủ khắp nền */}
            <CrystalSnowflake cx={94} cy={72} r={34} opacity={0.56} />
            <CrystalSnowflake cx={248} cy={176} r={28} opacity={0.48} />
            <CrystalSnowflake cx={454} cy={68} r={38} opacity={0.62} />
            <CrystalSnowflake cx={366} cy={138} r={22} opacity={0.45} />
            <CrystalSnowflake cx={712} cy={66} r={24} opacity={0.68} />
            <CrystalSnowflake cx={162} cy={42} r={16} opacity={0.42} />
          </g>
        )}

        {season === "black_friday" && (
          <g>
            {/* Luồng ánh sáng spotlight vàng kim chéo */}
            <polygon points="440,0 760,0 760,230 290,230" fill="#facc15" opacity="0.1" />
            <polygon points="560,0 700,0 530,230 390,230" fill="#fde047" opacity="0.11" />
            <circle cx="645" cy="115" r="105" fill="#f59e0b" opacity="0.2" />

            {/* Khung nhãn sọc chéo góc trên phải */}
            <g opacity="0.24" stroke="#facc15" strokeWidth="2.2">
              <line x1="20" y1="220" x2="170" y2="0" />
              <line x1="58" y1="220" x2="208" y2="0" />
              <line x1="480" y1="230" x2="640" y2="-10" />
            </g>

            {/* Tia sét vàng lớn rực rỡ */}
            <polygon
              points="642,14 574,116 626,116 588,216 694,96 638,96"
              fill="#facc15"
              stroke="#fef08a"
              strokeWidth="2.5"
              opacity="0.92"
            />
            <polygon
              points="518,32 480,96 510,96 488,156 544,82 514,82"
              fill="#f59e0b"
              opacity="0.62"
            />
            <polygon
              points="110,24 84,74 105,74 90,118 128,62 108,62"
              fill="#facc15"
              opacity="0.34"
            />

            {/* Các tia sao lấp lánh */}
            <path d="M 712 42 L 716 54 L 728 58 L 716 62 L 712 74 L 708 62 L 696 58 L 708 54 Z" fill="#fef08a" />
            <path d="M 432 162 L 435 171 L 444 174 L 435 177 L 432 186 L 429 177 L 420 174 L 429 171 Z" fill="#facc15" opacity="0.85" />
          </g>
        )}

        {season === "halloween" && (
          <g>
            {/* Mạng nhện mảnh góc trên trái & dưới phải */}
            <g stroke="rgba(255,255,255,0.28)" strokeWidth="1.3" fill="none">
              <line x1="0" y1="0" x2="110" y2="38" />
              <line x1="0" y1="0" x2="86" y2="86" />
              <line x1="0" y1="0" x2="34" y2="112" />
              <path d="M 38 14 Q 32 32 14 38" />
              <path d="M 74 26 Q 60 62 24 76" />
            </g>

            {/* Trăng tròn cam vàng lớn rực sáng */}
            <circle cx="645" cy="86" r="68" fill="#fb923c" opacity="0.32" />
            <circle cx="645" cy="86" r="52" fill="#fed7aa" opacity="0.92" />
            <circle cx="628" cy="70" r="9" fill="#fb923c" opacity="0.35" />
            <circle cx="662" cy="102" r="12" fill="#fb923c" opacity="0.28" />

            {/* Đàn dơi bay ngang bầu trời tím cam */}
            <g fill="#1e1b4b">
              <path d="M 470 54 Q 484 36 498 52 Q 512 36 526 54 Q 508 58 498 68 Q 488 58 470 54 Z" />
              <path d="M 550 38 Q 560 26 570 36 Q 580 26 590 38 Q 577 42 570 49 Q 563 42 550 38 Z" />
              <path d="M 342 42 Q 354 28 365 40 Q 376 28 388 42 Q 373 46 365 53 Q 357 46 342 42 Z" opacity="0.72" />
              <path d="M 180 176 Q 190 164 200 174 Q 210 164 220 176 Q 207 180 200 186 Q 193 180 180 176 Z" opacity="0.55" />
            </g>

            {/* Bí ngô lớn phát sáng ở góc phải dưới */}
            <g transform="translate(566 118)">
              <rect x="44" y="0" width="10" height="18" rx="3" fill="#22c55e" />
              <ellipse cx="49" cy="54" rx="46" ry="38" fill="#ea580c" stroke="#fdba74" strokeWidth="2" />
              <ellipse cx="49" cy="54" rx="28" ry="38" fill="#f97316" />
              <ellipse cx="49" cy="54" rx="14" ry="38" fill="#fb923c" />
              <polygon points="27,41 41,47 25,53" fill="#fef08a" />
              <polygon points="71,41 57,47 73,53" fill="#fef08a" />
              <polygon points="49,53 44,61 54,61" fill="#fef08a" />
              <path d="M 27 67 Q 49 82 71 67 L 64 73 L 57 69 L 49 75 L 41 69 L 34 73 Z" fill="#fef08a" />
            </g>

            {/* Bí ngô phụ bên cạnh */}
            <g transform="translate(676 154) scale(0.68)">
              <rect x="34" y="0" width="8" height="14" rx="2.5" fill="#16a34a" />
              <ellipse cx="38" cy="42" rx="36" ry="30" fill="#c2410c" stroke="#fdba74" strokeWidth="2" />
              <ellipse cx="38" cy="42" rx="20" ry="30" fill="#ea580c" />
              <polygon points="22,34 32,39 21,43" fill="#fef08a" />
              <polygon points="54,34 44,39 55,43" fill="#fef08a" />
              <path d="M 24 52 Q 38 62 52 52" fill="none" stroke="#fef08a" strokeWidth="3.5" strokeLinecap="round" />
            </g>
          </g>
        )}

        {season === "mid_autumn" && (
          <g>
            {/* Vầng trăng rằm lớn lung linh & hào quang đêm thu */}
            <circle cx="628" cy="88" r="90" fill="#fbbf24" opacity="0.16" />
            <circle cx="628" cy="88" r="64" fill="#fde047" opacity="0.24" />
            <circle cx="628" cy="88" r="46" fill="#fef08a" opacity="0.95" />
            {/* Bóng thỏ ngọc trên trăng */}
            <path
              d="M 616 108 C 618 93 628 88 637 94 C 637 80 644 76 646 84 C 646 95 640 108 628 110 Z"
              fill="#d97706"
              opacity="0.48"
            />

            {/* Các ngôi sao lấp lánh */}
            {[
              [82, 34, 1],
              [172, 26, 0.7],
              [286, 48, 0.9],
              [420, 34, 1.1],
              [120, 178, 0.8],
              [345, 192, 0.8],
              [520, 32, 0.85],
            ].map(([sx, sy, sc], idx) => (
              <path
                key={idx}
                transform={`translate(${sx} ${sy}) scale(${sc})`}
                d="M 0 -8 L 2 -2 L 8 0 L 2 2 L 0 8 L -2 2 L -8 0 L -2 -2 Z"
                fill="#fef08a"
                opacity="0.88"
              />
            ))}

            {/* Mây Trung thu uốn lượn */}
            <path
              d="M 420 198 Q 470 176 520 192 Q 565 170 618 190 Q 670 172 760 196 L 760 230 L 400 230 Z"
              fill="rgba(251, 191, 36, 0.16)"
            />
            <path
              d="M 0 202 Q 70 182 140 198 Q 210 178 280 206 L 280 230 L 0 230 Z"
              fill="rgba(147, 197, 253, 0.14)"
            />

            {/* 3 Lồng đèn lớn treo rực rỡ */}
            {/* Lồng đèn chính to bên phải */}
            <g transform="translate(686 0)">
              <line x1="26" y1="0" x2="26" y2="34" stroke="#fde047" strokeWidth="2.4" />
              <rect x="13" y="34" width="26" height="7" rx="2.5" fill="#facc15" />
              <ellipse cx="26" cy="70" rx="28" ry="33" fill="#dc2626" stroke="#facc15" strokeWidth="2.4" />
              <ellipse cx="26" cy="70" rx="15" ry="33" fill="#ef4444" stroke="#fde047" strokeWidth="1.5" />
              <polygon
                points="26,54 30,64 41,64 32,70 35,81 26,74 17,81 20,70 11,64 22,64"
                fill="#fef08a"
              />
              <rect x="13" y="100" width="26" height="7" rx="2.5" fill="#facc15" />
              <line x1="26" y1="107" x2="26" y2="144" stroke="#fde047" strokeWidth="2.4" />
              <line x1="21" y1="114" x2="18" y2="140" stroke="#ef4444" strokeWidth="2" />
              <line x1="31" y1="114" x2="34" y2="140" stroke="#ef4444" strokeWidth="2" />
            </g>

            {/* Lồng đèn vừa ở giữa phải */}
            <g transform="translate(520 0)">
              <line x1="20" y1="0" x2="20" y2="48" stroke="#fde047" strokeWidth="2" />
              <rect x="10" y="48" width="20" height="6" rx="2" fill="#facc15" />
              <ellipse cx="20" cy="78" rx="22" ry="26" fill="#f59e0b" stroke="#fef08a" strokeWidth="2" />
              <ellipse cx="20" cy="78" rx="11" ry="26" fill="#fbbf24" stroke="#fef9c3" strokeWidth="1.2" />
              <rect x="10" y="101" width="20" height="6" rx="2" fill="#facc15" />
              <line x1="20" y1="107" x2="20" y2="136" stroke="#fde047" strokeWidth="2" />
            </g>

            {/* Lồng đèn nhỏ bên trái */}
            <g transform="translate(56 0)" opacity="0.82">
              <line x1="16" y1="0" x2="16" y2="28" stroke="#fde047" strokeWidth="1.8" />
              <ellipse cx="16" cy="52" rx="16" ry="20" fill="#dc2626" stroke="#facc15" strokeWidth="1.8" />
              <line x1="16" y1="72" x2="16" y2="96" stroke="#fde047" strokeWidth="1.8" />
            </g>
          </g>
        )}

        {season === "opening" && (
          <g>
            <circle cx="655" cy="110" r="95" fill="#0284c7" opacity="0.14" />
            <path d="M 520 190 Q 610 150 710 185" fill="none" stroke="#0284c7" strokeWidth="5" opacity="0.22" />
            <polygon points="620,38 710,64 620,90" fill="#ef4444" opacity="0.78" />
            <line x1="620" y1="30" x2="620" y2="185" stroke="#0369a1" strokeWidth="6" strokeLinecap="round" opacity="0.75" />
            <circle cx="490" cy="55" r="14" fill="#38bdf8" opacity="0.32" />
            <circle cx="115" cy="175" r="22" fill="#0ea5e9" opacity="0.2" />
          </g>
        )}

        {season === "summer" && (
          <g>
            <circle cx="655" cy="68" r="46" fill="#facc15" opacity="0.85" />
            <circle cx="655" cy="68" r="68" fill="#fde047" opacity="0.26" />
            <path
              d="M 0 186 Q 110 152 220 186 T 440 186 T 660 186 T 760 180 L 760 230 L 0 230 Z"
              fill="#0ea5e9"
              opacity="0.25"
            />
            <path
              d="M 0 202 Q 110 176 220 202 T 440 202 T 660 202 T 760 196 L 760 230 L 0 230 Z"
              fill="#0284c7"
              opacity="0.28"
            />
          </g>
        )}

        {season === "fbu_birthday" && (
          <g>
            <circle cx="645" cy="105" r="88" fill="#ec4899" opacity="0.16" />
            <ellipse cx="628" cy="78" rx="26" ry="34" fill="#ec4899" opacity="0.82" />
            <ellipse cx="678" cy="62" rx="24" ry="31" fill="#8b5cf6" opacity="0.82" />
            <ellipse cx="576" cy="96" rx="20" ry="26" fill="#facc15" opacity="0.82" />
            <path d="M 628 112 Q 620 155 634 195" fill="none" stroke="#be185d" strokeWidth="2.2" />
            <path d="M 678 93 Q 672 145 660 192" fill="none" stroke="#6d28d9" strokeWidth="2.2" />
            <path d="M 576 122 Q 582 162 568 198" fill="none" stroke="#d97706" strokeWidth="2" />
          </g>
        )}

        {!season && (
          <g>
            {/* Mặc định sáng gọn tươi mát — Phượng hoàng FBU & sóng sáng xanh lam, KHÔNG màu kem */}
            <circle cx="660" cy="40" r="95" fill="#3b82f6" opacity="0.09" />
            <circle cx="95" cy="200" r="80" fill="#6366f1" opacity="0.08" />
            <path
              d="M 480 230 Q 590 120 760 165 L 760 230 Z"
              fill="#60a5fa"
              opacity="0.12"
            />
            {/* Chim Phượng hoàng FBU mờ phủ góc phải */}
            <g transform="translate(500 32) scale(1.12)" opacity="0.11" fill="#1d4ed8">
              <path d="M114 26 C122 14, 136 12, 144 20 C134 22, 128 28, 130 36 C148 26, 174 28, 196 42 C176 46, 158 54, 142 66 C164 62, 184 68, 200 84 C174 80, 150 84, 132 96 C124 108, 118 122, 112 134 C106 118, 98 106, 86 96 C66 84, 44 80, 20 84 C36 68, 56 62, 78 66 C62 54, 44 46, 24 42 C46 28, 72 26, 90 36 C94 26, 102 22, 114 26 Z" />
            </g>
          </g>
        )}
      </svg>

      {/* Hạt tuyết rơi / pháo hoa nhẹ chỉ chạy trong vùng giữa của thẻ (ẩn khi giảm hiệu ứng) */}
      {season === "christmas" &&
        !reducedMotion &&
        SNOW_PARTICLES.map((idx) => (
          <span
            key={idx}
            className={`fbu-card-snow fbu-card-particle-base fbu-pt-snow-shape fbu-pt-${idx} select-none leading-none`}
          >
            ❄
          </span>
        ))}
      {(season === "tet" || season === "fbu_birthday") &&
        !reducedMotion &&
        TET_PARTICLES.map((idx) => (
          <span
            key={idx}
            className={`fbu-card-confetti fbu-card-particle-base fbu-pt-confetti-shape ${
              season === "tet" ? "fbu-pt-tet" : "fbu-pt-birthday"
            } fbu-pt-${idx}`}
          />
        ))}
    </div>
  );
}

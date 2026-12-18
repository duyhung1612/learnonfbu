"use client";

import { useId } from "react";

interface BaubleSpec {
  cx: number;
  cy: number;
  r: number;
  tone: "red" | "gold" | "blue" | "violet";
}

interface BulbSpec {
  cx: number;
  cy: number;
  color: "gold" | "red" | "blue";
  slot: 0 | 1 | 2;
}

const TREE_BAUBLES: readonly BaubleSpec[] = [
  { cx: 112, cy: 76, r: 5.5, tone: "red" },
  { cx: 88, cy: 96, r: 6.2, tone: "gold" },
  { cx: 126, cy: 108, r: 6.4, tone: "blue" },
  { cx: 74, cy: 132, r: 7.0, tone: "violet" },
  { cx: 106, cy: 138, r: 7.4, tone: "red" },
  { cx: 138, cy: 144, r: 6.8, tone: "gold" },
  { cx: 62, cy: 168, r: 7.5, tone: "gold" },
  { cx: 95, cy: 174, r: 8.2, tone: "blue" },
  { cx: 130, cy: 172, r: 7.8, tone: "red" },
  { cx: 156, cy: 178, r: 7.0, tone: "gold" },
];

const TREE_BULBS: readonly BulbSpec[] = [
  { cx: 96, cy: 62, color: "gold", slot: 0 },
  { cx: 118, cy: 68, color: "blue", slot: 1 },
  { cx: 82, cy: 84, color: "red", slot: 2 },
  { cx: 104, cy: 92, color: "gold", slot: 0 },
  { cx: 129, cy: 90, color: "red", slot: 1 },
  { cx: 70, cy: 114, color: "blue", slot: 2 },
  { cx: 94, cy: 122, color: "red", slot: 0 },
  { cx: 118, cy: 125, color: "gold", slot: 1 },
  { cx: 140, cy: 119, color: "blue", slot: 2 },
  { cx: 56, cy: 150, color: "red", slot: 0 },
  { cx: 82, cy: 158, color: "gold", slot: 1 },
  { cx: 114, cy: 159, color: "blue", slot: 2 },
  { cx: 148, cy: 156, color: "red", slot: 0 },
  { cx: 46, cy: 185, color: "gold", slot: 1 },
  { cx: 76, cy: 192, color: "blue", slot: 2 },
  { cx: 112, cy: 194, color: "red", slot: 0 },
  { cx: 146, cy: 190, color: "gold", slot: 1 },
  { cx: 168, cy: 186, color: "blue", slot: 2 },
];

const BULB_PALETTE: Record<
  BulbSpec["color"],
  { core: string; halo: string; cls: string }
> = {
  gold: {
    core: "#fef08a",
    halo: "#facc15",
    cls: "fbu-tree-bulb-gold",
  },
  red: {
    core: "#fecdd3",
    halo: "#ef4444",
    cls: "fbu-tree-bulb-red",
  },
  blue: {
    core: "#e0f2fe",
    halo: "#38bdf8",
    cls: "fbu-tree-bulb-blue",
  },
};

function Bauble3D({
  bauble,
  gradIds,
}: {
  bauble: BaubleSpec;
  gradIds: Record<BaubleSpec["tone"], string>;
}) {
  const { cx, cy, r, tone } = bauble;
  return (
    <g>
      {/* Dây treo & nắp kim loại vàng của quả châu */}
      <line
        x1={cx}
        y1={cy - r - 2.6}
        x2={cx}
        y2={cy - r + 0.5}
        stroke="#fef08a"
        strokeWidth="1.2"
      />
      <rect
        x={cx - r * 0.28}
        y={cy - r - 1.2}
        width={r * 0.56}
        height={r * 0.34}
        rx="0.9"
        fill="#facc15"
        stroke="#92400e"
        strokeWidth="0.6"
      />
      {/* Bóng đổ nhẹ lên tán lá phía sau */}
      <circle cx={cx + 1.2} cy={cy + 1.5} r={r} fill="rgba(2, 20, 12, 0.38)" />
      {/* Quả cầu 3D gradient theo tâm sáng lệch trên-trái */}
      <circle cx={cx} cy={cy} r={r} fill={`url(#${gradIds[tone]})`} />
      {/* Điểm bắt sáng bóng kính (specular highlight) */}
      <ellipse
        cx={cx - r * 0.34}
        cy={cy - r * 0.34}
        rx={Math.max(1.4, r * 0.3)}
        ry={Math.max(0.9, r * 0.17)}
        transform={`rotate(-32 ${cx - r * 0.34} ${cy - r * 0.34})`}
        fill="#ffffff"
        opacity="0.88"
      />
      <circle
        cx={cx - r * 0.14}
        cy={cy - r * 0.48}
        r={Math.max(0.6, r * 0.09)}
        fill="#ffffff"
        opacity="0.72"
      />
    </g>
  );
}

function LightBulb3D({
  bulb,
  reducedMotion,
}: {
  bulb: BulbSpec;
  reducedMotion: boolean;
}) {
  const meta = BULB_PALETTE[bulb.color];
  return (
    <g
      className={
        reducedMotion
          ? undefined
          : `${meta.cls} fbu-tree-bulb-delay-${bulb.slot}`
      }
    >
      {/* Quầng sáng tỏa mềm (pure gradient/circle không dùng SVG blur filter nặng) */}
      <circle cx={bulb.cx} cy={bulb.cy} r="7.5" fill={meta.halo} opacity="0.24" />
      <circle cx={bulb.cx} cy={bulb.cy} r="4.6" fill={meta.halo} opacity="0.52" />
      <circle cx={bulb.cx} cy={bulb.cy} r="2.7" fill={meta.core} />
      <circle cx={bulb.cx - 0.7} cy={bulb.cy - 0.7} r="0.9" fill="#ffffff" />
    </g>
  );
}

function PineTier3D({
  apexX,
  apexY,
  halfW,
  height,
  leftGradId,
  rightGradId,
  depthGradId,
  isBottomTier = false,
}: {
  apexX: number;
  apexY: number;
  halfW: number;
  height: number;
  leftGradId: string;
  rightGradId: string;
  depthGradId: string;
  isBottomTier?: boolean;
}) {
  const baseY = apexY + height;
  const centerBulge = baseY + height * 0.14;
  const leftX = apexX - halfW;
  const rightX = apexX + halfW;
  const midLeftX = apexX - halfW * 0.48;
  const midRightX = apexX + halfW * 0.48;

  // Mặt tối bên dưới tạo chiều sâu vòm tầng tán lá 3D
  const underShadowH = isBottomTier ? 8 : 11;

  return (
    <g>
      {!isBottomTier && (
        <path
          d={`M ${leftX + 5} ${baseY + 1} Q ${apexX} ${centerBulge + underShadowH} ${rightX - 5} ${baseY + 1} Q ${apexX} ${centerBulge - 4} ${leftX + 5} ${baseY + 1} Z`}
          fill="rgba(2, 24, 15, 0.46)"
        />
      )}
      {/* Nửa trái sáng hơn (hướng ánh sáng chiếu vào) */}
      <path
        d={`M ${apexX} ${apexY} C ${apexX - halfW * 0.32} ${apexY + height * 0.38}, ${leftX + halfW * 0.12} ${apexY + height * 0.74}, ${leftX} ${baseY} Q ${midLeftX} ${centerBulge * 0.992} ${apexX} ${centerBulge} L ${apexX} ${apexY} Z`}
        fill={`url(#${leftGradId})`}
      />
      {/* Nửa phải đậm chiều sâu khối 3D */}
      <path
        d={`M ${apexX} ${apexY} C ${apexX + halfW * 0.32} ${apexY + height * 0.38}, ${rightX - halfW * 0.12} ${apexY + height * 0.74}, ${rightX} ${baseY} Q ${midRightX} ${centerBulge * 0.992} ${apexX} ${centerBulge} L ${apexX} ${apexY} Z`}
        fill={`url(#${rightGradId})`}
      />
      {/* Mảng chuyển sáng sống nón trung tâm cho khối 3D nổi rõ */}
      <path
        d={`M ${apexX} ${apexY + 2} C ${apexX - halfW * 0.12} ${apexY + height * 0.48}, ${apexX - halfW * 0.2} ${centerBulge - 3}, ${apexX} ${centerBulge} C ${apexX + halfW * 0.18} ${centerBulge - 3}, ${apexX + halfW * 0.1} ${apexY + height * 0.48}, ${apexX} ${apexY + 2} Z`}
        fill={`url(#${depthGradId})`}
        opacity="0.45"
      />
      {/* Viền tuyết phủ mỏng ánh lấp lánh dọc mép lá tầng */}
      <path
        d={`M ${leftX + 3} ${baseY - 1} Q ${midLeftX} ${centerBulge - 2} ${apexX} ${centerBulge - 1} Q ${midRightX} ${centerBulge - 2} ${rightX - 3} ${baseY - 1}`}
        fill="none"
        stroke="rgba(220, 252, 231, 0.55)"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </g>
  );
}

export function Christmas3DTreeSvg({
  reducedMotion,
  className = "h-full w-full",
}: {
  reducedMotion: boolean;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const ids = {
    pineLeft: `${uid}-pine-l`,
    pineRight: `${uid}-pine-r`,
    pineMid: `${uid}-pine-m`,
    trunk: `${uid}-trunk`,
    starHalo: `${uid}-star-halo`,
    starBright: `${uid}-star-hi`,
    starShadow: `${uid}-star-lo`,
    red: `${uid}-bauble-red`,
    gold: `${uid}-bauble-gold`,
    blue: `${uid}-bauble-blue`,
    violet: `${uid}-bauble-violet`,
    snowGround: `${uid}-snow-ground`,
  };

  return (
    <svg
      viewBox="0 0 216 238"
      fill="none"
      aria-hidden="true"
      data-testid="christmas-3d-tree-svg"
      className={className}
    >
      <defs>
        {/* Thân lá thông chuyển sắc 3D đậm - nhạt */}
        <linearGradient id={ids.pineLeft} x1="0%" y1="0%" x2="90%" y2="100%">
          <stop offset="0%" stopColor="#4ade80" />
          <stop offset="48%" stopColor="#16a34a" />
          <stop offset="100%" stopColor="#14532d" />
        </linearGradient>
        <linearGradient id={ids.pineRight} x1="15%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#15803d" />
          <stop offset="55%" stopColor="#065f46" />
          <stop offset="100%" stopColor="#022c22" />
        </linearGradient>
        <linearGradient id={ids.pineMid} x1="20%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stopColor="#86efac" />
          <stop offset="100%" stopColor="#15803d" />
        </linearGradient>

        {/* Thân gỗ trụ tròn 3D */}
        <linearGradient id={ids.trunk} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#451a03" />
          <stop offset="32%" stopColor="#92400e" />
          <stop offset="55%" stopColor="#b45309" />
          <stop offset="85%" stopColor="#78350f" />
          <stop offset="100%" stopColor="#3b1605" />
        </linearGradient>

        {/* Ánh hào quang sao vàng phát sáng */}
        <radialGradient id={ids.starHalo} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fef9c3" stopOpacity="0.95" />
          <stop offset="35%" stopColor="#facc15" stopOpacity="0.58" />
          <stop offset="72%" stopColor="#f59e0b" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={ids.starBright} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="45%" stopColor="#fef08a" />
          <stop offset="100%" stopColor="#facc15" />
        </linearGradient>
        <linearGradient id={ids.starShadow} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>

        {/* Quả châu bóng 3D specular radial */}
        <radialGradient id={ids.red} cx="32%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#fda4af" />
          <stop offset="28%" stopColor="#ef4444" />
          <stop offset="75%" stopColor="#b91c1c" />
          <stop offset="100%" stopColor="#450a0a" />
        </radialGradient>
        <radialGradient id={ids.gold} cx="32%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#fefce8" />
          <stop offset="30%" stopColor="#facc15" />
          <stop offset="75%" stopColor="#d97706" />
          <stop offset="100%" stopColor="#713f12" />
        </radialGradient>
        <radialGradient id={ids.blue} cx="32%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#e0f2fe" />
          <stop offset="30%" stopColor="#38bdf8" />
          <stop offset="75%" stopColor="#0369a1" />
          <stop offset="100%" stopColor="#082f49" />
        </radialGradient>
        <radialGradient id={ids.violet} cx="32%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#fae8ff" />
          <stop offset="30%" stopColor="#d946ef" />
          <stop offset="75%" stopColor="#86198f" />
          <stop offset="100%" stopColor="#4a044e" />
        </radialGradient>

        {/* Đồi tuyết dưới gốc cây */}
        <linearGradient id={ids.snowGround} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.96" />
          <stop offset="60%" stopColor="#dbeafe" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#bfdbfe" stopOpacity="0.72" />
        </linearGradient>
      </defs>

      {/* Nền đồi tuyết & bóng đổ tiếp xúc của cả cây và hộp quà */}
      <ellipse cx="108" cy="222" rx="92" ry="13" fill={`url(#${ids.snowGround})`} />
      <ellipse cx="108" cy="218" rx="70" ry="9" fill="rgba(15, 23, 42, 0.34)" />
      <ellipse cx="108" cy="217" rx="34" ry="5.5" fill="rgba(2, 6, 23, 0.45)" />

      {/* Thân cây thông 3D rõ nét + bóng đổ từ tán lá đáy */}
      <g>
        <rect x="97" y="182" width="22" height="36" rx="4" fill={`url(#${ids.trunk})`} />
        {/* Đường vân sáng & bóng đổ thân cây */}
        <path
          d="M 103 190 Q 105 203 102 214"
          stroke="rgba(254, 243, 199, 0.28)"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <rect x="97" y="182" width="22" height="10" fill="rgba(2, 24, 15, 0.58)" />
      </g>

      {/* 5 TẦNG TÁN LÁ THÔNG 3D XANH ĐẬM NHẠT TỪ DƯỚI LÊN TRÊN */}
      <PineTier3D
        apexX={108}
        apexY={126}
        halfW={84}
        height={64}
        leftGradId={ids.pineLeft}
        rightGradId={ids.pineRight}
        depthGradId={ids.pineMid}
        isBottomTier
      />
      <PineTier3D
        apexX={108}
        apexY={96}
        halfW={70}
        height={56}
        leftGradId={ids.pineLeft}
        rightGradId={ids.pineRight}
        depthGradId={ids.pineMid}
      />
      <PineTier3D
        apexX={108}
        apexY={70}
        halfW={56}
        height={48}
        leftGradId={ids.pineLeft}
        rightGradId={ids.pineRight}
        depthGradId={ids.pineMid}
      />
      <PineTier3D
        apexX={108}
        apexY={47}
        halfW={42}
        height={40}
        leftGradId={ids.pineLeft}
        rightGradId={ids.pineRight}
        depthGradId={ids.pineMid}
      />
      <PineTier3D
        apexX={108}
        apexY={28}
        halfW={27}
        height={32}
        leftGradId={ids.pineLeft}
        rightGradId={ids.pineRight}
        depthGradId={ids.pineMid}
      />

      {/* Dây kim tuyến vàng uốn lượn 3D ôm quanh tán lá */}
      <path
        d="M 86 64 Q 108 75 130 66"
        fill="none"
        stroke="rgba(253, 224, 71, 0.72)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M 70 92 Q 108 106 144 91"
        fill="none"
        stroke="rgba(253, 224, 71, 0.75)"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M 55 123 Q 108 140 160 122"
        fill="none"
        stroke="rgba(253, 224, 71, 0.78)"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M 40 156 Q 108 176 176 155"
        fill="none"
        stroke="rgba(253, 224, 71, 0.8)"
        strokeWidth="2.8"
        strokeLinecap="round"
      />

      {/* ĐÈN NHÁY VÀNG - ĐỎ - XANH TRÊN CÂY */}
      {TREE_BULBS.map((bulb, idx) => (
        <LightBulb3D key={idx} bulb={bulb} reducedMotion={reducedMotion} />
      ))}

      {/* QUẢ CHÂU BÓNG 3D */}
      {TREE_BAUBLES.map((bauble, idx) => (
        <Bauble3D
          key={idx}
          bauble={bauble}
          gradIds={{
            red: ids.red,
            gold: ids.gold,
            blue: ids.blue,
            violet: ids.violet,
          }}
        />
      ))}

      {/* NGÔI SAO VÀNG 3D PHÁT SÁNG TRÊN ĐỈNH CÂY */}
      <g transform="translate(108 22)">
        {/* Hào quang phát sáng */}
        <circle
          cx="0"
          cy="0"
          r="26"
          fill={`url(#${ids.starHalo})`}
          className={reducedMotion ? undefined : "fbu-tree-star-halo"}
        />
        {/* Tia sáng chữ thập lấp lánh */}
        <path
          d="M 0 -22 L 1.6 -3 L 22 0 L 1.6 3 L 0 22 L -1.6 3 L -22 0 L -1.6 -3 Z"
          fill="#fef9c3"
          opacity="0.72"
        />
        {/* Các cánh nổi 3D chia mặt sáng/tối */}
        <polygon points="0,-16 4,-5 0,0" fill={`url(#${ids.starBright})`} />
        <polygon points="0,-16 -4,-5 0,0" fill={`url(#${ids.starShadow})`} />
        <polygon points="15,-5 5,3 0,0" fill={`url(#${ids.starBright})`} />
        <polygon points="15,-5 4,-5 0,0" fill={`url(#${ids.starShadow})`} />
        <polygon points="9,13 0,6 0,0" fill={`url(#${ids.starBright})`} />
        <polygon points="9,13 5,3 0,0" fill={`url(#${ids.starShadow})`} />
        <polygon points="-9,13 -5,3 0,0" fill={`url(#${ids.starBright})`} />
        <polygon points="-9,13 0,6 0,0" fill={`url(#${ids.starShadow})`} />
        <polygon points="-15,-5 -4,-5 0,0" fill={`url(#${ids.starBright})`} />
        <polygon points="-15,-5 -5,3 0,0" fill={`url(#${ids.starShadow})`} />
        <circle cx="0" cy="0" r="2.2" fill="#ffffff" />
      </g>

      {/* QUÀ DƯỚI GỐC CÂY (3 HỘP QUÀ 3D CÓ RỦY BĂNG & BÓNG ĐỔ) */}
      {/* Hộp quà trái: Đỏ ruy-băng vàng */}
      <g transform="translate(38 190)">
        <ellipse cx="19" cy="31" rx="20" ry="4" fill="rgba(15, 23, 42, 0.35)" />
        {/* Mặt bên phải tối 3D */}
        <polygon points="22,8 37,5 37,26 22,30" fill="#991b1b" />
        {/* Mặt trước sáng */}
        <polygon points="2,6 22,8 22,30 2,27" fill="#ef4444" />
        {/* Nắp hộp 3D */}
        <polygon points="0,4 19,1 38,4 22,9" fill="#f87171" />
        {/* Ruy băng vàng */}
        <polygon points="10,7 14,7.4 14,28.8 10,28.2" fill="#facc15" />
        <polygon points="28,6.6 32,5.8 32,27.2 28,28.4" fill="#eab308" />
        <polygon points="10,2.5 29,2.8 25,8 6,6.8" fill="#fef08a" />
        {/* Nơ bướm 3D */}
        <path
          d="M 18 4 C 12 -2, 8 2, 16 4.5 C 12 0, 26 -2, 24 4.5"
          fill="#facc15"
          stroke="#b45309"
          strokeWidth="0.9"
        />
      </g>

      {/* Hộp quà phải trước: Xanh ngọc ruy-băng đỏ trắng */}
      <g transform="translate(132 192)">
        <ellipse cx="19" cy="30" rx="20" ry="4" fill="rgba(15, 23, 42, 0.35)" />
        {/* Mặt bên trái nghiêng */}
        <polygon points="2,6 17,9 17,29 2,25" fill="#0369a1" />
        {/* Mặt phải nổi */}
        <polygon points="17,9 35,6 35,26 17,29" fill="#0ea5e9" />
        {/* Nắp trên */}
        <polygon points="1,5 18,1 36,5 17,9" fill="#7dd3fc" />
        {/* Ruy băng đỏ rực */}
        <polygon points="24,7.7 28,7 28,27.2 24,27.9" fill="#ef4444" />
        <polygon points="7,7.2 11,8 11,27.4 7,26.3" fill="#dc2626" />
        <polygon points="11,3.2 27,3.1 24,8 8,7.3" fill="#f87171" />
        {/* Nơ đỏ */}
        <path
          d="M 18 4.2 C 12 -1.5, 9 2.5, 17 4.6 C 24 -1.5, 27 2.5, 19 4.6"
          fill="#ef4444"
          stroke="#991b1b"
          strokeWidth="0.9"
        />
      </g>

      {/* Hộp quà nhỏ vàng-tím lùi sau gốc phải */}
      <g transform="translate(115 180)">
        <polygon points="2,5 13,7 13,20 2,17.5" fill="#d97706" />
        <polygon points="13,7 24,4.5 24,17.5 13,20" fill="#f59e0b" />
        <polygon points="1,4 13,1 25,4.2 13,7.2" fill="#fde047" />
        <polygon points="17,6 20,5.3 20,18.2 17,19" fill="#ffffff" opacity="0.92" />
        <polygon points="6,5.8 9,6.4 9,19.1 6,18.4" fill="#e2e8f0" opacity="0.9" />
      </g>
    </svg>
  );
}

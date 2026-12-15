"use client";

import type { Gender } from "@prisma/client";
import {
  AVATAR_FRAME_STYLES,
  AVATAR_NAME_EFFECT_STYLES,
  EquippedCharacter,
  normalizeEquippedCharacter,
} from "@/lib/avatar-shop";

export function StyledUserName(props: {
  name: string;
  effectKey?: string | null;
  className?: string;
}) {
  const style =
    AVATAR_NAME_EFFECT_STYLES[props.effectKey || "name_none"] ||
    AVATAR_NAME_EFFECT_STYLES.name_none;

  return (
    <span className={`inline-flex items-center gap-1 ${props.className || ""}`}>
      {style.icon && (
        <span aria-hidden="true" className="shrink-0 text-[0.9em]">
          {style.icon}
        </span>
      )}
      <span className={style.textClass}>{props.name}</span>
    </span>
  );
}

export function AvatarCharacter(props: {
  gender?: Gender | "MALE" | "FEMALE";
  equipped?: Partial<EquippedCharacter> | Record<string, string> | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  showFrame?: boolean;
  className?: string;
}) {
  const gender: Gender = props.gender === "FEMALE" ? "FEMALE" : "MALE";
  const eq = normalizeEquippedCharacter(props.equipped, gender);

  const dims =
    props.size === "xs"
      ? "h-11 w-10"
      : props.size === "sm"
      ? "h-16 w-14"
      : props.size === "md"
      ? "h-24 w-20"
      : props.size === "lg"
      ? "h-32 w-28"
      : "h-44 w-36";

  const frameStyle =
    props.showFrame === false
      ? AVATAR_FRAME_STYLES.frame_none
      : AVATAR_FRAME_STYLES[eq.frame] || AVATAR_FRAME_STYLES.frame_none;
  const hasFrame = props.showFrame !== false && eq.frame !== "frame_none";

  const skin = "#fde1c3";

  const outfitMainMap: Record<string, string> = {
    outfit_fbu: "#1d4ed8",
    outfit_casual: "#0d9488",
    outfit_noel: "#dc2626",
    outfit_scholar: "#312e81",
    outfit_hoodie_fbu: "#2563eb",
    outfit_vest: "#334155",
    outfit_aodai: "#ec4899",
    outfit_graduation: "#0f172a",
    outfit_tet_aodai: "#dc2626",
    outfit_halloween_cape: "#581c87",
    outfit_opening_uniform: "#f8fafc",
    outfit_legend_robe: "#78350f",
  };
  const outfitTrimMap: Record<string, string> = {
    outfit_fbu: "#93c5fd",
    outfit_casual: "#99f6e4",
    outfit_noel: "#ffffff",
    outfit_scholar: "#f59e0b",
    outfit_hoodie_fbu: "#dbeafe",
    outfit_vest: "#f8fafc",
    outfit_aodai: "#fbcfe8",
    outfit_graduation: "#f59e0b",
    outfit_tet_aodai: "#fde047",
    outfit_halloween_cape: "#f97316",
    outfit_opening_uniform: "#dc2626",
    outfit_legend_robe: "#fbbf24",
  };
  const outfitMain = outfitMainMap[eq.outfit] || "#1d4ed8";
  const outfitTrim = outfitTrimMap[eq.outfit] || "#93c5fd";

  const shoeColorMap: Record<string, string> = {
    shoes_sneaker: "#1e40af",
    shoes_boots: "#b91c1c",
    shoes_gold: "#f59e0b",
    shoes_glow_sneaker: "#0f172a",
    shoes_beehive_sandal: "#fef08a",
    shoes_tet_brocade: "#dc2626",
    shoes_opening_white: "#f8fafc",
  };
  const shoeColor = shoeColorMap[eq.shoes] || "#1e40af";

  const hairColorMap: Record<string, string> = {
    hair_short: "#1e293b",
    hair_long: "#1e1b4b",
    hair_spiky: "#0f172a",
    hair_bob: "#6b2e13",
    hair_twin: "#831843",
    hair_curly: "#7c2d12",
    hair_blue_dyed: "#0284c7",
    hair_long_wave: "#4c1d95",
    hair_bun: "#451a03",
    hair_noel_snow: "#e2e8f0",
  };
  const hairColor = hairColorMap[eq.hair] || "#1e293b";

  const hasLongBackHair =
    eq.hair === "hair_long" ||
    eq.hair === "hair_long_wave" ||
    eq.hair === "hair_noel_snow" ||
    (eq.hair === "hair_blue_dyed" && gender === "FEMALE");

  return (
    <div
      className={`relative inline-flex items-center justify-center ${dims} ${frameStyle.containerClass} ${props.className || ""}`}
    >
      {hasFrame && frameStyle.badge && props.size !== "xs" && (
        <span
          aria-hidden="true"
          className={`absolute -top-1.5 -right-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black shadow-xs ring-2 ring-white ${
            frameStyle.badgeBgClass || "bg-blue-600 text-white"
          }`}
        >
          {frameStyle.badge}
        </span>
      )}

      <svg
        viewBox="0 0 120 148"
        className="h-full w-full drop-shadow-sm fbu-char-float"
        role="img"
        aria-label={`Nhân vật ${gender === "FEMALE" ? "Nữ" : "Nam"}`}
      >
        {/* Bóng chân */}
        <ellipse cx="60" cy="139" rx="30" ry="6" fill="#cbd5e1" opacity="0.7" />

        {/* Tóc sau */}
        {hasLongBackHair && (
          <path
            d={
              eq.hair === "hair_long_wave"
                ? "M30 44 C22 62, 30 78, 25 94 C24 102, 32 110, 38 110 L82 110 C88 110, 96 102, 95 94 C90 78, 98 62, 90 44 Z"
                : "M31 46 C26 70, 28 96, 36 108 L84 108 C92 96, 94 70, 89 46 Z"
            }
            fill={hairColor}
          />
        )}
        {eq.hair === "hair_bob" && (
          <path
            d="M32 45 C26 62, 29 78, 36 84 L84 84 C91 78, 94 62, 88 45 Z"
            fill={hairColor}
          />
        )}
        {eq.hair === "hair_twin" && (
          <g>
            <ellipse cx="26" cy="64" rx="8" ry="18" fill={hairColor} />
            <ellipse cx="94" cy="64" rx="8" ry="18" fill={hairColor} />
            <circle cx="31" cy="48" r="4" fill="#f43f5e" />
            <circle cx="89" cy="48" r="4" fill="#f43f5e" />
          </g>
        )}
        {eq.hair === "hair_curly" && (
          <g fill={hairColor}>
            <circle cx="32" cy="46" r="9" />
            <circle cx="88" cy="46" r="9" />
            <circle cx="30" cy="60" r="8" />
            <circle cx="90" cy="60" r="8" />
            <circle cx="36" cy="34" r="9" />
            <circle cx="84" cy="34" r="9" />
            <circle cx="60" cy="24" r="11" />
          </g>
        )}
        {eq.hair === "hair_bun" && (
          <g>
            <circle cx="60" cy="18" r="10.5" fill={hairColor} />
            <path
              d="M52 24 Q60 27 68 24"
              stroke="#f43f5e"
              strokeWidth="2.5"
              fill="none"
              strokeLinecap="round"
            />
          </g>
        )}

        {/* Áo choàng phía sau (Halloween / Học giả huyền thoại) */}
        {(eq.outfit === "outfit_halloween_cape" ||
          eq.outfit === "outfit_legend_robe") && (
          <path
            d="M33 74 L24 118 L96 118 L87 74 Z"
            fill={eq.outfit === "outfit_legend_robe" ? "#b45309" : "#3b0764"}
            opacity="0.92"
          />
        )}

        {/* Chân & Giày */}
        <rect x="44" y="106" width="11" height="22" rx="4" fill="#334155" />
        <rect x="65" y="106" width="11" height="22" rx="4" fill="#334155" />

        {eq.shoes === "shoes_beehive_sandal" ? (
          <g>
            <rect
              x="40"
              y="125"
              width="17"
              height="9"
              rx="4.5"
              fill={shoeColor}
              stroke="#ca8a04"
              strokeWidth="1"
            />
            <rect
              x="63"
              y="125"
              width="17"
              height="9"
              rx="4.5"
              fill={shoeColor}
              stroke="#ca8a04"
              strokeWidth="1"
            />
            <circle cx="45" cy="129.5" r="1" fill="#a16207" />
            <circle cx="49" cy="129.5" r="1" fill="#a16207" />
            <circle cx="53" cy="129.5" r="1" fill="#a16207" />
            <circle cx="68" cy="129.5" r="1" fill="#a16207" />
            <circle cx="72" cy="129.5" r="1" fill="#a16207" />
            <circle cx="76" cy="129.5" r="1" fill="#a16207" />
          </g>
        ) : (
          <g>
            <rect
              x="40"
              y="124"
              width="17"
              height="10"
              rx="5"
              fill={shoeColor}
              stroke={
                eq.shoes === "shoes_opening_white" ? "#cbd5e1" : "none"
              }
              strokeWidth="1"
            />
            <rect
              x="63"
              y="124"
              width="17"
              height="10"
              rx="5"
              fill={shoeColor}
              stroke={
                eq.shoes === "shoes_opening_white" ? "#cbd5e1" : "none"
              }
              strokeWidth="1"
            />
            {eq.shoes === "shoes_boots" && (
              <>
                <rect x="42" y="121" width="13" height="4" rx="2" fill="#ffffff" />
                <rect x="65" y="121" width="13" height="4" rx="2" fill="#ffffff" />
              </>
            )}
            {eq.shoes === "shoes_glow_sneaker" && (
              <>
                <rect x="40" y="131" width="17" height="3.2" rx="1.6" fill="#22d3ee" />
                <rect x="63" y="131" width="17" height="3.2" rx="1.6" fill="#22d3ee" />
                <line x1="45" y1="126" x2="52" y2="126" stroke="#38bdf8" strokeWidth="1.5" />
                <line x1="68" y1="126" x2="75" y2="126" stroke="#38bdf8" strokeWidth="1.5" />
              </>
            )}
            {eq.shoes === "shoes_tet_brocade" && (
              <>
                <circle cx="48.5" cy="128" r="2" fill="#fde047" />
                <circle cx="71.5" cy="128" r="2" fill="#fde047" />
              </>
            )}
            {eq.shoes === "shoes_gold" && (
              <>
                <line x1="43" y1="126" x2="54" y2="126" stroke="#fef08a" strokeWidth="1.5" />
                <line x1="66" y1="126" x2="77" y2="126" stroke="#fef08a" strokeWidth="1.5" />
              </>
            )}
          </g>
        )}

        {/* Thân áo */}
        {eq.outfit === "outfit_aodai" || eq.outfit === "outfit_tet_aodai" ? (
          <g>
            <path
              d="M36 76 C36 69, 84 69, 84 76 L88 122 L32 122 Z"
              fill={outfitMain}
            />
            <rect x="52" y="70" width="16" height="5" rx="2" fill={outfitTrim} />
            <line
              x1="60"
              y1="75"
              x2="60"
              y2="121"
              stroke={outfitTrim}
              strokeWidth="1.5"
              opacity="0.7"
            />
            {eq.outfit === "outfit_tet_aodai" ? (
              <>
                <circle cx="52" cy="91" r="3" fill="#fde047" />
                <circle cx="68" cy="99" r="3" fill="#fde047" />
                <circle cx="51" cy="107" r="2.5" fill="#fde047" />
              </>
            ) : (
              <circle cx="60" cy="93" r="4" fill="#fce7f3" opacity="0.85" />
            )}
          </g>
        ) : (
          <path
            d={
              gender === "FEMALE"
                ? "M37 78 C37 70, 83 70, 83 78 L88 109 L32 109 Z"
                : "M35 76 C35 69, 85 69, 85 76 L83 108 L37 108 Z"
            }
            fill={outfitMain}
            stroke={eq.outfit === "outfit_opening_uniform" ? "#cbd5e1" : "none"}
            strokeWidth="1"
          />
        )}

        {/* Chi tiết trang phục */}
        {eq.outfit !== "outfit_aodai" && eq.outfit !== "outfit_tet_aodai" && (
          <path
            d="M51 74 L60 84 L69 74"
            fill="none"
            stroke={outfitTrim}
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        )}
        {(eq.outfit === "outfit_scholar" || eq.outfit === "outfit_vest") && (
          <>
            <polygon points="52,74 68,74 60,96" fill="#ffffff" />
            <polygon
              points="60,76 57,94 60,101 63,94"
              fill={eq.outfit === "outfit_scholar" ? "#f59e0b" : "#ef4444"}
            />
          </>
        )}
        {eq.outfit === "outfit_opening_uniform" && (
          <polygon points="60,75 56,94 60,100 64,94" fill="#dc2626" />
        )}
        {eq.outfit === "outfit_noel" && (
          <rect x="35" y="100" width="50" height="7" rx="3" fill="#ffffff" />
        )}
        {eq.outfit === "outfit_hoodie_fbu" && (
          <g>
            <line x1="54" y1="78" x2="54" y2="87" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" />
            <line x1="66" y1="78" x2="66" y2="87" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" />
            <rect x="46" y="95" width="28" height="10" rx="4" fill="#1d4ed8" />
            <text
              x="60"
              y="91"
              textAnchor="middle"
              fontSize="6.5"
              fontWeight="800"
              fill="#ffffff"
            >
              FBU
            </text>
          </g>
        )}
        {eq.outfit === "outfit_graduation" && (
          <g>
            <path d="M47 73 L54 107 L47 107 L41 75 Z" fill="#dc2626" />
            <path d="M73 73 L66 107 L73 107 L79 75 Z" fill="#dc2626" />
            <line x1="47" y1="73" x2="54" y2="107" stroke="#fbbf24" strokeWidth="1.2" />
            <line x1="73" y1="73" x2="66" y2="107" stroke="#fbbf24" strokeWidth="1.2" />
          </g>
        )}
        {eq.outfit === "outfit_legend_robe" && (
          <g>
            <path d="M48 73 L55 107 L49 107 L42 75 Z" fill="#fbbf24" />
            <path d="M72 73 L65 107 L71 107 L78 75 Z" fill="#fbbf24" />
            <circle cx="60" cy="91" r="4.5" fill="#fef08a" stroke="#f59e0b" strokeWidth="1.2" />
          </g>
        )}

        {/* Tay vẫy chào */}
        <path
          d="M37 78 C24 84, 21 96, 28 101"
          stroke={outfitMain}
          strokeWidth="9"
          strokeLinecap="round"
          fill="none"
        />
        <circle cx="28" cy="101" r="4.5" fill={skin} />
        <path
          d="M83 78 C96 72, 100 62, 96 55"
          stroke={outfitMain}
          strokeWidth="9"
          strokeLinecap="round"
          fill="none"
        />
        <circle cx="96" cy="54" r="4.5" fill={skin} />

        {/* Cổ & Đầu */}
        <rect x="54" y="64" width="12" height="12" rx="4" fill={skin} />
        <circle cx="60" cy="48" r="24" fill={skin} />

        {/* Má hồng */}
        <ellipse
          cx="45"
          cy="53"
          rx={eq.face === "face_blush" ? "6" : "4.5"}
          ry={eq.face === "face_blush" ? "3.4" : "2.5"}
          fill={eq.face === "face_blush" ? "#fb7185" : "#fda4af"}
          opacity={
            eq.face === "face_blush" ? "0.95" : gender === "FEMALE" ? "0.8" : "0.4"
          }
        />
        <ellipse
          cx="75"
          cy="53"
          rx={eq.face === "face_blush" ? "6" : "4.5"}
          ry={eq.face === "face_blush" ? "3.4" : "2.5"}
          fill={eq.face === "face_blush" ? "#fb7185" : "#fda4af"}
          opacity={
            eq.face === "face_blush" ? "0.95" : gender === "FEMALE" ? "0.8" : "0.4"
          }
        />

        {/* Biểu cảm mắt & phụ kiện khuôn mặt */}
        {eq.face === "face_wink" ? (
          <>
            <circle cx="51" cy="46" r="3" fill="#0f172a" />
            <path
              d="M65 46 Q69 42 73 46"
              stroke="#0f172a"
              strokeWidth="2.5"
              fill="none"
              strokeLinecap="round"
            />
          </>
        ) : eq.face === "face_star" ? (
          <>
            <polygon
              points="51,42 52.5,45 55.5,45.5 53,47.5 53.8,50.5 51,49 48.2,50.5 49,47.5 46.5,45.5 49.5,45"
              fill="#eab308"
            />
            <polygon
              points="69,42 70.5,45 73.5,45.5 71,47.5 71.8,50.5 69,49 66.2,50.5 67,47.5 64.5,45.5 67.5,45"
              fill="#eab308"
            />
          </>
        ) : (
          <>
            <circle cx="51" cy="46" r="2.8" fill="#0f172a" />
            <circle cx="69" cy="46" r="2.8" fill="#0f172a" />
            {gender === "FEMALE" && (
              <>
                <line x1="47" y1="43" x2="49" y2="44.5" stroke="#0f172a" strokeWidth="1.5" />
                <line x1="73" y1="43" x2="71" y2="44.5" stroke="#0f172a" strokeWidth="1.5" />
              </>
            )}
          </>
        )}

        {eq.face === "face_scholar" && (
          <g stroke="#1e293b" strokeWidth="2" fill="none">
            <rect x="44" y="40" width="14" height="11" rx="3" />
            <rect x="62" y="40" width="14" height="11" rx="3" />
            <line x1="58" y1="45" x2="62" y2="45" />
          </g>
        )}

        {eq.face === "face_round_glasses" && (
          <g stroke="#334155" strokeWidth="2" fill="rgba(191,219,254,0.25)">
            <circle cx="50.5" cy="45.5" r="7" />
            <circle cx="69.5" cy="45.5" r="7" />
            <line x1="57.5" y1="45.5" x2="62.5" y2="45.5" />
          </g>
        )}

        {eq.face === "face_sunglasses" && (
          <g>
            <rect x="42" y="40" width="16" height="11" rx="3.5" fill="#0f172a" />
            <rect x="62" y="40" width="16" height="11" rx="3.5" fill="#0f172a" />
            <line x1="58" y1="44" x2="62" y2="44" stroke="#0f172a" strokeWidth="2.5" />
            <line x1="45" y1="43" x2="50" y2="48" stroke="#94a3b8" strokeWidth="1.3" />
            <line x1="65" y1="43" x2="70" y2="48" stroke="#94a3b8" strokeWidth="1.3" />
          </g>
        )}

        {eq.face === "face_masquerade" && (
          <g>
            <path
              d="M39 43 Q49 36 60 42 Q71 36 81 43 Q80 53 69 52 Q64 51 60 47 Q56 51 51 52 Q40 53 39 43 Z"
              fill="#7e22ce"
              stroke="#fbbf24"
              strokeWidth="1.6"
            />
            <ellipse cx="50" cy="46" rx="4.5" ry="3" fill={skin} />
            <ellipse cx="70" cy="46" rx="4.5" ry="3" fill={skin} />
            <circle cx="50" cy="46" r="2.2" fill="#0f172a" />
            <circle cx="70" cy="46" r="2.2" fill="#0f172a" />
          </g>
        )}

        {eq.face === "face_halloween_mask" && (
          <g>
            <path
              d="M40 43 Q50 37 60 41 Q70 37 80 43 Q79 53 69 52 Q64 51 60 48 Q56 51 51 52 Q41 53 40 43 Z"
              fill="#ea580c"
              stroke="#1e293b"
              strokeWidth="1.4"
            />
            <polygon points="47,48 51,42 54,48" fill="#0f172a" />
            <polygon points="66,48 69,42 73,48" fill="#0f172a" />
          </g>
        )}

        <path
          d="M53 56 Q60 63 67 56"
          stroke="#be123c"
          strokeWidth="2.4"
          fill="none"
          strokeLinecap="round"
        />

        {/* Tóc mái */}
        {eq.hair === "hair_spiky" ? (
          <path
            d="M34 43 L41 20 L51 31 L60 15 L69 30 L79 20 L86 43 C76 32, 44 32, 34 43 Z"
            fill={hairColor}
          />
        ) : eq.hair === "hair_curly" ? (
          <g fill={hairColor}>
            <circle cx="43" cy="32" r="7" />
            <circle cx="54" cy="29" r="7.5" />
            <circle cx="66" cy="29" r="7.5" />
            <circle cx="77" cy="32" r="7" />
          </g>
        ) : (
          <path
            d="M35 45 C36 22, 84 22, 85 45 C74 33, 46 33, 35 45 Z"
            fill={hairColor}
          />
        )}

        {/* Nơ kẹp tóc nhận diện nhân vật Nữ */}
        {gender === "FEMALE" && (
          <g transform="translate(80, 31) rotate(16)">
            <ellipse cx="-4" cy="0" rx="5" ry="3.2" fill="#f43f5e" />
            <ellipse cx="4" cy="0" rx="5" ry="3.2" fill="#f43f5e" />
            <circle cx="0" cy="0" r="2.3" fill="#fda4af" />
          </g>
        )}

        {/* Mũ & Vương miện */}
        {eq.hat === "hat_santa" && (
          <g>
            <path d="M36 30 Q60 4 86 24 L82 32 L36 32 Z" fill="#dc2626" />
            <rect x="34" y="27" width="52" height="8" rx="4" fill="#ffffff" />
            <circle cx="88" cy="24" r="5" fill="#ffffff" />
          </g>
        )}
        {eq.hat === "hat_cap" && (
          <g>
            <path d="M37 31 C38 15, 82 15, 83 31 Z" fill="#2563eb" />
            <path d="M37 30 L94 31 C94 35, 80 35, 37 31 Z" fill="#1d4ed8" />
          </g>
        )}
        {eq.hat === "hat_opening_cap" && (
          <g>
            <path d="M37 31 C38 15, 82 15, 83 31 Z" fill="#16a34a" />
            <path d="M37 30 L94 31 C94 35, 80 35, 37 31 Z" fill="#15803d" />
            <circle cx="60" cy="22" r="3.5" fill="#fde047" />
          </g>
        )}
        {eq.hat === "hat_cat_ears" && (
          <g>
            <path d="M37 32 C38 18, 82 18, 83 32 Z" fill="#f472b6" />
            <polygon points="39,26 42,10 52,22" fill="#f472b6" />
            <polygon points="81,26 78,10 68,22" fill="#f472b6" />
            <polygon points="42,24 43.5,14 49.5,21" fill="#fbcfe8" />
            <polygon points="78,24 76.5,14 70.5,21" fill="#fbcfe8" />
          </g>
        )}
        {(eq.hat === "hat_grad" || eq.hat === "hat_graduation") && (
          <g>
            <polygon
              points="60,8 27,20 60,31 93,20"
              fill={eq.hat === "hat_graduation" ? "#0f172a" : "#1e293b"}
            />
            <rect
              x="44"
              y="23"
              width="32"
              height="9"
              rx="2"
              fill="#0f172a"
            />
            {eq.hat === "hat_graduation" && (
              <rect x="44" y="29" width="32" height="2.5" fill="#fbbf24" />
            )}
            <line x1="88" y1="21" x2="88" y2="39" stroke="#f59e0b" strokeWidth="2.5" />
            <circle cx="88" cy="40" r="3" fill="#f59e0b" />
          </g>
        )}
        {eq.hat === "hat_crown" && (
          <g>
            <polygon
              points="40,28 43,10 53,20 60,7 67,20 77,10 80,28"
              fill="#fbbf24"
              stroke="#d97706"
              strokeWidth="1.5"
            />
            <circle cx="60" cy="21" r="2.5" fill="#ef4444" />
          </g>
        )}
        {eq.hat === "hat_silver_crown" && (
          <g>
            <polygon
              points="40,28 43,10 53,20 60,7 67,20 77,10 80,28"
              fill="#e2e8f0"
              stroke="#64748b"
              strokeWidth="1.5"
            />
            <circle cx="60" cy="21" r="2.6" fill="#38bdf8" />
            <circle cx="48" cy="22" r="1.8" fill="#0284c7" />
            <circle cx="72" cy="22" r="1.8" fill="#0284c7" />
          </g>
        )}
        {eq.hat === "hat_witch" && (
          <g>
            <ellipse cx="60" cy="30" rx="28" ry="5" fill="#4c1d95" />
            <polygon points="42,29 60,3 78,29" fill="#581c87" />
            <rect x="44" y="25" width="32" height="4" rx="1.5" fill="#f97316" />
          </g>
        )}
        {eq.hat === "hat_tet_khan" && (
          <g>
            <rect x="37" y="21" width="46" height="11" rx="5" fill="#dc2626" />
            <path d="M40 24 Q60 19 80 24" stroke="#fde047" strokeWidth="2.2" fill="none" />
            <circle cx="60" cy="26" r="3.2" fill="#fde047" />
          </g>
        )}
        {eq.hat === "hat_laurel" && (
          <g>
            <path
              d="M36 32 C38 18, 48 14, 57 17"
              stroke="#65a30d"
              strokeWidth="3"
              fill="none"
              strokeLinecap="round"
            />
            <path
              d="M84 32 C82 18, 72 14, 63 17"
              stroke="#65a30d"
              strokeWidth="3"
              fill="none"
              strokeLinecap="round"
            />
            <ellipse cx="41" cy="24" rx="4" ry="2.2" transform="rotate(-35 41 24)" fill="#84cc16" />
            <ellipse cx="48" cy="18" rx="4" ry="2.2" transform="rotate(-20 48 18)" fill="#a3e635" />
            <ellipse cx="79" cy="24" rx="4" ry="2.2" transform="rotate(35 79 24)" fill="#84cc16" />
            <ellipse cx="72" cy="18" rx="4" ry="2.2" transform="rotate(20 72 18)" fill="#a3e635" />
            <circle cx="60" cy="16" r="3" fill="#facc15" />
          </g>
        )}

        {/* Thú cưng đồng hành bên phải */}
        {eq.pet !== "pet_none" && (
          <g className="fbu-pet-bob">
            {eq.pet === "pet_owl" && (
              <g transform="translate(88, 92)">
                <ellipse cx="14" cy="18" rx="11" ry="13" fill="#92400e" />
                <ellipse cx="14" cy="21" rx="7" ry="8" fill="#fde68a" />
                <circle cx="10" cy="13" r="3.5" fill="#ffffff" />
                <circle cx="18" cy="13" r="3.5" fill="#ffffff" />
                <circle cx="10" cy="13" r="1.5" fill="#0f172a" />
                <circle cx="18" cy="13" r="1.5" fill="#0f172a" />
                <polygon points="14,15 11,18 17,18" fill="#f59e0b" />
              </g>
            )}
            {eq.pet === "pet_barn_owl" && (
              <g transform="translate(87, 91)">
                <polygon points="6,10 9,3 12,10" fill="#78350f" />
                <polygon points="16,10 19,3 22,10" fill="#78350f" />
                <ellipse cx="14" cy="19" rx="11" ry="12" fill="#a16207" />
                <ellipse cx="14" cy="15" rx="9" ry="6" fill="#fef3c7" />
                <circle cx="10" cy="15" r="2.6" fill="#facc15" />
                <circle cx="18" cy="15" r="2.6" fill="#facc15" />
                <circle cx="10" cy="15" r="1.2" fill="#0f172a" />
                <circle cx="18" cy="15" r="1.2" fill="#0f172a" />
                <polygon points="14,17 12,20 16,20" fill="#ea580c" />
              </g>
            )}
            {eq.pet === "pet_reindeer" && (
              <g transform="translate(86, 92)">
                <path
                  d="M9 6 L6 0 M9 3 L12 1 M19 6 L22 0 M19 3 L16 1"
                  stroke="#78350f"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <ellipse cx="14" cy="18" rx="11" ry="12" fill="#b45309" />
                <circle cx="10" cy="15" r="1.6" fill="#0f172a" />
                <circle cx="18" cy="15" r="1.6" fill="#0f172a" />
                <circle cx="14" cy="19" r="3" fill="#dc2626" />
              </g>
            )}
            {eq.pet === "pet_corgi" && (
              <g transform="translate(86, 92)">
                <polygon points="6,10 10,2 13,10" fill="#ea580c" />
                <polygon points="15,10 18,2 22,10" fill="#ea580c" />
                <ellipse cx="14" cy="19" rx="11" ry="11" fill="#f97316" />
                <ellipse cx="14" cy="22" rx="7" ry="7" fill="#fff7ed" />
                <circle cx="10" cy="16" r="1.6" fill="#0f172a" />
                <circle cx="18" cy="16" r="1.6" fill="#0f172a" />
                <circle cx="14" cy="20" r="2.2" fill="#0f172a" />
              </g>
            )}
            {eq.pet === "pet_cat" && (
              <g transform="translate(86, 92)">
                <polygon points="6,11 9,2 13,10" fill="#fb923c" />
                <polygon points="15,10 19,2 22,11" fill="#1e293b" />
                <ellipse cx="14" cy="19" rx="10.5" ry="10.5" fill="#fff7ed" stroke="#fdba74" strokeWidth="1" />
                <circle cx="10" cy="17" r="1.6" fill="#0f172a" />
                <circle cx="18" cy="17" r="1.6" fill="#0f172a" />
                <polygon points="14,19 12.5,21 15.5,21" fill="#f43f5e" />
                <line x1="5" y1="19" x2="9" y2="19.5" stroke="#94a3b8" strokeWidth="1" />
                <line x1="19" y1="19.5" x2="23" y2="19" stroke="#94a3b8" strokeWidth="1" />
              </g>
            )}
            {eq.pet === "pet_dog" && (
              <g transform="translate(86, 92)">
                <polygon points="6,11 9,3 13,10" fill="#d97706" />
                <polygon points="15,10 19,3 22,11" fill="#d97706" />
                <ellipse cx="14" cy="19" rx="11" ry="10.5" fill="#f59e0b" />
                <ellipse cx="14" cy="22" rx="8" ry="6.5" fill="#fef3c7" />
                <circle cx="10" cy="16" r="1.6" fill="#0f172a" />
                <circle cx="18" cy="16" r="1.6" fill="#0f172a" />
                <circle cx="14" cy="20" r="2" fill="#0f172a" />
                <ellipse cx="14" cy="23.5" rx="2" ry="1.5" fill="#fb7185" />
              </g>
            )}
            {eq.pet === "pet_panda" && (
              <g transform="translate(86, 92)">
                <circle cx="7" cy="9" r="4" fill="#0f172a" />
                <circle cx="21" cy="9" r="4" fill="#0f172a" />
                <ellipse cx="14" cy="19" rx="11" ry="10.5" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" />
                <ellipse cx="10" cy="17" rx="3" ry="3.5" fill="#0f172a" />
                <ellipse cx="18" cy="17" rx="3" ry="3.5" fill="#0f172a" />
                <circle cx="10" cy="16.5" r="1.1" fill="#ffffff" />
                <circle cx="18" cy="16.5" r="1.1" fill="#ffffff" />
                <ellipse cx="14" cy="21" rx="2" ry="1.3" fill="#0f172a" />
                <line x1="25" y1="12" x2="25" y2="27" stroke="#16a34a" strokeWidth="2.5" strokeLinecap="round" />
              </g>
            )}
            {eq.pet === "pet_dragon" && (
              <g transform="translate(84, 90)">
                <polygon points="3,16 9,12 8,21" fill="#22d3ee" />
                <polygon points="9,8 11,1 14,9" fill="#f59e0b" />
                <polygon points="16,9 19,1 21,8" fill="#f59e0b" />
                <ellipse cx="15" cy="19" rx="11" ry="11" fill="#0891b2" />
                <ellipse cx="15" cy="22" rx="6.5" ry="6.5" fill="#a5f3fc" />
                <circle cx="11" cy="16" r="1.7" fill="#fef08a" />
                <circle cx="19" cy="16" r="1.7" fill="#fef08a" />
                <circle cx="11" cy="16" r="0.9" fill="#0f172a" />
                <circle cx="19" cy="16" r="0.9" fill="#0f172a" />
              </g>
            )}
            {eq.pet === "pet_tet_lucky_cat" && (
              <g transform="translate(86, 91)">
                <polygon points="6,11 9,3 13,10" fill="#ef4444" />
                <polygon points="15,10 19,3 22,11" fill="#ef4444" />
                <ellipse cx="14" cy="19" rx="10.5" ry="10.5" fill="#ffffff" stroke="#f59e0b" strokeWidth="1.2" />
                <circle cx="10" cy="17" r="1.5" fill="#0f172a" />
                <circle cx="18" cy="17" r="1.5" fill="#0f172a" />
                <rect x="9" y="23" width="10" height="5" rx="2" fill="#fde047" />
              </g>
            )}
            {eq.pet === "pet_halloween_bat" && (
              <g transform="translate(84, 92)">
                <path d="M2 16 Q6 8 11 15" fill="#6b21a8" />
                <path d="M28 16 Q24 8 19 15" fill="#6b21a8" />
                <ellipse cx="15" cy="18" rx="8" ry="8" fill="#4c1d95" />
                <circle cx="12.5" cy="17" r="1.5" fill="#fb923c" />
                <circle cx="17.5" cy="17" r="1.5" fill="#fb923c" />
              </g>
            )}
            {eq.pet === "pet_phoenix" && (
              <g transform="translate(84, 89)">
                <path d="M2 18 Q8 6 14 16" fill="#f97316" />
                <path d="M28 18 Q22 6 16 16" fill="#f97316" />
                <polygon points="15,2 12,10 18,10" fill="#facc15" />
                <ellipse cx="15" cy="19" rx="9" ry="10" fill="#ea580c" />
                <ellipse cx="15" cy="21" rx="5.5" ry="6" fill="#fde047" />
                <circle cx="12" cy="16" r="1.5" fill="#0f172a" />
                <circle cx="18" cy="16" r="1.5" fill="#0f172a" />
              </g>
            )}
          </g>
        )}
      </svg>
    </div>
  );
}

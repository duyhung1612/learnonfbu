"use client";

import type { Gender } from "@prisma/client";
import { useReducedMotion } from "framer-motion";
import {
  EquippedCharacter,
  normalizeEquippedCharacter,
} from "@/lib/avatar-shop";

export function AvatarCharacter(props: {
  gender?: Gender | "MALE" | "FEMALE";
  equipped?: Partial<EquippedCharacter> | Record<string, string> | null;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const gender: Gender = props.gender === "FEMALE" ? "FEMALE" : "MALE";
  const eq = normalizeEquippedCharacter(props.equipped, gender);

  const dims =
    props.size === "sm"
      ? "h-16 w-14"
      : props.size === "md"
      ? "h-24 w-20"
      : props.size === "lg"
      ? "h-32 w-28"
      : "h-44 w-36";

  const skin = "#fde1c3";
  const outfitMain =
    eq.outfit === "outfit_noel"
      ? "#dc2626"
      : eq.outfit === "outfit_casual"
      ? "#0d9488"
      : eq.outfit === "outfit_scholar"
      ? "#312e81"
      : "#1d4ed8";
  const outfitTrim =
    eq.outfit === "outfit_noel"
      ? "#ffffff"
      : eq.outfit === "outfit_scholar"
      ? "#f59e0b"
      : eq.outfit === "outfit_casual"
      ? "#99f6e4"
      : "#93c5fd";

  const shoeColor =
    eq.shoes === "shoes_boots"
      ? "#b91c1c"
      : eq.shoes === "shoes_gold"
      ? "#f59e0b"
      : "#1e40af";

  const hairColor =
    eq.hair === "hair_twin"
      ? "#831843"
      : eq.hair === "hair_bob"
      ? "#6b2e13"
      : eq.hair === "hair_long"
      ? "#1e1b4b"
      : "#1e293b";

  return (
    <div className={`relative inline-flex items-center justify-center ${dims} ${props.className || ""}`}>
      {!prefersReduced && (
        <style>{`
          @keyframes fbuCharFloat {
            0%, 100% { transform: translateY(0px); }
            50% { transform: translateY(-4px); }
          }
          @keyframes fbuPetBob {
            0%, 100% { transform: translateY(0px) rotate(-2deg); }
            50% { transform: translateY(-3px) rotate(3deg); }
          }
        `}</style>
      )}
      <svg
        viewBox="0 0 120 148"
        className="h-full w-full drop-shadow-sm"
        style={
          prefersReduced
            ? undefined
            : { animation: "fbuCharFloat 3s ease-in-out infinite" }
        }
        role="img"
        aria-label={`Nhân vật ${gender === "FEMALE" ? "Nữ" : "Nam"}`}
      >
        {/* Bóng chân */}
        <ellipse cx="60" cy="139" rx="30" ry="6" fill="#cbd5e1" opacity="0.7" />

        {/* Tóc sau (Nữ tóc dài hoặc bob) */}
        {eq.hair === "hair_long" && (
          <path
            d="M31 46 C26 70, 28 96, 36 108 L84 108 C92 96, 94 70, 89 46 Z"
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

        {/* Chân & Giày */}
        <rect x="44" y="106" width="11" height="22" rx="4" fill="#334155" />
        <rect x="65" y="106" width="11" height="22" rx="4" fill="#334155" />
        <rect x="40" y="124" width="17" height="10" rx="5" fill={shoeColor} />
        <rect x="63" y="124" width="17" height="10" rx="5" fill={shoeColor} />
        {eq.shoes === "shoes_boots" && (
          <>
            <rect x="42" y="121" width="13" height="4" rx="2" fill="#ffffff" />
            <rect x="65" y="121" width="13" height="4" rx="2" fill="#ffffff" />
          </>
        )}

        {/* Thân áo */}
        <path
          d={
            gender === "FEMALE"
              ? "M37 78 C37 70, 83 70, 83 78 L88 109 L32 109 Z"
              : "M35 76 C35 69, 85 69, 85 76 L83 108 L37 108 Z"
          }
          fill={outfitMain}
        />
        {/* Cổ áo & họa tiết trang phục */}
        <path d="M51 74 L60 84 L69 74" fill="none" stroke={outfitTrim} strokeWidth="3.5" strokeLinecap="round" />
        {eq.outfit === "outfit_scholar" && (
          <polygon points="60,82 56,96 60,102 64,96" fill="#f59e0b" />
        )}
        {eq.outfit === "outfit_noel" && (
          <rect x="35" y="100" width="50" height="7" rx="3" fill="#ffffff" />
        )}

        {/* Tay vẫy chào */}
        <path d="M37 78 C24 84, 21 96, 28 101" stroke={outfitMain} strokeWidth="9" strokeLinecap="round" fill="none" />
        <circle cx="28" cy="101" r="4.5" fill={skin} />
        <path d="M83 78 C96 72, 100 62, 96 55" stroke={outfitMain} strokeWidth="9" strokeLinecap="round" fill="none" />
        <circle cx="96" cy="54" r="4.5" fill={skin} />

        {/* Cổ & Đầu */}
        <rect x="54" y="64" width="12" height="12" rx="4" fill={skin} />
        <circle cx="60" cy="48" r="24" fill={skin} />

        {/* Má hồng & lông mi cho Nữ */}
        <ellipse cx="45" cy="53" rx="4.5" ry="2.5" fill="#fda4af" opacity={gender === "FEMALE" ? "0.8" : "0.4"} />
        <ellipse cx="75" cy="53" rx="4.5" ry="2.5" fill="#fda4af" opacity={gender === "FEMALE" ? "0.8" : "0.4"} />

        {/* Biểu cảm mắt & miệng */}
        {eq.face === "face_wink" ? (
          <>
            <circle cx="51" cy="46" r="3" fill="#0f172a" />
            <path d="M65 46 Q69 42 73 46" stroke="#0f172a" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          </>
        ) : eq.face === "face_star" ? (
          <>
            <polygon points="51,42 52.5,45 55.5,45.5 53,47.5 53.8,50.5 51,49 48.2,50.5 49,47.5 46.5,45.5 49.5,45" fill="#eab308" />
            <polygon points="69,42 70.5,45 73.5,45.5 71,47.5 71.8,50.5 69,49 66.2,50.5 67,47.5 64.5,45.5 67.5,45" fill="#eab308" />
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

        <path d="M53 56 Q60 63 67 56" stroke="#be123c" strokeWidth="2.4" fill="none" strokeLinecap="round" />

        {/* Tóc mái */}
        {eq.hair === "hair_spiky" ? (
          <path d="M34 43 L41 20 L51 31 L60 15 L69 30 L79 20 L86 43 C76 32, 44 32, 34 43 Z" fill={hairColor} />
        ) : (
          <path d="M35 45 C36 22, 84 22, 85 45 C74 33, 46 33, 35 45 Z" fill={hairColor} />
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
        {eq.hat === "hat_grad" && (
          <g>
            <polygon points="60,8 28,20 60,31 92,20" fill="#1e293b" />
            <rect x="44" y="23" width="32" height="9" rx="2" fill="#0f172a" />
            <line x1="88" y1="21" x2="88" y2="38" stroke="#f59e0b" strokeWidth="2.5" />
            <circle cx="88" cy="39" r="3" fill="#f59e0b" />
          </g>
        )}
        {eq.hat === "hat_crown" && (
          <g>
            <polygon points="40,28 43,10 53,20 60,7 67,20 77,10 80,28" fill="#fbbf24" stroke="#d97706" strokeWidth="1.5" />
            <circle cx="60" cy="21" r="2.5" fill="#ef4444" />
          </g>
        )}

        {/* Thú cưng đồng hành bên phải */}
        {eq.pet !== "pet_none" && (
          <g
            style={
              prefersReduced
                ? undefined
                : { animation: "fbuPetBob 2.4s ease-in-out infinite" }
            }
          >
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
            {eq.pet === "pet_reindeer" && (
              <g transform="translate(86, 92)">
                <path d="M9 6 L6 0 M9 3 L12 1 M19 6 L22 0 M19 3 L16 1" stroke="#78350f" strokeWidth="2" strokeLinecap="round" />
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
          </g>
        )}
      </svg>
    </div>
  );
}

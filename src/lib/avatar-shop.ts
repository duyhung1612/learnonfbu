import type { Gender } from "@prisma/client";

export type AvatarSlot = "face" | "hair" | "outfit" | "hat" | "shoes" | "pet";

export interface EquippedCharacter {
  face: string;
  hair: string;
  outfit: string;
  hat: string;
  shoes: string;
  pet: string;
}

export interface AvatarShopItem {
  key: string;
  slot: AvatarSlot;
  name: string;
  description: string;
  priceCoins: number;
  recommendedGender?: "MALE" | "FEMALE" | "ALL";
  accentColor: string;
}

export const AVATAR_SLOT_LABELS: Record<AvatarSlot, string> = {
  face: "Khuôn mặt",
  hair: "Kiểu tóc",
  outfit: "Trang phục",
  hat: "Mũ & Vương miện",
  shoes: "Giày",
  pet: "Thú cưng đồng hành",
};

export const AVATAR_SHOP_CATALOG: AvatarShopItem[] = [
  // Face
  {
    key: "face_smile",
    slot: "face",
    name: "Mặt Cười Tươi",
    description: "Nụ cười tự tin mặc định cho thành viên Learn on FBU.",
    priceCoins: 0,
    recommendedGender: "ALL",
    accentColor: "#fde68a",
  },
  {
    key: "face_wink",
    slot: "face",
    name: "Nháy Mắt Tinh Nghịch",
    description: "Biểu cảm năng động giúp nhân vật nổi bật trên Bảng Phong Thần.",
    priceCoins: 10,
    recommendedGender: "ALL",
    accentColor: "#fbcfe8",
  },
  {
    key: "face_scholar",
    slot: "face",
    name: "Kính Tri Thức",
    description: "Cặp kính học giả thông minh chuẩn phong thái sinh viên FBU.",
    priceCoins: 20,
    recommendedGender: "ALL",
    accentColor: "#bfdbfe",
  },
  {
    key: "face_star",
    slot: "face",
    name: "Ánh Sao Lấp Lánh",
    description: "Đôi mắt tỏa sáng khi chinh phục bài kiểm tra khó.",
    priceCoins: 35,
    recommendedGender: "ALL",
    accentColor: "#fef08a",
  },

  // Hair
  {
    key: "hair_short",
    slot: "hair",
    name: "Tóc Ngắn Gọn",
    description: "Kiểu tóc nam tính gọn gàng mặc định.",
    priceCoins: 0,
    recommendedGender: "MALE",
    accentColor: "#1e293b",
  },
  {
    key: "hair_long",
    slot: "hair",
    name: "Tóc Dài Dịu Dàng",
    description: "Kiểu tóc nữ thướt tha mặc định.",
    priceCoins: 0,
    recommendedGender: "FEMALE",
    accentColor: "#312e81",
  },
  {
    key: "hair_spiky",
    slot: "hair",
    name: "Tóc Sporty Cá Tính",
    description: "Tóc vuốt trẻ trung năng động phong cách thể thao.",
    priceCoins: 15,
    recommendedGender: "MALE",
    accentColor: "#0f172a",
  },
  {
    key: "hair_bob",
    slot: "hair",
    name: "Tóc Bob Hiện Đại",
    description: "Mái tóc ngắn ngang vai thanh lịch, năng động.",
    priceCoins: 15,
    recommendedGender: "FEMALE",
    accentColor: "#78350f",
  },
  {
    key: "hair_twin",
    slot: "hair",
    name: "Tóc Hai Bím Đáng Yêu",
    description: "Tạo hình buộc hai bên kèm nơ xinh xắn.",
    priceCoins: 25,
    recommendedGender: "FEMALE",
    accentColor: "#9d174d",
  },

  // Outfit
  {
    key: "outfit_fbu",
    slot: "outfit",
    name: "Đồng Phục Xanh FBU",
    description: "Trang phục xanh dương đặc trưng của Learn on FBU.",
    priceCoins: 0,
    recommendedGender: "ALL",
    accentColor: "#1d4ed8",
  },
  {
    key: "outfit_casual",
    slot: "outfit",
    name: "Áo Hoodie Năng Động",
    description: "Phong cách thoải mái cho những giờ ôn thẻ chống quên.",
    priceCoins: 15,
    recommendedGender: "ALL",
    accentColor: "#0f766e",
  },
  {
    key: "outfit_noel",
    slot: "outfit",
    name: "Áo Len Giáng Sinh",
    description: "Áo len đỏ xanh ấm áp đúng không khí Noel.",
    priceCoins: 25,
    recommendedGender: "ALL",
    accentColor: "#b91c1c",
  },
  {
    key: "outfit_scholar",
    slot: "outfit",
    name: "Áo Vest Thủ Khoa",
    description: "Vest sang trọng dành cho học viên top đầu.",
    priceCoins: 40,
    recommendedGender: "ALL",
    accentColor: "#312e81",
  },

  // Hat
  {
    key: "hat_none",
    slot: "hat",
    name: "Không Đội Mũ",
    description: "Hiển thị nguyên vẹn kiểu tóc của bạn.",
    priceCoins: 0,
    recommendedGender: "ALL",
    accentColor: "#e2e8f0",
  },
  {
    key: "hat_santa",
    slot: "hat",
    name: "Mũ Ông Già Noel",
    description: "Mũ đỏ viền bông trắng cực hợp mùa Giáng Sinh.",
    priceCoins: 20,
    recommendedGender: "ALL",
    accentColor: "#dc2626",
  },
  {
    key: "hat_cap",
    slot: "hat",
    name: "Mũ Lưỡi Trai FBU",
    description: "Chiếc mũ thể thao năng động thêu chữ FBU.",
    priceCoins: 25,
    recommendedGender: "ALL",
    accentColor: "#2563eb",
  },
  {
    key: "hat_grad",
    slot: "hat",
    name: "Mũ Cử Nhân Danh Dự",
    description: "Biểu tượng vượt qua kỳ thi xuất sắc.",
    priceCoins: 50,
    recommendedGender: "ALL",
    accentColor: "#1e293b",
  },
  {
    key: "hat_crown",
    slot: "hat",
    name: "Vương Miện Phong Thần",
    description: "Phụ kiện vàng danh giá nhất trong cửa hàng Xu Chăm.",
    priceCoins: 80,
    recommendedGender: "ALL",
    accentColor: "#f59e0b",
  },

  // Shoes
  {
    key: "shoes_sneaker",
    slot: "shoes",
    name: "Giày Thể Thao Trắng",
    description: "Đôi giày êm nhẹ mặc định.",
    priceCoins: 0,
    recommendedGender: "ALL",
    accentColor: "#2563eb",
  },
  {
    key: "shoes_boots",
    slot: "shoes",
    name: "Ủng Mùa Đông Noel",
    description: "Ủng đỏ ấm áp viền trắng giữ ấm ngày tuyết rơi.",
    priceCoins: 20,
    recommendedGender: "ALL",
    accentColor: "#b91c1c",
  },
  {
    key: "shoes_gold",
    slot: "shoes",
    name: "Giày Ánh Kim",
    description: "Đôi giày tỏa ánh vàng nổi bật trên bục vinh danh.",
    priceCoins: 45,
    recommendedGender: "ALL",
    accentColor: "#d97706",
  },

  // Pet
  {
    key: "pet_none",
    slot: "pet",
    name: "Không Dùng Thú Cưng",
    description: "Chỉ hiển thị nhân vật chính.",
    priceCoins: 0,
    recommendedGender: "ALL",
    accentColor: "#e2e8f0",
  },
  {
    key: "pet_owl",
    slot: "pet",
    name: "Cú Thông Thái",
    description: "Chú cú nhỏ mang sách đồng hành cùng bạn mỗi ngày.",
    priceCoins: 35,
    recommendedGender: "ALL",
    accentColor: "#854d0e",
  },
  {
    key: "pet_reindeer",
    slot: "pet",
    name: "Tuần Lộc Noel",
    description: "Bạn đồng hành mũi đỏ siêu dễ thương mùa lễ hội.",
    priceCoins: 45,
    recommendedGender: "ALL",
    accentColor: "#9a3412",
  },
  {
    key: "pet_corgi",
    slot: "pet",
    name: "Cún Corgi Chăm Chỉ",
    description: "Chú cún trung thành cổ vũ bạn giữ chuỗi 100 ngày.",
    priceCoins: 60,
    recommendedGender: "ALL",
    accentColor: "#ea580c",
  },
];

export const AVATAR_ITEM_BY_KEY = new Map<string, AvatarShopItem>(
  AVATAR_SHOP_CATALOG.map((item) => [item.key, item])
);

export function getDefaultEquippedCharacter(gender: Gender = "MALE"): EquippedCharacter {
  return {
    face: "face_smile",
    hair: gender === "FEMALE" ? "hair_long" : "hair_short",
    outfit: "outfit_fbu",
    hat: "hat_none",
    shoes: "shoes_sneaker",
    pet: "pet_none",
  };
}

export function normalizeEquippedCharacter(
  raw: unknown,
  gender: Gender = "MALE"
): EquippedCharacter {
  const defaults = getDefaultEquippedCharacter(gender);
  if (!raw || typeof raw !== "object") return defaults;
  const obj = raw as Record<string, unknown>;
  const pick = (slot: AvatarSlot, fallback: string) => {
    const k = typeof obj[slot] === "string" ? (obj[slot] as string) : "";
    const found = AVATAR_ITEM_BY_KEY.get(k);
    return found && found.slot === slot ? found.key : fallback;
  };
  return {
    face: pick("face", defaults.face),
    hair: pick("hair", defaults.hair),
    outfit: pick("outfit", defaults.outfit),
    hat: pick("hat", defaults.hat),
    shoes: pick("shoes", defaults.shoes),
    pet: pick("pet", defaults.pet),
  };
}

const FEMALE_MIDDLE_RE = /(?:^|\s)thị(?:\s|$)/i;
const FEMALE_GIVEN_NAMES = new Set([
  "hoa",
  "thu",
  "thư",
  "trang",
  "linh",
  "mai",
  "lan",
  "hương",
  "thảo",
  "nhung",
  "yến",
  "quỳnh",
  "nga",
  "ngân",
  "nhi",
  "oanh",
  "phượng",
  "quyên",
  "thủy",
  "tiên",
  "trâm",
  "trinh",
  "tuyết",
  "uyên",
  "vân",
  "phương",
  "hiền",
  "hạnh",
  "kiều",
  "loan",
  "ly",
  "ngọc",
  "hà",
  "chi",
  "dung",
  "huyền",
  "diễm",
  "my",
  "nguyệt",
]);

/**
 * Xác định giới tính hiển thị của nhân vật Top 3: ưu tiên giới tính lưu trong DB
 * hoặc đồ đã tự chọn trong Cửa hàng; nếu tài khoản cũ chưa từng chỉnh avatar
 * (còn giá trị mặc định MALE), suy luận nhẹ nhàng từ tên tiếng Việt phổ biến.
 */
export function resolveDisplayGender(
  explicitGender: Gender | null | undefined,
  fullName: string,
  equippedCharacter: unknown
): Gender {
  if (explicitGender === "FEMALE") return "FEMALE";
  const hasCustomEquip =
    equippedCharacter &&
    typeof equippedCharacter === "object" &&
    Object.keys(equippedCharacter as Record<string, unknown>).length > 0;
  if (hasCustomEquip) {
    return explicitGender || "MALE";
  }

  const trimmed = fullName.trim();
  if (FEMALE_MIDDLE_RE.test(trimmed)) return "FEMALE";
  const parts = trimmed.toLowerCase().split(/\s+/);
  const given = parts[parts.length - 1] || "";
  if (FEMALE_GIVEN_NAMES.has(given)) return "FEMALE";
  return explicitGender || "MALE";
}

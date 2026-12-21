import type { Gender } from "@prisma/client";

export type AvatarSlot =
  | "hat"
  | "hair"
  | "face"
  | "outfit"
  | "shoes"
  | "pet"
  | "frame"
  | "nameEffect"
  | "profileBg";

export type ItemRarity = "COMMON" | "FINE" | "RARE" | "MYTHIC";

export type SeasonKey =
  | "CHRISTMAS"
  | "TET"
  | "HALLOWEEN"
  | "BACK_TO_SCHOOL";

export type MilestoneKey =
  | "EXAMS_ABOVE_8_10"
  | "EXAMS_ABOVE_9_5"
  | "STREAK_14_DAYS"
  | "EXAMS_COMPLETED_20"
  | "DILIGENCE_500_POINTS";

export interface EquippedCharacter {
  face: string;
  hair: string;
  outfit: string;
  hat: string;
  shoes: string;
  pet: string;
  frame: string;
  nameEffect: string;
  profileBg: string;
}

export interface AvatarShopItem {
  key: string;
  slot: AvatarSlot;
  name: string;
  description: string;
  priceCoins: number;
  rarity: ItemRarity;
  isDefault?: boolean;
  premiumOnly?: boolean;
  season?: SeasonKey;
  milestone?: MilestoneKey;
  recommendedGender?: "MALE" | "FEMALE" | "ALL";
  accentColor: string;
}

export interface MilestoneProgress {
  current: number;
  target: number;
  achieved: boolean;
  label: string;
  shortLabel: string;
  unit: string;
}

export const AVATAR_SLOT_LABELS: Record<AvatarSlot, string> = {
  hat: "Mũ & Vương miện",
  hair: "Kiểu tóc",
  face: "Khuôn mặt",
  outfit: "Trang phục",
  shoes: "Giày",
  pet: "Thú cưng đồng hành",
  frame: "Khung avatar",
  nameEffect: "Hiệu ứng tên",
  profileBg: "Nền trang cá nhân",
};

export const AVATAR_RARITY_META: Record<
  ItemRarity,
  {
    label: string;
    priceHint: string;
    badgeClass: string;
    borderClass: string;
  }
> = {
  COMMON: {
    label: "Thường",
    priceHint: "20–50 Xu",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    borderClass: "border-slate-200",
  },
  FINE: {
    label: "Đẹp",
    priceHint: "80–150 Xu",
    badgeClass: "bg-sky-100 text-sky-800 border-sky-200",
    borderClass: "border-sky-200",
  },
  RARE: {
    label: "Hiếm",
    priceHint: "200–300 Xu",
    badgeClass: "bg-purple-100 text-purple-800 border-purple-200",
    borderClass: "border-purple-200",
  },
  MYTHIC: {
    label: "Cực hiếm",
    priceHint: "Mốc học tập",
    badgeClass: "bg-amber-100 text-amber-900 border-amber-300",
    borderClass: "border-amber-300",
  },
};

export const AVATAR_SEASON_META: Record<
  SeasonKey,
  {
    label: string;
    emoji: string;
    windowLabel: string;
    startMmDd: string;
    endMmDd: string;
    badgeClass: string;
  }
> = {
  CHRISTMAS: {
    label: "Mùa Giáng Sinh",
    emoji: "🎄",
    windowLabel: "01/12 – 31/12",
    startMmDd: "12-01",
    endMmDd: "12-31",
    badgeClass: "bg-rose-100 text-rose-800 border-rose-200",
  },
  TET: {
    label: "Mùa Tết Nguyên Đán",
    emoji: "🧧",
    windowLabel: "15/01 – 28/02",
    startMmDd: "01-15",
    endMmDd: "02-28",
    badgeClass: "bg-red-100 text-red-800 border-red-200",
  },
  HALLOWEEN: {
    label: "Mùa Halloween",
    emoji: "🎃",
    windowLabel: "15/10 – 05/11",
    startMmDd: "10-15",
    endMmDd: "11-05",
    badgeClass: "bg-orange-100 text-orange-900 border-orange-200",
  },
  BACK_TO_SCHOOL: {
    label: "Mùa Khai Giảng",
    emoji: "🎒",
    windowLabel: "20/08 – 30/09",
    startMmDd: "08-20",
    endMmDd: "09-30",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
};

export const AVATAR_MILESTONE_META: Record<
  MilestoneKey,
  {
    target: number;
    label: string;
    shortLabel: string;
    unit: string;
  }
> = {
  EXAMS_ABOVE_8_10: {
    target: 10,
    label: "Đạt 10 lượt làm bài có điểm trên 8/10",
    shortLabel: "10 bài điểm > 8",
    unit: "lượt > 8đ",
  },
  EXAMS_ABOVE_9_5: {
    target: 5,
    label: "Đạt 5 lượt làm bài có điểm từ 9/10 trở lên",
    shortLabel: "5 bài điểm ≥ 9",
    unit: "lượt ≥ 9đ",
  },
  STREAK_14_DAYS: {
    target: 14,
    label: "Đạt chuỗi học tập 14 ngày liên tiếp",
    shortLabel: "Chuỗi 14 ngày",
    unit: "ngày",
  },
  EXAMS_COMPLETED_20: {
    target: 20,
    label: "Hoàn thành nộp ít nhất 20 lượt bài kiểm tra",
    shortLabel: "20 lượt hoàn thành",
    unit: "lượt bài",
  },
  DILIGENCE_500_POINTS: {
    target: 500,
    label: "Tích lũy tổng 500 Điểm Chăm học tập",
    shortLabel: "500 Điểm Chăm",
    unit: "Điểm Chăm",
  },
};

export function getCurrentVietnamMonthDay(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const mm = parts.find((p) => p.type === "month")?.value ?? "01";
  const dd = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${mm}-${dd}`;
}

export function isSeasonActive(
  season: SeasonKey,
  monthDay: string = getCurrentVietnamMonthDay()
): boolean {
  const meta = AVATAR_SEASON_META[season];
  if (meta.startMmDd <= meta.endMmDd) {
    return monthDay >= meta.startMmDd && monthDay <= meta.endMmDd;
  }
  return monthDay >= meta.startMmDd || monthDay <= meta.endMmDd;
}

export function getActiveSeasons(now: Date = new Date()): SeasonKey[] {
  const mmdd = getCurrentVietnamMonthDay(now);
  return (Object.keys(AVATAR_SEASON_META) as SeasonKey[]).filter((s) =>
    isSeasonActive(s, mmdd)
  );
}

export const AVATAR_SHOP_CATALOG: AvatarShopItem[] = [
  // ================= FACE (Khuôn mặt) =================
  {
    key: "face_smile",
    slot: "face",
    name: "Mặt Cười Tươi",
    description: "Nụ cười tự tin mặc định cho thành viên Learn on FBU.",
    priceCoins: 0,
    rarity: "COMMON",
    isDefault: true,
    recommendedGender: "ALL",
    accentColor: "#fde68a",
  },
  {
    key: "face_wink",
    slot: "face",
    name: "Nháy Mắt Tinh Nghịch",
    description: "Biểu cảm năng động giúp nhân vật nổi bật trên Bảng Phong Thần.",
    priceCoins: 10,
    rarity: "COMMON",
    recommendedGender: "ALL",
    accentColor: "#fbcfe8",
  },
  {
    key: "face_blush",
    slot: "face",
    name: "Má Hồng Đáng Yêu",
    description: "Đôi má ửng hồng tươi tắn cùng nụ cười rạng rỡ.",
    priceCoins: 30,
    rarity: "COMMON",
    recommendedGender: "ALL",
    accentColor: "#fda4af",
  },
  {
    key: "face_scholar",
    slot: "face",
    name: "Kính Tri Thức",
    description: "Cặp kính học giả thông minh chuẩn phong thái sinh viên FBU.",
    priceCoins: 20,
    rarity: "COMMON",
    recommendedGender: "ALL",
    accentColor: "#bfdbfe",
  },
  {
    key: "face_round_glasses",
    slot: "face",
    name: "Kính Tròn Cổ Điển",
    description: "Gọng kính tròn thanh lịch đậm chất mọt sách học thuật.",
    priceCoins: 45,
    rarity: "COMMON",
    recommendedGender: "ALL",
    accentColor: "#93c5fd",
  },
  {
    key: "face_star",
    slot: "face",
    name: "Ánh Sao Lấp Lánh",
    description: "Đôi mắt tỏa sáng khi chinh phục bài kiểm tra khó.",
    priceCoins: 35,
    rarity: "COMMON",
    recommendedGender: "ALL",
    accentColor: "#fef08a",
  },
  {
    key: "face_sunglasses",
    slot: "face",
    name: "Kính Râm Cực Ngầu",
    description: "Kính râm đen bóng phong thái thủ khoa cực chất.",
    priceCoins: 100,
    rarity: "FINE",
    recommendedGender: "ALL",
    accentColor: "#1e293b",
  },
  {
    key: "face_halloween_mask",
    slot: "face",
    name: "Mặt Nạ Bí Ngô",
    description: "Mặt nạ lễ hội hóa trang bí ẩn chỉ mở vào mùa Halloween.",
    priceCoins: 110,
    rarity: "FINE",
    season: "HALLOWEEN",
    recommendedGender: "ALL",
    accentColor: "#f97316",
  },
  {
    key: "face_masquerade",
    slot: "face",
    name: "Mặt Nạ Lễ Hội",
    description: "Mặt nạ dạ hội viền vàng sang trọng bậc nhất FBU.",
    priceCoins: 210,
    rarity: "RARE",
    recommendedGender: "ALL",
    accentColor: "#a855f7",
  },
  {
    key: "face_mythic_aura",
    slot: "face",
    name: "Ánh Mắt Thủ Khoa",
    description: "Đôi mắt ánh sao vàng kim cực hiếm, mở khi đạt 5 bài từ 9 điểm trở lên.",
    priceCoins: 0,
    rarity: "MYTHIC",
    milestone: "EXAMS_ABOVE_9_5",
    recommendedGender: "ALL",
    accentColor: "#f59e0b",
  },

  // ================= HAIR (Kiểu tóc) =================
  {
    key: "hair_short",
    slot: "hair",
    name: "Tóc Ngắn Gọn",
    description: "Kiểu tóc nam tính gọn gàng mặc định.",
    priceCoins: 0,
    rarity: "COMMON",
    isDefault: true,
    recommendedGender: "MALE",
    accentColor: "#1e293b",
  },
  {
    key: "hair_long",
    slot: "hair",
    name: "Tóc Dài Dịu Dàng",
    description: "Kiểu tóc nữ thướt tha mặc định.",
    priceCoins: 0,
    rarity: "COMMON",
    isDefault: true,
    recommendedGender: "FEMALE",
    accentColor: "#312e81",
  },
  {
    key: "hair_spiky",
    slot: "hair",
    name: "Tóc Sporty Cá Tính",
    description: "Tóc vuốt trẻ trung năng động phong cách thể thao.",
    priceCoins: 15,
    rarity: "COMMON",
    recommendedGender: "MALE",
    accentColor: "#0f172a",
  },
  {
    key: "hair_bob",
    slot: "hair",
    name: "Tóc Bob Hiện Đại",
    description: "Mái tóc ngắn ngang vai thanh lịch, năng động.",
    priceCoins: 15,
    rarity: "COMMON",
    recommendedGender: "FEMALE",
    accentColor: "#78350f",
  },
  {
    key: "hair_bun",
    slot: "hair",
    name: "Búi Tóc Năng Động",
    description: "Búi tóc gọn gàng phía trên đầu, rất hợp lúc ôn thi.",
    priceCoins: 40,
    rarity: "COMMON",
    recommendedGender: "ALL",
    accentColor: "#451a03",
  },
  {
    key: "hair_twin",
    slot: "hair",
    name: "Tóc Hai Bím Đáng Yêu",
    description: "Tạo hình buộc hai bên kèm nơ xinh xắn.",
    priceCoins: 25,
    rarity: "COMMON",
    recommendedGender: "FEMALE",
    accentColor: "#9d174d",
  },
  {
    key: "hair_curly",
    slot: "hair",
    name: "Tóc Xoăn Bồng Bềnh",
    description: "Mái tóc xoăn nhẹ bồng bềnh đầy sức sống.",
    priceCoins: 95,
    rarity: "FINE",
    recommendedGender: "ALL",
    accentColor: "#7c2d12",
  },
  {
    key: "hair_long_wave",
    slot: "hair",
    name: "Tóc Dài Lượn Sóng",
    description: "Mái tóc dài uốn sóng mượt mà nổi bật trên bục vinh danh.",
    priceCoins: 110,
    rarity: "FINE",
    recommendedGender: "FEMALE",
    accentColor: "#4c1d95",
  },
  {
    key: "hair_noel_snow",
    slot: "hair",
    name: "Tóc Tuyết Trắng Noel",
    description: "Mái tóc ánh bạc tuyết mùa đông giới hạn dịp Giáng Sinh.",
    priceCoins: 130,
    rarity: "FINE",
    season: "CHRISTMAS",
    recommendedGender: "ALL",
    accentColor: "#bae6fd",
  },
  {
    key: "hair_blue_dyed",
    slot: "hair",
    name: "Tóc Nhuộm Xanh Biển",
    description: "Mái tóc nhuộm xanh dương rực rỡ đầy cá tính.",
    priceCoins: 220,
    rarity: "RARE",
    recommendedGender: "ALL",
    accentColor: "#0284c7",
  },

  // ================= OUTFIT (Trang phục) =================
  {
    key: "outfit_fbu",
    slot: "outfit",
    name: "Đồng Phục Xanh FBU",
    description: "Trang phục xanh dương đặc trưng của Learn on FBU.",
    priceCoins: 0,
    rarity: "COMMON",
    isDefault: true,
    recommendedGender: "ALL",
    accentColor: "#1d4ed8",
  },
  {
    key: "outfit_casual",
    slot: "outfit",
    name: "Áo Hoodie Năng Động",
    description: "Phong cách thoải mái cho những giờ ôn thẻ chống quên.",
    priceCoins: 15,
    rarity: "COMMON",
    recommendedGender: "ALL",
    accentColor: "#0f766e",
  },
  {
    key: "outfit_hoodie_fbu",
    slot: "outfit",
    name: "Áo Hoodie FBU",
    description: "Áo hoodie xanh FBU kèm túi trước và dây rút cực chất.",
    priceCoins: 50,
    rarity: "COMMON",
    recommendedGender: "ALL",
    accentColor: "#2563eb",
  },
  {
    key: "outfit_opening_uniform",
    slot: "outfit",
    name: "Áo Sơ Mi Khai Giảng",
    description: "Sơ mi trắng cà vạt đỏ tinh khôi giới hạn mùa Khai giảng.",
    priceCoins: 95,
    rarity: "FINE",
    season: "BACK_TO_SCHOOL",
    recommendedGender: "ALL",
    accentColor: "#0ea5e9",
  },
  {
    key: "outfit_noel",
    slot: "outfit",
    name: "Áo Len Giáng Sinh",
    description: "Áo len đỏ xanh ấm áp đúng không khí Noel.",
    priceCoins: 25,
    rarity: "COMMON",
    season: "CHRISTMAS",
    recommendedGender: "ALL",
    accentColor: "#b91c1c",
  },
  {
    key: "outfit_vest",
    slot: "outfit",
    name: "Áo Vest Lịch Lãm",
    description: "Bộ vest lịch sự kết hợp sơ mi trắng và cà vạt chỉn chu.",
    priceCoins: 120,
    rarity: "FINE",
    recommendedGender: "ALL",
    accentColor: "#334155",
  },
  {
    key: "outfit_aodai",
    slot: "outfit",
    name: "Áo Dài Truyền Thống",
    description: "Tà áo dài thanh lịch mang nét đẹp văn hóa Việt Nam.",
    priceCoins: 140,
    rarity: "FINE",
    recommendedGender: "ALL",
    accentColor: "#ec4899",
  },
  {
    key: "outfit_halloween_cape",
    slot: "outfit",
    name: "Áo Choàng Halloween",
    description: "Áo choàng tím đen huyền bí giới hạn mùa Halloween.",
    priceCoins: 140,
    rarity: "FINE",
    season: "HALLOWEEN",
    recommendedGender: "ALL",
    accentColor: "#7e22ce",
  },
  {
    key: "outfit_scholar",
    slot: "outfit",
    name: "Áo Vest Thủ Khoa",
    description: "Vest sang trọng dành cho học viên top đầu.",
    priceCoins: 40,
    rarity: "COMMON",
    recommendedGender: "ALL",
    accentColor: "#312e81",
  },
  {
    key: "outfit_tet_aodai",
    slot: "outfit",
    name: "Áo Dài Tết Đỏ Mai Vàng",
    description: "Áo dài đỏ rực rỡ thêu hoa mai vàng giới hạn dịp Tết.",
    priceCoins: 230,
    rarity: "RARE",
    season: "TET",
    recommendedGender: "ALL",
    accentColor: "#dc2626",
  },
  {
    key: "outfit_graduation",
    slot: "outfit",
    name: "Áo Cử Nhân Tốt Nghiệp",
    description: "Lễ phục cử nhân trang trọng cho khoảnh khắc tốt nghiệp.",
    priceCoins: 240,
    rarity: "RARE",
    recommendedGender: "ALL",
    accentColor: "#0f172a",
  },
  {
    key: "outfit_legend_robe",
    slot: "outfit",
    name: "Áo Choàng Học Giả Huyền Thoại",
    description: "Lễ phục ánh kim đặc biệt chỉ mở khi hoàn thành 20 lượt bài.",
    priceCoins: 0,
    rarity: "MYTHIC",
    milestone: "EXAMS_COMPLETED_20",
    recommendedGender: "ALL",
    accentColor: "#f59e0b",
  },
  {
    key: "outfit_premium_royal",
    slot: "outfit",
    name: "Lễ Phục Hoàng Gia Premium",
    description: "Áo choàng nhung xanh hoàng gia viền vàng ánh kim dành riêng cho tài khoản Premium.",
    priceCoins: 220,
    rarity: "RARE",
    premiumOnly: true,
    recommendedGender: "ALL",
    accentColor: "#1e3a8a",
  },

  // ================= HAT (Mũ & Vương miện) =================
  {
    key: "hat_none",
    slot: "hat",
    name: "Không Đội Mũ",
    description: "Hiển thị nguyên vẹn kiểu tóc của bạn.",
    priceCoins: 0,
    rarity: "COMMON",
    isDefault: true,
    recommendedGender: "ALL",
    accentColor: "#e2e8f0",
  },
  {
    key: "hat_cap",
    slot: "hat",
    name: "Mũ Lưỡi Trai FBU",
    description: "Chiếc mũ thể thao năng động thêu chữ FBU.",
    priceCoins: 25,
    rarity: "COMMON",
    recommendedGender: "ALL",
    accentColor: "#2563eb",
  },
  {
    key: "hat_cat_ears",
    slot: "hat",
    name: "Mũ Tai Mèo",
    description: "Chiếc mũ len tai mèo siêu dễ thương và ấm áp.",
    priceCoins: 45,
    rarity: "COMMON",
    recommendedGender: "ALL",
    accentColor: "#f472b6",
  },
  {
    key: "hat_opening_cap",
    slot: "hat",
    name: "Mũ Cờ Khai Giảng",
    description: "Mũ xanh gắn huy hiệu sao vàng giới hạn mùa Khai giảng.",
    priceCoins: 45,
    rarity: "COMMON",
    season: "BACK_TO_SCHOOL",
    recommendedGender: "ALL",
    accentColor: "#16a34a",
  },
  {
    key: "hat_santa",
    slot: "hat",
    name: "Mũ Ông Già Noel",
    description: "Mũ đỏ viền bông trắng cực hợp mùa Giáng Sinh.",
    priceCoins: 20,
    rarity: "COMMON",
    season: "CHRISTMAS",
    recommendedGender: "ALL",
    accentColor: "#dc2626",
  },
  {
    key: "hat_tet_khan",
    slot: "hat",
    name: "Khăn Đóng Ngày Tết",
    description: "Khăn đóng gấm vàng sang trọng giới hạn dịp Tết.",
    priceCoins: 100,
    rarity: "FINE",
    season: "TET",
    recommendedGender: "ALL",
    accentColor: "#eab308",
  },
  {
    key: "hat_grad",
    slot: "hat",
    name: "Mũ Cử Nhân Danh Dự",
    description: "Biểu tượng vượt qua kỳ thi xuất sắc.",
    priceCoins: 50,
    rarity: "COMMON",
    recommendedGender: "ALL",
    accentColor: "#1e293b",
  },
  {
    key: "hat_witch",
    slot: "hat",
    name: "Mũ Phù Thủy",
    description: "Mũ chóp nhọn viền tím bí ẩn giới hạn mùa Halloween.",
    priceCoins: 115,
    rarity: "FINE",
    season: "HALLOWEEN",
    recommendedGender: "ALL",
    accentColor: "#6b21a8",
  },
  {
    key: "hat_graduation",
    slot: "hat",
    name: "Mũ Tốt Nghiệp",
    description: "Mũ vuông tốt nghiệp kèm tua rua vàng danh giá.",
    priceCoins: 130,
    rarity: "FINE",
    recommendedGender: "ALL",
    accentColor: "#0f172a",
  },
  {
    key: "hat_silver_crown",
    slot: "hat",
    name: "Vương Miện Bạc",
    description: "Vương miện bạc đính đá sapphire tinh xảo.",
    priceCoins: 230,
    rarity: "RARE",
    recommendedGender: "ALL",
    accentColor: "#94a3b8",
  },
  {
    key: "hat_crown",
    slot: "hat",
    name: "Vương Miện Phong Thần",
    description: "Phụ kiện vàng danh giá nhất trong cửa hàng Xu Chăm.",
    priceCoins: 80,
    rarity: "FINE",
    recommendedGender: "ALL",
    accentColor: "#f59e0b",
  },
  {
    key: "hat_laurel",
    slot: "hat",
    name: "Vòng Nguyệt Quế",
    description: "Biểu tượng chiến thắng cực hiếm, mở khóa khi đạt mốc 10 bài > 8 điểm.",
    priceCoins: 0,
    rarity: "MYTHIC",
    milestone: "EXAMS_ABOVE_8_10",
    recommendedGender: "ALL",
    accentColor: "#84cc16",
  },
  {
    key: "hat_premium_crown",
    slot: "hat",
    name: "Vương Miện Hoàng Kim Premium",
    description: "Vương miện vàng ròng đính đá quý dành riêng cho tài khoản Premium (đổi bằng Xu Chăm).",
    priceCoins: 180,
    rarity: "RARE",
    premiumOnly: true,
    recommendedGender: "ALL",
    accentColor: "#fbbf24",
  },

  // ================= SHOES (Giày) =================
  {
    key: "shoes_sneaker",
    slot: "shoes",
    name: "Giày Thể Thao Trắng",
    description: "Đôi giày êm nhẹ mặc định.",
    priceCoins: 0,
    rarity: "COMMON",
    isDefault: true,
    recommendedGender: "ALL",
    accentColor: "#2563eb",
  },
  {
    key: "shoes_beehive_sandal",
    slot: "shoes",
    name: "Dép Tổ Ong Huyền Thoại",
    description: "Đôi dép tổ ong huyền thoại vừa thoáng mát vừa hài hước.",
    priceCoins: 25,
    rarity: "COMMON",
    recommendedGender: "ALL",
    accentColor: "#fde047",
  },
  {
    key: "shoes_opening_white",
    slot: "shoes",
    name: "Giày Trắng Khai Giảng",
    description: "Giày trắng học đường tinh tươm giới hạn mùa Khai giảng.",
    priceCoins: 40,
    rarity: "COMMON",
    season: "BACK_TO_SCHOOL",
    recommendedGender: "ALL",
    accentColor: "#f8fafc",
  },
  {
    key: "shoes_boots",
    slot: "shoes",
    name: "Ủng Mùa Đông Noel",
    description: "Ủng đỏ ấm áp viền trắng giữ ấm ngày tuyết rơi.",
    priceCoins: 20,
    rarity: "COMMON",
    season: "CHRISTMAS",
    recommendedGender: "ALL",
    accentColor: "#b91c1c",
  },
  {
    key: "shoes_tet_brocade",
    slot: "shoes",
    name: "Hài Gấm Ngày Tết",
    description: "Đôi hài gấm đỏ thêu hoa vàng giới hạn dịp Tết.",
    priceCoins: 50,
    rarity: "COMMON",
    season: "TET",
    recommendedGender: "ALL",
    accentColor: "#dc2626",
  },
  {
    key: "shoes_glow_sneaker",
    slot: "shoes",
    name: "Giày Thể Thao Phát Sáng",
    description: "Giày thể thao đế LED neon xanh phát sáng cực nổi bật.",
    priceCoins: 140,
    rarity: "FINE",
    recommendedGender: "ALL",
    accentColor: "#06b6d4",
  },
  {
    key: "shoes_gold",
    slot: "shoes",
    name: "Giày Ánh Kim",
    description: "Đôi giày tỏa ánh vàng nổi bật trên bục vinh danh.",
    priceCoins: 45,
    rarity: "COMMON",
    recommendedGender: "ALL",
    accentColor: "#d97706",
  },
  {
    key: "shoes_mythic_wings",
    slot: "shoes",
    name: "Giày Cánh Thiên Thần",
    description: "Đôi giày ánh kim có đôi cánh nhỏ cực hiếm, mở khi đạt chuỗi học 14 ngày.",
    priceCoins: 0,
    rarity: "MYTHIC",
    milestone: "STREAK_14_DAYS",
    recommendedGender: "ALL",
    accentColor: "#fbbf24",
  },

  // ================= PET (Thú cưng đồng hành) =================
  {
    key: "pet_none",
    slot: "pet",
    name: "Không Dùng Thú Cưng",
    description: "Chỉ hiển thị nhân vật chính.",
    priceCoins: 0,
    rarity: "COMMON",
    isDefault: true,
    recommendedGender: "ALL",
    accentColor: "#e2e8f0",
  },
  {
    key: "pet_cat",
    slot: "pet",
    name: "Mèo Tam Thể",
    description: "Chú mèo đáng yêu cuộn tròn cổ vũ bạn mỗi lần làm bài.",
    priceCoins: 50,
    rarity: "COMMON",
    recommendedGender: "ALL",
    accentColor: "#fb923c",
  },
  {
    key: "pet_owl",
    slot: "pet",
    name: "Cú Thông Thái",
    description: "Chú cú nhỏ mang sách đồng hành cùng bạn mỗi ngày.",
    priceCoins: 35,
    rarity: "COMMON",
    recommendedGender: "ALL",
    accentColor: "#854d0e",
  },
  {
    key: "pet_dog",
    slot: "pet",
    name: "Chó Shiba Năng Động",
    description: "Chú chó Shiba trung thành luôn mỉm cười bên cạnh.",
    priceCoins: 95,
    rarity: "FINE",
    recommendedGender: "ALL",
    accentColor: "#f59e0b",
  },
  {
    key: "pet_barn_owl",
    slot: "pet",
    name: "Cú Mèo Mắt Vàng",
    description: "Chú cú mèo tinh anh đồng hành những đêm ôn luyện.",
    priceCoins: 110,
    rarity: "FINE",
    recommendedGender: "ALL",
    accentColor: "#a16207",
  },
  {
    key: "pet_halloween_bat",
    slot: "pet",
    name: "Dơi Bí Ngô Halloween",
    description: "Chú dơi nhỏ tinh nghịch giới hạn mùa Halloween.",
    priceCoins: 120,
    rarity: "FINE",
    season: "HALLOWEEN",
    recommendedGender: "ALL",
    accentColor: "#7c3aed",
  },
  {
    key: "pet_corgi",
    slot: "pet",
    name: "Cún Corgi Chăm Chỉ",
    description: "Chú cún trung thành cổ vũ bạn giữ chuỗi 100 ngày.",
    priceCoins: 60,
    rarity: "COMMON",
    recommendedGender: "ALL",
    accentColor: "#ea580c",
  },
  {
    key: "pet_panda",
    slot: "pet",
    name: "Gấu Trúc Mũm Mĩm",
    description: "Chú gấu trúc ôm cành trúc xanh cực đáng yêu.",
    priceCoins: 150,
    rarity: "FINE",
    recommendedGender: "ALL",
    accentColor: "#16a34a",
  },
  {
    key: "pet_reindeer",
    slot: "pet",
    name: "Tuần Lộc Noel",
    description: "Bạn đồng hành mũi đỏ siêu dễ thương mùa lễ hội.",
    priceCoins: 45,
    rarity: "COMMON",
    season: "CHRISTMAS",
    recommendedGender: "ALL",
    accentColor: "#9a3412",
  },
  {
    key: "pet_tet_lucky_cat",
    slot: "pet",
    name: "Mèo Thần Tài Tết",
    description: "Mèo vẫy tay mang lại may mắn thi cử giới hạn dịp Tết.",
    priceCoins: 250,
    rarity: "RARE",
    season: "TET",
    recommendedGender: "ALL",
    accentColor: "#ef4444",
  },
  {
    key: "pet_dragon",
    slot: "pet",
    name: "Rồng Nhỏ Lửa Xanh",
    description: "Chú rồng con quyền năng hiếm có trong cửa hàng Xu Chăm.",
    priceCoins: 290,
    rarity: "RARE",
    recommendedGender: "ALL",
    accentColor: "#06b6d4",
  },
  {
    key: "pet_phoenix",
    slot: "pet",
    name: "Phượng Hoàng Tri Thức",
    description: "Linh thú cực hiếm chỉ mở khóa khi đạt mốc 500 Điểm Chăm.",
    priceCoins: 0,
    rarity: "MYTHIC",
    milestone: "DILIGENCE_500_POINTS",
    recommendedGender: "ALL",
    accentColor: "#f97316",
  },
  {
    key: "pet_bunny",
    slot: "pet",
    name: "Thỏ Bông Cà Rốt",
    description: "Chú thỏ trắng tai dài ôm củ cà rốt giòn rụm kèm nơ hồng đáng yêu.",
    priceCoins: 75,
    rarity: "FINE",
    recommendedGender: "ALL",
    accentColor: "#f97316",
  },
  {
    key: "pet_premium_dragon",
    slot: "pet",
    name: "Rồng Vàng Hộ Mệnh Premium",
    description: "Linh thú rồng vàng bé phát sáng đồng hành độc quyền cùng tài khoản Premium.",
    priceCoins: 260,
    rarity: "MYTHIC",
    premiumOnly: true,
    recommendedGender: "ALL",
    accentColor: "#f59e0b",
  },
  {
    key: "pet_premium_bunny",
    slot: "pet",
    name: "Thỏ Hoàng Gia Nơ Vàng Premium",
    description: "Thỏ trắng hoàng gia tỏa hào quang vàng, đeo nơ vàng ánh kim và ôm cà rốt độc quyền Premium.",
    priceCoins: 230,
    rarity: "RARE",
    premiumOnly: true,
    recommendedGender: "ALL",
    accentColor: "#fbbf24",
  },

  // ================= FRAME (Khung avatar - mục mới) =================
  {
    key: "frame_none",
    slot: "frame",
    name: "Không Dùng Khung",
    description: "Hiển thị nhân vật đơn giản không viền khung.",
    priceCoins: 0,
    rarity: "COMMON",
    isDefault: true,
    recommendedGender: "ALL",
    accentColor: "#e2e8f0",
  },
  {
    key: "frame_ocean",
    slot: "frame",
    name: "Khung Sóng Xanh FBU",
    description: "Viền xanh dương thanh lịch mang dấu ấn Learn on FBU.",
    priceCoins: 35,
    rarity: "COMMON",
    recommendedGender: "ALL",
    accentColor: "#2563eb",
  },
  {
    key: "frame_opening_ribbon",
    slot: "frame",
    name: "Khung Ruy Băng Khai Giảng",
    description: "Khung xanh ngọc gắn sao vàng giới hạn mùa Khai giảng.",
    priceCoins: 85,
    rarity: "FINE",
    season: "BACK_TO_SCHOOL",
    recommendedGender: "ALL",
    accentColor: "#10b981",
  },
  {
    key: "frame_sakura",
    slot: "frame",
    name: "Khung Hoa Anh Đào",
    description: "Khung hồng phấn lãng mạn điểm hoa anh đào dịu nhẹ.",
    priceCoins: 95,
    rarity: "FINE",
    recommendedGender: "ALL",
    accentColor: "#f472b6",
  },
  {
    key: "frame_noel_wreath",
    slot: "frame",
    name: "Khung Vòng Hoa Giáng Sinh",
    description: "Khung đỏ xanh điểm bông tuyết giới hạn mùa Giáng Sinh.",
    priceCoins: 110,
    rarity: "FINE",
    season: "CHRISTMAS",
    recommendedGender: "ALL",
    accentColor: "#dc2626",
  },
  {
    key: "frame_halloween_web",
    slot: "frame",
    name: "Khung Tơ Nhện Halloween",
    description: "Khung tím cam ma mị giới hạn mùa Halloween.",
    priceCoins: 120,
    rarity: "FINE",
    season: "HALLOWEEN",
    recommendedGender: "ALL",
    accentColor: "#9333ea",
  },
  {
    key: "frame_neon",
    slot: "frame",
    name: "Khung Neon Điện Quang",
    description: "Viền phát sáng neon xanh tím nổi bật mọi lúc.",
    priceCoins: 130,
    rarity: "FINE",
    recommendedGender: "ALL",
    accentColor: "#06b6d4",
  },
  {
    key: "frame_tet_blossom",
    slot: "frame",
    name: "Khung Mai Đào Ngày Tết",
    description: "Khung đỏ viền vàng rực rỡ giới hạn dịp Tết Nguyên Đán.",
    priceCoins: 130,
    rarity: "FINE",
    season: "TET",
    recommendedGender: "ALL",
    accentColor: "#ef4444",
  },
  {
    key: "frame_gold_laurel",
    slot: "frame",
    name: "Khung Hào Quang Vàng",
    description: "Khung vàng rực rỡ danh giá trên Bảng Phong Thần.",
    priceCoins: 250,
    rarity: "RARE",
    recommendedGender: "ALL",
    accentColor: "#f59e0b",
  },
  {
    key: "frame_mythic_star",
    slot: "frame",
    name: "Khung Hoàng Kim Huyền Thoại",
    description: "Khung phát sáng cực hiếm mở khi đạt 10 bài điểm trên 8.",
    priceCoins: 0,
    rarity: "MYTHIC",
    milestone: "EXAMS_ABOVE_8_10",
    recommendedGender: "ALL",
    accentColor: "#fbbf24",
  },
  {
    key: "frame_premium_halo",
    slot: "frame",
    name: "Khung Hào Quang Hoàng Kim Premium",
    description: "Khung vàng đa tầng kết hợp vòng hào quang rực rỡ dành riêng cho tài khoản Premium.",
    priceCoins: 200,
    rarity: "MYTHIC",
    premiumOnly: true,
    recommendedGender: "ALL",
    accentColor: "#f59e0b",
  },

  // ================= NAME EFFECT (Hiệu ứng tên - mục mới) =================
  {
    key: "name_none",
    slot: "nameEffect",
    name: "Tên Mặc Định",
    description: "Hiển thị họ tên rõ nét chuẩn mặc định.",
    priceCoins: 0,
    rarity: "COMMON",
    isDefault: true,
    recommendedGender: "ALL",
    accentColor: "#0f172a",
  },
  {
    key: "name_ocean",
    slot: "nameEffect",
    name: "Chữ Xanh Đại Dương",
    description: "Tên chuyển sắc xanh dương – xanh ngọc tươi mát.",
    priceCoins: 30,
    rarity: "COMMON",
    recommendedGender: "ALL",
    accentColor: "#0284c7",
  },
  {
    key: "name_sunset",
    slot: "nameEffect",
    name: "Chữ Hoàng Hôn Cam",
    description: "Tên chuyển sắc cam – hồng ấm áp nổi bật.",
    priceCoins: 45,
    rarity: "COMMON",
    recommendedGender: "ALL",
    accentColor: "#f97316",
  },
  {
    key: "name_noel_frost",
    slot: "nameEffect",
    name: "Chữ Tuyết Giáng Sinh",
    description: "Tên ánh băng tuyết lấp lánh giới hạn mùa Giáng Sinh.",
    priceCoins: 95,
    rarity: "FINE",
    season: "CHRISTMAS",
    recommendedGender: "ALL",
    accentColor: "#38bdf8",
  },
  {
    key: "name_tet_lucky",
    slot: "nameEffect",
    name: "Chữ Tài Lộc Đỏ Vàng",
    description: "Tên đỏ son ánh vàng rực rỡ giới hạn dịp Tết.",
    priceCoins: 105,
    rarity: "FINE",
    season: "TET",
    recommendedGender: "ALL",
    accentColor: "#dc2626",
  },
  {
    key: "name_neon_glow",
    slot: "nameEffect",
    name: "Chữ Neon Phát Sáng",
    description: "Tên phát sáng ánh tím xanh hiện đại.",
    priceCoins: 110,
    rarity: "FINE",
    recommendedGender: "ALL",
    accentColor: "#8b5cf6",
  },
  {
    key: "name_gold_shimmer",
    slot: "nameEffect",
    name: "Chữ Vàng Kim Lấp Lánh",
    description: "Tên vàng kim chuyển động lấp lánh phong cách thủ khoa.",
    priceCoins: 220,
    rarity: "RARE",
    recommendedGender: "ALL",
    accentColor: "#d97706",
  },
  {
    key: "name_rainbow",
    slot: "nameEffect",
    name: "Chữ Cầu Vồng Chuyển Sắc",
    description: "Hiệu ứng cầu vồng 7 sắc chuyển động mượt mà.",
    priceCoins: 270,
    rarity: "RARE",
    recommendedGender: "ALL",
    accentColor: "#ec4899",
  },
  {
    key: "name_mythic_aurora",
    slot: "nameEffect",
    name: "Chữ Cực Quang Huyền Thoại",
    description: "Hiệu ứng cực quang cực hiếm mở khi đạt chuỗi học 14 ngày.",
    priceCoins: 0,
    rarity: "MYTHIC",
    milestone: "STREAK_14_DAYS",
    recommendedGender: "ALL",
    accentColor: "#14b8a6",
  },
  {
    key: "name_premium_gold",
    slot: "nameEffect",
    name: "Tên Ánh Kim Hoàng Gia Premium",
    description: "Hiệu ứng tên ánh kim vàng ròng kèm vương miện nổi bật dành riêng cho Premium.",
    priceCoins: 160,
    rarity: "RARE",
    premiumOnly: true,
    recommendedGender: "ALL",
    accentColor: "#eab308",
  },

  // ================= PROFILE BG (Nền trang cá nhân - mục mới) =================
  {
    key: "bg_none",
    slot: "profileBg",
    name: "Nền Trắng Thanh Lịch",
    description: "Nền sáng gọn gàng mặc định trên trang cá nhân.",
    priceCoins: 0,
    rarity: "COMMON",
    isDefault: true,
    recommendedGender: "ALL",
    accentColor: "#f8fafc",
  },
  {
    key: "bg_sky_campus",
    slot: "profileBg",
    name: "Bầu Trời Sân Trường FBU",
    description: "Nền xanh trời dịu nhẹ mang cảm giác năng động.",
    priceCoins: 40,
    rarity: "COMMON",
    recommendedGender: "ALL",
    accentColor: "#bae6fd",
  },
  {
    key: "bg_library_warm",
    slot: "profileBg",
    name: "Thư Viện Ấm Áp",
    description: "Tông vàng kem ấm áp chuẩn góc tự học thư viện.",
    priceCoins: 90,
    rarity: "FINE",
    recommendedGender: "ALL",
    accentColor: "#fde68a",
  },
  {
    key: "bg_opening_flags",
    slot: "profileBg",
    name: "Ngày Hội Khai Giảng",
    description: "Nền xanh ngọc rạng rỡ giới hạn mùa Khai giảng.",
    priceCoins: 90,
    rarity: "FINE",
    season: "BACK_TO_SCHOOL",
    recommendedGender: "ALL",
    accentColor: "#6ee7b7",
  },
  {
    key: "bg_noel_snow",
    slot: "profileBg",
    name: "Đêm Tuyết Giáng Sinh",
    description: "Nền đêm đông xanh thẫm lung linh giới hạn mùa Giáng Sinh.",
    priceCoins: 120,
    rarity: "FINE",
    season: "CHRISTMAS",
    recommendedGender: "ALL",
    accentColor: "#1e3a8a",
  },
  {
    key: "bg_halloween_moon",
    slot: "profileBg",
    name: "Đêm Trăng Halloween",
    description: "Nền tím huyền ảo dưới ánh trăng tròn giới hạn mùa Halloween.",
    priceCoins: 125,
    rarity: "FINE",
    season: "HALLOWEEN",
    recommendedGender: "ALL",
    accentColor: "#581c87",
  },
  {
    key: "bg_starry_night",
    slot: "profileBg",
    name: "Đêm Sao Ngân Hà",
    description: "Nền vũ trụ xanh tím đầy ánh sao lấp lánh.",
    priceCoins: 140,
    rarity: "FINE",
    recommendedGender: "ALL",
    accentColor: "#312e81",
  },
  {
    key: "bg_tet_fireworks",
    slot: "profileBg",
    name: "Pháo Hoa Giao Thừa",
    description: "Nền đỏ son rực sắc pháo hoa giới hạn dịp Tết Nguyên Đán.",
    priceCoins: 140,
    rarity: "FINE",
    season: "TET",
    recommendedGender: "ALL",
    accentColor: "#991b1b",
  },
  {
    key: "bg_cyber_grid",
    slot: "profileBg",
    name: "Không Gian Cyber FBU",
    description: "Nền công nghệ tương lai ánh neon xanh tím cực chất.",
    priceCoins: 240,
    rarity: "RARE",
    recommendedGender: "ALL",
    accentColor: "#0f172a",
  },
  {
    key: "bg_mythic_palace",
    slot: "profileBg",
    name: "Điện Phong Thần Huyền Thoại",
    description: "Nền hoàng kim cực hiếm mở khóa khi đạt mốc 500 Điểm Chăm.",
    priceCoins: 0,
    rarity: "MYTHIC",
    milestone: "DILIGENCE_500_POINTS",
    recommendedGender: "ALL",
    accentColor: "#b45309",
  },
  {
    key: "bg_premium_royal",
    slot: "profileBg",
    name: "Nền Điện Vàng Premium",
    description: "Phông nền đại sảnh hoàng kim sang trọng dành riêng cho hồ sơ Premium.",
    priceCoins: 240,
    rarity: "MYTHIC",
    premiumOnly: true,
    recommendedGender: "ALL",
    accentColor: "#d97706",
  },
];

export const AVATAR_ITEM_BY_KEY = new Map<string, AvatarShopItem>(
  AVATAR_SHOP_CATALOG.map((item) => [item.key, item])
);

export function isPremiumOnlyItem(itemKey: string): boolean {
  return Boolean(AVATAR_ITEM_BY_KEY.get(itemKey)?.premiumOnly);
}

export const PREMIUM_WELCOME_BONUS_COINS = 1000;

export function calculateAvatarShopCoins(params: {
  earnedFromStudyCoins: number;
  premiumBonusCoins?: number | null;
  adminBonusCoins?: number | null;
  spentVirtualCoins: number;
}): {
  studyEarnedCoins: number;
  premiumBonusCoins: number;
  adminBonusCoins: number;
  totalEarnedCoins: number;
  spentCoins: number;
  availableCoins: number;
} {
  const cleanNonNegative = (n: number | null | undefined) =>
    typeof n === "number" && Number.isFinite(n)
      ? Math.max(0, Math.floor(n))
      : 0;
  const studyEarnedCoins = cleanNonNegative(params.earnedFromStudyCoins);
  const premiumBonusCoins = cleanNonNegative(params.premiumBonusCoins);
  const adminBonusCoins = cleanNonNegative(params.adminBonusCoins);
  const spentCoins = cleanNonNegative(params.spentVirtualCoins);
  const totalEarnedCoins =
    studyEarnedCoins + premiumBonusCoins + adminBonusCoins;
  const availableCoins = Math.max(0, totalEarnedCoins - spentCoins);
  return {
    studyEarnedCoins,
    premiumBonusCoins,
    adminBonusCoins,
    totalEarnedCoins,
    spentCoins,
    availableCoins,
  };
}

export const AVATAR_FRAME_STYLES: Record<
  string,
  {
    containerClass: string;
    badge?: string;
    badgeBgClass?: string;
  }
> = {
  frame_none: { containerClass: "" },
  frame_ocean: {
    containerClass:
      "rounded-2xl border-2 border-blue-400 bg-gradient-to-b from-sky-50 to-blue-100/80 p-1.5 shadow-sm ring-2 ring-blue-200/70",
    badge: "🌊",
    badgeBgClass: "bg-blue-600 text-white",
  },
  frame_opening_ribbon: {
    containerClass:
      "rounded-2xl border-2 border-emerald-500 bg-gradient-to-b from-emerald-50 to-teal-100/80 p-1.5 shadow-sm ring-2 ring-emerald-200",
    badge: "🎒",
    badgeBgClass: "bg-emerald-600 text-white",
  },
  frame_sakura: {
    containerClass:
      "rounded-2xl border-2 border-pink-300 bg-gradient-to-b from-pink-50 to-rose-100/80 p-1.5 shadow-sm ring-2 ring-pink-200/80",
    badge: "🌸",
    badgeBgClass: "bg-pink-500 text-white",
  },
  frame_noel_wreath: {
    containerClass:
      "rounded-2xl border-2 border-red-500 bg-gradient-to-b from-red-50 via-white to-emerald-50 p-1.5 shadow-sm ring-2 ring-emerald-300/80",
    badge: "❄️",
    badgeBgClass: "bg-red-600 text-white",
  },
  frame_halloween_web: {
    containerClass:
      "rounded-2xl border-2 border-purple-500 bg-gradient-to-b from-purple-950/90 to-orange-950/80 p-1.5 shadow-md ring-2 ring-orange-400/70",
    badge: "🎃",
    badgeBgClass: "bg-orange-600 text-white",
  },
  frame_neon: {
    containerClass:
      "rounded-2xl border-2 border-cyan-400 bg-slate-900/95 p-1.5 shadow-[0_0_16px_rgba(6,182,212,0.45)] ring-2 ring-indigo-500/60",
    badge: "⚡",
    badgeBgClass: "bg-cyan-500 text-slate-950",
  },
  frame_tet_blossom: {
    containerClass:
      "rounded-2xl border-2 border-red-600 bg-gradient-to-b from-red-100 via-amber-50 to-yellow-100 p-1.5 shadow-sm ring-2 ring-amber-400",
    badge: "🧧",
    badgeBgClass: "bg-red-600 text-amber-200",
  },
  frame_gold_laurel: {
    containerClass:
      "rounded-2xl border-2 border-amber-400 bg-gradient-to-b from-amber-50 via-yellow-50 to-amber-100 p-1.5 shadow-md ring-2 ring-amber-300",
    badge: "👑",
    badgeBgClass: "bg-amber-500 text-white",
  },
  frame_mythic_star: {
    containerClass:
      "fbu-frame-mythic-glow rounded-2xl border-2 border-amber-400 bg-gradient-to-br from-amber-100 via-yellow-50 to-orange-100 p-1.5 ring-2 ring-amber-400/80",
    badge: "✦",
    badgeBgClass: "bg-gradient-to-r from-amber-500 to-orange-600 text-white",
  },
  frame_premium_halo: {
    containerClass:
      "fbu-premium-avatar-ring rounded-2xl border-[3px] border-amber-400 bg-gradient-to-br from-amber-50 via-yellow-100/90 to-orange-100 p-1.5 ring-2 ring-yellow-300",
    badge: "👑",
    badgeBgClass: "bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-600 text-amber-950",
  },
};

export const AVATAR_NAME_EFFECT_STYLES: Record<
  string,
  {
    textClass: string;
    icon?: string;
  }
> = {
  name_none: { textClass: "text-slate-900" },
  name_ocean: {
    textClass:
      "bg-gradient-to-r from-blue-700 via-sky-500 to-cyan-600 bg-clip-text text-transparent font-extrabold",
  },
  name_sunset: {
    textClass:
      "bg-gradient-to-r from-orange-600 via-rose-500 to-pink-600 bg-clip-text text-transparent font-extrabold",
  },
  name_noel_frost: {
    textClass:
      "bg-gradient-to-r from-sky-600 via-cyan-500 to-blue-700 bg-clip-text text-transparent font-extrabold",
    icon: "❄️",
  },
  name_tet_lucky: {
    textClass:
      "bg-gradient-to-r from-red-600 via-amber-500 to-red-700 bg-clip-text text-transparent font-extrabold",
    icon: "🧧",
  },
  name_neon_glow: {
    textClass: "fbu-name-neon text-indigo-700 font-extrabold",
    icon: "⚡",
  },
  name_gold_shimmer: {
    textClass:
      "fbu-text-shimmer bg-gradient-to-r from-amber-600 via-yellow-400 to-amber-700 bg-clip-text text-transparent font-black",
    icon: "✨",
  },
  name_rainbow: {
    textClass: "fbu-name-rainbow bg-clip-text text-transparent font-black",
    icon: "🌈",
  },
  name_mythic_aurora: {
    textClass: "fbu-name-aurora bg-clip-text text-transparent font-black",
    icon: "🌟",
  },
  name_premium_gold: {
    textClass: "fbu-premium-name font-black",
    icon: "👑",
  },
};

export const AVATAR_PROFILE_BG_STYLES: Record<
  string,
  {
    cardClass: string;
    isDark: boolean;
    decorEmoji?: string;
  }
> = {
  bg_none: {
    cardClass: "border-slate-200 bg-white",
    isDark: false,
  },
  bg_sky_campus: {
    cardClass:
      "border-sky-300 bg-gradient-to-br from-sky-100 via-blue-50 to-cyan-100",
    isDark: false,
    decorEmoji: "☁️",
  },
  bg_library_warm: {
    cardClass:
      "border-amber-300 bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-100",
    isDark: false,
    decorEmoji: "📚",
  },
  bg_opening_flags: {
    cardClass:
      "border-emerald-300 bg-gradient-to-br from-emerald-50 via-teal-50 to-sky-100",
    isDark: false,
    decorEmoji: "🎒",
  },
  bg_noel_snow: {
    cardClass:
      "border-sky-400/60 bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950",
    isDark: true,
    decorEmoji: "❄️",
  },
  bg_halloween_moon: {
    cardClass:
      "border-orange-500/60 bg-gradient-to-br from-purple-950 via-slate-900 to-orange-950",
    isDark: true,
    decorEmoji: "🎃",
  },
  bg_starry_night: {
    cardClass:
      "border-indigo-400/60 bg-gradient-to-br from-indigo-950 via-slate-900 to-purple-950",
    isDark: true,
    decorEmoji: "🌌",
  },
  bg_tet_fireworks: {
    cardClass:
      "border-amber-400/80 bg-gradient-to-br from-red-900 via-rose-800 to-amber-900",
    isDark: true,
    decorEmoji: "🎆",
  },
  bg_cyber_grid: {
    cardClass:
      "border-cyan-400/70 bg-gradient-to-br from-slate-950 via-cyan-950 to-indigo-950",
    isDark: true,
    decorEmoji: "💠",
  },
  bg_mythic_palace: {
    cardClass:
      "border-amber-400 bg-gradient-to-br from-amber-950 via-yellow-900 to-orange-950",
    isDark: true,
    decorEmoji: "👑",
  },
  bg_premium_royal: {
    cardClass:
      "fbu-premium-starry-snow border-amber-400 bg-gradient-to-br from-slate-950 via-amber-950 to-indigo-950 shadow-[0_12px_32px_-8px_rgba(245,158,11,0.35)]",
    isDark: true,
    decorEmoji: "👑✨",
  },
};

export const PREMIUM_DEFAULT_PROFILE_BG: {
  cardClass: string;
  isDark: boolean;
  decorEmoji?: string;
} = {
  cardClass: "fbu-premium-stage-bg fbu-premium-starry-snow border-amber-300",
  isDark: false,
  decorEmoji: "👑❄️",
};

export function getSeasonalPremiumFrameMeta(now: Date = new Date()): {
  seasonLabel: string;
  containerClass: string;
  compactContainerClass: string;
  badge: string;
  badgeBgClass: string;
} {
  const mmdd = getCurrentVietnamMonthDay(now);
  if (isSeasonActive("CHRISTMAS", mmdd)) {
    return {
      seasonLabel: "Khung vàng Giáng Sinh",
      containerClass:
        "fbu-premium-avatar-ring fbu-premium-avatar-halo rounded-2xl border-2 border-amber-400 bg-gradient-to-br from-amber-50 via-sky-50 to-emerald-50 p-1.5 shadow-md ring-2 ring-amber-300",
      compactContainerClass:
        "fbu-premium-avatar-ring rounded-xl border-2 border-amber-400 bg-gradient-to-br from-amber-50 via-sky-50 to-emerald-50 p-0.5",
      badge: "❄️",
      badgeBgClass:
        "bg-gradient-to-r from-amber-500 via-yellow-400 to-sky-400 text-slate-950",
    };
  }
  if (isSeasonActive("TET", mmdd)) {
    return {
      seasonLabel: "Khung vàng Tết",
      containerClass:
        "fbu-premium-avatar-ring fbu-premium-avatar-halo rounded-2xl border-2 border-amber-400 bg-gradient-to-br from-red-50 via-amber-50 to-yellow-100 p-1.5 shadow-md ring-2 ring-amber-300",
      compactContainerClass:
        "fbu-premium-avatar-ring rounded-xl border-2 border-amber-400 bg-gradient-to-br from-red-50 via-amber-50 to-yellow-100 p-0.5",
      badge: "🧧",
      badgeBgClass:
        "bg-gradient-to-r from-red-600 via-amber-500 to-yellow-400 text-white",
    };
  }
  if (isSeasonActive("HALLOWEEN", mmdd)) {
    return {
      seasonLabel: "Khung vàng Halloween",
      containerClass:
        "fbu-premium-avatar-ring fbu-premium-avatar-halo rounded-2xl border-2 border-amber-400 bg-gradient-to-br from-amber-50 via-orange-50 to-purple-100 p-1.5 shadow-md ring-2 ring-amber-300",
      compactContainerClass:
        "fbu-premium-avatar-ring rounded-xl border-2 border-amber-400 bg-gradient-to-br from-amber-50 via-orange-50 to-purple-100 p-0.5",
      badge: "🎃",
      badgeBgClass:
        "bg-gradient-to-r from-orange-600 via-amber-500 to-yellow-400 text-white",
    };
  }
  if (isSeasonActive("BACK_TO_SCHOOL", mmdd)) {
    return {
      seasonLabel: "Khung vàng Khai Giảng",
      containerClass:
        "fbu-premium-avatar-ring fbu-premium-avatar-halo rounded-2xl border-2 border-amber-400 bg-gradient-to-br from-emerald-50 via-amber-50 to-sky-50 p-1.5 shadow-md ring-2 ring-amber-300",
      compactContainerClass:
        "fbu-premium-avatar-ring rounded-xl border-2 border-amber-400 bg-gradient-to-br from-emerald-50 via-amber-50 to-sky-50 p-0.5",
      badge: "🎓",
      badgeBgClass:
        "bg-gradient-to-r from-emerald-600 via-amber-500 to-yellow-400 text-white",
    };
  }
  return {
    seasonLabel: "Khung vàng Hoàng Gia",
    containerClass:
      "fbu-premium-avatar-ring fbu-premium-avatar-halo rounded-2xl border-2 border-amber-400 bg-gradient-to-br from-amber-50/95 via-yellow-50/85 to-orange-100/75 p-1.5 shadow-md ring-2 ring-amber-300",
    compactContainerClass:
      "fbu-premium-avatar-ring rounded-xl border-2 border-amber-400 bg-gradient-to-br from-amber-50/95 via-yellow-50/85 to-orange-100/75 p-0.5",
    badge: "👑",
    badgeBgClass: "bg-gradient-to-r from-amber-500 to-yellow-400 text-amber-950",
  };
}

export function getDefaultEquippedCharacter(
  gender: Gender = "MALE"
): EquippedCharacter {
  return {
    face: "face_smile",
    hair: gender === "FEMALE" ? "hair_long" : "hair_short",
    outfit: "outfit_fbu",
    hat: "hat_none",
    shoes: "shoes_sneaker",
    pet: "pet_none",
    frame: "frame_none",
    nameEffect: "name_none",
    profileBg: "bg_none",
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
    frame: pick("frame", defaults.frame),
    nameEffect: pick("nameEffect", defaults.nameEffect),
    profileBg: pick("profileBg", defaults.profileBg),
  };
}

/**
 * Lọc vật phẩm Chỉ Premium khi tài khoản hiện không bật nhãn Premium,
 * và lọc vật phẩm mở theo mốc khi chưa đạt mốc & chưa được cấp/mua thực tế.
 * Không xóa dữ liệu đã lưu trong DB — chỉ trả về mặc định khi hiển thị.
 */
export function resolveEffectiveEquippedCharacter(
  raw: unknown,
  gender: Gender = "MALE",
  options?: {
    allowPremiumItems?: boolean;
    unlockedKeys?: Iterable<string>;
  }
): EquippedCharacter {
  const normalized = normalizeEquippedCharacter(raw, gender);
  const defaults = getDefaultEquippedCharacter(gender);
  const unlockedSet =
    options?.unlockedKeys !== undefined
      ? new Set(options.unlockedKeys)
      : null;

  const resolveSlot = (slot: AvatarSlot): string => {
    const key = normalized[slot];
    if (!options?.allowPremiumItems && isPremiumOnlyItem(key)) {
      return defaults[slot];
    }
    if (unlockedSet) {
      const meta = AVATAR_ITEM_BY_KEY.get(key);
      if (
        meta &&
        !meta.isDefault &&
        !(meta.priceCoins === 0 && !meta.milestone && !meta.premiumOnly) &&
        !unlockedSet.has(key)
      ) {
        return defaults[slot];
      }
    }
    return key;
  };

  return {
    face: resolveSlot("face"),
    hair: resolveSlot("hair"),
    outfit: resolveSlot("outfit"),
    hat: resolveSlot("hat"),
    shoes: resolveSlot("shoes"),
    pet: resolveSlot("pet"),
    frame: resolveSlot("frame"),
    nameEffect: resolveSlot("nameEffect"),
    profileBg: resolveSlot("profileBg"),
  };
}

export function resolveEffectiveNameEffect(
  effectKey: string | null | undefined,
  allowPremiumItems: boolean
): string {
  const key = effectKey || "name_none";
  if (!allowPremiumItems && isPremiumOnlyItem(key)) {
    return "name_none";
  }
  return key;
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

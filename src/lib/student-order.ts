/**
 * Xếp vị trí STT chuẩn `1..N` cho danh sách học sinh của một lớp:
 * - Học sinh có `studentOrder` hợp lệ trong `[1..N]` (chưa bị trùng) được đặt
 *   đúng vào vị trí #`studentOrder` để số hiển thị luôn khớp với số đã đăng ký.
 * - Các học sinh chưa đăng ký STT (hoặc STT ngoài `[1..N]` / bị trùng) sẽ được
 *   điền lần lượt theo thứ tự MSSV vào các ô trống còn lại trong `1..N`,
 *   không bao giờ bị thiếu số hoặc trùng số.
 */
function assignCanonicalClassOrder<
  T extends { username: string; studentOrder: number | null }
>(students: T[]): Array<T & { displayOrder: number }> {
  const total = students.length;
  if (total === 0) return [];

  const slots: Array<(T & { displayOrder: number }) | null> = Array(total).fill(
    null
  );
  const withValidTarget = [...students]
    .filter(
      (st) =>
        st.studentOrder !== null &&
        Number.isInteger(st.studentOrder) &&
        st.studentOrder >= 1 &&
        st.studentOrder <= total
    )
    .sort((a, b) => {
      if ((a.studentOrder ?? 0) !== (b.studentOrder ?? 0)) {
        return (a.studentOrder ?? 0) - (b.studentOrder ?? 0);
      }
      return a.username.localeCompare(b.username);
    });

  const overflowOrUnnumbered: T[] = [];
  const placedSet = new Set<T>();

  for (const st of withValidTarget) {
    const idx = (st.studentOrder ?? 1) - 1;
    if (slots[idx] === null) {
      slots[idx] = { ...st, displayOrder: idx + 1 };
      placedSet.add(st);
    } else {
      overflowOrUnnumbered.push(st);
    }
  }

  for (const st of students) {
    if (!placedSet.has(st) && !overflowOrUnnumbered.includes(st)) {
      overflowOrUnnumbered.push(st);
    }
  }

  // Đặt nhóm chưa đăng ký STT theo MSSV trước, nhóm vượt N (ví dụ #27 khi lớp chưa đủ 27 bạn) ở cuối danh sách
  overflowOrUnnumbered.sort((a, b) => {
    const aOut = a.studentOrder !== null ? a.studentOrder : -1;
    const bOut = b.studentOrder !== null ? b.studentOrder : -1;
    if (aOut >= 0 && bOut >= 0 && aOut !== bOut) return aOut - bOut;
    if (aOut >= 0 && bOut < 0) return 1;
    if (aOut < 0 && bOut >= 0) return -1;
    return a.username.localeCompare(b.username);
  });

  let fillCursor = 0;
  for (let i = 0; i < total; i++) {
    if (slots[i] === null) {
      const next = overflowOrUnnumbered[fillCursor++];
      if (next) {
        slots[i] = { ...next, displayOrder: i + 1 };
      }
    }
  }

  return slots.filter(
    (item): item is T & { displayOrder: number } => item !== null
  );
}

export function sortClassStudents<
  T extends { username: string; studentOrder: number | null }
>(students: T[]): T[] {
  return assignCanonicalClassOrder(students).map((st) => {
    const copy = { ...st } as Partial<typeof st>;
    delete (copy as { displayOrder?: number }).displayOrder;
    return copy as unknown as T;
  });
}

/**
 * Gán STT hiển thị liên tục 1..N cho từng dòng trong lớp đã sắp xếp (`L12`),
 * khớp chính xác `studentOrder` của sinh viên đã đăng ký khi nằm trong `1..N`.
 */
export function withDisplayOrders<
  T extends { username: string; studentOrder: number | null }
>(students: T[]): Array<T & { displayOrder: number }> {
  return assignCanonicalClassOrder(students);
}

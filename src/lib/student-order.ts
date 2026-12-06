export function sortClassStudents<
  T extends { username: string; studentOrder: number | null }
>(students: T[]): T[] {
  return [...students].sort((a, b) => {
    if (a.studentOrder !== null && b.studentOrder !== null) {
      if (a.studentOrder !== b.studentOrder) {
        return a.studentOrder - b.studentOrder;
      }
      return a.username.localeCompare(b.username);
    }
    if (a.studentOrder !== null) return -1;
    if (b.studentOrder !== null) return 1;
    return a.username.localeCompare(b.username);
  });
}

/**
 * Gán STT hiển thị cho từng dòng trong lớp đã sắp xếp:
 * ưu tiên STT do sinh viên/giáo viên nhập, các dòng chưa có STT tự đánh tiếp nối không trùng.
 */
export function withDisplayOrders<
  T extends { username: string; studentOrder: number | null }
>(students: T[]): Array<T & { displayOrder: number }> {
  const sorted = sortClassStudents(students);
  const reserved = new Set<number>();
  for (const s of sorted) {
    if (s.studentOrder !== null) reserved.add(s.studentOrder);
  }

  let cursor = 0;
  return sorted.map((st) => {
    if (st.studentOrder !== null) {
      cursor = Math.max(cursor, st.studentOrder);
      return { ...st, displayOrder: st.studentOrder };
    }
    cursor += 1;
    while (reserved.has(cursor)) {
      cursor += 1;
    }
    reserved.add(cursor);
    return { ...st, displayOrder: cursor };
  });
}

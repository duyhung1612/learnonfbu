export function sortClassStudents<
  T extends { username: string; studentOrder: number | null }
>(students: T[]): T[] {
  const byUsername = [...students].sort((a, b) =>
    a.username.localeCompare(b.username)
  );
  const rankMap = new Map<string, number>();
  byUsername.forEach((st, idx) => {
    rankMap.set(st.username, idx + 1);
  });

  return [...students].sort((a, b) => {
    const keyA =
      a.studentOrder !== null
        ? a.studentOrder - 0.5
        : (rankMap.get(a.username) ?? Number.MAX_SAFE_INTEGER);
    const keyB =
      b.studentOrder !== null
        ? b.studentOrder - 0.5
        : (rankMap.get(b.username) ?? Number.MAX_SAFE_INTEGER);
    if (keyA !== keyB) return keyA - keyB;
    return a.username.localeCompare(b.username);
  });
}

/**
 * Gán STT hiển thị liên tục 1..N cho từng dòng trong lớp đã sắp xếp (`L12`),
 * tránh nhảy cóc khi chỉ một vài sinh viên tự nhập STT lúc đăng ký.
 */
export function withDisplayOrders<
  T extends { username: string; studentOrder: number | null }
>(students: T[]): Array<T & { displayOrder: number }> {
  return sortClassStudents(students).map((st, idx) => ({
    ...st,
    displayOrder: idx + 1,
  }));
}

/**
 * Giữ nguyên thứ tự danh sách sinh viên và giữ nguyên chính xác `studentOrder`
 * mà người dùng đã nhập (không tự sắp xếp lại theo STT, không xóa trùng,
 * không ghi đè thành 1..N).
 */
export function sortClassStudents<
  T extends { username: string; studentOrder: number | null }
>(students: T[]): T[] {
  return [...students];
}

/**
 * Giữ nguyên danh sách và gán `displayOrder = studentOrder` đúng số người dùng
 * đã nhập (trả về `null` nếu sinh viên chưa nhập STT).
 */
export function withDisplayOrders<
  T extends { username: string; studentOrder: number | null }
>(students: T[]): Array<T & { displayOrder: number | null }> {
  return students.map((st) => ({
    ...st,
    displayOrder: st.studentOrder ?? null,
  }));
}

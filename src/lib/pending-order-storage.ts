export const SAVED_ORDER_STORAGE_KEY = "fbu_pending_material_order_v1";
export const SAVED_ORDER_TTL_MS = 24 * 60 * 60 * 1000;

export interface PendingOrderOwnerInput {
  username?: string | null;
  studentCode?: string | null;
  email?: string | null;
  fullName?: string | null;
}

export function resolvePendingOrderOwnerKey(
  buyer?: PendingOrderOwnerInput | null
): string {
  if (!buyer) return "";
  const raw =
    buyer.username ||
    buyer.studentCode ||
    buyer.email ||
    buyer.fullName ||
    "";
  return raw.trim().toLowerCase();
}

export function clearSavedPendingOrderStorage(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SAVED_ORDER_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function writeSavedPendingOrder<T>(
  ownerKey: string,
  order: T
): boolean {
  if (typeof window === "undefined" || !ownerKey) return false;
  try {
    window.localStorage.setItem(
      SAVED_ORDER_STORAGE_KEY,
      JSON.stringify({
        savedAt: Date.now(),
        ownerKey,
        order,
      })
    );
    return true;
  } catch {
    return false;
  }
}

export function readSavedPendingOrder<
  T extends { orderCode?: string; statusToken?: string },
>(expectedOwnerKey: string): T | null {
  if (typeof window === "undefined" || !expectedOwnerKey) return null;
  try {
    const raw = window.localStorage.getItem(SAVED_ORDER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      savedAt?: number;
      ownerKey?: string;
      order?: T;
    };
    if (
      !parsed?.order?.orderCode ||
      !parsed?.order?.statusToken ||
      !parsed?.savedAt ||
      !parsed?.ownerKey ||
      parsed.ownerKey !== expectedOwnerKey ||
      Date.now() - parsed.savedAt > SAVED_ORDER_TTL_MS
    ) {
      clearSavedPendingOrderStorage();
      return null;
    }
    return parsed.order;
  } catch {
    clearSavedPendingOrderStorage();
    return null;
  }
}

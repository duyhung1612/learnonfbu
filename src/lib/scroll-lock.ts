"use client";

import { type RefObject, useEffect, useRef } from "react";

interface ScrollLockEntry {
  id: number;
  getContainer: () => HTMLElement | null;
  onEscape?: () => void;
}

interface SavedStyles {
  htmlOverflow: string;
  htmlOverscrollBehavior: string;
  htmlScrollBehavior: string;
  htmlScrollbarComp: string;
  bodyOverscrollBehavior: string;
  bodyPaddingRight: string;
  scrollX: number;
  scrollY: number;
}

const PORTAL_ALLOW_SELECTOR =
  '.fbu-select-menu[role="listbox"], [data-user-action-menu="true"], [data-scroll-lock-allow="true"]';

const SCROLL_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  " ",
  "Spacebar",
]);

let nextLockId = 1;
const lockStack: ScrollLockEntry[] = [];
let savedStyles: SavedStyles | null = null;
let listenersAttached = false;
let lastTouchX = 0;
let lastTouchY = 0;

function emitModalState() {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  const count = lockStack.length;
  if (count > 0) {
    document.body.dataset.fbuModalCount = String(count);
  } else {
    delete document.body.dataset.fbuModalCount;
  }
  window.dispatchEvent(
    new CustomEvent("fbu-modal-state-change", { detail: { count } })
  );
}

function getAllowedRootForTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const portalRoot = target.closest<HTMLElement>(PORTAL_ALLOW_SELECTOR);
  if (portalRoot) return portalRoot;

  const topEntry = lockStack[lockStack.length - 1];
  const container = topEntry?.getContainer() ?? null;
  if (container && container.contains(target)) {
    return container;
  }
  return null;
}

function isScrollableAxis(
  el: HTMLElement,
  axis: "y" | "x"
): boolean {
  const style = window.getComputedStyle(el);
  const overflow = axis === "y" ? style.overflowY : style.overflowX;
  if (overflow !== "auto" && overflow !== "scroll" && overflow !== "overlay") {
    return false;
  }
  if (axis === "y") {
    return el.scrollHeight > el.clientHeight + 1;
  }
  return el.scrollWidth > el.clientWidth + 1;
}

function canScrollInDirection(
  el: HTMLElement,
  axis: "y" | "x",
  delta: number
): boolean {
  if (delta === 0) return false;
  if (axis === "y") {
    return delta < 0
      ? el.scrollTop > 0
      : el.scrollTop + el.clientHeight < el.scrollHeight - 1;
  }
  return delta < 0
    ? el.scrollLeft > 0
    : el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
}

function hasScrollableRoom(
  target: EventTarget | null,
  deltaX: number,
  deltaY: number
): boolean {
  const root = getAllowedRootForTarget(target);
  if (!root || !(target instanceof Element)) return false;

  const primaryAxis: "y" | "x" =
    Math.abs(deltaY) >= Math.abs(deltaX) ? "y" : "x";
  const primaryDelta = primaryAxis === "y" ? deltaY : deltaX;
  const secondaryAxis: "y" | "x" = primaryAxis === "y" ? "x" : "y";
  const secondaryDelta = secondaryAxis === "y" ? deltaY : deltaX;

  let cur: HTMLElement | null =
    target instanceof HTMLElement ? target : target.parentElement;

  while (cur) {
    if (isScrollableAxis(cur, primaryAxis)) {
      if (canScrollInDirection(cur, primaryAxis, primaryDelta)) {
        return true;
      }
      const style = window.getComputedStyle(cur);
      const overscroll =
        primaryAxis === "y"
          ? style.overscrollBehaviorY
          : style.overscrollBehaviorX;
      if (overscroll === "contain" || overscroll === "none") {
        return false;
      }
    }
    if (
      Math.abs(secondaryDelta) > 0 &&
      isScrollableAxis(cur, secondaryAxis) &&
      canScrollInDirection(cur, secondaryAxis, secondaryDelta)
    ) {
      return true;
    }
    if (cur === root) break;
    cur = cur.parentElement;
  }

  return false;
}

function handleTouchStart(e: TouchEvent) {
  if (lockStack.length === 0 || e.touches.length !== 1) return;
  lastTouchX = e.touches[0].clientX;
  lastTouchY = e.touches[0].clientY;
}

function handleWheel(e: WheelEvent) {
  if (lockStack.length === 0 || e.ctrlKey) return;
  if (!hasScrollableRoom(e.target, e.deltaX, e.deltaY)) {
    if (e.cancelable) e.preventDefault();
  }
}

function handleTouchMove(e: TouchEvent) {
  if (lockStack.length === 0 || e.touches.length !== 1) return;
  const target = e.target;
  if (target instanceof HTMLInputElement && target.type === "range") {
    return;
  }
  const touch = e.touches[0];
  const deltaX = lastTouchX - touch.clientX;
  const deltaY = lastTouchY - touch.clientY;
  lastTouchX = touch.clientX;
  lastTouchY = touch.clientY;

  if (deltaX === 0 && deltaY === 0) return;
  if (!hasScrollableRoom(target, deltaX, deltaY)) {
    if (e.cancelable) e.preventDefault();
  }
}

function isEditableOrNavigableControl(
  target: EventTarget | null,
  key: string
): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  ) {
    return true;
  }
  if (
    target.closest(
      '[role="listbox"], [role="option"], [role="menu"], [role="menuitem"], [role="combobox"], [role="textbox"], [contenteditable="true"]'
    )
  ) {
    return true;
  }
  if (key === " " || key === "Spacebar") {
    if (
      tag === "BUTTON" ||
      tag === "A" ||
      tag === "SUMMARY" ||
      target.closest(
        'button, a[href], summary, [role="button"], [role="switch"], [role="checkbox"], [role="radio"]'
      )
    ) {
      return true;
    }
  }
  return false;
}

function handleKeyDown(e: KeyboardEvent) {
  if (lockStack.length === 0) return;

  const topEntry = lockStack[lockStack.length - 1];
  if (e.key === "Escape") {
    if (topEntry?.onEscape) {
      e.preventDefault();
      e.stopPropagation();
      topEntry.onEscape();
    }
    return;
  }

  if (!SCROLL_KEYS.has(e.key) || e.ctrlKey || e.metaKey || e.altKey) {
    return;
  }
  if (isEditableOrNavigableControl(e.target, e.key)) {
    return;
  }

  const down =
    e.key === "ArrowDown" ||
    e.key === "PageDown" ||
    e.key === "End" ||
    e.key === " " ||
    e.key === "Spacebar";
  const deltaY = down ? 1 : -1;

  if (!hasScrollableRoom(e.target, 0, deltaY)) {
    if (e.cancelable) e.preventDefault();
  }
}

function attachListeners() {
  if (listenersAttached || typeof document === "undefined") return;
  document.addEventListener("touchstart", handleTouchStart, {
    passive: true,
    capture: true,
  });
  document.addEventListener("wheel", handleWheel, {
    passive: false,
    capture: true,
  });
  document.addEventListener("touchmove", handleTouchMove, {
    passive: false,
    capture: true,
  });
  document.addEventListener("keydown", handleKeyDown, false);
  listenersAttached = true;
}

function detachListeners() {
  if (!listenersAttached || typeof document === "undefined") return;
  document.removeEventListener("touchstart", handleTouchStart, {
    capture: true,
  });
  document.removeEventListener("wheel", handleWheel, {
    capture: true,
  });
  document.removeEventListener("touchmove", handleTouchMove, {
    capture: true,
  });
  document.removeEventListener("keydown", handleKeyDown, false);
  listenersAttached = false;
}

function applyRootLock() {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  const html = document.documentElement;
  const body = document.body;
  const scrollbarWidth = Math.max(0, window.innerWidth - html.clientWidth);
  const computedBodyPaddingRight =
    Number.parseFloat(window.getComputedStyle(body).paddingRight) || 0;

  savedStyles = {
    htmlOverflow: html.style.overflow,
    htmlOverscrollBehavior: html.style.overscrollBehavior,
    htmlScrollBehavior: html.style.scrollBehavior,
    htmlScrollbarComp: html.style.getPropertyValue("--fbu-scrollbar-comp"),
    bodyOverscrollBehavior: body.style.overscrollBehavior,
    bodyPaddingRight: body.style.paddingRight,
    scrollX: window.scrollX,
    scrollY: window.scrollY,
  };

  html.style.overflow = "hidden";
  html.style.overscrollBehavior = "none";
  // Không đặt overflow: hidden lên body để tránh biến body thành scroll container làm thanh header sticky nhảy lên trên khi đang cuộn giữa trang.
  body.style.overscrollBehavior = "none";
  if (scrollbarWidth > 0) {
    body.style.paddingRight = `${computedBodyPaddingRight + scrollbarWidth}px`;
    html.style.setProperty("--fbu-scrollbar-comp", `${scrollbarWidth}px`);
  }

  attachListeners();
}

function releaseRootLock() {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  detachListeners();

  const html = document.documentElement;
  const body = document.body;
  const snapshot = savedStyles;
  savedStyles = null;

  if (!snapshot) return;

  html.style.scrollBehavior = "auto";
  html.style.overflow = snapshot.htmlOverflow;
  html.style.overscrollBehavior = snapshot.htmlOverscrollBehavior;
  if (snapshot.htmlScrollbarComp) {
    html.style.setProperty("--fbu-scrollbar-comp", snapshot.htmlScrollbarComp);
  } else {
    html.style.removeProperty("--fbu-scrollbar-comp");
  }
  body.style.overscrollBehavior = snapshot.bodyOverscrollBehavior;
  body.style.paddingRight = snapshot.bodyPaddingRight;

  if (
    Math.abs(window.scrollY - snapshot.scrollY) > 0.5 ||
    Math.abs(window.scrollX - snapshot.scrollX) > 0.5
  ) {
    window.scrollTo({
      top: snapshot.scrollY,
      left: snapshot.scrollX,
      behavior: "instant" as ScrollBehavior,
    });
  }

  window.requestAnimationFrame(() => {
    if (lockStack.length === 0) {
      html.style.scrollBehavior = snapshot.htmlScrollBehavior;
    }
  });
}

export function acquireScrollLock(entry: {
  getContainer: () => HTMLElement | null;
  onEscape?: () => void;
}): () => void {
  const id = nextLockId++;
  const wasEmpty = lockStack.length === 0;
  const record: ScrollLockEntry = {
    id,
    getContainer: entry.getContainer,
    onEscape: entry.onEscape,
  };
  lockStack.push(record);
  if (wasEmpty) {
    applyRootLock();
  }
  emitModalState();

  let released = false;
  return () => {
    if (released) return;
    released = true;
    const idx = lockStack.findIndex((item) => item.id === id);
    if (idx !== -1) {
      lockStack.splice(idx, 1);
    }
    if (lockStack.length === 0) {
      releaseRootLock();
    }
    emitModalState();
  };
}

export function useScrollLock(
  active: boolean,
  options?: {
    containerRef?: RefObject<HTMLElement | null>;
    onEscape?: () => void;
  }
) {
  const containerRef = options?.containerRef;
  const onEscapeRef = useRef<(() => void) | undefined>(options?.onEscape);

  useEffect(() => {
    onEscapeRef.current = options?.onEscape;
  }, [options?.onEscape]);

  useEffect(() => {
    if (!active || typeof document === "undefined") return;
    return acquireScrollLock({
      getContainer: () => containerRef?.current ?? null,
      onEscape: () => {
        onEscapeRef.current?.();
      },
    });
  }, [active, containerRef]);
}

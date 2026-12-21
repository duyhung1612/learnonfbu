import type { PetLocomotionProfile } from "./pet-sprites";

export interface AvoidRect {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: "button" | "text" | "safezone";
  weight: number;
}

export type PetBehaviorPhase = "moving" | "decelerating" | "pausing" | "turning";

export interface PetMotionBounds {
  vw: number;
  vh: number;
  size: number;
  isMobile: boolean;
  isTimedExamPage: boolean;
  hasBottomNav?: boolean;
  bottomInset?: number;
}

export interface PetMotionState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  speedRatio: number;
  targetX: number;
  targetY: number;
  facing: 1 | -1;
  targetFacing: 1 | -1;
  visualScaleX: number;
  turnProgress: number;
  turnFrom: 1 | -1;
  phase: PetBehaviorPhase;
  phaseTimer: number;
  gaitPhase: number;
  idleTime: number;
  lookAroundOffset: number;
  lookAroundTarget: number;
  lookAroundTimer: number;
  blinkTimer: number;
  isBlinking: boolean;
  settleTimer: number;
  /** Hướng di chuyển mặc định (1: phải, -1: trái). Khi lật sang facing khác luôn có 1 pha turning mượt. */
  stepsSincePause: number;
}

export interface PetPartTransform {
  tx: number;
  ty: number;
  rot: number;
  sx?: number;
  sy?: number;
}

export interface PetRigPose {
  visualScaleX: number;
  rootLeanDeg: number;
  shadow: { sx: number; sy: number; opacity: number };
  body: PetPartTransform;
  head: PetPartTransform;
  leftEar: PetPartTransform;
  rightEar: PetPartTransform;
  tail: PetPartTransform;
  leftWing: PetPartTransform;
  rightWing: PetPartTransform;
  leftLeg: PetPartTransform;
  rightLeg: PetPartTransform;
  eyes: { tx: number; ty: number; blinkScaleY: number };
  faceShiftX: number;
}

const TURN_DURATION_SEC = 0.28;
const VIEWPORT_PAD_DESKTOP = 14;
const VIEWPORT_PAD_MOBILE = 12;
const TOP_SAFE_Y = 76;

function clamp(val: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(val, min), max);
}

function easeInOutSine(t: number): number {
  const ct = clamp(t, 0, 1);
  return -(Math.cos(Math.PI * ct) - 1) / 2;
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export function getMobileBottomNavReservePx(
  vw: number,
  isTimedExamPage = false
): number {
  if (vw >= 1024 || isTimedExamPage) return 0;
  if (typeof document !== "undefined") {
    const nav = document.querySelector<HTMLElement>(
      '[data-testid="mobile-bottom-nav"]'
    );
    if (nav) {
      const rect = nav.getBoundingClientRect();
      if (rect.height > 0 && rect.top < window.innerHeight) {
        return Math.max(76, Math.ceil(window.innerHeight - rect.top) + 12);
      }
    }
  }
  return 80;
}

export function getAllowedWalkBounds(
  bounds: PetMotionBounds,
  kind: PetLocomotionProfile["kind"]
): { minX: number; maxX: number; minY: number; maxY: number } {
  const padX = bounds.isMobile ? VIEWPORT_PAD_MOBILE : VIEWPORT_PAD_DESKTOP;
  const hasBottomNav =
    bounds.hasBottomNav ?? (bounds.vw < 1024 && !bounds.isTimedExamPage);
  const bottomPad =
    bounds.bottomInset ?? (hasBottomNav ? 80 : bounds.isMobile ? 12 : 14);
  const minX = padX;
  const maxX = Math.max(minX + 36, bounds.vw - bounds.size - padX);
  const floorY = Math.max(TOP_SAFE_Y, bounds.vh - bounds.size - bottomPad);

  if (bounds.isTimedExamPage) {
    const examMaxX = Math.max(
      minX + 36,
      Math.min(maxX, bounds.isMobile ? bounds.vw - bounds.size - 148 : Math.round(bounds.vw * 0.34))
    );
    return {
      minX,
      maxX: examMaxX,
      minY: Math.max(TOP_SAFE_Y, floorY - (kind === "fly" ? 44 : 8)),
      maxY: floorY,
    };
  }

  if (kind === "fly" || kind === "swim") {
    // Giữ thú cưng bay/bơi gọn ở dải thấp phía dưới màn hình, không che nội dung, tiêu đề hay nút Chia sẻ
    const flyBandHeight = bounds.isMobile ? 22 : 34;
    return {
      minX,
      maxX,
      minY: Math.max(TOP_SAFE_Y + 12, floorY - flyBandHeight),
      maxY: floorY,
    };
  }

  // Loài đi bộ / nhảy / bò di chuyển sát dải nền phía dưới màn hình
  const walkBandHeight = bounds.isMobile ? 16 : 24;
  return {
    minX,
    maxX,
    minY: Math.max(TOP_SAFE_Y, floorY - walkBandHeight),
    maxY: floorY,
  };
}

/**
 * Quét các vùng nút bấm quan trọng và vùng chữ đang hiển thị trên màn hình
 * để thú cưng chủ động né, không giẫm hoặc đi xuyên qua chữ/nút.
 */
export function scanPageAvoidRects(vw: number, vh: number): AvoidRect[] {
  const rects: AvoidRect[] = [];
  const bottomReserve = getMobileBottomNavReservePx(vw, false);

  if (bottomReserve > 0) {
    // Thanh điều hướng cố định phía dưới trên điện thoại/máy tính bảng
    rects.push({
      x: 0,
      y: Math.max(0, vh - bottomReserve),
      w: vw,
      h: bottomReserve,
      kind: "safezone",
      weight: 6,
    });
    // Vùng góc dưới phải dành cho nút CSKH nổi nằm phía trên thanh dưới
    rects.push({
      x: Math.max(0, vw - 155),
      y: Math.max(0, vh - bottomReserve - 84),
      w: 155,
      h: 84,
      kind: "safezone",
      weight: 4.5,
    });
  } else {
    // Vùng góc dưới phải dành cho nút CSKH nổi
    rects.push({
      x: Math.max(0, vw - 165),
      y: Math.max(0, vh - 120),
      w: 165,
      h: 120,
      kind: "safezone",
      weight: 4.5,
    });
  }

  // Thanh header trên cùng
  rects.push({
    x: 0,
    y: 0,
    w: vw,
    h: TOP_SAFE_Y,
    kind: "safezone",
    weight: 5,
  });

  if (typeof document === "undefined") {
    return rects;
  }

  // Quét đủ vùng dải dưới màn hình bao gồm cả nút bánh răng phía trên/cạnh thú cưng
  const scanTopY = Math.max(
    TOP_SAFE_Y,
    vh - (bottomReserve > 0 ? bottomReserve + 260 : 280)
  );

  const pushIfVisible = (
    el: Element,
    kind: AvoidRect["kind"],
    weight: number,
    pad = 4
  ) => {
    if (el.closest('[data-testid="global-floating-pet"]')) return;
    if (el.closest('[data-pet-control="true"]')) return;

    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) return;
    if (r.bottom < scanTopY || r.top > vh || r.right < 0 || r.left > vw) return;

    const htmlEl = el as HTMLElement;
    if (htmlEl.offsetParent === null && htmlEl.tagName !== "BODY") {
      const style = window.getComputedStyle(htmlEl);
      if (style.display === "none" || style.visibility === "hidden" || style.position !== "fixed") {
        return;
      }
    }

    const tag = el.tagName;
    const isTablePart = tag === "TABLE" || tag === "THEAD" || tag === "TBODY" || tag === "TR";
    if (!isTablePart && r.width > vw * 0.9 && r.height > vh * 0.55) return;

    rects.push({
      x: r.left - pad,
      y: r.top - pad,
      w: r.width + pad * 2,
      h: r.height + pad * 2,
      kind,
      weight,
    });
  };

  const interactiveEls = document.querySelectorAll(
    'button, a[href], input, select, textarea, summary, [role="button"], [role="tab"], [role="switch"], [role="menu"], [role="menuitem"], [role="dialog"], .fbu-popover, [data-pet-avoid="true"], [data-pagination-bar="true"], [data-testid="cskh-floating-widget"]'
  );
  for (let i = 0; i < interactiveEls.length && rects.length < 360; i++) {
    pushIfVisible(interactiveEls[i], "button", 4.8, 8);
  }

  const textEls = document.querySelectorAll(
    'table, td, th, h1, h2, h3, h4, p, li, label, strong, small, pre, code, figcaption, footer, span.rounded-full, span.rounded-md, span.rounded-lg, div.inline-flex'
  );
  for (let i = 0; i < textEls.length && rects.length < 660; i++) {
    const el = textEls[i];
    if (el.tagName !== "TABLE" && (!el.textContent || !el.textContent.trim())) continue;
    pushIfVisible(el, "text", el.tagName === "TABLE" ? 4.4 : 3.5, 6);
  }

  return rects;
}

const INTERACTIVE_HIT_SELECTOR =
  'button, a[href], input, select, textarea, label, summary, [role="button"], [role="tab"], [role="switch"], [role="menuitem"], [role="dialog"], th, td, h1, h2, h3, h4, [data-pet-avoid="true"], [data-pagination-bar="true"], [data-testid="cskh-floating-widget"]';

function rectIntersectsRect(
  a: { x: number; y: number; w: number; h: number },
  b: { left: number; top: number; right: number; bottom: number }
): boolean {
  return (
    a.x < b.right &&
    a.x + a.w > b.left &&
    a.y < b.bottom &&
    a.y + a.h > b.top
  );
}

function hasDirectTextIntersectingRect(
  el: Element,
  rect: { x: number; y: number; w: number; h: number }
): boolean {
  const doc = el.ownerDocument;
  if (!doc || !el.childNodes || el.childNodes.length === 0) return false;
  for (let i = 0; i < el.childNodes.length; i++) {
    const node = el.childNodes[i];
    if (node.nodeType !== 3 || !node.textContent || !node.textContent.trim()) {
      continue;
    }
    try {
      const range = doc.createRange();
      range.selectNodeContents(node);
      const clientRects = range.getClientRects();
      for (let j = 0; j < clientRects.length; j++) {
        const cr = clientRects[j];
        if (cr.width > 0.5 && cr.height > 0.5 && rectIntersectsRect(rect, cr)) {
          return true;
        }
      }
    } catch {
      // Bỏ qua nếu Range không khả dụng
    }
  }
  return false;
}

/**
 * Kiểm tra va chạm trực tiếp bằng elementsFromPoint (không giới hạn số node DOM,
 * hoạt động chính xác với cả bảng cuộn lồng nhau, thẻ dữ liệu dài, nhãn form như "Ngày giờ kết thúc").
 */
export function doesRectHitPageContent(
  rect: {
    x: number;
    y: number;
    w: number;
    h: number;
  },
  options?: { ignoreSelfSelector?: string }
): boolean {
  if (
    typeof document === "undefined" ||
    typeof document.elementsFromPoint !== "function"
  ) {
    return false;
  }
  const vw = window.innerWidth || 0;
  const vh = window.innerHeight || 0;
  if (vw <= 0 || vh <= 0 || rect.w <= 0 || rect.h <= 0) return false;

  const xs = (rect.w >= 80 ? [0.06, 0.28, 0.5, 0.72, 0.94] : [0.15, 0.5, 0.85]).map(
    (t) => Math.min(vw - 1, Math.max(0, Math.round(rect.x + rect.w * t)))
  );
  const ys = [0.15, 0.5, 0.85].map((t) =>
    Math.min(vh - 1, Math.max(0, Math.round(rect.y + rect.h * t)))
  );

  const visited = new Set<Element>();
  for (let xi = 0; xi < xs.length; xi++) {
    for (let yi = 0; yi < ys.length; yi++) {
      const stack = document.elementsFromPoint(xs[xi], ys[yi]);
      for (let si = 0; si < stack.length; si++) {
        const el = stack[si];
        if (visited.has(el)) continue;
        visited.add(el);

        const tag = el.tagName;
        if (tag === "HTML" || tag === "BODY" || tag === "MAIN") continue;
        if (el.closest('[data-testid="global-floating-pet"]')) continue;
        if (el.closest('[data-pet-control="true"]')) continue;
        if (
          options?.ignoreSelfSelector &&
          el.closest(options.ignoreSelfSelector)
        ) {
          continue;
        }
        if (el.closest('[aria-hidden="true"]')) continue;

        const htmlEl = el as HTMLElement;
        const style = window.getComputedStyle(htmlEl);
        if (
          style.visibility === "hidden" ||
          style.display === "none" ||
          Number(style.opacity || "1") < 0.08
        ) {
          continue;
        }
        // Bỏ qua lớp phủ trang trí không tương tác (tuyết rơi, nền gradient)
        if (style.pointerEvents === "none" && !el.matches(INTERACTIVE_HIT_SELECTOR)) {
          if (hasDirectTextIntersectingRect(el, rect)) return true;
          continue;
        }

        if (el.matches(INTERACTIVE_HIT_SELECTOR)) {
          const r = el.getBoundingClientRect();
          if (r.width > 1 && r.height > 1 && rectIntersectsRect(rect, r)) {
            return true;
          }
        }
        if (hasDirectTextIntersectingRect(el, rect)) {
          return true;
        }
      }
    }
  }
  return false;
}

function rectOverlapArea(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  b: AvoidRect
): number {
  const ox = Math.max(0, Math.min(ax + aw, b.x + b.w) - Math.max(ax, b.x));
  const oy = Math.max(0, Math.min(ay + ah, b.y + b.h) - Math.max(ay, b.y));
  return ox * oy;
}

export function scorePositionPenalty(
  x: number,
  y: number,
  size: number,
  avoidRects: AvoidRect[],
  extraPad?: { top?: number; right?: number; bottom?: number; left?: number }
): number {
  if (avoidRects.length === 0) return 0;
  const px = x - (extraPad?.left ?? 0);
  const py = y - (extraPad?.top ?? 0);
  const pw = size + (extraPad?.left ?? 0) + (extraPad?.right ?? 0);
  const ph = size + (extraPad?.top ?? 0) + (extraPad?.bottom ?? 0);
  const petArea = Math.max(1, pw * ph);
  let penalty = 0;
  for (const r of avoidRects) {
    const area = rectOverlapArea(px, py, pw, ph, r);
    if (area > 0) {
      penalty += (area / petArea) * r.weight;
    }
  }
  return penalty;
}

export function scorePathPenalty(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  size: number,
  avoidRects: AvoidRect[]
): number {
  if (avoidRects.length === 0) return 0;
  const samples = 10;
  let total = 0;
  let maxPoint = 0;
  for (let i = 1; i <= samples; i++) {
    const t = i / samples;
    const sx = fromX + (toX - fromX) * t;
    const sy = fromY + (toY - fromY) * t;
    const p = scorePositionPenalty(sx, sy, size, avoidRects);
    if (p > maxPoint) maxPoint = p;
    total += p * (i === samples ? 1.8 : 1);
  }
  return Math.max(maxPoint * 0.65, total / samples);
}

export function findNearestClearPosition(
  x: number,
  y: number,
  bounds: PetMotionBounds,
  kind: PetLocomotionProfile["kind"],
  avoidRects: AvoidRect[]
): { x: number; y: number } {
  const allowed = getAllowedWalkBounds(bounds, kind);
  const clampedX = clamp(x, allowed.minX, allowed.maxX);
  const clampedY = clamp(y, allowed.minY, allowed.maxY);

  const curPenalty = scorePositionPenalty(
    clampedX,
    clampedY,
    bounds.size,
    avoidRects
  );
  if (curPenalty < 0.12) {
    return { x: clampedX, y: clampedY };
  }

  let bestX = clampedX;
  let bestY = clampedY;
  let bestScore = curPenalty;

  const radii = [28, 56, 88, 128];
  const angles = 8;
  for (const r of radii) {
    for (let a = 0; a < angles; a++) {
      const rad = (a / angles) * Math.PI * 2;
      const cx = clamp(clampedX + Math.cos(rad) * r, allowed.minX, allowed.maxX);
      const cy = clamp(clampedY + Math.sin(rad) * r * 0.65, allowed.minY, allowed.maxY);
      const p = scorePositionPenalty(cx, cy, bounds.size, avoidRects) + r * 0.0005;
      if (p < bestScore) {
        bestScore = p;
        bestX = cx;
        bestY = cy;
      }
    }
  }

  return { x: Math.round(bestX), y: Math.round(bestY) };
}

export function pickSafeWaypoint(params: {
  x: number;
  y: number;
  currentFacing: 1 | -1;
  bounds: PetMotionBounds;
  profile: PetLocomotionProfile;
  avoidRects: AvoidRect[];
  forceFlipDirection?: boolean;
}): { targetX: number; targetY: number; desiredFacing: 1 | -1 } {
  const { x, y, currentFacing, bounds, profile, avoidRects, forceFlipDirection } =
    params;
  const allowed = getAllowedWalkBounds(bounds, profile.kind);

  const minStep = bounds.isMobile
    ? Math.round(profile.minWalkPx * 0.68)
    : profile.minWalkPx;
  const maxStep = bounds.isMobile
    ? Math.round(profile.maxWalkPx * 0.68)
    : profile.maxWalkPx;

  const spaceRight = allowed.maxX - x;
  const spaceLeft = x - allowed.minX;

  let preferredDir: 1 | -1 = currentFacing;
  if (forceFlipDirection) {
    preferredDir = currentFacing === 1 ? -1 : 1;
  } else if (currentFacing === 1 && spaceRight < 44) {
    preferredDir = -1;
  } else if (currentFacing === -1 && spaceLeft < 44) {
    preferredDir = 1;
  } else if (Math.random() < 0.34) {
    preferredDir = currentFacing === 1 ? -1 : 1;
  }

  if (preferredDir === 1 && spaceRight < 28 && spaceLeft >= 28) {
    preferredDir = -1;
  } else if (preferredDir === -1 && spaceLeft < 28 && spaceRight >= 28) {
    preferredDir = 1;
  }

  const dirsToTry: Array<1 | -1> = [
    preferredDir,
    preferredDir === 1 ? -1 : 1,
  ];

  let bestCandidate: {
    tx: number;
    ty: number;
    dir: 1 | -1;
    score: number;
  } | null = null;

  for (let dIdx = 0; dIdx < dirsToTry.length; dIdx++) {
    const dir = dirsToTry[dIdx];
    const dirPenalty = dIdx === 0 ? 0 : 0.35;

    for (let attempt = 0; attempt < 9; attempt++) {
      const dist = randRange(minStep, maxStep);
      const rawTx = clamp(x + dir * dist, allowed.minX, allowed.maxX);
      if (Math.abs(rawTx - x) < 22) continue;

      const yJitter =
        profile.kind === "fly" || profile.kind === "swim"
          ? randRange(-20, 20)
          : randRange(-10, 10);
      const rawTy = clamp(
        attempt <= 1 ? allowed.maxY : y + yJitter,
        allowed.minY,
        allowed.maxY
      );

      const endPenalty = scorePositionPenalty(
        rawTx,
        rawTy,
        bounds.size,
        avoidRects
      );
      if (endPenalty > 0.08) continue;

      const pathScore = scorePathPenalty(
        x,
        y,
        rawTx,
        rawTy,
        bounds.size,
        avoidRects
      );
      if (pathScore > 0.14) continue;

      const edgeBonus = rawTy >= allowed.maxY - 8 ? -0.05 : 0;
      const totalScore = pathScore + endPenalty + dirPenalty + edgeBonus;

      if (!bestCandidate || totalScore < bestCandidate.score) {
        bestCandidate = {
          tx: Math.round(rawTx),
          ty: Math.round(rawTy),
          dir,
          score: totalScore,
        };
      }
    }
  }

  if (bestCandidate) {
    return {
      targetX: bestCandidate.tx,
      targetY: bestCandidate.ty,
      desiredFacing: bestCandidate.tx >= x ? 1 : -1,
    };
  }

  // Không tìm được điểm đi qua thông thoáng -> lui về góc an toàn dưới-trái
  const safeCorner = findNearestClearPosition(
    allowed.minX,
    allowed.maxY,
    bounds,
    profile.kind,
    avoidRects
  );
  return {
    targetX: safeCorner.x,
    targetY: safeCorner.y,
    desiredFacing: safeCorner.x >= x ? 1 : -1,
  };
}

export function createInitialPetMotionState(
  x: number,
  y: number,
  bounds: PetMotionBounds,
  profile: PetLocomotionProfile
): PetMotionState {
  const initialFacing: 1 | -1 = x > bounds.vw * 0.55 ? -1 : 1;
  const wp = pickSafeWaypoint({
    x,
    y,
    currentFacing: initialFacing,
    bounds,
    profile,
    avoidRects: [],
  });

  return {
    x,
    y,
    vx: 0,
    vy: 0,
    speed: 0,
    speedRatio: 0,
    targetX: wp.targetX,
    targetY: wp.targetY,
    facing: wp.desiredFacing,
    targetFacing: wp.desiredFacing,
    visualScaleX: wp.desiredFacing,
    turnProgress: 1,
    turnFrom: wp.desiredFacing,
    phase: "moving",
    phaseTimer: 0,
    gaitPhase: 0,
    idleTime: 0,
    lookAroundOffset: 0,
    lookAroundTarget: 0,
    lookAroundTimer: 0.9,
    blinkTimer: randRange(2.4, 4.8),
    isBlinking: false,
    settleTimer: 0,
    stepsSincePause: 0,
  };
}

export function beginSmoothTurn(
  state: PetMotionState,
  nextFacing: 1 | -1
): void {
  if (state.targetFacing === nextFacing && state.phase === "turning") return;
  if (state.facing === nextFacing && Math.abs(state.visualScaleX - nextFacing) < 0.02) {
    state.targetFacing = nextFacing;
    return;
  }
  state.turnFrom = state.visualScaleX >= 0 ? 1 : -1;
  state.targetFacing = nextFacing;
  state.turnProgress = 0;
  state.phase = "turning";
}

function updateTurnInterpolation(state: PetMotionState, dt: number): boolean {
  if (state.turnProgress >= 1) {
    state.visualScaleX = state.facing;
    return true;
  }
  state.turnProgress = Math.min(1, state.turnProgress + dt / TURN_DURATION_SEC);
  const eased = easeInOutSine(state.turnProgress);
  const rawScale = state.turnFrom + (state.targetFacing - state.turnFrom) * eased;
  // Giữ độ dày tối thiểu 0.06 lúc ngang mặt để SVG không bị biến mất đột ngột tại 0
  if (Math.abs(rawScale) < 0.06) {
    state.visualScaleX = rawScale >= 0 ? 0.06 : -0.06;
  } else {
    state.visualScaleX = rawScale;
  }
  if (state.turnProgress >= 1) {
    state.facing = state.targetFacing;
    state.visualScaleX = state.targetFacing;
    return true;
  }
  return false;
}

export function stepPetMotion(params: {
  state: PetMotionState;
  dtSec: number;
  profile: PetLocomotionProfile;
  bounds: PetMotionBounds;
  avoidRects: AvoidRect[];
  isDragging: boolean;
  canAutoRoam: boolean;
}): { positionChanged: boolean } {
  const { state, profile, bounds, avoidRects, isDragging, canAutoRoam } = params;
  const dt = Math.min(0.033, Math.max(0.004, params.dtSec));
  const allowed = getAllowedWalkBounds(bounds, profile.kind);

  state.idleTime += dt;
  if (state.settleTimer > 0) {
    state.settleTimer = Math.max(0, state.settleTimer - dt);
  }

  // Nhịp chớp mắt tự nhiên
  state.blinkTimer -= dt;
  if (state.blinkTimer <= 0) {
    if (state.isBlinking) {
      state.isBlinking = false;
      state.blinkTimer = randRange(3.1, 5.4);
    } else {
      state.isBlinking = true;
      state.blinkTimer = 0.13;
    }
  }

  // Khi người dùng đang kéo thả: chân DỪNG NGAY, không trượt tự động
  if (isDragging) {
    state.vx = 0;
    state.vy = 0;
    state.speed = 0;
    state.speedRatio = Math.max(0, state.speedRatio - dt * 10);
    state.lookAroundOffset *= Math.max(0, 1 - dt * 10);
    return { positionChanged: false };
  }

  if (!canAutoRoam) {
    // Đứng yên hoặc đang ngủ/dỗi/nhảy vui: giảm tốc về 0 êm, vẫn giữ thở & chớp mắt
    state.vx *= Math.max(0, 1 - dt * 8);
    state.vy *= Math.max(0, 1 - dt * 8);
    state.speed = Math.hypot(state.vx, state.vy);
    state.speedRatio = Math.max(0, state.speedRatio - dt * 5);
    state.lookAroundOffset +=
      (0 - state.lookAroundOffset) * Math.min(1, dt * 6);
    if (profile.kind === "fly" || profile.kind === "swim") {
      state.gaitPhase += dt * 3.1;
    }
    return { positionChanged: false };
  }

  const maxSpeed = bounds.isMobile
    ? profile.maxSpeedMobile
    : profile.maxSpeedDesktop;

  if (state.phase === "turning") {
    state.vx *= Math.max(0, 1 - dt * 10);
    state.vy *= Math.max(0, 1 - dt * 10);
    state.speed = Math.hypot(state.vx, state.vy);
    state.speedRatio = clamp(state.speed / Math.max(1, maxSpeed), 0, 1);
    const done = updateTurnInterpolation(state, dt);
    if (profile.kind === "fly" || profile.kind === "swim") {
      state.gaitPhase += dt * 4.0;
    }
    if (done) {
      state.phase = "moving";
    }
    return { positionChanged: false };
  }

  if (state.phase === "pausing") {
    state.vx = 0;
    state.vy = 0;
    state.speed = 0;
    state.speedRatio = 0;
    state.phaseTimer -= dt;

    // Ngó trái / ngó phải tự nhiên lúc dừng
    state.lookAroundTimer -= dt;
    if (state.lookAroundTimer <= 0) {
      const choices = [-1, 0, 1].filter((c) => c !== state.lookAroundTarget);
      state.lookAroundTarget =
        choices[Math.floor(Math.random() * choices.length)] ?? 0;
      state.lookAroundTimer = randRange(0.65, 1.15);
    }
    state.lookAroundOffset +=
      (state.lookAroundTarget - state.lookAroundOffset) * Math.min(1, dt * 6.5);

    if (profile.kind === "fly" || profile.kind === "swim") {
      state.gaitPhase += dt * 3.5;
    }

    if (state.phaseTimer <= 0) {
      const nextWp = pickSafeWaypoint({
        x: state.x,
        y: state.y,
        currentFacing: state.facing,
        bounds,
        profile,
        avoidRects,
      });
      state.targetX = nextWp.targetX;
      state.targetY = nextWp.targetY;
      state.lookAroundTarget = 0;
      if (nextWp.desiredFacing !== state.facing) {
        beginSmoothTurn(state, nextWp.desiredFacing);
      } else {
        state.phase = "moving";
      }
    }
    return { positionChanged: false };
  }

  // Đang đi ("moving" hoặc "decelerating"): mắt nhìn thẳng theo hướng đi
  state.lookAroundOffset += (0 - state.lookAroundOffset) * Math.min(1, dt * 8);

  const dx = state.targetX - state.x;
  const dy = state.targetY - state.y;
  const dist = Math.hypot(dx, dy);

  const stopDist = (state.speed * state.speed) / (2 * Math.max(1, profile.decel));
  const nearTarget = dist <= Math.max(10, stopDist + 8);

  // Kiểm tra sớm phía trước xem có nút quan trọng hoặc chữ đang nằm ngay trên đường không
  const lookAheadDist = Math.max(18, state.speed * 0.65);
  const ux = dist > 0.001 ? dx / dist : state.facing;
  const uy = dist > 0.001 ? dy / dist : 0;
  const lookAheadPenalty = scorePositionPenalty(
    clamp(state.x + ux * lookAheadDist, allowed.minX, allowed.maxX),
    clamp(state.y + uy * lookAheadDist, allowed.minY, allowed.maxY),
    bounds.size,
    avoidRects
  );
  const currentPenalty = scorePositionPenalty(
    state.x,
    state.y,
    bounds.size,
    avoidRects
  );
  if (currentPenalty > 0.14) {
    // Đang đè lên nội dung/nút/dropdown -> lùi ngay sang góc trống an toàn
    const clearPos = findNearestClearPosition(
      allowed.minX,
      allowed.maxY,
      bounds,
      profile.kind,
      avoidRects
    );
    state.x = clearPos.x;
    state.y = clearPos.y;
    state.targetX = clearPos.x;
    state.targetY = clearPos.y;
    state.vx = 0;
    state.vy = 0;
    state.speed = 0;
    state.speedRatio = 0;
    state.phase = "pausing";
    state.phaseTimer = 1.6;
    return { positionChanged: true };
  }
  const blockedAhead =
    lookAheadPenalty > 0.12 && lookAheadPenalty > currentPenalty + 0.04;

  if (nearTarget || blockedAhead) {
    state.phase = "decelerating";
  } else {
    state.phase = "moving";
  }

  if (state.phase === "moving") {
    state.speed = Math.min(maxSpeed, state.speed + profile.accel * dt);
  } else {
    state.speed = Math.max(0, state.speed - profile.decel * dt);
  }

  // Nếu vừa bắt đầu từ 0 mà chưa có hướng thì quay nhẹ nếu cần
  const desiredFacing: 1 | -1 = dx >= 0 ? 1 : -1;
  if (dist > 6 && desiredFacing !== state.facing && state.speed < 8) {
    beginSmoothTurn(state, desiredFacing);
    return { positionChanged: false };
  }

  const prevX = state.x;
  const prevY = state.y;

  if (dist > 0.5 && state.speed > 0.1) {
    const stepDist = Math.min(dist, state.speed * dt);
    state.vx = ux * state.speed;
    state.vy = uy * state.speed;
    state.x += ux * stepDist;
    state.y += uy * stepDist;
  } else {
    state.vx = 0;
    state.vy = 0;
    state.speed = 0;
  }

  // Chạm mép màn hình -> kẹp gọn và quay đầu mượt sang hướng ngược lại
  let hitEdge: 1 | -1 | 0 = 0;
  if (state.x >= allowed.maxX - 0.5) {
    state.x = allowed.maxX;
    hitEdge = -1;
  } else if (state.x <= allowed.minX + 0.5) {
    state.x = allowed.minX;
    hitEdge = 1;
  }
  state.y = clamp(state.y, allowed.minY, allowed.maxY);

  state.speedRatio = clamp(state.speed / Math.max(1, maxSpeed), 0, 1);

  // Tiến độ bước chân tỷ lệ thuận với tốc độ di chuyển thật -> không trượt chân trên nền
  if (profile.kind === "fly") {
    state.gaitPhase += dt * (4.2 + state.speedRatio * 3.8);
  } else if (profile.kind === "swim") {
    state.gaitPhase += dt * (3.2 + state.speedRatio * 3.2);
  } else {
    state.gaitPhase += state.speed * dt * profile.strideFrequency;
  }

  if (hitEdge !== 0 && hitEdge !== state.facing) {
    state.vx = 0;
    state.vy = 0;
    state.speed = 0;
    state.speedRatio = 0;
    const nextWp = pickSafeWaypoint({
      x: state.x,
      y: state.y,
      currentFacing: state.facing,
      bounds,
      profile,
      avoidRects,
      forceFlipDirection: true,
    });
    state.targetX = nextWp.targetX;
    state.targetY = nextWp.targetY;
    beginSmoothTurn(state, hitEdge);
    return {
      positionChanged:
        Math.abs(state.x - prevX) > 0.01 || Math.abs(state.y - prevY) > 0.01,
    };
  }

  if (dist <= 3 || state.speed <= 0.1 || (blockedAhead && state.speed <= 4)) {
    state.vx = 0;
    state.vy = 0;
    state.speed = 0;
    state.speedRatio = 0;
    state.phase = "pausing";
    state.phaseTimer =
      randRange(profile.pauseMinMs, profile.pauseMaxMs) / 1000;
    state.lookAroundTimer = 0.25;
    state.stepsSincePause = 0;
  }

  return {
    positionChanged:
      Math.abs(state.x - prevX) > 0.01 || Math.abs(state.y - prevY) > 0.01,
  };
}

/**
 * Chuyển trạng thái vật lý hiện tại thành tư thế xoay/nhún cho từng bộ phận SVG.
 */
export function computePetRigPose(params: {
  state: PetMotionState;
  profile: PetLocomotionProfile;
  emotionMode: "normal" | "joy" | "sulk" | "sleep";
  isDragging: boolean;
  reduceMotion: boolean;
}): PetRigPose {
  const { state, profile, emotionMode, isDragging, reduceMotion } = params;

  if (reduceMotion) {
    return {
      visualScaleX: emotionMode === "sulk" ? -1 : state.facing,
      rootLeanDeg: 0,
      shadow: { sx: 1, sy: 1, opacity: 0.16 },
      body: { tx: 0, ty: 0, rot: 0, sx: 1, sy: 1 },
      head: { tx: 0, ty: 0, rot: 0 },
      leftEar: { tx: 0, ty: 0, rot: 0 },
      rightEar: { tx: 0, ty: 0, rot: 0 },
      tail: { tx: 0, ty: 0, rot: 0 },
      leftWing: { tx: 0, ty: 0, rot: 0 },
      rightWing: { tx: 0, ty: 0, rot: 0 },
      leftLeg: { tx: 0, ty: 0, rot: 0 },
      rightLeg: { tx: 0, ty: 0, rot: 0 },
      eyes: { tx: 0, ty: 0, blinkScaleY: 1 },
      faceShiftX: 0,
    };
  }

  const p = state.gaitPhase;
  const sr = isDragging ? 0 : state.speedRatio;
  const settleAmt =
    state.settleTimer > 0
      ? Math.sin((state.settleTimer / 0.28) * Math.PI) * 0.08
      : 0;

  // Nhịp thở nhẹ khi đứng yên
  const breath = Math.sin(state.idleTime * 2.4);
  const blinkScaleY =
    emotionMode === "sleep" ? 0.14 : state.isBlinking ? 0.12 : 1;

  const baseScaleX = emotionMode === "sulk" ? -1 : state.visualScaleX;
  const forwardLookBias = sr > 0.08 ? 2.6 + sr * 1.1 : 1.4;
  const eyeShiftX =
    emotionMode === "normal"
      ? state.lookAroundOffset * 1.6 + forwardLookBias
      : 0;
  const faceShiftX =
    emotionMode === "normal"
      ? state.lookAroundOffset * 0.8 + (sr > 0.08 ? 2.4 + sr * 1.0 : 1.2)
      : 0;

  // Khi đang kéo thả: chân dừng hoàn toàn, thân hơi lắc nhẹ theo trọng lực
  if (isDragging) {
    const dragSwing = Math.sin(state.idleTime * 7.5) * 2.2;
    return {
      visualScaleX: baseScaleX,
      rootLeanDeg: dragSwing * 0.6,
      shadow: { sx: 0.72, sy: 0.72, opacity: 0.08 },
      body: { tx: 0, ty: -1.5, rot: dragSwing * 0.4, sx: 0.98, sy: 1.02 },
      head: { tx: 0, ty: -0.5, rot: -dragSwing * 0.4 },
      leftEar: { tx: 0, ty: 0.6, rot: -4 + dragSwing * 0.9 },
      rightEar: { tx: 0, ty: 0.6, rot: 4 + dragSwing * 0.9 },
      tail: { tx: 0, ty: 0.5, rot: dragSwing * 1.4 },
      leftWing: { tx: 0, ty: 0, rot: -6 + Math.sin(state.idleTime * 5) * 4 },
      rightWing: { tx: 0, ty: 0, rot: 6 - Math.sin(state.idleTime * 5) * 4 },
      leftLeg: { tx: 0, ty: 0, rot: 0 },
      rightLeg: { tx: 0, ty: 0, rot: 0 },
      eyes: { tx: 0, ty: 0.5, blinkScaleY },
      faceShiftX: 0,
    };
  }

  if (emotionMode === "sleep") {
    return {
      visualScaleX: baseScaleX,
      rootLeanDeg: 2,
      shadow: { sx: 1.06, sy: 1.05, opacity: 0.18 },
      body: {
        tx: 0,
        ty: 2.2 + breath * 0.4,
        rot: 1.5,
        sx: 1.03 + breath * 0.015,
        sy: 0.94 - breath * 0.015,
      },
      head: { tx: 0, ty: 2.5 + breath * 0.35, rot: 4.5 },
      leftEar: { tx: 0, ty: 0.8, rot: -6 },
      rightEar: { tx: 0, ty: 0.8, rot: 6 },
      tail: { tx: 0, ty: 1, rot: breath * 3 },
      leftWing: { tx: 0, ty: 1.2, rot: -8 },
      rightWing: { tx: 0, ty: 1.2, rot: 8 },
      leftLeg: { tx: 0, ty: 0, rot: 0 },
      rightLeg: { tx: 0, ty: 0, rot: 0 },
      eyes: { tx: 0, ty: 0.6, blinkScaleY: 0.14 },
      faceShiftX: 0,
    };
  }

  if (emotionMode === "sulk") {
    return {
      visualScaleX: -1,
      rootLeanDeg: -4,
      shadow: { sx: 1.02, sy: 1, opacity: 0.17 },
      body: { tx: 0, ty: 1 + breath * 0.4, rot: -3, sx: 1.02, sy: 0.97 },
      head: { tx: -0.6, ty: 1.2, rot: -5 },
      leftEar: { tx: 0, ty: 0.6, rot: -10 },
      rightEar: { tx: 0, ty: 0.6, rot: 8 },
      tail: { tx: 0, ty: 0, rot: Math.sin(state.idleTime * 2) * 3 },
      leftWing: { tx: 0, ty: 0, rot: -6 },
      rightWing: { tx: 0, ty: 0, rot: 6 },
      leftLeg: { tx: 0, ty: 0, rot: 0 },
      rightLeg: { tx: 0, ty: 0, rot: 0 },
      eyes: { tx: -0.8, ty: 0.3, blinkScaleY },
      faceShiftX: -0.8,
    };
  }

  if (emotionMode === "joy") {
    const bounce = Math.abs(Math.sin(state.idleTime * 8.2));
    return {
      visualScaleX: baseScaleX,
      rootLeanDeg: Math.sin(state.idleTime * 4.1) * 4,
      shadow: {
        sx: 1 - bounce * 0.2,
        sy: 1 - bounce * 0.15,
        opacity: 0.18 - bounce * 0.06,
      },
      body: {
        tx: 0,
        ty: -bounce * 6.5,
        rot: Math.sin(state.idleTime * 8.2) * 4,
        sx: 1 + (1 - bounce) * 0.05,
        sy: 1 - (1 - bounce) * 0.04 + bounce * 0.04,
      },
      head: {
        tx: 0,
        ty: -bounce * 1.4,
        rot: Math.sin(state.idleTime * 8.2 - 0.5) * 6,
      },
      leftEar: { tx: 0, ty: bounce * 0.8, rot: -8 + bounce * 10 },
      rightEar: { tx: 0, ty: bounce * 0.8, rot: 8 - bounce * 10 },
      tail: { tx: 0, ty: 0, rot: Math.sin(state.idleTime * 11) * 14 },
      leftWing: { tx: 0, ty: 0, rot: -26 * Math.sin(state.idleTime * 9) },
      rightWing: { tx: 0, ty: 0, rot: 26 * Math.sin(state.idleTime * 9) },
      leftLeg: { tx: 0, ty: -bounce * 2.2, rot: -12 * Math.sin(state.idleTime * 8.2) },
      rightLeg: { tx: 0, ty: -bounce * 2.2, rot: 12 * Math.sin(state.idleTime * 8.2) },
      eyes: { tx: 0, ty: -0.4, blinkScaleY },
      faceShiftX: 0,
    };
  }

  // ===== CHUYỂN ĐỘNG THEO TỪNG LOÀI =====
  if (profile.kind === "fly") {
    const flapRaw =
      Math.sin(p) - 0.24 * Math.sin(2 * p); // Đập cánh xuống dứt khoát, nâng lên êm
    const flapAmp = profile.wingFlapDeg * (0.48 + 0.52 * sr);
    const wingAngle = flapRaw * flapAmp;
    const hoverY = -3.2 - Math.sin(p - 0.65) * profile.bobAmplitude;
    const leanDeg = sr * profile.leanMaxDeg + flapRaw * 2.2;

    return {
      visualScaleX: baseScaleX,
      rootLeanDeg: leanDeg,
      shadow: {
        sx: 0.78 - Math.sin(p - 0.65) * 0.08,
        sy: 0.76,
        opacity: 0.11,
      },
      body: {
        tx: 0,
        ty: hoverY,
        rot: leanDeg * 0.35,
        sx: 1 + settleAmt,
        sy: 1 - settleAmt * 0.8,
      },
      head: {
        tx: state.lookAroundOffset * 0.5 + (sr > 0.08 ? 1.8 : 0.9),
        ty: hoverY * 0.22 - Math.sin(p - 1.1) * 0.8,
        rot: state.lookAroundOffset * 7 - leanDeg * 0.25 + sr * 4.5,
      },
      leftEar: {
        tx: 0,
        ty: -Math.sin(p - 1.4) * 0.7,
        rot: -Math.sin(p - 1.3) * 6,
      },
      rightEar: {
        tx: 0,
        ty: -Math.sin(p - 1.4) * 0.7,
        rot: Math.sin(p - 1.3) * 6,
      },
      tail: {
        tx: 0,
        ty: 0,
        rot: Math.sin(p - 1.1) * (8 + 8 * sr),
      },
      leftWing: { tx: 0, ty: 0, rot: -wingAngle },
      rightWing: { tx: 0, ty: 0, rot: wingAngle },
      leftLeg: { tx: 0, ty: 0.8, rot: -6 - sr * 12 },
      rightLeg: { tx: 0, ty: 0.8, rot: -4 - sr * 10 },
      eyes: { tx: eyeShiftX, ty: 0, blinkScaleY },
      faceShiftX,
    };
  }

  if (profile.kind === "swim") {
    const glide = Math.sin(p);
    const bodyWave = Math.sin(p - 0.5);
    const hoverY = -2.2 + glide * profile.bobAmplitude;
    return {
      visualScaleX: baseScaleX,
      rootLeanDeg: sr * profile.leanMaxDeg + glide * 3,
      shadow: { sx: 0.85, sy: 0.85, opacity: 0.1 },
      body: {
        tx: 0,
        ty: hoverY,
        rot: bodyWave * 3.5,
        sx: 1 + settleAmt,
        sy: 1 - settleAmt * 0.7,
      },
      head: {
        tx: state.lookAroundOffset * 0.4 + (sr > 0.08 ? 1.8 : 0.9),
        ty: Math.sin(p - 0.9) * 0.6,
        rot: state.lookAroundOffset * 6 - bodyWave * 1.5 + sr * 4,
      },
      leftEar: { tx: 0, ty: 0, rot: Math.sin(p - 0.8) * 14 },
      rightEar: { tx: 0, ty: 0, rot: -Math.sin(p - 0.8) * 14 },
      tail: { tx: 0, ty: 0, rot: Math.sin(p - 1.2) * (14 + 12 * sr) },
      leftWing: { tx: 0, ty: 0, rot: Math.sin(p) * 20 },
      rightWing: { tx: 0, ty: 0, rot: -Math.sin(p) * 20 },
      leftLeg: { tx: 0, ty: 0, rot: Math.sin(p) * 14 },
      rightLeg: { tx: 0, ty: 0, rot: -Math.sin(p) * 14 },
      eyes: { tx: eyeShiftX, ty: 0, blinkScaleY },
      faceShiftX,
    };
  }

  if (profile.kind === "hop") {
    const hopSin = Math.max(0, Math.sin(p)) * sr;
    const preSquash = sr > 0.08 && Math.sin(p) < 0 ? Math.abs(Math.sin(p)) * 0.06 : 0;
    const bodyTy = -hopSin * profile.bobAmplitude + breath * 0.35 * (1 - sr);
    const legSwing = Math.sin(p) * sr;

    return {
      visualScaleX: baseScaleX,
      rootLeanDeg: sr * profile.leanMaxDeg * 0.7 + Math.cos(p) * 3 * sr,
      shadow: {
        sx: 1 - hopSin * 0.22 + preSquash,
        sy: 1 - hopSin * 0.16,
        opacity: 0.16 - hopSin * 0.06,
      },
      body: {
        tx: 0,
        ty: bodyTy,
        rot: Math.cos(p) * 3.5 * sr,
        sx: 1 + preSquash + settleAmt - hopSin * 0.04,
        sy: 1 - preSquash - settleAmt * 0.8 + hopSin * 0.06,
      },
      head: {
        tx: state.lookAroundOffset * 0.45 + (sr > 0.08 ? 1.8 : 0.9),
        ty: -Math.max(0, Math.sin(p - 0.5)) * 1.4 * sr + breath * 0.25 * (1 - sr),
        rot: state.lookAroundOffset * 7 - Math.cos(p - 0.4) * 3 * sr + sr * 4.5,
      },
      leftEar: {
        tx: 0,
        ty: 0,
        rot: -5 - Math.sin(p - 1.15) * 12 * sr + breath * 1.5,
      },
      rightEar: {
        tx: 0,
        ty: 0,
        rot: 5 - Math.sin(p - 1.25) * 11 * sr - breath * 1.5,
      },
      tail: { tx: 0, ty: 0, rot: Math.sin(p - 0.9) * 10 * sr },
      leftWing: { tx: 0, ty: 0, rot: 0 },
      rightWing: { tx: 0, ty: 0, rot: 0 },
      leftLeg: {
        tx: legSwing * profile.stepLengthSvg,
        ty: -Math.max(0, legSwing) * profile.stepLiftSvg,
        rot: -legSwing * 14,
      },
      rightLeg: {
        tx: legSwing * profile.stepLengthSvg * 0.92,
        ty: -Math.max(0, legSwing) * profile.stepLiftSvg,
        rot: -legSwing * 14,
      },
      eyes: { tx: eyeShiftX, ty: 0, blinkScaleY },
      faceShiftX,
    };
  }

  // ===== WALK & CRAWL: chân bước luân phiên (lệch pha 180°), thân nhún 2 nhịp mỗi chu kỳ =====
  const leftWave = Math.sin(p);
  const rightWave = Math.sin(p + Math.PI);
  // Nửa chu kỳ vung chân lên trước (wave > 0 -> nhấc chân); nửa chu kỳ trụ (wave <= 0 -> chạm đất đẩy ra sau)
  const leftLift = Math.max(0, leftWave) * sr;
  const rightLift = Math.max(0, rightWave) * sr;
  const leftX = leftWave * profile.stepLengthSvg * sr;
  const rightX = rightWave * profile.stepLengthSvg * sr;

  const strideBob = Math.abs(Math.sin(p)) * profile.bobAmplitude * sr;
  const swayRot =
    profile.kind === "crawl"
      ? Math.sin(p) * 3.5 * sr
      : Math.sin(p) * 1.6 * sr;
  const bodyTy = -strideBob + breath * 0.45 * (1 - sr);
  const headLagTy =
    -Math.abs(Math.sin(p - 0.55)) * (profile.bobAmplitude * 0.55) * sr +
    breath * 0.35 * (1 - sr);

  const earLag = Math.sin(p - 1.05) * 6.5 * sr;
  const tailLag =
    Math.sin(p - 0.9) * (6 + 9 * sr) + Math.sin(state.idleTime * 2.8) * 4;

  return {
    visualScaleX: baseScaleX,
    rootLeanDeg: sr * profile.leanMaxDeg + swayRot,
    shadow: {
      sx: 1 - strideBob * 0.04 + settleAmt * 0.8,
      sy: 1 - strideBob * 0.03,
      opacity: 0.16 - strideBob * 0.012,
    },
    body: {
      tx: 0,
      ty: bodyTy,
      rot: swayRot * 0.5,
      sx: 1 + settleAmt,
      sy: 1 - settleAmt * 0.85 + breath * 0.012 * (1 - sr),
    },
    head: {
      tx: state.lookAroundOffset * 0.5 + (sr > 0.08 ? 1.8 : 0.9),
      ty: headLagTy,
      rot: state.lookAroundOffset * 7.5 + Math.cos(p - 0.55) * 2.2 * sr + sr * 4.5,
    },
    leftEar: {
      tx: 0,
      ty: 0,
      rot: -earLag - breath * 1.2,
    },
    rightEar: {
      tx: 0,
      ty: 0,
      rot: earLag + breath * 1.2,
    },
    tail: {
      tx: 0,
      ty: 0,
      rot: tailLag,
    },
    leftWing: { tx: 0, ty: 0, rot: 0 },
    rightWing: { tx: 0, ty: 0, rot: 0 },
    leftLeg: {
      tx: leftX,
      ty: -leftLift * profile.stepLiftSvg,
      rot: -leftWave * 14 * sr,
    },
    rightLeg: {
      tx: rightX,
      ty: -rightLift * profile.stepLiftSvg,
      rot: -rightWave * 14 * sr,
    },
    eyes: { tx: eyeShiftX, ty: 0, blinkScaleY },
    faceShiftX,
  };
}

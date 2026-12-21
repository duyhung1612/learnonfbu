"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown } from "lucide-react";
import { UX_SPRING } from "./MotionPrimitives";

export interface AnimatedSelectOption<T extends string = string> {
  value: T;
  label: string;
  disabled?: boolean;
}

export type AnimatedSelectSize = "xs" | "sm" | "md";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

interface MenuPosition {
  top?: number;
  bottom?: number;
  left: number;
  minWidth: number;
  maxWidth: number;
  maxHeight: number;
  placement: "bottom" | "top";
}

const SIZE_CLASSES: Record<AnimatedSelectSize, { trigger: string; option: string; icon: string }> = {
  xs: {
    trigger: "min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-semibold",
    option: "min-h-[34px] px-2.5 py-1.5 text-xs",
    icon: "h-3.5 w-3.5",
  },
  sm: {
    trigger: "min-h-[38px] rounded-xl px-3 py-2 text-xs font-semibold",
    option: "min-h-[38px] sm:min-h-[36px] px-3 py-2 text-xs",
    icon: "h-3.5 w-3.5",
  },
  md: {
    trigger: "min-h-[42px] rounded-xl px-3.5 py-2 text-sm font-medium",
    option: "min-h-[40px] sm:min-h-[38px] px-3 py-2 text-sm",
    icon: "h-4 w-4",
  },
};

export function AnimatedSelect<T extends string = string>(props: {
  ariaLabel?: string;
  id?: string;
  name?: string;
  value?: T;
  defaultValue?: T;
  options: ReadonlyArray<AnimatedSelectOption<T>>;
  onChange?: (value: T) => void;
  placeholder?: string;
  fallbackLabel?: string;
  disabled?: boolean;
  size?: AnimatedSelectSize;
  className?: string;
  buttonClassName?: string;
  menuClassName?: string;
  minMenuWidth?: number;
  align?: "left" | "right";
  wrapLabel?: boolean;
}) {
  const {
    ariaLabel,
    id,
    name,
    value,
    defaultValue,
    options,
    onChange,
    placeholder,
    fallbackLabel,
    disabled = false,
    size = "sm",
    className = "",
    buttonClassName = "",
    menuClassName = "",
    minMenuWidth,
    align = "left",
    wrapLabel = false,
  } = props;

  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState<T>(
    () => (defaultValue ?? options[0]?.value ?? ("" as T))
  );
  const currentValue = isControlled ? (value as T) : internalValue;

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);

  const selectedIndex = options.findIndex((opt) => opt.value === currentValue);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const displayLabel = selectedOption
    ? selectedOption.label
    : currentValue !== ""
    ? fallbackLabel || String(currentValue)
    : placeholder || options[0]?.label || "-- Chọn --";

  const isPlaceholderShown = !selectedOption && currentValue === "" && Boolean(placeholder);
  const sizeSpec = SIZE_CLASSES[size];

  const computeMenuPosition = useCallback((): MenuPosition | null => {
    const trigger = triggerRef.current;
    if (!trigger || typeof window === "undefined") return null;

    const rect = trigger.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 8;
    const gap = 6;

    const spaceBelow = Math.max(0, viewportH - rect.bottom - margin - gap);
    const spaceAbove = Math.max(0, rect.top - margin - gap);
    const estimatedHeight = Math.min(options.length * 40 + 16, 280);

    const placement: "bottom" | "top" =
      spaceBelow < Math.min(estimatedHeight, 210) && spaceAbove > spaceBelow
        ? "top"
        : "bottom";

    const availableSpace = placement === "bottom" ? spaceBelow : spaceAbove;
    const maxHeight = Math.max(
      116,
      Math.min(280, Math.floor(viewportH * 0.45), availableSpace)
    );

    const minW = Math.min(
      Math.max(rect.width, minMenuWidth ?? 0),
      Math.max(160, viewportW - margin * 2)
    );
    const maxW = Math.min(
      Math.max(rect.width, minMenuWidth ?? 0, 360),
      Math.max(160, viewportW - margin * 2)
    );

    let left = align === "right" ? rect.right - minW : rect.left;
    left = Math.max(margin, Math.min(left, viewportW - minW - margin));

    if (placement === "bottom") {
      return {
        top: rect.bottom + gap,
        left,
        minWidth: minW,
        maxWidth: maxW,
        maxHeight,
        placement,
      };
    }
    return {
      bottom: viewportH - rect.top + gap,
      left,
      minWidth: minW,
      maxWidth: maxW,
      maxHeight,
      placement,
    };
  }, [align, minMenuWidth, options.length]);

  const openMenu = useCallback(() => {
    if (disabled || options.length === 0) return;
    const nextPos = computeMenuPosition();
    setMenuPos(nextPos);
    const initialIdx =
      selectedIndex >= 0 && !options[selectedIndex]?.disabled
        ? selectedIndex
        : options.findIndex((o) => !o.disabled);
    setActiveIndex(initialIdx);
    setOpen(true);
  }, [computeMenuPosition, disabled, options, selectedIndex]);

  const closeMenu = useCallback((returnFocus = false) => {
    setOpen(false);
    if (returnFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const commitOption = useCallback(
    (opt: AnimatedSelectOption<T>) => {
      if (opt.disabled) return;
      setOpen(false);
      if (!isControlled) {
        setInternalValue(opt.value);
      }
      if (opt.value !== currentValue || currentValue === "") {
        onChange?.(opt.value);
      }
    },
    [currentValue, isControlled, onChange]
  );

  // Clamp horizontal position against actual rendered menu width
  useIsomorphicLayoutEffect(() => {
    if (!open || !menuRef.current || !triggerRef.current || !menuPos) return;
    const viewportW = window.innerWidth;
    const margin = 8;
    const triggerRect = triggerRef.current.getBoundingClientRect();
    const menuWidth = menuRef.current.offsetWidth;
    const desiredLeft =
      align === "right" ? triggerRect.right - menuWidth : triggerRect.left;
    const clampedLeft = Math.max(
      margin,
      Math.min(desiredLeft, viewportW - menuWidth - margin)
    );
    if (Math.abs(clampedLeft - menuPos.left) > 1) {
      setMenuPos((prev) => (prev ? { ...prev, left: clampedLeft } : prev));
    }
  }, [open, menuPos, align]);

  // Scroll active/selected option into view when opened or navigated
  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const el = optionRefs.current[activeIndex];
    el?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex]);

  // Outside click/tap, resize, ancestor scroll, and capture-phase keyboard handling
  useEffect(() => {
    if (!open) return;

    const findNextEnabled = (start: number, step: 1 | -1): number => {
      if (options.length === 0) return -1;
      for (let i = 1; i <= options.length; i++) {
        const idx = (start + step * i + options.length) % options.length;
        if (!options[idx]?.disabled) return idx;
      }
      return -1;
    };

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        (rootRef.current && target && rootRef.current.contains(target)) ||
        (menuRef.current && target && menuRef.current.contains(target))
      ) {
        return;
      }
      closeMenu(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        closeMenu(true);
        return;
      }
      if (e.key === "Tab") {
        closeMenu(false);
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => findNextEnabled(prev < 0 ? -1 : prev, 1));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) => findNextEnabled(prev < 0 ? 0 : prev, -1));
        return;
      }
      if (e.key === "Home") {
        e.preventDefault();
        setActiveIndex(options.findIndex((o) => !o.disabled));
        return;
      }
      if (e.key === "End") {
        e.preventDefault();
        for (let i = options.length - 1; i >= 0; i--) {
          if (!options[i]?.disabled) {
            setActiveIndex(i);
            break;
          }
        }
        return;
      }
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        const opt = activeIndex >= 0 ? options[activeIndex] : undefined;
        if (opt && !opt.disabled) {
          commitOption(opt);
          triggerRef.current?.focus();
        }
      }
    };

    const handleResize = () => {
      const nextPos = computeMenuPosition();
      if (nextPos) setMenuPos(nextPos);
    };

    const handleScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (menuRef.current && target && menuRef.current.contains(target)) {
        return;
      }
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect || rect.bottom < 0 || rect.top > window.innerHeight) {
        closeMenu(false);
        return;
      }
      const nextPos = computeMenuPosition();
      if (nextPos) setMenuPos(nextPos);
    };

    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("resize", handleResize);
    window.addEventListener("scroll", handleScroll, true);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [open, activeIndex, options, closeMenu, commitOption, computeMenuPosition]);

  const portalMenu =
    typeof document !== "undefined"
      ? createPortal(
          <AnimatePresence>
            {open && menuPos && (
              <motion.ul
                ref={menuRef}
                id={listboxId}
                role="listbox"
                aria-label={ariaLabel || "Danh sách lựa chọn"}
                initial={{
                  opacity: 0,
                  y: menuPos.placement === "bottom" ? -6 : 6,
                  scale: 0.96,
                }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{
                  opacity: 0,
                  y: menuPos.placement === "bottom" ? -4 : 4,
                  scale: 0.97,
                }}
                transition={{ duration: 0.16, ease: UX_SPRING }}
                style={{
                  position: "fixed",
                  top: menuPos.top,
                  bottom: menuPos.bottom,
                  left: menuPos.left,
                  minWidth: menuPos.minWidth,
                  maxWidth: menuPos.maxWidth,
                  maxHeight: menuPos.maxHeight,
                  transformOrigin:
                    menuPos.placement === "bottom" ? "top center" : "bottom center",
                }}
                className={`fbu-popover fbu-select-menu z-[120] overflow-y-auto overscroll-contain fbu-palette-scroll rounded-2xl border border-slate-200/90 bg-white/98 p-1.5 text-slate-800 shadow-xl shadow-slate-900/12 ring-1 ring-slate-900/5 backdrop-blur-md ${menuClassName}`}
              >
                {options.map((opt, idx) => {
                  const active = opt.value === currentValue;
                  const highlighted = idx === activeIndex;
                  return (
                    <li
                      key={`${String(opt.value)}-${idx}`}
                      role="option"
                      aria-selected={active}
                      aria-disabled={opt.disabled || undefined}
                    >
                      <button
                        ref={(el) => {
                          optionRefs.current[idx] = el;
                        }}
                        type="button"
                        disabled={opt.disabled}
                        onMouseEnter={() => {
                          if (!opt.disabled) setActiveIndex(idx);
                        }}
                        onClick={() => commitOption(opt)}
                        className={`flex w-full items-center justify-between gap-2.5 rounded-xl text-left leading-snug transition-colors duration-150 touch-manipulation ${sizeSpec.option} ${
                          opt.disabled
                            ? "cursor-not-allowed opacity-45 text-slate-400"
                            : active
                            ? "fbu-select-option-active bg-blue-50 font-bold text-blue-700"
                            : highlighted
                            ? "fbu-select-option-hover bg-slate-100/90 font-semibold text-slate-900"
                            : "font-semibold text-slate-700 hover:bg-blue-50/75 hover:text-blue-700 active:bg-blue-100/80"
                        }`}
                      >
                        <span className="break-words min-w-0">{opt.label}</span>
                        {active && (
                          <Check className="h-4 w-4 shrink-0 text-blue-600" />
                        )}
                      </button>
                    </li>
                  );
                })}
              </motion.ul>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <div ref={rootRef} className={`relative min-w-0 max-w-full ${className}`}>
      {name ? <input type="hidden" name={name} value={currentValue} /> : null}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        title={displayLabel}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => {
          if (open) closeMenu(false);
          else openMenu();
        }}
        onKeyDown={(e) => {
          if (disabled) return;
          if (
            !open &&
            (e.key === "ArrowDown" ||
              e.key === "ArrowUp" ||
              e.key === "Enter" ||
              e.key === " ")
          ) {
            e.preventDefault();
            openMenu();
          }
        }}
        className={`fbu-select-trigger inline-flex w-full min-w-0 max-w-full items-center justify-between gap-2 border text-left transition-all duration-150 touch-manipulation select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/25 ${sizeSpec.trigger} ${
          disabled
            ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500 opacity-85"
            : open
            ? "fbu-select-trigger-open border-blue-600 bg-white text-blue-700 ring-2 ring-blue-500/15 shadow-xs"
            : `border-slate-300 bg-white hover:border-blue-400 hover:bg-slate-50/90 active:scale-[0.985] ${
                isPlaceholderShown ? "text-slate-500" : "text-slate-800"
              }`
        } ${buttonClassName}`}
      >
        <span className={wrapLabel ? "min-w-0 break-words whitespace-normal leading-snug" : "truncate min-w-0"}>
          {displayLabel}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`${sizeSpec.icon} shrink-0 text-slate-500 transition-transform duration-200 ${
            open ? "rotate-180 text-blue-600" : ""
          }`}
        />
      </button>
      {portalMenu}
    </div>
  );
}

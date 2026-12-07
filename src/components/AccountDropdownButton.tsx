"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronDown, LogIn, User, UserPlus } from "lucide-react";
import { UX_SPRING } from "./MotionPrimitives";

export function AccountDropdownButton({
  variant = "hero",
}: {
  variant?: "hero" | "navbar";
}) {
  const prefersReduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, []);

  const buttonClass =
    variant === "hero"
      ? "ux-sheen-btn inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-3 text-sm font-extrabold text-slate-950 shadow-lg shadow-amber-950/20 transition-all hover:bg-amber-300 active:scale-[0.97]"
      : "inline-flex shrink-0 whitespace-nowrap items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all duration-150 hover:bg-blue-800 active:scale-[0.97]";

  return (
    <div className="relative inline-block" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={buttonClass}
      >
        <User className="h-4 w-4 shrink-0" />
        <span>Tài khoản</span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            key={`account-menu-${variant}`}
            role="menu"
            initial={
              prefersReduced ? false : { opacity: 0, y: -8, scale: 0.94 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              prefersReduced
                ? { opacity: 0 }
                : { opacity: 0, y: -6, scale: 0.95 }
            }
            transition={{ duration: 0.18, ease: UX_SPRING }}
            className={`absolute ${
              variant === "navbar" ? "right-0" : "left-0"
            } z-50 mt-2 w-52 origin-top rounded-2xl border border-slate-200 bg-white p-1.5 text-slate-800 shadow-xl ring-1 ring-slate-900/5`}
          >
            <Link
              href="/login"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-blue-50 hover:text-blue-700"
            >
              <LogIn className="h-4 w-4 shrink-0 text-blue-700" />
              <span>Đăng nhập</span>
            </Link>
            <Link
              href="/register"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="mt-0.5 flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-emerald-50 hover:text-emerald-700"
            >
              <UserPlus className="h-4 w-4 shrink-0 text-emerald-700" />
              <span>Đăng ký</span>
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

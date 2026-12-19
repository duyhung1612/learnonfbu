"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, KeyRound, LogIn, User, UserPlus } from "lucide-react";
import { UX_SPRING } from "./MotionPrimitives";

export function AccountDropdownButton({
  variant = "hero",
}: {
  variant?: "hero" | "navbar";
}) {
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
      : "ux-sheen-btn inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-xl bg-blue-700 bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-md shadow-blue-700/20 transition-all duration-150 hover:from-blue-800 hover:to-indigo-700 hover:shadow-lg active:scale-[0.97] sm:gap-2 sm:px-4 sm:py-2 sm:text-sm";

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
            initial={{ opacity: 0, y: -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97, transition: { duration: 0.12 } }}
            transition={{ duration: 0.16, ease: UX_SPRING }}
            className={`fbu-popover absolute ${
              variant === "navbar"
                ? "right-0 mt-2 w-56 max-w-[calc(100vw-1.5rem)] sm:mt-1.5 sm:flex sm:w-auto sm:flex-row sm:items-center sm:gap-1 sm:whitespace-nowrap"
                : "left-0 mt-2 w-56"
            } z-50 origin-top rounded-2xl border border-slate-200 bg-white p-1.5 text-slate-800 shadow-xl ring-1 ring-slate-900/5`}
          >
            <Link
              href="/login"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="group flex w-full sm:w-auto items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-slate-800 transition-colors hover:bg-blue-50 hover:text-blue-700"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700 transition-transform duration-150 group-hover:scale-105">
                <LogIn className="h-3.5 w-3.5" />
              </span>
              <span>Đăng nhập</span>
            </Link>
            <Link
              href="/register"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="group mt-0.5 sm:mt-0 flex w-full sm:w-auto items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-slate-800 transition-colors hover:bg-emerald-50 hover:text-emerald-700"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 transition-transform duration-150 group-hover:scale-105">
                <UserPlus className="h-3.5 w-3.5" />
              </span>
              <span>Đăng ký tài khoản</span>
            </Link>
            <div
              className={`border-slate-100 ${
                variant === "navbar"
                  ? "my-1 border-t sm:my-0 sm:mx-0.5 sm:h-5 sm:w-px sm:border-t-0 sm:border-l"
                  : "my-1 border-t"
              }`}
            />
            <Link
              href="/forgot-password"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="group flex w-full sm:w-auto items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-slate-800 transition-colors hover:bg-amber-50 hover:text-amber-800"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700 transition-transform duration-150 group-hover:scale-105">
                <KeyRound className="h-3.5 w-3.5" />
              </span>
              <span>Quên mật khẩu</span>
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

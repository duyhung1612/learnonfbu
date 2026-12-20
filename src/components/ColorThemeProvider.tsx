"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Eye, Moon, Sun } from "lucide-react";
import {
  COLOR_THEME_COOKIE,
  COLOR_THEME_META,
  COLOR_THEME_STORAGE_KEY,
  ColorThemeMode,
  getNextColorTheme,
  normalizeColorTheme,
} from "@/lib/color-theme";
import { UX_SPRING } from "./MotionPrimitives";

interface ColorThemeContextValue {
  theme: ColorThemeMode;
  colorThemeEnabled: boolean;
  cycleTheme: (origin?: { x: number; y: number }) => void;
  setTheme: (next: ColorThemeMode, origin?: { x: number; y: number }) => void;
}

const ColorThemeContext = createContext<ColorThemeContextValue>({
  theme: "LIGHT",
  colorThemeEnabled: true,
  cycleTheme: () => {},
  setTheme: () => {},
});

export function useColorTheme() {
  return useContext(ColorThemeContext);
}

function applyThemeToDocument(mode: ColorThemeMode) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-color-theme", mode);
  if (mode === "DARK") {
    document.documentElement.classList.add("dark");
  } else {
    document.documentElement.classList.remove("dark");
  }
}

function syncServerThemeCookie(mode: ColorThemeMode) {
  if (typeof window === "undefined") return;
  void fetch("/api/theme", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ colorTheme: mode }),
    keepalive: true,
  }).catch(() => {});
}

export function ColorThemeProvider({
  initialTheme,
  hasExplicitPreference,
  hasCookiePreference = false,
  initialEnabled,
  children,
}: {
  initialTheme: ColorThemeMode;
  hasExplicitPreference: boolean;
  hasCookiePreference?: boolean;
  initialEnabled: boolean;
  children: React.ReactNode;
}) {
  const [theme, setThemeState] = useState<ColorThemeMode>(
    initialEnabled ? initialTheme : "LIGHT"
  );
  const [colorThemeEnabled, setColorThemeEnabled] = useState(initialEnabled);
  const syncedInitialRef = useRef(false);

  const persistThemePreference = useCallback(
    async (nextMode: ColorThemeMode) => {
      try {
        window.localStorage.setItem(COLOR_THEME_STORAGE_KEY, nextMode);
      } catch {
        // ignore storage errors
      }

      try {
        const res = await fetch("/api/theme", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ colorTheme: nextMode }),
          keepalive: true,
        });
        const data = await res.json().catch(() => null);
        if (data?.disabled) {
          setColorThemeEnabled(false);
          setThemeState("LIGHT");
          applyThemeToDocument("LIGHT");
        }
      } catch {
        // Giữ trạng thái cục bộ nếu mất mạng; sẽ đồng bộ lại sau
      }
    },
    []
  );

  const runCircularReveal = useCallback(
    (nextMode: ColorThemeMode, origin?: { x: number; y: number }) => {
      if (typeof window === "undefined" || typeof document === "undefined") {
        setThemeState(nextMode);
        return;
      }

      const applyDom = () => {
        setThemeState(nextMode);
        applyThemeToDocument(nextMode);
      };

      const doc = document as Document & {
        startViewTransition?: (cb: () => void) => { ready: Promise<void> };
      };

      if (typeof doc.startViewTransition !== "function") {
        applyDom();
        return;
      }

      const x =
        typeof origin?.x === "number" ? origin.x : window.innerWidth - 64;
      const y = typeof origin?.y === "number" ? origin.y : 32;
      const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      try {
        const vt = doc.startViewTransition(() => {
          applyDom();
        });
        vt.ready
          .then(() => {
            document.documentElement.animate(
              {
                clipPath: [
                  `circle(0px at ${x}px ${y}px)`,
                  `circle(${endRadius}px at ${x}px ${y}px)`,
                ],
              },
              {
                duration: 500,
                easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                pseudoElement: "::view-transition-new(root)",
              }
            );
          })
          .catch(() => {});
      } catch {
        applyDom();
      }
    },
    []
  );

  // Luôn giữ DOM đồng bộ với state theme ngay cả khi Next.js RSC cập nhật lại RootLayout
  useEffect(() => {
    applyThemeToDocument(colorThemeEnabled ? theme : "LIGHT");
  }, [theme, colorThemeEnabled]);

  // Đồng bộ lần đầu trên client (ưu tiên cookie > localStorage > DB/mặc định)
  useEffect(() => {
    if (syncedInitialRef.current) return;
    syncedInitialRef.current = true;

    if (
      typeof document !== "undefined" &&
      document.cookie
        .split(";")
        .some((c) => c.trim().startsWith(`${COLOR_THEME_COOKIE}=`))
    ) {
      document.cookie = `${COLOR_THEME_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
      syncServerThemeCookie(colorThemeEnabled ? initialTheme : "LIGHT");
    }

    if (!colorThemeEnabled) {
      applyThemeToDocument("LIGHT");
      return;
    }

    if (hasCookiePreference) {
      applyThemeToDocument(initialTheme);
      try {
        window.localStorage.setItem(COLOR_THEME_STORAGE_KEY, initialTheme);
      } catch {
        // ignore
      }
      return;
    }

    let syncTimer: number | null = null;
    try {
      const savedLocal = normalizeColorTheme(
        window.localStorage.getItem(COLOR_THEME_STORAGE_KEY)
      );
      if (savedLocal) {
        applyThemeToDocument(savedLocal);
        if (savedLocal !== initialTheme) {
          syncServerThemeCookie(savedLocal);
          syncTimer = window.setTimeout(() => setThemeState(savedLocal), 0);
        }
        return () => {
          if (syncTimer !== null) window.clearTimeout(syncTimer);
        };
      }
      if (hasExplicitPreference) {
        applyThemeToDocument(initialTheme);
        window.localStorage.setItem(COLOR_THEME_STORAGE_KEY, initialTheme);
        return;
      }
      if (window.matchMedia?.("(prefers-color-scheme: dark)").matches) {
        applyThemeToDocument("DARK");
        syncServerThemeCookie("DARK");
        syncTimer = window.setTimeout(() => setThemeState("DARK"), 0);
        return () => {
          if (syncTimer !== null) window.clearTimeout(syncTimer);
        };
      }
    } catch {
      // ignore
    }

    applyThemeToDocument(initialTheme);
    return () => {
      if (syncTimer !== null) window.clearTimeout(syncTimer);
    };
  }, [colorThemeEnabled, hasCookiePreference, hasExplicitPreference, initialTheme]);

  // Lắng nghe thay đổi cấu hình hệ thống (Admin/GV bật tắt tính năng đổi màu)
  useEffect(() => {
    const syncSettings = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          colorThemeEnabled?: boolean;
          userColorTheme?: string | null;
        }>
      )?.detail;
      if (typeof detail?.colorThemeEnabled === "boolean") {
        setColorThemeEnabled(detail.colorThemeEnabled);
        if (!detail.colorThemeEnabled) {
          setThemeState("LIGHT");
          applyThemeToDocument("LIGHT");
        } else {
          const restored = normalizeColorTheme(detail.userColorTheme);
          if (restored) {
            setThemeState(restored);
            applyThemeToDocument(restored);
          }
        }
        return;
      }

      fetch("/api/theme", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data || typeof data.colorThemeEnabled !== "boolean") return;
          setColorThemeEnabled(data.colorThemeEnabled);
          if (!data.colorThemeEnabled) {
            setThemeState("LIGHT");
            applyThemeToDocument("LIGHT");
          } else {
            const restored = normalizeColorTheme(data.userColorTheme);
            if (restored) {
              setThemeState(restored);
              applyThemeToDocument(restored);
            }
          }
        })
        .catch(() => {});
    };

    window.addEventListener("fbu-theme-updated", syncSettings);
    return () => window.removeEventListener("fbu-theme-updated", syncSettings);
  }, []);

  const setTheme = useCallback(
    (nextMode: ColorThemeMode, origin?: { x: number; y: number }) => {
      if (!colorThemeEnabled) {
        setThemeState("LIGHT");
        applyThemeToDocument("LIGHT");
        return;
      }
      if (nextMode === theme) return;
      runCircularReveal(nextMode, origin);
      void persistThemePreference(nextMode);
    },
    [colorThemeEnabled, persistThemePreference, runCircularReveal, theme]
  );

  const cycleTheme = useCallback(
    (origin?: { x: number; y: number }) => {
      const next = getNextColorTheme(theme);
      setTheme(next, origin);
    },
    [setTheme, theme]
  );

  return (
    <ColorThemeContext.Provider
      value={{ theme, colorThemeEnabled, cycleTheme, setTheme }}
    >
      {children}
    </ColorThemeContext.Provider>
  );
}

/**
 * Nút chuyển 3 chế độ màu giao diện (Sáng -> Tối -> Bảo vệ mắt -> Sáng)
 * Hiệu ứng icon morphing (#447) + loang tròn từ tọa độ click (#219).
 */
export function ThemeModeSwitcher(props: {
  compact?: boolean;
  className?: string;
}) {
  const { theme, colorThemeEnabled, cycleTheme } = useColorTheme();

  if (!colorThemeEnabled) return null;

  const meta = COLOR_THEME_META[theme];

  const badgeTone =
    theme === "DARK"
      ? "border-slate-700 bg-slate-800/90 text-amber-300 hover:border-blue-500 hover:bg-slate-800"
      : theme === "EYE_CARE"
      ? "border-amber-300/80 bg-[#f6ecd2] text-amber-900 hover:border-amber-500 hover:bg-[#efe1bf]"
      : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/70";

  return (
    <motion.button
      type="button"
      data-testid="theme-mode-switcher"
      aria-label={`Chế độ màu: ${meta.label}. ${meta.nextHint}`}
      title={`${meta.label} — ${meta.nextHint}`}
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const x =
          e.clientX > 0 ? e.clientX : rect.left + rect.width / 2;
        const y =
          e.clientY > 0 ? e.clientY : rect.top + rect.height / 2;
        cycleTheme({ x, y });
      }}
      whileHover={{ scale: 1.06 }}
      whileTap={{ scale: 0.92 }}
      className={`fbu-theme-btn relative inline-flex shrink-0 items-center justify-center rounded-full border p-0 shadow-2xs transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
        props.compact ? "h-8 w-8" : "h-9 w-9"
      } ${badgeTone} ${props.className || ""}`}
    >
      <span className="relative flex h-4 w-4 items-center justify-center overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={theme}
            initial={{ rotate: -70, scale: 0.55, opacity: 0 }}
            animate={{ rotate: 0, scale: 1, opacity: 1 }}
            exit={{ rotate: 70, scale: 0.55, opacity: 0 }}
            transition={{ duration: 0.22, ease: UX_SPRING }}
            className="flex items-center justify-center"
          >
            {theme === "DARK" ? (
              <Moon className="h-4 w-4 text-amber-300" />
            ) : theme === "EYE_CARE" ? (
              <Eye className="h-4 w-4 text-amber-700" />
            ) : (
              <Sun className="h-4 w-4 text-amber-500" />
            )}
          </motion.span>
        </AnimatePresence>
      </span>
    </motion.button>
  );
}

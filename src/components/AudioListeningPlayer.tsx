"use client";

import { useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Headphones, Loader2, Lock, Pause, Play, Volume2 } from "lucide-react";

const MAX_LISTENS = 2;

function formatAudioClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function AudioListeningPlayer(props: {
  attemptId: string;
  questionId?: string;
  audioKey: string;
  audioUrl: string;
  audioFileName: string | null;
  playCount: number;
  onPlayCountChange: (audioKey: string, nextCount: number) => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playbackStartedRef = useRef(false);
  const prefersReduced = useReducedMotion();
  const [isPlaying, setIsPlaying] = useState(false);
  const [inActiveListen, setInActiveListen] = useState(false);
  const [streamReady, setStreamReady] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState("");
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const remaining = Math.max(0, MAX_LISTENS - props.playCount);
  const exhausted = remaining <= 0 && !inActiveListen;

  async function refundFailedPlay() {
    if (playbackStartedRef.current) return;
    try {
      const res = await fetch(
        `/api/student/attempts/${props.attemptId}/audio-play`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audioKey: props.audioKey,
            questionId: props.questionId,
          }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        if (typeof data?.playCount === "number") {
          props.onPlayCountChange(props.audioKey, data.playCount);
        }
      }
    } catch {
      // Best-effort refund
    }
  }

  async function handleTogglePlay() {
    const el = audioRef.current;
    if (!el || requesting || exhausted) return;
    setError("");

    // Đang phát -> tạm dừng (không tính thêm lượt)
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
      return;
    }

    // Đang tạm dừng trong CÙNG 1 lượt nghe -> phát tiếp (không tính thêm lượt)
    if (inActiveListen && streamReady) {
      try {
        await el.play();
        setIsPlaying(true);
      } catch {
        setError("Trình duyệt không thể phát tiếp tệp âm thanh.");
      }
      return;
    }

    // Bắt đầu một lượt nghe mới -> kiểm tra & ghi nhận lên server (tối đa 2 lượt)
    setRequesting(true);
    playbackStartedRef.current = false;
    try {
      const res = await fetch(
        `/api/student/attempts/${props.attemptId}/audio-play`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audioKey: props.audioKey,
            questionId: props.questionId,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        if (typeof data?.playCount === "number") {
          props.onPlayCountChange(props.audioKey, data.playCount);
        }
        setError(
          data.error || "Đã hết lượt nghe cho file âm thanh này (tối đa 2 lượt)."
        );
        return;
      }

      props.onPlayCountChange(props.audioKey, data.playCount);
      setStreamReady(true);
      setInActiveListen(true);
      el.src = props.audioUrl;
      el.load();
      el.currentTime = 0;
      await el.play();
      setIsPlaying(true);
    } catch {
      await refundFailedPlay();
      setInActiveListen(false);
      setStreamReady(false);
      setError("Không thể phát file nghe. Lượt vừa rồi chưa bị trừ — vui lòng thử lại.");
    } finally {
      setRequesting(false);
    }
  }

  return (
    <div className="mb-4 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 space-y-2.5">
      <audio
        ref={audioRef}
        src={streamReady ? props.audioUrl : undefined}
        preload="none"
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime || 0;
          if (t > 0.2) playbackStartedRef.current = true;
          setCurrentTime(t);
        }}
        onPause={() => setIsPlaying(false)}
        onPlaying={() => {
          playbackStartedRef.current = true;
          setIsPlaying(true);
        }}
        onPlay={() => setIsPlaying(true)}
        onEnded={() => {
          setIsPlaying(false);
          setInActiveListen(false);
          setStreamReady(false);
          setCurrentTime(0);
          void fetch(`/api/student/attempts/${props.attemptId}/audio-play`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              audioKey: props.audioKey,
              questionId: props.questionId,
            }),
          }).catch(() => {});
          if (audioRef.current) {
            audioRef.current.removeAttribute("src");
            audioRef.current.load();
          }
        }}
        onError={() => {
          if (!streamReady) return;
          setIsPlaying(false);
          if (!playbackStartedRef.current && inActiveListen) {
            void refundFailedPlay();
          }
          setInActiveListen(false);
          setStreamReady(false);
          setError("Không thể tải tệp âm thanh. Đã hoàn lượt nghe chưa phát.");
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2 text-xs font-bold text-indigo-950">
          <Headphones className="h-4 w-4 text-indigo-700 shrink-0" />
          <span className="truncate">
            {props.audioFileName || "Bài nghe Tiếng Anh"}
          </span>
          {isPlaying && !prefersReduced && (
            <span
              aria-hidden="true"
              className="inline-flex h-3.5 items-end gap-0.5 shrink-0"
            >
              {[0, 1, 2, 3].map((bar) => (
                <motion.span
                  key={bar}
                  animate={{ height: ["4px", "14px", "6px", "12px", "4px"] }}
                  transition={{
                    duration: 0.8 + bar * 0.12,
                    repeat: Infinity,
                    ease: "easeInOut",
                    delay: bar * 0.1,
                  }}
                  className="w-0.5 rounded-full bg-indigo-600"
                />
              ))}
            </span>
          )}
        </div>

        <span
          className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
            exhausted
              ? "bg-red-100 text-red-800"
              : inActiveListen && remaining === 0
              ? "bg-amber-100 text-amber-800"
              : remaining === 1
              ? "bg-amber-100 text-amber-800"
              : "bg-indigo-100 text-indigo-800"
          }`}
        >
          {exhausted ? (
            <>
          <Lock className="h-3 w-3 shrink-0" />
              Đã hết lượt nghe
            </>
          ) : inActiveListen && remaining === 0 ? (
            <>
              <Volume2 className="h-3 w-3 shrink-0" />
              Đang phát lượt cuối (2/2)
            </>
          ) : (
            <>Còn {remaining} / {MAX_LISTENS} lượt nghe</>
          )}
        </span>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={requesting || exhausted}
          onClick={() => void handleTogglePlay()}
          className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-xs transition active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-55 ${
            exhausted
              ? "bg-slate-400"
              : isPlaying
              ? "bg-amber-600 hover:bg-amber-700"
              : "bg-indigo-700 hover:bg-indigo-800"
          }`}
        >
          <AnimatePresence mode="wait" initial={false}>
            {requesting ? (
              <motion.span
                key="loading"
                initial={prefersReduced ? false : { opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                transition={{ duration: 0.12 }}
                className="inline-flex"
              >
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              </motion.span>
            ) : exhausted ? (
              <motion.span
                key="lock"
                initial={prefersReduced ? false : { opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                transition={{ duration: 0.12 }}
                className="inline-flex"
              >
                <Lock className="h-3.5 w-3.5" />
              </motion.span>
            ) : isPlaying ? (
              <motion.span
                key="pause"
                initial={prefersReduced ? false : { opacity: 0, scale: 0.75 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.75 }}
                transition={{ duration: 0.12 }}
                className="inline-flex"
              >
                <Pause className="h-3.5 w-3.5" />
              </motion.span>
            ) : (
              <motion.span
                key="play"
                initial={prefersReduced ? false : { opacity: 0, scale: 0.75 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.75 }}
                transition={{ duration: 0.12 }}
                className="inline-flex"
              >
                <Play className="h-3.5 w-3.5" />
              </motion.span>
            )}
          </AnimatePresence>
          <span>
            {exhausted
              ? "Đã hết lượt nghe"
              : isPlaying
              ? "Tạm dừng"
              : inActiveListen
              ? "Phát tiếp"
              : "Phát nghe"}
          </span>
        </button>

        <div className="flex-1 space-y-1">
          <div className="h-2 w-full overflow-hidden rounded-full bg-indigo-200/80">
            <div
              className="h-full rounded-full bg-indigo-700 transition-all duration-150"
              style={{
                width:
                  duration > 0
                    ? `${Math.min(100, Math.round((currentTime / duration) * 100))}%`
                    : "0%",
              }}
            />
          </div>
          <div className="flex justify-between font-mono text-[11px] text-indigo-800">
            <span>{formatAudioClock(currentTime)}</span>
            <span>{duration > 0 ? formatAudioClock(duration) : "--:--"}</span>
          </div>
        </div>
      </div>

      {error && (
        <p className="text-xs font-semibold text-red-700">{error}</p>
      )}
    </div>
  );
}

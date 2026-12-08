"use client";

import { useState } from "react";
import { BookOpen, Edit3, Heart, Loader2, Save } from "lucide-react";
import { PageFadeIn, StaggerCard } from "./MotionPrimitives";
import { useToast } from "./ToastProvider";

const NINE_HABITS = [
  {
    num: 1,
    title: "Nghe nhiều mỗi ngày (Nghe thụ động & chủ động)",
    desc: "Dành ít nhất 15 phút mỗi ngày nghe tiếng Anh qua Podcast, bản tin ngắn hoặc phần Audio trong bài thi để tai quen ngữ điệu và tốc độ tự nhiên.",
  },
  {
    num: 2,
    title: "Học qua Phim & Nhạc tiếng Anh",
    desc: "Kết hợp Kho Nhạc & Phim để học từ vựng thực tế theo ngữ cảnh, giúp não ghi nhớ cảm xúc và cách dùng câu tự nhiên như người bản xứ.",
  },
  {
    num: 3,
    title: "Học nguyên cả câu thay vì từ đơn lẻ",
    desc: "Đừng học từ rời rạc — luôn ghi kèm cụm từ (collocations) hoặc cả câu hoàn chỉnh để áp dụng ngay khi dịch Anh-Việt, Việt-Anh hay viết lại câu.",
  },
  {
    num: 4,
    title: "Nghĩ bằng tiếng Anh (Think in English)",
    desc: "Tập mô tả sự vật xung quanh và kế hoạch trong ngày trực tiếp bằng các câu tiếng Anh đơn giản thay vì lúc nào cũng dịch thầm trong đầu.",
  },
  {
    num: 5,
    title: "Ghi vở tay & Sổ tay lỗi sai",
    desc: "Chép lại những câu làm sai ở Phần Tự luận, Trắc nghiệm, Bài đọc hay Matching vào sổ tay giúp tăng khả năng ghi nhớ vận động sâu hơn gấp đôi.",
  },
  {
    num: 6,
    title: "Shadowing (Nói nhại đuổi theo người bản ngữ)",
    desc: "Nghe và lặp lại ngay lập tức cùng tốc độ, nhấn âm và nối âm của diễn giả/ca sĩ ở Kho Nhạc & Phim.",
  },
  {
    num: 7,
    title: "Tự thu âm & nghe lại giọng nói của mình",
    desc: "Thu âm lại đoạn câu bạn đọc và đối chiếu với bản gốc để tự phát hiện âm cuối (-s/-ed), trọng âm từ và ngữ điệu câu.",
  },
  {
    num: 8,
    title: "Ôn đúng lúc để chống quên (Spaced Repetition)",
    desc: "Mỗi ngày mở mục Ôn tập hôm nay để ôn lại các thẻ đến hạn (1 ngày → 3 ngày → 7 ngày → 14 ngày) thay vì đợi đến sát ngày thi mới học dồn.",
  },
  {
    num: 9,
    title: "Dùng cho bản thân ngay trong cuộc sống",
    desc: "Hãy tự đặt 1 câu tiếng Anh về chính công việc, sở thích hay cảm xúc của bạn sau mỗi bài học để biến kiến thức thành ngôn ngữ của riêng mình.",
  },
];

export function StudyMethodClient(props: {
  initialTeacherNote: string;
  canEditNote: boolean;
}) {
  const { showToast } = useToast();
  const [note, setNote] = useState(props.initialTeacherNote);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  async function handleSaveNote() {
    if (saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/settings/app", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teacherNote: note }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        showToast(d.error || "Không thể lưu lời nhắn.", "err");
        return;
      }
      setEditing(false);
      showToast("Đã cập nhật Lời cô gửi các em!", "ok");
    } finally {
      setSaving(false);
    }
  }

  return (
    <PageFadeIn className="space-y-6">
      <section className="rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50 via-white to-amber-50 p-6 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 text-base font-extrabold text-rose-900">
            <Heart className="h-5 w-5 text-rose-600" />
            <span>Lời cô gửi các em</span>
          </div>
          {props.canEditNote && !editing && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-50"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>Chỉnh sửa lời nhắn</span>
            </button>
          )}
        </div>

        {editing ? (
          <div className="space-y-2.5">
            <textarea
              rows={4}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full rounded-xl border border-rose-200 bg-white p-3 text-sm outline-none focus:border-rose-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveNote()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>Lưu lời nhắn</span>
              </button>
            </div>
          </div>
        ) : (
          <p className="whitespace-pre-line text-sm leading-relaxed text-slate-800 italic">
            “{note}”
          </p>
        )}
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {NINE_HABITS.map((h, idx) => (
          <StaggerCard
            key={h.num}
            index={idx}
            delayStepMs={40}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-2 transition-shadow hover:shadow-sm"
          >
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-700 text-xs font-extrabold text-white">
                {h.num}
              </span>
              <BookOpen className="h-4 w-4 text-blue-600 shrink-0" />
            </div>
            <h2 className="text-sm font-bold text-slate-900">{h.title}</h2>
            <p className="text-xs leading-relaxed text-slate-600">{h.desc}</p>
          </StaggerCard>
        ))}
      </section>
    </PageFadeIn>
  );
}

"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  GraduationCap,
  UserCheck,
  Users,
} from "lucide-react";
import { UX_EASE, UX_SPRING } from "./MotionPrimitives";

export type StatCardTone = "blue" | "emerald" | "purple" | "amber";
export type StatCardIcon =
  | "book"
  | "users"
  | "check"
  | "clock"
  | "teacher"
  | "class";

const TONE_CLASSES: Record<
  StatCardTone,
  { card: string; iconBox: string; badgeText: string }
> = {
  blue: {
    card: "border-blue-200/80 bg-gradient-to-br from-white via-white to-blue-50/70 hover:border-blue-300",
    iconBox: "bg-blue-100 text-blue-700",
    badgeText: "text-blue-700",
  },
  emerald: {
    card: "border-emerald-200/80 bg-gradient-to-br from-white via-white to-emerald-50/70 hover:border-emerald-300",
    iconBox: "bg-emerald-100 text-emerald-700",
    badgeText: "text-emerald-700",
  },
  purple: {
    card: "border-purple-200/80 bg-gradient-to-br from-white via-white to-purple-50/70 hover:border-purple-300",
    iconBox: "bg-purple-100 text-purple-700",
    badgeText: "text-purple-700",
  },
  amber: {
    card: "border-amber-200/80 bg-gradient-to-br from-white via-white to-amber-50/70 hover:border-amber-300",
    iconBox: "bg-amber-100 text-amber-700",
    badgeText: "text-amber-700",
  },
};

function renderStatIcon(icon: StatCardIcon) {
  switch (icon) {
    case "book":
      return <BookOpen className="h-5 w-5" />;
    case "users":
      return <Users className="h-5 w-5" />;
    case "check":
      return <CheckCircle2 className="h-5 w-5" />;
    case "clock":
      return <Clock className="h-5 w-5" />;
    case "teacher":
      return <UserCheck className="h-5 w-5" />;
    case "class":
      return <GraduationCap className="h-5 w-5" />;
  }
}

export function DashboardStatCard(props: {
  index: number;
  href: string;
  title: string;
  value: number;
  sublabel: string;
  tone: StatCardTone;
  icon: StatCardIcon;
}) {
  const toneStyle = TONE_CLASSES[props.tone];

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.25,
        delay: props.index * 0.07,
        ease: UX_EASE,
      }}
    >
      <Link
        href={props.href}
        className={`group block h-full cursor-pointer rounded-2xl border p-3.5 sm:p-5 shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-md active:scale-[0.98] ${toneStyle.card}`}
      >
        <div className="flex items-start justify-between gap-2 sm:gap-3">
          <div className="min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600 sm:text-xs">
              {props.title}
            </span>
            <div className="mt-1.5 text-2xl font-bold text-slate-900 sm:mt-2 sm:text-3xl">
              {props.value}
            </div>
          </div>
          <motion.span
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{
              duration: 0.28,
              delay: props.index * 0.07 + 0.08,
              ease: UX_SPRING,
            }}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-110 sm:h-10 sm:w-10 ${toneStyle.iconBox}`}
          >
            {renderStatIcon(props.icon)}
          </motion.span>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-500">{props.sublabel}</span>
          <span
            className={`inline-flex items-center gap-0.5 font-semibold opacity-0 transition-all duration-200 group-hover:translate-x-1 group-hover:opacity-100 ${toneStyle.badgeText}`}
          >
            Xem <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </Link>
    </motion.div>
  );
}

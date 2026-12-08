import { EssaySubtypeKind, ParsedQuestion, QuestionKind } from "./parsers/types";

export const DEFAULT_SECTION_POINTS: Record<QuestionKind, number> = {
  MULTIPLE_CHOICE: 2,
  READING: 2,
  LISTENING: 2,
  ESSAY: 2,
  MATCHING: 2,
};

export const SECTION_ORDER: QuestionKind[] = [
  "MULTIPLE_CHOICE",
  "READING",
  "LISTENING",
  "ESSAY",
  "MATCHING",
];

export const SECTION_LABELS: Record<QuestionKind, string> = {
  MULTIPLE_CHOICE: "Phần Trắc nghiệm",
  READING: "Phần Bài đọc (Reading)",
  LISTENING: "Phần Nghe (Listening)",
  ESSAY: "Phần Tự luận (Dịch & Viết lại câu)",
  MATCHING: "Phần Matching (Nối cặp)",
};

export const ESSAY_SUBTYPE_LABELS: Record<EssaySubtypeKind, string> = {
  EN_TO_VI: "English → Vietnamese (Dịch Anh - Việt)",
  VI_TO_EN: "Vietnamese → English (Dịch Việt - Anh)",
  SENTENCE_REWRITE: "Viết lại câu (Sentence Rewrite)",
};

export interface ExamSectionConfig {
  type: QuestionKind;
  title: string;
  instructions?: string;
  orderIndex: number;
  points: number;
}

export function buildDefaultSectionsForTypes(
  presentTypes: QuestionKind[]
): ExamSectionConfig[] {
  const unique = SECTION_ORDER.filter((t) => presentTypes.includes(t));
  if (unique.length === 0) return [];

  if (unique.length === 1) {
    const only = unique[0];
    return [
      {
        type: only,
        title: SECTION_LABELS[only],
        orderIndex: 1,
        points: 10,
      },
    ];
  }

  return unique.map((type, idx) => ({
    type,
    title: SECTION_LABELS[type],
    orderIndex: idx + 1,
    points: DEFAULT_SECTION_POINTS[type],
  }));
}

export function sumSectionPoints(
  sections: Array<{ points: number }>
): number {
  const total = sections.reduce(
    (sum, s) => sum + (Number.isFinite(s.points) ? s.points : 0),
    0
  );
  return Math.round(total * 100) / 100;
}

export function rebalanceSectionsTo10(
  sections: ExamSectionConfig[]
): ExamSectionConfig[] {
  if (sections.length === 0) return [];
  if (sections.length === 1) {
    return [{ ...sections[0], points: 10 }];
  }

  const allFivePresent = sections.length === SECTION_ORDER.length;
  if (allFivePresent) {
    return sections.map((s) => ({
      ...s,
      points: DEFAULT_SECTION_POINTS[s.type],
    }));
  }

  const rawSum = sections.reduce(
    (sum, s) => sum + Math.max(0.25, DEFAULT_SECTION_POINTS[s.type]),
    0
  );
  let remaining = 10;
  return sections.map((s, idx) => {
    if (idx === sections.length - 1) {
      return { ...s, points: Math.max(0.25, Math.round(remaining * 100) / 100) };
    }
    const raw = (DEFAULT_SECTION_POINTS[s.type] / rawSum) * 10;
    const rounded = Math.max(0.5, Math.round(raw * 2) / 2);
    remaining = Math.round((remaining - rounded) * 100) / 100;
    return { ...s, points: rounded };
  });
}

export function buildSmartSectionTitle(
  type: QuestionKind,
  questions: Pick<ParsedQuestion, "questionType" | "importCategory">[]
): string {
  const ofType = questions.filter((q) => q.questionType === type);
  if (ofType.length === 0) return SECTION_LABELS[type];

  if (type === "MULTIPLE_CHOICE") {
    return SECTION_LABELS.MULTIPLE_CHOICE;
  }

  if (type === "READING") {
    return SECTION_LABELS.READING;
  }

  return SECTION_LABELS[type];
}

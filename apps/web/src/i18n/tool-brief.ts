import type { Locale } from "@/i18n/config";

/** Choices shown next to "Add to enquiry" in the tools (docs/PROJECT_BRIEF.md). */
const bg = {
  priorities: {
    legend: "Кои приоритети да се добавят",
    hint: "Отговорите ви, метриките и обясненията към резултата не се добавят.",
  },
  process: {
    label: "Кой процес да се добави",
    hint: "Името на процеса и отделните оценки не се добавят.",
  },
};

const en: typeof bg = {
  priorities: {
    legend: "Which priorities to add",
    hint: "Your answers, the metrics and the explanations in the result are not added.",
  },
  process: {
    label: "Which process to add",
    hint: "The name of the process and the single ratings are not added.",
  },
};

export const toolBriefTexts: Record<Locale, typeof bg> = { bg, en };

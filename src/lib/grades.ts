export const GRADE_OPTIONS: { value: string; label: string }[] = [
  { value: "K", label: "Kinder" },
  { value: "1st", label: "Grade 1" },
  { value: "2nd", label: "Grade 2" },
  { value: "3rd", label: "Grade 3" },
  { value: "4th", label: "Grade 4" },
  { value: "5th", label: "Grade 5" },
  { value: "6th", label: "Grade 6" },
  { value: "7th", label: "Grade 7" },
  { value: "8th", label: "Grade 8" },
  { value: "9th", label: "Grade 9" },
  { value: "10+", label: "Grade 10+" },
];

/** 어떤 형태로 입력된 학년이든 목록의 값(K, 1st ... 9th, 10+)으로 바꿔요. 못 알아보면 null */
export function normalizeGrade(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const text = raw.trim();
  if (!text) return null;

  const lower = text.toLowerCase();
  if (
    lower === "k" ||
    lower.startsWith("kinder") ||
    ["킨더", "유치부", "유치원"].includes(text)
  ) {
    return "K";
  }

  const match = text.match(/(\d{1,2})/);
  if (!match) return null;
  const n = Number(match[1]);
  if (n < 1) return null;
  if (n >= 10) return "10+";
  return GRADE_OPTIONS[n].value;
}

/** 화면에 보여줄 이름 (Kinder, Grade 3 ...). 못 알아보는 값은 그대로 보여줘요 */
export function gradeLabel(raw: string | null | undefined): string {
  if (!raw) return "";
  const value = normalizeGrade(raw);
  const option = GRADE_OPTIONS.find((o) => o.value === value);
  return option ? option.label : raw;
}

/** 한 학년 위의 값. 마지막 단계(Grade 10+)는 위 학년이 없어서 null */
export function nextGradeValue(raw: string | null | undefined): string | null {
  const value = normalizeGrade(raw);
  if (!value) return null;
  const index = GRADE_OPTIONS.findIndex((o) => o.value === value);
  return index >= 0 && index < GRADE_OPTIONS.length - 1
    ? GRADE_OPTIONS[index + 1].value
    : null;
}

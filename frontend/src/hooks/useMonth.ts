import { useState } from "react";
import { addDays, toDate, today, toDay } from "../tasks";

/** 1 is Monday and 7 is Sunday, as customary where you live. */
function firstWeekday() {
  try {
    const locale = new Intl.Locale(navigator.language) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    return (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? 1;
  } catch {
    return 1;
  }
}

/** The month a calendar shows, as whole weeks. */
export function useMonth(day: string) {
  const [month, setMonth] = useState(`${day.slice(0, 7)}-01`);
  const first = toDate(month);
  const offset = (first.getDay() - (firstWeekday() % 7) + 7) % 7;
  const start = addDays(month, -offset);
  const length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const days = Array.from({ length: Math.ceil((offset + length) / 7) * 7 }, (_, i) => addDays(start, i));
  return {
    days,
    title: first.toLocaleDateString([], { month: "long", year: "numeric" }),
    weekdays: days.slice(0, 7).map((d) => toDate(d).toLocaleDateString([], { weekday: "short" })),
    contains: (d: string) => d.slice(0, 7) === month.slice(0, 7),
    turn: (by: number) => setMonth(toDay(new Date(first.getFullYear(), first.getMonth() + by, 1))),
    showToday: () => setMonth(`${today().slice(0, 7)}-01`),
  };
}

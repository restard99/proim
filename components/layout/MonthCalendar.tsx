"use client";

import { useState } from "react";
import Link from "next/link";
import { DAY_NAMES, addMonths, dayLabel, dotted, monthDays, weekday } from "@/lib/calendar/dates";
import { holidayName } from "@/lib/calendar/holidays";

// 메인 화면의 작은 달력. today("YYYY-MM-DD")는 서버가 한국 시각으로 정해 넘긴다(브라우저 시간대와 어긋나지 않게).
export function MonthCalendar({ today, marks }: { today: string; marks: Record<string, string> }) {
  const [month, setMonth] = useState(`${today.slice(0, 7)}-01`);
  return (
    <div>
      <div className="flex items-center justify-center gap-3">
        <button type="button" className="gw-round" onClick={() => setMonth(addMonths(month, -1))} aria-label="이전 달">
          ‹
        </button>
        <p className="min-w-24 text-center text-lg font-bold tabular-nums" aria-live="polite">
          {dotted(month.slice(0, 7))}
        </p>
        <button type="button" className="gw-round" onClick={() => setMonth(addMonths(month, 1))} aria-label="다음 달">
          ›
        </button>
      </div>
      <div className="gw-cal">
        {DAY_NAMES.map((d, i) => (
          <div key={d} className={`gw-cal-day ${i === 0 ? "text-[#d92d20]" : ""}`}>
            {d}
          </div>
        ))}
        {monthDays(month).map((d) => {
          const holiday = holidayName(d);
          const color = d === today ? "on" : !d.startsWith(month.slice(0, 7)) ? "off" : weekday(d) === 0 || holiday ? "text-[#d92d20]" : "";
          const note = [holiday, marks[d]].filter(Boolean).join(", ");
          return (
            <Link key={d} href={`/schedule?view=day&date=${d}`} className="gw-cal-cell" title={note || undefined} aria-label={note ? `${dayLabel(d)} ${note}` : dayLabel(d)}>
              <span className={`gw-cal-num ${color}`}>{Number(d.slice(8))}</span>
              {marks[d] && <i className="gw-cal-dot" />}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

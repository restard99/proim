"use client";

import { useState } from "react";

const DAYS = ["일", "월", "화", "수", "목", "금", "토"];
const pad = (n: number) => String(n).padStart(2, "0");

// 월간 달력. today("YYYY-MM-DD")는 서버가 한국 시각으로 정해 넘긴다(브라우저 시간대와 어긋나지 않게).
export function MonthCalendar({
  today,
  marks = {},
  large = false,
}: {
  today: string;
  marks?: Record<string, string>;
  large?: boolean;
}) {
  const [ty, tm] = today.split("-").map(Number);
  const [ym, setYm] = useState({ y: ty, m: tm });
  const move = (d: number) =>
    setYm(({ y, m }) => {
      const n = y * 12 + (m - 1) + d;
      return { y: Math.floor(n / 12), m: (n % 12) + 1 };
    });

  const first = new Date(Date.UTC(ym.y, ym.m - 1, 1));
  const start = first.getUTCDay();
  const total = new Date(Date.UTC(ym.y, ym.m, 0)).getUTCDate();
  const cells = Array.from({ length: Math.ceil((start + total) / 7) * 7 }, (_, i) => {
    const d = new Date(Date.UTC(ym.y, ym.m - 1, i - start + 1));
    return {
      date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
      day: d.getUTCDate(),
      inMonth: d.getUTCMonth() === ym.m - 1,
    };
  });

  return (
    <div>
      <div className="flex items-center justify-center gap-3">
        <button type="button" className="gw-round" onClick={() => move(-1)} aria-label="이전 달">
          ‹
        </button>
        <p className="min-w-24 text-center text-lg font-bold tabular-nums" aria-live="polite">
          {ym.y}.{pad(ym.m)}
        </p>
        <button type="button" className="gw-round" onClick={() => move(1)} aria-label="다음 달">
          ›
        </button>
        {large && (
          <button type="button" className="gw-pill" onClick={() => setYm({ y: ty, m: tm })}>
            오늘
          </button>
        )}
      </div>
      <div className={`gw-cal ${large ? "gw-cal-large" : ""}`}>
        {DAYS.map((d, i) => (
          <div key={d} className={`gw-cal-day ${i === 0 ? "text-[#d92d20]" : ""}`}>
            {d}
          </div>
        ))}
        {cells.map((c, i) => (
          <div key={c.date} className="gw-cal-cell">
            <span
              className={`gw-cal-num ${c.date === today ? "on" : !c.inMonth ? "off" : i % 7 === 0 ? "text-[#d92d20]" : ""}`}
            >
              {c.day}
            </span>
            {marks[c.date] && (large ? <span className="gw-cal-mark">{marks[c.date]}</span> : <i className="gw-cal-dot" title={marks[c.date]} />)}
          </div>
        ))}
      </div>
    </div>
  );
}

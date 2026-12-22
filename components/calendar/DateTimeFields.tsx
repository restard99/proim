"use client";

import { addDays, diffDays, isDate, isTime } from "@/lib/calendar/dates";

export type DateTimeValues = { startDate: string; endDate: string; startTime: string; endTime: string; allDay: boolean };

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

// 시작을 옮기면 일정 길이를 유지한 채 종료도 따라간다.
function moveStart(v: DateTimeValues, date: string, time: string): Partial<DateTimeValues> {
  if (![date, v.startDate, v.endDate].every(isDate) || ![time, v.startTime, v.endTime].every(isTime)) return { startDate: date, startTime: time };
  const days = Math.max(0, diffDays(v.startDate, v.endDate));
  if (v.allDay) return { startDate: date, startTime: time, endDate: addDays(date, days) };
  const end = toMin(time) + Math.max(0, days * 1440 + toMin(v.endTime) - toMin(v.startTime));
  return { startDate: date, startTime: time, endDate: addDays(date, Math.floor(end / 1440)), endTime: toTime(end % 1440) };
}

export function DateTimeFields({ value, onChange }: { value: DateTimeValues; onChange: (values: Partial<DateTimeValues>) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input type="date" required aria-label="시작 날짜" className="gw-input" value={value.startDate} onChange={(e) => onChange(moveStart(value, e.target.value, value.startTime))} />
      {!value.allDay && <input type="time" required aria-label="시작 시각" className="gw-input" value={value.startTime} onChange={(e) => onChange(moveStart(value, value.startDate, e.target.value))} />}
      <span aria-hidden="true">~</span>
      <input type="date" required aria-label="종료 날짜" className="gw-input" value={value.endDate} min={value.startDate} onChange={(e) => onChange({ endDate: e.target.value })} />
      {!value.allDay && <input type="time" required aria-label="종료 시각" className="gw-input" value={value.endTime} onChange={(e) => onChange({ endTime: e.target.value })} />}
      <label className="flex items-center gap-1.5 text-sm">
        <input type="checkbox" className="accent-brine" checked={value.allDay} onChange={(e) => onChange({ allDay: e.target.checked })} />
        종일
      </label>
    </div>
  );
}

// 날짜는 전부 "YYYY-MM-DD" 글자로 다룬다. 계산만 UTC로 해서 서버·브라우저 시간대의 영향을 받지 않는다.
const DAY = 86_400_000;
export const DAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];

const ms = (date: string) => Date.parse(`${date}T00:00:00Z`);
const text = (time: number) => new Date(time).toISOString().slice(0, 10);

export const isDate = (v: unknown): v is string => typeof v === "string" && /^20\d\d-\d\d-\d\d$/.test(v) && !Number.isNaN(ms(v)) && text(ms(v)) === v;
export const isTime = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
export const addDays = (date: string, n: number) => text(ms(date) + n * DAY);
export const diffDays = (from: string, to: string) => Math.round((ms(to) - ms(from)) / DAY);
export const weekday = (date: string) => new Date(ms(date)).getUTCDay();
export const startOfWeek = (date: string) => addDays(date, -weekday(date));

// n달 뒤의 같은 날. 그 달에 없는 날(31일 등)이면 말일로 맞춘다.
export function addMonths(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return text(Date.UTC(y, m - 1 + n, Math.min(d, last)));
}

// 달력 한 장에 보이는 날짜(앞뒤 달 포함, 주 단위)
export function monthDays(date: string): string[] {
  const first = `${date.slice(0, 7)}-01`;
  const start = startOfWeek(first);
  const count = Math.ceil((diffDays(start, addMonths(first, 1)) || 1) / 7) * 7;
  return Array.from({ length: count }, (_, i) => addDays(start, i));
}

export const dotted = (date: string) => date.replaceAll("-", ".");
export const dayLabel = (date: string) => `${dotted(date)}(${DAY_NAMES[weekday(date)]})`;
export const shortDayLabel = (date: string) => `${date.slice(5).replace("-", ".")}(${DAY_NAMES[weekday(date)]})`;

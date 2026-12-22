import { addDays, addMonths, diffDays, shortDayLabel } from "./dates";

export const SCOPES = {
  personal: { label: "내 일정", color: "#2f6fdb", soft: "#e6eefb" },
  team: { label: "부서 일정", color: "#087f92", soft: "#dff1f4" },
  company: { label: "전사 일정", color: "#9a5b4a", soft: "#f6e9e5" },
} as const;
export type Scope = keyof typeof SCOPES;
export const isScope = (v: unknown): v is Scope => typeof v === "string" && Object.hasOwn(SCOPES, v);

export const REPEATS = { none: "반복 안 함", daily: "매일", weekly: "매주", monthly: "매월", yearly: "매년" } as const;
export type Repeat = keyof typeof REPEATS;
export const isRepeat = (v: unknown): v is Repeat => typeof v === "string" && Object.hasOwn(REPEATS, v);

export type CalendarEvent = {
  id: string;
  scope: Scope;
  team: string | null;
  authorId: string | null;
  authorName: string;
  title: string;
  place: string;
  startDate: string;
  endDate: string;
  startTime: string | null; // "HH:MM", 종일이면 null
  endTime: string | null;
  repeat: Repeat;
  repeatUntil: string | null;
  attending: boolean; // 내가 참석자인지
};

// 달력에 그리는 한 칸짜리(또는 여러 날) 일정. 반복 일정은 날짜마다 하나씩 생긴다.
export type Occurrence = { event: CalendarEvent; start: string; end: string };

export const canUseCompanyScope = (role: string | null) => role === "admin" || role === "ceo" || role === "leader";
export const roleScopes = (role: string | null, team: string | null): Scope[] => [
  "personal",
  ...(team ? (["team"] as const) : []),
  ...(canUseCompanyScope(role) ? (["company"] as const) : []),
];

export function expand(events: CalendarEvent[], from: string, to: string): Occurrence[] {
  const list: Occurrence[] = [];
  for (const event of events) {
    const span = diffDays(event.startDate, event.endDate);
    const push = (start: string) => {
      const end = addDays(start, span);
      if (start <= to && end >= from) list.push({ event, start, end });
    };
    if (event.repeat === "none" || !event.repeatUntil) {
      push(event.startDate);
      continue;
    }
    const last = event.repeatUntil < to ? event.repeatUntil : to;
    if (event.repeat === "daily" || event.repeat === "weekly") {
      const step = event.repeat === "daily" ? 1 : 7;
      const skip = Math.max(0, Math.floor((diffDays(event.startDate, from) - span) / step));
      for (let d = addDays(event.startDate, skip * step); d <= last; d = addDays(d, step)) push(d);
    } else {
      const step = event.repeat === "monthly" ? 1 : 12;
      const day = event.startDate.slice(8);
      for (let i = 0; ; i += step) {
        const d = addMonths(event.startDate, i);
        if (d > last) break;
        if (d.slice(8) === day) push(d); // 31일처럼 그 달에 없는 날은 건너뛴다
      }
    }
  }
  return list.sort((a, b) => a.start.localeCompare(b.start) || (a.event.startTime ?? "").localeCompare(b.event.startTime ?? "") || a.event.title.localeCompare(b.event.title));
}

export function whenLabel(o: Occurrence): string {
  const { startTime, endTime } = o.event;
  if (o.start === o.end) return `${shortDayLabel(o.start)} ${startTime ? `${startTime} ~ ${endTime}` : "종일"}`;
  return `${shortDayLabel(o.start)}${startTime ? ` ${startTime}` : ""} ~ ${shortDayLabel(o.end)}${endTime ? ` ${endTime}` : ""}`;
}

export const eventHref = (o: Occurrence) => `/schedule/event/${o.event.id}${o.event.repeat === "none" ? "" : `?date=${o.start}`}`;

// 한 주(또는 며칠) 안에서 겹치지 않게 줄을 배정한다. col은 0부터, span은 칸 수.
export type Bar = Occurrence & { col: number; span: number; lane: number };
export function layoutBars(occurrences: Occurrence[], days: string[]): Bar[] {
  const first = days[0];
  const last = days[days.length - 1];
  const ends: string[] = []; // 줄마다 마지막으로 찬 날짜
  return occurrences
    .filter((o) => o.start <= last && o.end >= first)
    .sort((a, b) => a.start.localeCompare(b.start) || diffDays(b.start, b.end) - diffDays(a.start, a.end) || (a.event.startTime ?? "").localeCompare(b.event.startTime ?? ""))
    .map((o) => {
      const from = o.start < first ? first : o.start;
      const to = o.end > last ? last : o.end;
      let lane = ends.findIndex((end) => end < from);
      if (lane < 0) lane = ends.length;
      ends[lane] = to;
      return { ...o, col: diffDays(first, from), span: diffDays(from, to) + 1, lane };
    });
}

// 하루 안에서 시간이 겹치는 일정을 나란히 놓는다.
export type Block = Occurrence & { top: number; bottom: number; index: number; count: number };
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export function layoutBlocks(occurrences: Occurrence[], day: string): Block[] {
  const blocks: Block[] = occurrences
    .filter((o) => o.start === day && o.end === day && o.event.startTime)
    .map((o) => {
      const top = minutes(o.event.startTime!);
      return { ...o, top, bottom: Math.min(1440, Math.max(minutes(o.event.endTime!), top + 30)), index: 0, count: 1 };
    })
    .sort((a, b) => a.top - b.top || b.bottom - a.bottom);
  let group: Block[] = [];
  let groupEnd = -1;
  const close = () => {
    const count = Math.max(1, ...group.map((b) => b.index + 1));
    for (const b of group) b.count = count;
  };
  for (const block of blocks) {
    if (block.top >= groupEnd) {
      close();
      group = [];
      groupEnd = -1;
    }
    while (group.some((b) => b.index === block.index && b.bottom > block.top)) block.index++;
    group.push(block);
    groupEnd = Math.max(groupEnd, block.bottom);
  }
  close();
  return blocks;
}

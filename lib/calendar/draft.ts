import { addDays } from "./dates";
import type { Repeat, Scope } from "./events";

export type EventDraft = {
  id?: string;
  scope: Scope;
  title: string;
  place: string;
  content: string;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  allDay: boolean;
  repeat: Repeat;
  repeatUntil: string | null;
  attendees: { id: string; name: string }[];
};

const two = (n: number) => String(n).padStart(2, "0");

// 다음 30분 단위 시각. 밤 11시 반이 지났으면 "00:00".
export function nextHalfHour(now: string): string {
  const [h, m] = now.split(":").map(Number);
  return m < 30 ? `${two(h)}:30` : `${two((h + 1) % 24)}:00`;
}

// 1시간짜리 빈 일정
export function newDraft(startDate: string, startTime: string, allDay = false): EventDraft {
  const hour = Number(startTime.slice(0, 2));
  return {
    scope: "personal",
    title: "",
    place: "",
    content: "",
    startDate,
    endDate: hour === 23 && !allDay ? addDays(startDate, 1) : startDate,
    startTime,
    endTime: `${two((hour + 1) % 24)}:${startTime.slice(3)}`,
    allDay,
    repeat: "none",
    repeatUntil: null,
    attendees: [],
  };
}

// 팝업에서 "일정상세 입력"을 누르면 쓰던 내용을 등록 화면으로 넘긴다(주소에 남기지 않도록 메모리로만).
let handoff: EventDraft | null = null;
export const handOver = (draft: EventDraft | null) => void (handoff = draft);
export const handedOver = () => handoff;

import { notFound, redirect } from "next/navigation";
import { EventForm } from "@/components/calendar/EventForm";
import { getViewer } from "@/lib/board/queries";
import { addDays, isDate, isTime } from "@/lib/calendar/dates";
import { newDraft, nextHalfHour, type EventDraft } from "@/lib/calendar/draft";
import { roleScopes } from "@/lib/calendar/events";
import { getColleagues, getEvent } from "@/lib/calendar/queries";
import { kstNow, kstToday } from "@/lib/kst";

type Params = Promise<{ id?: string | string[]; date?: string | string[]; time?: string | string[] }>;

export default async function ScheduleWritePage({ searchParams }: { searchParams: Params }) {
  const sp = await searchParams;
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  const id = typeof sp.id === "string" ? sp.id : undefined;
  const event = id ? await getEvent(viewer.id, id) : null;
  if (id && (!event || event.authorId !== viewer.id)) notFound();

  // 시각을 정하지 않으면 다음 30분 단위부터 1시간
  const now = kstNow();
  const startTime = isTime(sp.time) ? sp.time : nextHalfHour(now);
  const startDate = isDate(sp.date) ? sp.date : now >= "23:30" ? addDays(kstToday(), 1) : kstToday();

  const draft: EventDraft = event
    ? {
        id: event.id,
        scope: event.scope,
        title: event.title,
        place: event.place,
        content: event.content,
        startDate: event.startDate,
        endDate: event.endDate,
        startTime: event.startTime ?? "09:00",
        endTime: event.endTime ?? "18:00",
        allDay: event.startTime === null,
        repeat: event.repeat,
        repeatUntil: event.repeatUntil,
        attendees: event.attendees,
      }
    : newDraft(startDate, startTime);

  return (
    <div className="gw-page">
      <h1 className="gw-page-title">{event ? "일정 수정" : "일정등록"}</h1>
      <EventForm
        key={event?.id ?? `${startDate}${startTime}`}
        draft={draft}
        scopes={[...new Set([...roleScopes(viewer.role, viewer.team), draft.scope])]}
        colleagues={await getColleagues(viewer.id)}
      />
    </div>
  );
}

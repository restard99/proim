import { notFound, redirect } from "next/navigation";
import { EventActions, MarkEventRead } from "@/components/calendar/EventActions";
import { getViewer } from "@/lib/board/queries";
import { diffDays, addDays, dotted, isDate } from "@/lib/calendar/dates";
import { REPEATS, SCOPES, expand, whenLabel } from "@/lib/calendar/events";
import { getEvent } from "@/lib/calendar/queries";

export default async function EventPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ date?: string | string[] }> }) {
  const { id } = await params;
  const { date } = await searchParams;
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  const event = await getEvent(viewer.id, id);
  if (!event) notFound();

  // 반복 일정은 달력에서 고른 날짜를 보여준다. 그 날짜에 일정이 없으면 첫 날짜.
  const picked = isDate(date) ? expand([event], date, date).find((o) => o.start === date) : undefined;
  const occurrence = picked ?? { event, start: event.startDate, end: addDays(event.startDate, diffDays(event.startDate, event.endDate)) };
  const mine = event.authorId === viewer.id;
  const rows: [string, React.ReactNode][] = [
    ["일시", `${occurrence.start.slice(0, 4)}. ${whenLabel(occurrence)}`],
    ...(event.repeat !== "none" ? ([["반복", `${REPEATS[event.repeat]}, ${dotted(event.repeatUntil!)}까지`]] as [string, string][]) : []),
    ["캘린더", event.scope === "team" ? `${event.team} 일정` : event.scope === "personal" && !mine ? "참석 일정" : SCOPES[event.scope].label],
    ["장소", event.place || "-"],
    ["등록자", event.authorName],
    ["참석자", event.attendees.length > 0 ? event.attendees.map((a) => a.name).join(", ") : "-"],
    ["내용", <span key="c" className="whitespace-pre-wrap break-words">{event.content || "-"}</span>],
  ];
  return (
    <div className="gw-page">
      <MarkEventRead eventId={event.id} />
      <h1 className="gw-page-title break-words">{event.title}</h1>
      <dl className="mt-4 max-w-4xl border-t border-inktext text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[80px_minmax(0,1fr)] gap-4 border-b border-mist px-2 py-3">
            <dt className="text-muted">{label}</dt>
            <dd className="min-w-0">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="max-w-4xl">
        <EventActions eventId={event.id} repeating={event.repeat !== "none"} canEdit={mine} canDelete={mine || (viewer.role === "admin" && event.scope !== "personal")} attending={event.attending} />
      </div>
    </div>
  );
}

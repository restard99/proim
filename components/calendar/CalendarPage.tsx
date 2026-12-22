import { redirect } from "next/navigation";
import { CalendarBoard, VIEWS, viewRange, type View } from "./CalendarBoard";
import { getViewer } from "@/lib/board/queries";
import { isDate } from "@/lib/calendar/dates";
import { nextHalfHour } from "@/lib/calendar/draft";
import { roleScopes } from "@/lib/calendar/events";
import { getOccurrences, type Filter } from "@/lib/calendar/queries";
import { QuickAdd } from "./QuickAdd";
import { getMyWorklogMarks } from "@/lib/home/worklog-marks";
import { kstNow, kstToday } from "@/lib/kst";

export type CalendarParams = Promise<{ view?: string | string[]; date?: string | string[] }>;

// 전체·내·부서·전사 일정이 함께 쓰는 화면. 보기 방식과 날짜는 주소에 담는다.
export async function CalendarPage({ filter, searchParams }: { filter: Filter; searchParams: CalendarParams }) {
  const sp = await searchParams;
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  const today = kstToday();
  const view: View = typeof sp.view === "string" && Object.hasOwn(VIEWS, sp.view) ? (sp.view as View) : "month";
  const date = isDate(sp.date) ? sp.date : today;
  const { from, to } = viewRange(view, date);
  const withWorklogs = view === "month" && (filter === "all" || filter === "mine");
  const [occurrences, worklogs] = await Promise.all([getOccurrences(viewer.id, from, to, filter), withWorklogs ? getMyWorklogMarks() : {}]);
  const now = kstNow();
  return (
    <QuickAdd scopes={roleScopes(viewer.role, viewer.team)} defaultTime={nextHalfHour(now)}>
      <CalendarBoard filter={filter} view={view} date={date} today={today} now={now} occurrences={occurrences} worklogs={worklogs} />
    </QuickAdd>
  );
}

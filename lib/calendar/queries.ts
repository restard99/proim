import "server-only";
import { createClient } from "@/lib/supabase/server";
import { isViewingAs } from "@/lib/view-as-server";
import { expand, type CalendarEvent, type Occurrence, type Repeat, type Scope } from "./events";

export const FILTERS = { all: "전체 일정", mine: "내 일정", team: "부서 일정", company: "전사 일정" } as const;
export type Filter = keyof typeof FILTERS;

const COLUMNS = "id, scope, team, author_id, author_name, title, place, start_date, end_date, start_time, end_time, repeat, repeat_until, calendar_attendees(user_id, user_name)";
type Row = {
  id: string;
  scope: Scope;
  team: string | null;
  author_id: string | null;
  author_name: string;
  title: string;
  place: string;
  content?: string;
  start_date: string;
  end_date: string;
  start_time: string | null;
  end_time: string | null;
  repeat: Repeat;
  repeat_until: string | null;
  calendar_attendees: { user_id: string; user_name: string }[];
};

const toEvent = (r: Row, userId: string): CalendarEvent => ({
  id: r.id,
  scope: r.scope,
  team: r.team,
  authorId: r.author_id,
  authorName: r.author_name,
  title: r.title,
  place: r.place,
  startDate: r.start_date,
  endDate: r.end_date,
  startTime: r.start_time?.slice(0, 5) ?? null,
  endTime: r.end_time?.slice(0, 5) ?? null,
  repeat: r.repeat,
  repeatUntil: r.repeat_until,
  attending: r.calendar_attendees.some((a) => a.user_id === userId),
});

// 기간 안의 일정. 볼 수 있는 일정만 조회 정책이 돌려준다. 불러오지 못하면 null.
export async function getOccurrences(userId: string, from: string, to: string, filter: Filter = "all"): Promise<Occurrence[] | null> {
  const supabase = await createClient();
  const hidePersonal = await isViewingAs(); // 관리자가 이 직원으로 보는 중이면 개인 일정을 감춘다
  const rows: Row[] = [];
  const PAGE = 1000; // 한 번에 1,000건까지만 돌려주므로 나눠 받는다
  for (let page = 0; ; page++) {
    let query = supabase.from("calendar_events").select(COLUMNS).lte("start_date", to).gte("last_date", from);
    if (filter === "team" || filter === "company") query = query.eq("scope", filter);
    if (hidePersonal) query = query.neq("scope", "personal");
    const { data, error } = await query.order("start_date").order("id").range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) {
      console.error("getOccurrences", error.message);
      return null;
    }
    rows.push(...(data as unknown as Row[]));
    if (data.length < PAGE) break;
  }
  const events = rows.map((r) => toEvent(r, userId)).filter((e) => filter !== "mine" || e.attending || (e.scope === "personal" && e.authorId === userId));
  return expand(events, from, to);
}

export type EventDetail = CalendarEvent & { content: string; attendees: { id: string; name: string }[] };
export async function getEvent(userId: string, id: string): Promise<EventDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("calendar_events").select(`${COLUMNS}, content`).eq("id", id).maybeSingle();
  if (error) throw new Error("일정을 불러오지 못했습니다.");
  const row = data as unknown as Row | null;
  if (!row || (row.scope === "personal" && (await isViewingAs()))) return null;
  return {
    ...toEvent(row, userId),
    content: row.content ?? "",
    attendees: row.calendar_attendees.map((a) => ({ id: a.user_id, name: a.user_name })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export type Colleague = { id: string; name: string; team: string };
export async function getColleagues(userId: string): Promise<Colleague[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("id, full_name, team").eq("status", "approved").neq("id", userId).order("team").order("full_name");
  return (data ?? []).map((p) => ({ id: p.id, name: p.full_name ?? "이름 없음", team: p.team ?? "소속 없음" }));
}

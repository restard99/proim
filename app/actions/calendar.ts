"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isViewingAs } from "@/lib/view-as-server";
import { diffDays, isDate, isTime } from "@/lib/calendar/dates";
import { isRepeat, isScope, type Repeat, type Scope } from "@/lib/calendar/events";

type Fail = { ok: false; message: string };
export type EventInput = {
  id?: string;
  scope: Scope;
  title: string;
  place: string;
  content: string;
  startDate: string;
  endDate: string;
  startTime: string | null;
  endTime: string | null;
  repeat: Repeat;
  repeatUntil: string | null;
  attendeeIds: string[];
};

const MAX_SPAN: Record<Repeat, number> = { none: 366, daily: 0, weekly: 6, monthly: 27, yearly: 366 };

function problem(i: EventInput): string | null {
  if (!isScope(i.scope) || !isRepeat(i.repeat)) return "일정 종류를 선택하세요.";
  if (!i.title.trim()) return "제목을 입력하세요.";
  if (i.title.trim().length > 200) return "제목은 200자 이하로 입력하세요.";
  if (i.place.length > 200) return "장소는 200자 이하로 입력하세요.";
  if (i.content.length > 5000) return "내용은 5,000자 이하로 입력하세요.";
  if (!isDate(i.startDate) || !isDate(i.endDate)) return "날짜를 확인하세요.";
  if (i.endDate < i.startDate) return "종료 날짜가 시작 날짜보다 빠릅니다.";
  const allDay = i.startTime === null && i.endTime === null;
  if (!allDay && (!isTime(i.startTime) || !isTime(i.endTime))) return "시각을 입력하세요.";
  if (!allDay && i.startDate === i.endDate && i.endTime! < i.startTime!) return "종료 시각이 시작 시각보다 빠릅니다.";
  if (diffDays(i.startDate, i.endDate) > MAX_SPAN[i.repeat]) return i.repeat === "none" ? "일정은 1년을 넘을 수 없습니다." : "반복 간격보다 긴 일정은 반복할 수 없습니다.";
  if (i.repeat !== "none") {
    if (!isDate(i.repeatUntil)) return "반복 종료 날짜를 입력하세요.";
    if (i.repeatUntil < i.startDate) return "반복 종료 날짜가 시작 날짜보다 빠릅니다.";
    if (diffDays(i.startDate, i.repeatUntil) > 1830) return "반복은 5년까지 가능합니다.";
  }
  if (i.attendeeIds.length > 200) return "참석자는 200명까지 가능합니다.";
  return null;
}

// 권한은 전부 DB 정책이 판정한다. 작성자·부서·알림은 DB 트리거가 처리한다.
export async function saveEvent(input: EventInput): Promise<{ ok: true; id: string; warning?: string } | Fail> {
  const message = problem(input);
  if (message) return { ok: false, message };
  if (input.scope === "personal" && (await isViewingAs())) return { ok: false, message: "다른 직원으로 보는 중에는 내 일정을 등록할 수 없습니다." };

  const supabase = await createClient();
  const values = {
    scope: input.scope,
    title: input.title.trim(),
    place: input.place.trim(),
    content: input.content.trim(),
    start_date: input.startDate,
    end_date: input.endDate,
    start_time: input.startTime,
    end_time: input.endTime,
    repeat: input.repeat,
    repeat_until: input.repeat === "none" ? null : input.repeatUntil,
  };

  // 뺀 참석자에게 변경 알림이 가지 않도록, 수정할 때는 참석자부터 정리한다.
  let current: string[] = [];
  let failed = false;
  if (input.id) {
    const { data, error } = await supabase.from("calendar_attendees").select("user_id").eq("event_id", input.id);
    if (error) return { ok: false, message: "저장 중 오류가 발생했습니다." };
    current = data.map((a) => a.user_id as string);
    const removed = current.filter((id) => !input.attendeeIds.includes(id));
    if (removed.length > 0) {
      const { error: removeError } = await supabase.from("calendar_attendees").delete().eq("event_id", input.id).in("user_id", removed);
      failed = Boolean(removeError);
    }
  }

  const { data, error } = input.id
    ? await supabase.from("calendar_events").update(values).eq("id", input.id).select("id").maybeSingle()
    : await supabase.from("calendar_events").insert(values).select("id").single();
  if (error?.code === "42501" || (!error && !data)) return { ok: false, message: "이 일정을 등록하거나 고칠 권한이 없습니다." };
  if (error || !data) {
    console.error("saveEvent", error?.message);
    return { ok: false, message: "저장 중 오류가 발생했습니다." };
  }

  const added = [...new Set(input.attendeeIds)].filter((id) => !current.includes(id));
  if (added.length > 0) {
    const { error: addError } = await supabase.from("calendar_attendees").insert(added.map((user_id) => ({ event_id: data.id, user_id })));
    failed ||= Boolean(addError);
  }
  revalidatePath("/schedule", "layout");
  revalidatePath("/");
  return { ok: true, id: data.id, warning: failed ? "일정은 저장됐지만 참석자를 모두 반영하지 못했습니다. 일정을 수정해 다시 시도해 주세요." : undefined };
}

export async function deleteEvent(id: string): Promise<{ ok: true } | Fail> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("calendar_events").delete().eq("id", id).select("id");
  if (error || data.length === 0) return { ok: false, message: "일정을 삭제하지 못했습니다." };
  revalidatePath("/schedule", "layout");
  revalidatePath("/");
  return { ok: true };
}

// 참석자 본인이 일정에서 빠진다.
export async function leaveEvent(id: string): Promise<{ ok: true } | Fail> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "로그인이 필요합니다." };
  const { data, error } = await supabase.from("calendar_attendees").delete().eq("event_id", id).eq("user_id", user.id).select("event_id");
  if (error || data.length === 0) return { ok: false, message: "참석 취소를 하지 못했습니다." };
  revalidatePath("/schedule", "layout");
  revalidatePath("/");
  return { ok: true };
}

export async function markEventRead(id: string): Promise<void> {
  const supabase = await createClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("event_id", id).is("read_at", null);
}

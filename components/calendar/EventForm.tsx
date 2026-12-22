"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveEvent } from "@/app/actions/calendar";
import { addDays, addMonths, diffDays, isDate, isTime } from "@/lib/calendar/dates";
import { REPEATS, SCOPES, type Repeat, type Scope } from "@/lib/calendar/events";
import type { Colleague } from "@/lib/calendar/queries";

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

const SCOPE_HELP: Record<Scope, string> = {
  personal: "나와 참석자만 볼 수 있습니다. 관리자에게도 보이지 않습니다.",
  team: "같은 부서 직원과 관리자가 볼 수 있습니다.",
  company: "모든 직원이 볼 수 있습니다.",
};

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

function Row({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-x-4 gap-y-1.5 py-2 sm:grid-cols-[90px_minmax(0,1fr)]">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="text-sm font-medium sm:pt-2">
          {label}
        </label>
      ) : (
        <div className="text-sm font-medium sm:pt-2">{label}</div>
      )}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function EventForm({ draft, scopes, colleagues }: { draft: EventDraft; scopes: Scope[]; colleagues: Colleague[] }) {
  const router = useRouter();
  const [form, setForm] = useState(draft);
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (values: Partial<EventDraft>) => setForm((f) => ({ ...f, ...values }));
  const dirty = JSON.stringify(form) !== JSON.stringify(draft);

  // 시작을 옮기면 일정 길이를 유지한 채 종료도 따라간다.
  function moveStart(date: string, time: string) {
    if (!isDate(date) || !isTime(time) || !isDate(form.startDate) || !isDate(form.endDate) || !isTime(form.startTime) || !isTime(form.endTime)) return set({ startDate: date, startTime: time });
    const length = Math.max(0, diffDays(form.startDate, form.endDate) * 1440 + toMin(form.endTime) - toMin(form.startTime));
    const end = toMin(time) + length;
    const endDate = form.allDay ? addDays(date, Math.max(0, diffDays(form.startDate, form.endDate))) : addDays(date, Math.floor(end / 1440));
    set({ startDate: date, startTime: time, endDate, ...(form.allDay ? {} : { endTime: toTime(end % 1440) }) });
  }

  const picked = new Set(form.attendees.map((a) => a.id));
  const toggle = (people: Colleague[], on: boolean) => {
    const ids = new Set(people.map((p) => p.id));
    set({ attendees: [...form.attendees.filter((a) => !ids.has(a.id)), ...(on ? people.map(({ id, name }) => ({ id, name })) : [])] });
  };
  const found = colleagues.filter((c) => `${c.name} ${c.team}`.includes(query.trim()));
  const teams = [...new Set(found.map((c) => c.team))];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setError(null);
    setSaving(true);
    try {
      const { allDay, attendees, ...values } = form;
      const result = await saveEvent({
        ...values,
        startTime: allDay ? null : form.startTime,
        endTime: allDay ? null : form.endTime,
        attendeeIds: attendees.map((a) => a.id),
      });
      if (!result.ok) throw new Error(result.message);
      if (result.warning) window.alert(result.warning);
      if (draft.id) router.push(`/schedule/event/${result.id}`);
      else router.push(`/schedule?view=month&date=${form.startDate}`);
    } catch (err) {
      setError(err instanceof Error && /[가-힣]/.test(err.message) ? err.message : "저장하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.");
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 max-w-4xl border-t border-mist pt-2">
      <Row label="제목" htmlFor="ev-title">
        <input id="ev-title" className="gw-input w-full" value={form.title} maxLength={200} onChange={(e) => set({ title: e.target.value })} />
      </Row>
      <Row label="일시">
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" required aria-label="시작 날짜" className="gw-input" value={form.startDate} onChange={(e) => moveStart(e.target.value, form.startTime)} />
          {!form.allDay && <input type="time" required aria-label="시작 시각" className="gw-input" value={form.startTime} onChange={(e) => moveStart(form.startDate, e.target.value)} />}
          <span aria-hidden="true">~</span>
          <input type="date" required aria-label="종료 날짜" className="gw-input" value={form.endDate} min={form.startDate} onChange={(e) => set({ endDate: e.target.value })} />
          {!form.allDay && <input type="time" required aria-label="종료 시각" className="gw-input" value={form.endTime} onChange={(e) => set({ endTime: e.target.value })} />}
          <label className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" className="accent-brine" checked={form.allDay} onChange={(e) => set({ allDay: e.target.checked })} />
            종일
          </label>
        </div>
      </Row>
      <Row label="반복">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <select
            aria-label="반복"
            className="gw-input bg-white"
            value={form.repeat}
            onChange={(e) => {
              const repeat = e.target.value as Repeat;
              const until = isDate(form.startDate) ? addMonths(form.startDate, repeat === "yearly" ? 60 : repeat === "monthly" ? 12 : 3) : null;
              set({ repeat, repeatUntil: repeat === "none" ? null : until });
            }}
          >
            {(Object.keys(REPEATS) as Repeat[]).map((r) => (
              <option key={r} value={r}>
                {REPEATS[r]}
              </option>
            ))}
          </select>
          {form.repeat !== "none" && (
            <>
              <input type="date" required aria-label="반복 종료 날짜" className="gw-input" value={form.repeatUntil ?? ""} min={form.startDate} onChange={(e) => set({ repeatUntil: e.target.value })} />
              <span>까지</span>
            </>
          )}
        </div>
      </Row>
      <Row label="캘린더">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm sm:pt-2" role="radiogroup" aria-label="캘린더">
          {scopes.map((s) => (
            <label key={s} className="flex items-center gap-2">
              <input type="radio" name="scope" className="accent-brine" checked={form.scope === s} onChange={() => set({ scope: s })} />
              {SCOPES[s].label}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-muted">{SCOPE_HELP[form.scope]}</p>
      </Row>
      <Row label="참석자">
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          {form.attendees.map((a) => (
            <span key={a.id} className="flex items-center gap-1 rounded-full bg-[#eef2f4] py-1 pl-3 pr-1.5">
              {a.name}
              <button type="button" className="grid h-5 w-5 place-items-center rounded-full text-muted hover:text-crimsond" aria-label={`${a.name} 빼기`} onClick={() => set({ attendees: form.attendees.filter((x) => x.id !== a.id) })}>
                ×
              </button>
            </span>
          ))}
          <button type="button" className="gw-pill" aria-expanded={picking} onClick={() => setPicking(!picking)}>
            {picking ? "선택 닫기" : "참석자 선택"}
          </button>
        </div>
        {picking && (
          <div className="mt-2 rounded-lg border border-mist p-3">
            <input type="search" className="gw-input w-full" placeholder="이름·부서 검색" aria-label="참석자 이름·부서 검색" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} />
            <div className="mt-2 max-h-64 overflow-y-auto">
              {teams.length === 0 && <p className="py-6 text-center text-sm text-muted">검색 결과가 없습니다.</p>}
              {teams.map((team) => {
                const people = found.filter((c) => c.team === team);
                const every = people.every((p) => picked.has(p.id));
                return (
                  <fieldset key={team} className="border-b border-mist py-2 last:border-0">
                    <legend className="sr-only">{team}</legend>
                    <label className="flex w-fit items-center gap-2 text-sm font-semibold">
                      <input type="checkbox" className="accent-brine" checked={every} onChange={() => toggle(people, !every)} />
                      {team} 전체
                    </label>
                    <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1.5 pl-6 text-sm">
                      {people.map((p) => (
                        <label key={p.id} className="flex items-center gap-1.5">
                          <input type="checkbox" className="accent-brine" checked={picked.has(p.id)} onChange={(e) => toggle([p], e.target.checked)} />
                          {p.name}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                );
              })}
            </div>
          </div>
        )}
        {form.attendees.length > 0 && <p className="mt-1 text-xs text-muted">새로 넣은 참석자에게 알림이 갑니다. 일시나 장소를 바꾸면 다시 알립니다.</p>}
      </Row>
      <Row label="장소" htmlFor="ev-place">
        <input id="ev-place" className="gw-input w-full" value={form.place} maxLength={200} onChange={(e) => set({ place: e.target.value })} />
      </Row>
      <Row label="내용" htmlFor="ev-content">
        <textarea id="ev-content" rows={7} className="w-full rounded-lg border border-[#ccd5da] px-3 py-2 text-sm" value={form.content} maxLength={5000} onChange={(e) => set({ content: e.target.value })} />
      </Row>
      {draft.id && draft.repeat !== "none" && <p className="mt-2 text-center text-sm text-muted">반복 일정은 수정하면 모든 날짜에 함께 적용됩니다.</p>}
      {error && (
        <p className="mt-3 text-center text-sm text-crimsond" role="alert">
          {error}
        </p>
      )}
      <div className="mt-5 flex justify-center gap-2">
        <button type="submit" className="gw-btn gw-btn-main !px-6" disabled={saving}>
          {saving ? "저장 중" : "확인"}
        </button>
        <button type="button" className="gw-btn" disabled={saving} onClick={() => (!dirty || window.confirm("작성한 내용이 사라집니다. 나갈까요?")) && router.back()}>
          취소
        </button>
      </div>
    </form>
  );
}

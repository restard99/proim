"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { saveEvent } from "@/app/actions/calendar";
import { handOver, newDraft, type EventDraft } from "@/lib/calendar/draft";
import { SCOPES, type Scope } from "@/lib/calendar/events";
import { DateTimeFields } from "./DateTimeFields";

// 달력의 빈 칸(data-date가 있는 링크)을 누르면 화면을 옮기지 않고 등록 팝업을 띄운다.
export function QuickAdd({ scopes, defaultTime, children }: { scopes: Scope[]; defaultTime: string; children: React.ReactNode }) {
  const [draft, setDraft] = useState<EventDraft | null>(null);
  return (
    <div
      onClickCapture={(e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey) return; // 새 탭으로 여는 동작은 그대로 둔다
        const slot = (e.target as Element).closest<HTMLElement>("[data-date]");
        if (!slot) return;
        e.preventDefault();
        setDraft(newDraft(slot.dataset.date!, slot.dataset.time ?? defaultTime, slot.dataset.allday === "true"));
      }}
    >
      {children}
      {draft && <QuickAddDialog initial={draft} scopes={scopes} onClose={() => setDraft(null)} />}
    </div>
  );
}

function Row({ label, htmlFor, required, children }: { label: string; htmlFor?: string; required?: boolean; children: React.ReactNode }) {
  const text = (
    <>
      {label}
      {required && (
        <span className="ml-1 text-[#d92d20]" aria-hidden="true">
          *
        </span>
      )}
    </>
  );
  return (
    <div className="grid gap-x-4 gap-y-1.5 py-2.5 sm:grid-cols-[84px_minmax(0,1fr)] sm:items-center">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="text-sm">
          {text}
        </label>
      ) : (
        <div className="text-sm">{text}</div>
      )}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function QuickAddDialog({ initial, scopes, onClose }: { initial: EventDraft; scopes: Scope[]; onClose: () => void }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (values: Partial<EventDraft>) => setForm((f) => ({ ...f, ...values }));
  const own = scopes.filter((s) => s !== "company");

  useEffect(() => {
    dialog.current?.showModal();
    titleInput.current?.focus();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setError(null);
    setSaving(true);
    try {
      const { allDay, attendees, ...values } = form;
      const result = await saveEvent({ ...values, startTime: allDay ? null : form.startTime, endTime: allDay ? null : form.endTime, attendeeIds: attendees.map((a) => a.id) });
      if (!result.ok) throw new Error(result.message);
      router.refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error && /[가-힣]/.test(err.message) ? err.message : "저장하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.");
      setSaving(false);
    }
  }

  return (
    <dialog ref={dialog} className="gw-dialog" aria-labelledby="quick-heading" onClose={onClose} onCancel={(e) => saving && e.preventDefault()}>
      <form onSubmit={submit} className="p-6 sm:p-7">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="quick-heading" className="text-lg font-bold">
            일정등록
          </h2>
          <button type="button" className="gw-iconbtn -mr-2" aria-label="닫기" disabled={saving} onClick={onClose}>
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
              <path d="M5 5l14 14M19 5 5 19" />
            </svg>
          </button>
        </div>
        <Row label="일정명" htmlFor="quick-title" required>
          <input id="quick-title" ref={titleInput} aria-required="true" className="gw-input w-full" value={form.title} maxLength={200} onChange={(e) => set({ title: e.target.value })} />
        </Row>
        <Row label="일시">
          <DateTimeFields value={form} onChange={set} />
        </Row>
        {scopes.includes("company") && (
          <Row label="전사일정">
            <label className="flex w-fit items-center gap-2 text-sm">
              <input type="checkbox" className="accent-brine" checked={form.scope === "company"} onChange={(e) => set({ scope: e.target.checked ? "company" : "personal" })} />
              전사일정
            </label>
          </Row>
        )}
        <Row label="내 캘린더" htmlFor="quick-scope">
          <select id="quick-scope" className="gw-input bg-white disabled:opacity-50" disabled={form.scope === "company"} value={form.scope === "company" ? "personal" : form.scope} onChange={(e) => set({ scope: e.target.value as Scope })}>
            {own.map((s) => (
              <option key={s} value={s}>
                {s === "personal" ? "(기본) 내 일정" : SCOPES[s].label}
              </option>
            ))}
          </select>
        </Row>
        <Row label="장소" htmlFor="quick-place">
          <input id="quick-place" className="gw-input w-full" value={form.place} maxLength={200} onChange={(e) => set({ place: e.target.value })} />
        </Row>
        {error && (
          <p className="mt-2 text-sm text-crimsond" role="alert">
            {error}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="gw-btn" disabled={saving} onClick={onClose}>
            취소
          </button>
          <button
            type="button"
            className="gw-btn gw-btn-main"
            disabled={saving}
            onClick={() => {
              handOver(form);
              router.push("/schedule/write");
            }}
          >
            일정상세 입력
          </button>
          <button type="submit" className="gw-btn gw-btn-main" disabled={saving}>
            {saving ? "저장 중" : "확인"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

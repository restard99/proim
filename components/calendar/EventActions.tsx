"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { deleteEvent, leaveEvent, markEventRead } from "@/app/actions/calendar";

export function MarkEventRead({ eventId }: { eventId: string }) {
  useEffect(() => {
    void markEventRead(eventId);
  }, [eventId]);
  return null;
}

export function EventActions({ eventId, repeating, canEdit, canDelete, attending }: { eventId: string; repeating: boolean; canEdit: boolean; canDelete: boolean; attending: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (question: string, action: (id: string) => Promise<{ ok: true } | { ok: false; message: string }>) => {
    if (!window.confirm(question)) return;
    start(async () => {
      const result = await action(eventId).catch(() => ({ ok: false as const, message: "처리하지 못했습니다. 다시 시도해 주세요." }));
      if (result.ok) router.push("/schedule");
      else setError(result.message);
    });
  };
  return (
    <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
      <Link href="/schedule" className="gw-btn">
        캘린더로
      </Link>
      {canEdit && (
        <Link href={`/schedule/write?id=${eventId}`} className="gw-btn">
          수정
        </Link>
      )}
      {attending && !canEdit && (
        <button type="button" className="gw-btn" disabled={pending} onClick={() => run("이 일정의 참석자에서 빠질까요?", leaveEvent)}>
          참석 취소
        </button>
      )}
      {canDelete && (
        <button
          type="button"
          className="gw-btn text-crimsond"
          disabled={pending}
          onClick={() => run(repeating ? "반복 일정 전체를 삭제할까요? 모든 날짜에서 사라지며 되돌릴 수 없습니다." : "이 일정을 삭제할까요? 되돌릴 수 없습니다.", deleteEvent)}
        >
          삭제
        </button>
      )}
      {error && (
        <p className="w-full text-center text-sm text-crimsond" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

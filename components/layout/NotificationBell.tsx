"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { markAllNotificationsRead } from "@/app/actions/notifications";
import type { NotificationItem } from "@/app/api/notifications/route";

const REFRESH_MS = 60_000;
const MESSAGE: Record<NotificationItem["kind"], string> = {
  post: "새 글을 올렸습니다",
  comment: "댓글을 달았습니다",
  event: "일정에 참석자로 넣었습니다",
  event_change: "일정의 일시나 장소를 바꿨습니다",
};

function ago(iso: string): string {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "방금";
  if (min < 60) return `${min}분 전`;
  if (min < 60 * 24) return `${Math.floor(min / 60)}시간 전`;
  return `${Math.floor(min / 60 / 24)}일 전`;
}

export function NotificationBell() {
  const pathname = usePathname();
  const [data, setData] = useState<{ items: NotificationItem[]; unread: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      if (!response.ok || response.redirected) throw new Error();
      setData(await response.json());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  // 화면을 옮길 때, 1분마다(보고 있을 때만), 다른 창에서 돌아왔을 때 새로 확인한다.
  // 글을 열면 읽음 처리가 끝난 뒤의 상태가 보이도록 조금 늦게 한 번 확인한다.
  useEffect(() => {
    const timer = setTimeout(load, 700);
    return () => clearTimeout(timer);
  }, [load, pathname]);
  useEffect(() => {
    const check = () => document.visibilityState === "visible" && void load();
    const timer = setInterval(check, REFRESH_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const unread = data?.unread ?? 0;
  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        className="gw-iconbtn relative"
        aria-label={unread > 0 ? `알림, 읽지 않음 ${unread}개` : "알림"}
        aria-expanded={open}
        onClick={() => {
          if (!open) void load();
          setOpen(!open);
        }}
      >
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16ZM10 20.5a2 2 0 0 0 4 0" />
        </svg>
        {unread > 0 && (
          <span className="absolute right-0 top-0 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-[#d92d20] px-1 text-[10.5px] font-bold leading-none text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="fixed inset-x-3 top-[calc(var(--gw-top)+4px)] z-50 rounded-lg border border-mist bg-white shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-96" role="dialog" aria-label="알림">
          <div className="flex items-center justify-between border-b border-mist px-4 py-3">
            <h2 className="font-bold">알림</h2>
            {unread > 0 && (
              <button
                type="button"
                className="text-[13px] text-muted hover:text-brine"
                onClick={async () => {
                  if (await markAllNotificationsRead()) await load();
                  else setFailed(true);
                }}
              >
                모두 읽음
              </button>
            )}
          </div>
          {failed ? (
            <p className="px-4 py-10 text-center text-sm text-crimsond">알림을 불러오지 못했습니다.</p>
          ) : !data ? (
            <p className="px-4 py-10 text-center text-sm text-muted">불러오는 중</p>
          ) : data.items.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-muted">새 알림이 없습니다.</p>
          ) : (
            <ul className="max-h-[60vh] divide-y divide-mist overflow-y-auto">
              {data.items.map((n) => (
                <li key={n.id}>
                  <Link href={n.href} onClick={() => setOpen(false)} className={`block px-4 py-3 text-sm hover:bg-salt ${n.read ? "text-muted" : ""}`}>
                    <span className="flex items-center gap-2">
                      {!n.read && <span className="h-2 w-2 shrink-0 rounded-full bg-[#d92d20]" aria-label="읽지 않음" />}
                      <span className={`min-w-0 flex-1 truncate ${n.read ? "" : "font-semibold"}`}>{n.title}</span>
                      <span className="shrink-0 text-xs text-muted">{ago(n.createdAt)}</span>
                    </span>
                    <span className="mt-0.5 block text-xs text-muted">{n.actor}님이 {MESSAGE[n.kind]}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

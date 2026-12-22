"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { deleteMemo } from "@/app/actions/memos";
import { MEMO_COLORS, memoText, type Memo } from "@/lib/memo";

const MemoEditor = dynamic(() => import("./MemoEditor").then((m) => m.MemoEditor), {
  ssr: false,
  loading: () => <p className="px-4 py-10 text-center text-sm text-muted">불러오는 중</p>,
});

const TIME = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });

export function MemoPanel({ onClose, className }: { onClose: () => void; className: string }) {
  const [memos, setMemos] = useState<(Memo & { text: string })[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<Memo | "new" | null>(null);
  const [dirty, setDirty] = useState(false);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/memos", { cache: "no-store" });
      if (!response.ok || response.redirected) throw new Error();
      const list: Memo[] = await response.json();
      setMemos(list.map((m) => ({ ...m, text: memoText(m.content) })));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    const timer = setTimeout(load);
    return () => clearTimeout(timer);
  }, [load]);

  const mayLeave = () => !dirty || window.confirm("저장하지 않은 메모가 사라집니다. 나갈까요?");
  const back = () => {
    if (!mayLeave()) return;
    setDirty(false);
    setEditing(null);
  };

  async function remove(memo: Memo) {
    if (!window.confirm("이 메모를 삭제할까요? 되돌릴 수 없습니다.")) return;
    setError(null);
    const result = await deleteMemo(memo.id).catch(() => null);
    if (result?.ok) setMemos((list) => list?.filter((m) => m.id !== memo.id) ?? null);
    else setError(result?.message ?? "메모를 삭제하지 못했습니다.");
  }

  const q = query.trim().toLowerCase();
  const shown = memos?.filter((m) => !q || m.text.toLowerCase().includes(q)) ?? [];

  return (
    <section className={`gw-memo ${className}`} aria-label="메모">
      <header className="flex shrink-0 items-center justify-between border-b border-mist px-4 py-3">
        <h2 className="text-lg font-bold">메모</h2>
        <button type="button" className="gw-iconbtn -mr-2" aria-label="메모 닫기" onClick={() => mayLeave() && onClose()}>
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </header>
      {editing ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <MemoEditor
            key={editing === "new" ? "new" : editing.id}
            memo={editing === "new" ? null : editing}
            onDirty={setDirty}
            onBack={back}
            onSaved={(memo) => {
              setMemos((list) => [{ ...memo, text: memoText(memo.content) }, ...(list ?? []).filter((m) => m.id !== memo.id)]);
              setDirty(false);
              setEditing(null);
            }}
          />
        </div>
      ) : (
        <>
          <div className="flex shrink-0 items-center justify-between px-4 pt-3 text-sm">
            <span>
              전체 메모 <b className="tabular-nums">{memos?.length ?? 0}</b>
            </span>
            <button
              type="button"
              className="flex items-center gap-1 hover:text-brine"
              aria-expanded={searching}
              onClick={() => {
                setSearching(!searching);
                setQuery("");
              }}
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <path d="M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12ZM16 16l4 4" />
              </svg>
              검색
            </button>
          </div>
          {searching && (
            <div className="shrink-0 px-4 pt-2">
              <input type="search" autoFocus className="gw-input w-full bg-white" placeholder="메모 내용 검색" aria-label="메모 내용 검색" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-20 pt-3">
            {error && (
              <p className="mb-2 text-sm text-crimsond" role="alert">
                {error}
              </p>
            )}
            {failed ? (
              <div className="py-16 text-center text-sm">
                <p className="text-crimsond">메모를 불러오지 못했습니다.</p>
                <button type="button" className="gw-btn mt-3" onClick={load}>
                  다시 시도
                </button>
              </div>
            ) : !memos ? (
              <p className="py-16 text-center text-sm text-muted">불러오는 중</p>
            ) : shown.length === 0 ? (
              <p className="py-24 text-center text-sm leading-relaxed text-muted">
                {q ? (
                  "검색 결과가 없습니다."
                ) : (
                  <>
                    작성된 메모가 없습니다.
                    <br />
                    업무에 필요한 메모를 간단하게 작성해보세요.
                  </>
                )}
              </p>
            ) : (
              <ul className="space-y-2.5">
                {shown.map((m) => (
                  <li key={m.id} className="relative rounded-xl border border-black/10" style={{ background: MEMO_COLORS[m.color].value }}>
                    <button type="button" className="block w-full rounded-xl p-4 text-left text-sm" onClick={() => setEditing(m)}>
                      <span className="line-clamp-6 whitespace-pre-wrap break-words">{m.text}</span>
                      <span className="mt-2.5 block text-xs tabular-nums text-[#50585e]">{TIME.format(new Date(m.updatedAt))}</span>
                    </button>
                    <button type="button" className="absolute bottom-3 right-3 rounded px-1.5 py-0.5 text-xs text-[#50585e] hover:bg-black/5 hover:text-crimsond" aria-label={`메모 삭제: ${m.text.slice(0, 20)}`} onClick={() => remove(m)}>
                      삭제
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button type="button" className="absolute bottom-5 right-4 grid h-10 w-10 place-items-center rounded-lg bg-black text-white shadow-lg hover:bg-[#333]" aria-label="새 메모" title="새 메모" onClick={() => setEditing("new")}>
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
        </>
      )}
    </section>
  );
}

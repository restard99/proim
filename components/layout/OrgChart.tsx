"use client";

import { useCallback, useEffect, useState } from "react";
import type { OrgPerson } from "@/app/api/organization/route";
import { TEAMS } from "@/lib/auth/constants";

const COMPANY = "소금사업부";
const EXECUTIVE = "임원실"; // 조직도에서는 맨 위에 둔다
const ROLE_LABEL: Record<string, string> = { admin: "관리자", ceo: "대표", leader: "팀장", member: "팀원" };
const ROLE_ORDER = ["ceo", "leader", "member", "admin"];

function Node({ label, count, open, onToggle, children }: { label: string; count: number; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <li>
      <button type="button" className="flex w-full items-center gap-1.5 rounded-md px-1.5 py-1.5 text-left text-sm font-semibold hover:bg-salt" aria-expanded={open} onClick={onToggle}>
        <svg className={`h-4 w-4 shrink-0 text-muted ${open ? "rotate-90" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 6l6 6-6 6" />
        </svg>
        <span className="min-w-0 truncate">{label}</span>
        <span className="font-normal tabular-nums text-muted">{count}</span>
      </button>
      {open && <ul className="pl-5">{children}</ul>}
    </li>
  );
}

export function OrgChart({ onClose }: { onClose: () => void }) {
  const [people, setPeople] = useState<OrgPerson[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [closed, setClosed] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/organization", { cache: "no-store" });
      if (!response.ok || response.redirected) throw new Error();
      setPeople(await response.json());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    const timer = setTimeout(load);
    return () => clearTimeout(timer);
  }, [load]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const q = query.trim();
  const found = (people ?? []).filter((p) => !q || `${p.name} ${p.team ?? ""} ${ROLE_LABEL[p.role] ?? ""}`.includes(q));
  const names = [EXECUTIVE, ...TEAMS.filter((t) => t !== EXECUTIVE)];
  const extra = [...new Set((people ?? []).map((p) => p.team).filter((t): t is string => t !== null && !names.includes(t)))]; // 목록에 없는 부서
  const groups = [...names, ...extra]
    .map((team) => ({ team, members: found.filter((p) => p.team === team).sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role)) }))
    .filter((g) => !q || g.members.length > 0);
  const others = found.filter((p) => !p.team);
  const isOpen = (key: string) => Boolean(q) || !closed.includes(key); // 검색 중에는 모두 펼친다
  const toggle = (key: string) => setClosed((c) => (c.includes(key) ? c.filter((k) => k !== key) : [...c, key]));
  const person = (p: OrgPerson) => (
    <li key={p.id} className="flex items-center gap-2 rounded-md px-1.5 py-1.5 text-sm">
      <span className="gw-avatar h-6 w-6 text-[11px]">{p.name.slice(0, 1)}</span>
      <span className="min-w-0 truncate">{p.name}</span>
      <span className="shrink-0 text-xs text-muted">{ROLE_LABEL[p.role] ?? ""}</span>
    </li>
  );

  return (
    <section className="gw-org print:hidden" role="dialog" aria-label="조직도">
      <header className="flex shrink-0 items-center justify-between px-5 pt-4">
        <h2 className="text-base font-bold">조직도</h2>
        <button type="button" className="gw-iconbtn -mr-2" aria-label="조직도 닫기" onClick={onClose}>
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </header>
      <div className="shrink-0 px-5 py-3">
        <input type="search" className="h-9 w-full rounded-lg bg-[#f3f5f6] px-3 text-sm" placeholder="이름, 부서, 직급" aria-label="조직도에서 이름, 부서, 직급 검색" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {failed ? (
          <div className="py-12 text-center text-sm">
            <p className="text-crimsond">조직도를 불러오지 못했습니다.</p>
            <button type="button" className="gw-btn mt-3" onClick={load}>
              다시 시도
            </button>
          </div>
        ) : !people ? (
          <p className="py-12 text-center text-sm text-muted">불러오는 중</p>
        ) : found.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted">검색 결과가 없습니다.</p>
        ) : (
          <ul>
            <Node label={COMPANY} count={found.length} open={isOpen("")} onToggle={() => toggle("")}>
              {groups.map((g) => (
                <Node key={g.team} label={g.team} count={g.members.length} open={g.members.length > 0 && isOpen(g.team)} onToggle={() => toggle(g.team)}>
                  {g.members.map(person)}
                </Node>
              ))}
              {others.length > 0 && (
                <Node label="소속 없음" count={others.length} open={isOpen("소속 없음")} onToggle={() => toggle("소속 없음")}>
                  {others.map(person)}
                </Node>
              )}
            </Node>
          </ul>
        )}
      </div>
    </section>
  );
}

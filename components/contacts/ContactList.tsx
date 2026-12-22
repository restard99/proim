"use client";

import { useMemo, useState } from "react";

export type Person = { id: string; full_name: string | null; team: string | null; role: string | null };

const ROLE_LABEL: Record<string, string> = { admin: "관리자", ceo: "대표", leader: "팀장", member: "팀원" };

export function ContactList({ people }: { people: Person[] }) {
  const [team, setTeam] = useState("");
  const [query, setQuery] = useState("");
  const teams = useMemo(() => [...new Set(people.map((p) => p.team ?? "소속 없음"))], [people]);
  const shown = people.filter(
    (p) => (!team || (p.team ?? "소속 없음") === team) && `${p.full_name ?? ""} ${p.team ?? ""}`.includes(query.trim()),
  );

  return (
    <>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {["", ...teams].map((t) => (
          <button key={t} type="button" className="gw-pill" aria-pressed={team === t} onClick={() => setTeam(t)}>
            {t || "전체"}
          </button>
        ))}
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="이름·부서 검색"
          aria-label="이름·부서 검색"
          className="gw-input ml-auto w-full sm:w-56"
        />
      </div>
      <div className="mt-5 overflow-x-auto">
        <table className="gw-table">
          <thead>
            <tr>
              <th scope="col">이름</th>
              <th scope="col">부서</th>
              <th scope="col">직급</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id}>
                <td className="font-semibold">{p.full_name ?? "이름 없음"}</td>
                <td>{p.team ?? "소속 없음"}</td>
                <td>{ROLE_LABEL[p.role ?? ""] ?? "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="py-14 text-center text-sm text-muted">검색 결과가 없습니다.</p>}
      </div>
    </>
  );
}

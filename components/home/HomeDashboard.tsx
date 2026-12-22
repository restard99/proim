import Link from "next/link";
import { MonthCalendar } from "@/components/layout/MonthCalendar";
import { PostTitle } from "@/components/board/BoardTable";
import { addDays } from "@/lib/calendar/dates";
import { SCOPES, eventHref, whenLabel } from "@/lib/calendar/events";
import { kstDate, kstDateTime } from "@/lib/kst";
import type { HomeData } from "@/lib/home/home-data";

const ROLE_LABEL: Record<string, string> = { admin: "관리자", ceo: "대표", leader: "팀장", member: "팀원" };

function Card({ title, more, children }: { title: string; more?: string; children: React.ReactNode }) {
  return (
    <section className="gw-card">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-bold">{title}</h2>
        {more && (
          <Link href={more} className="text-[13px] text-muted hover:text-brine" aria-label={`${title} 전체 보기`}>
            전체 보기
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="py-6 text-center text-sm text-muted">{children}</p>;

// 일정이나 업무일지가 있는 날에 점을 찍는다.
function calendarMarks({ events, worklogs }: HomeData): Record<string, string> {
  const marks: Record<string, string[]> = {};
  for (const o of events ?? []) for (let d = o.start; d <= o.end; d = addDays(d, 1)) (marks[d] ??= []).push(o.event.title);
  for (const w of worklogs) (marks[w.date] ??= []).push("업무일지");
  return Object.fromEntries(Object.entries(marks).map(([d, names]) => [d, names.length > 3 ? `${names.slice(0, 3).join(", ")} 외 ${names.length - 3}건` : names.join(", ")]));
}

export function HomeDashboard({ data }: { data: HomeData }) {
  const month = data.today.slice(0, 7);
  const monthLogs = data.worklogs.filter((w) => w.date.startsWith(month)).length;
  const wroteToday = data.worklogs.some((w) => w.date === data.today);
  const quick = [
    ...(data.canWriteWorklog ? [{ href: "/worklog", label: "업무일지 쓰기" }] : []),
    ...(data.pendingApprovals !== null ? [{ href: "/admin/approvals", label: "가입 승인 관리" }] : []),
    ...data.menus.map((m) => ({ href: m.href, label: m.label })),
    { href: "/contacts", label: "전사 주소록" },
  ].slice(0, 9);
  const stats: { label: string; value: string; href: string }[] = [
    ...(data.canWriteWorklog
      ? [
          { label: "오늘 업무일지", value: wroteToday ? "작성함" : "미작성", href: "/worklog" },
          { label: "이번 달 업무일지", value: `${monthLogs}건`, href: "/worklog" },
        ]
      : []),
    ...(data.pendingApprovals !== null
      ? [{ label: "가입 승인 대기", value: `${data.pendingApprovals}명`, href: "/admin/approvals" }]
      : []),
    { label: "사용 가능한 업무 메뉴", value: `${data.menus.length}개`, href: data.menus[0]?.href ?? "/contacts" },
  ];

  return (
    <div className="px-4 pb-10 pt-5 lg:px-6">
      <h1 className="inline-block border-b-[3px] border-inktext pb-2 text-[15px] font-bold">전사 대시보드</h1>
      <div className="mt-4 grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] xl:grid-cols-[minmax(0,2fr)_minmax(0,5fr)_minmax(0,5fr)]">
        <div className="space-y-5">
          <section className="gw-card text-center">
            <div className="gw-avatar mx-auto h-20 w-20 rounded-[26px] text-2xl">{data.name.slice(0, 1)}</div>
            <p className="mt-3 text-lg font-bold">{data.name}</p>
            <p className="text-sm text-muted">{[data.team, ROLE_LABEL[data.role]].filter((v, i, a) => v && a.indexOf(v) === i).join(" · ")}</p>
            <ul className="mt-4 border-t border-mist pt-3 text-left text-sm">
              {stats.map((s) => (
                <li key={s.label}>
                  <Link href={s.href} className="flex justify-between gap-2 rounded px-1 py-1.5 hover:bg-salt">
                    <span>{s.label}</span>
                    <b className="shrink-0 text-brine">{s.value}</b>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          {data.teammates.length > 0 && (
            <Card title="우리 부서" more="/contacts">
              <ul className="space-y-2 text-sm">
                {data.teammates.map((p) => (
                  <li key={p.id} className="flex items-center gap-2">
                    <span className="gw-avatar h-7 w-7 text-xs">{p.name.slice(0, 1)}</span>
                    <span className="min-w-0 truncate font-medium">{p.name}</span>
                    <span className="ml-auto shrink-0 text-muted">{ROLE_LABEL[p.role] ?? ""}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <div className="space-y-5">
          <Card title="Quick Menu">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {quick.map((q) => (
                <Link key={q.href} href={q.href} className="gw-quick">
                  {q.label}
                </Link>
              ))}
            </div>
          </Card>
          <Card title="결재 대기 문서" more="/approval/waiting">
            <Empty>전자결재 기능은 준비 중입니다.</Empty>
          </Card>
          <Card title="캘린더" more="/schedule">
            <MonthCalendar today={data.today} marks={calendarMarks(data)} />
            {data.events === null ? (
              <Empty>일정을 불러오지 못했습니다.</Empty>
            ) : data.upcoming.length === 0 ? (
              <p className="mt-3 border-t border-mist pt-4 text-center text-sm text-muted">일주일 안에 예정된 일정이 없습니다.</p>
            ) : (
              <ul className="mt-3 border-t border-mist pt-2 text-sm">
                {data.upcoming.map((o) => (
                  <li key={`${o.event.id}${o.start}`}>
                    <Link href={eventHref(o)} className="flex items-center gap-2.5 rounded-md px-1.5 py-1.5 hover:bg-salt">
                      <i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: SCOPES[o.event.scope].color }} title={SCOPES[o.event.scope].label} />
                      <span className="min-w-0 flex-1 truncate font-medium">{o.event.title}</span>
                      <span className="shrink-0 text-xs tabular-nums text-muted">{whenLabel(o)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="grid gap-5 md:col-span-2 md:grid-cols-2 xl:col-span-1 xl:grid-cols-1">
          {data.canWriteWorklog && (
            <Card title="최근 업무일지" more="/worklog">
              {data.worklogs.length === 0 ? (
                <Empty>작성한 업무일지가 없습니다.</Empty>
              ) : (
                <ul className="grid gap-2 lg:grid-cols-2">
                  {data.worklogs.slice(0, 6).map((w) => (
                    <li key={w.id}>
                      <Link href="/worklog" className="flex items-center justify-between rounded-lg bg-[#f4f6f7] px-4 py-3 text-sm hover:bg-[#e8f1f3]">
                        <span className="font-semibold tabular-nums">{w.date.replaceAll("-", ".")}</span>
                        <span className={w.submitted ? "text-brine" : "text-muted"}>{w.submitted ? "제출 완료" : "임시 저장"}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
          <Card title="전사게시판 최근글" more="/board">
            {data.posts === null ? (
              <Empty>게시글을 불러오지 못했습니다.</Empty>
            ) : data.posts.length === 0 ? (
              <Empty>등록된 글이 없습니다.</Empty>
            ) : (
              <ul className="divide-y divide-mist text-sm">
                {data.posts.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 py-2.5">
                    <span className="shrink-0 text-xs font-semibold text-muted">{p.board === "notice" ? "공지" : "알림"}</span>
                    <div className="min-w-0 flex-1">
                      <PostTitle item={p} />
                    </div>
                    <span className="shrink-0 text-xs text-muted">{p.authorName}</span>
                    <span className="shrink-0 text-xs tabular-nums text-muted">{kstDate(p.createdAt).slice(5)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {data.menus.some((m) => m.href.startsWith("/production")) && (
            <Card title="최근 등록 자료">
              {data.uploads.length === 0 ? (
                <Empty>등록된 자료가 없습니다.</Empty>
              ) : (
                <ul className="divide-y divide-mist text-sm">
                  {data.uploads.map((u) => (
                    <li key={u.id}>
                      <Link href={u.href} className="flex items-center gap-3 py-2.5 hover:text-brine">
                        <span className="shrink-0 rounded bg-[#e3f1f4] px-2 py-0.5 text-xs font-semibold text-brine">{u.kind}</span>
                        <span className="min-w-0 flex-1 truncate">{u.name}</span>
                        <span className="shrink-0 text-xs tabular-nums text-muted">{kstDateTime(u.createdAt)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
          <Card title="근태" more="/attendance/mine">
            <Empty>출퇴근 기록 기능은 준비 중입니다.</Empty>
          </Card>
        </div>
      </div>
    </div>
  );
}

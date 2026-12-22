"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { NavItem } from "./nav-items";
import { ICONS, buildShellApps, findCurrent, type ShellApp } from "./groupware-apps";
import { NotificationBell } from "./NotificationBell";
import { AppRail } from "./AppRail";
import { OrgChart } from "./OrgChart";
import { MemoPanel } from "@/components/memo/MemoPanel";
import { signOut } from "@/app/actions/auth";
import { stopViewAs } from "@/app/actions/view-as";

// 화면 안에 제목이 없는 기존 업무 화면은 셸이 제목을 대신 보여준다.
const SHELL_TITLED = [
  "/worklog",
  "/sales",
  "/collections",
  "/inventory",
  "/disbursements",
  "/production-requests",
  "/production-logs",
  "/production-material-inventory",
  "/admin/view-as",
];

function Icon({ path, className = "h-5 w-5" }: { path: string; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

// 오른쪽 막대를 펼쳐 두었는지. 평소에는 숨기고, 펼친 상태는 이 브라우저에 기억한다.
const DOCK_KEY = "gw-dock-open";
const dockListeners = new Set<() => void>();
let dockMemory = false; // 브라우저 저장소를 쓸 수 없을 때
function readDock(): boolean {
  try {
    return window.localStorage.getItem(DOCK_KEY) === "1";
  } catch {
    return dockMemory;
  }
}
function setDock(open: boolean) {
  dockMemory = open;
  try {
    window.localStorage.setItem(DOCK_KEY, open ? "1" : "0");
  } catch {}
  dockListeners.forEach((notify) => notify());
}
function subscribeDock(notify: () => void) {
  dockListeners.add(notify);
  return () => void dockListeners.delete(notify);
}

function SoonTag() {
  return <span className="gw-soon">준비 중</span>;
}

function SidePanel({ app, currentHref, onNavigate }: { app: ShellApp; currentHref?: string; onNavigate?: () => void }) {
  return (
    <>
      <h2 className="px-5 pt-5 text-lg font-bold text-inktext">{app.label}</h2>
      {app.action && (
        <div className="px-5 pt-4">
          {app.actionHref ? (
            <Link href={app.actionHref} onClick={onNavigate} className="gw-action block text-center">
              {app.action}
            </Link>
          ) : (
            <button type="button" className="gw-action" disabled title="준비 중인 기능입니다">
              {app.action}
            </button>
          )}
        </div>
      )}
      <nav className="px-3 pb-8 pt-3" aria-label={`${app.label} 하위 메뉴`}>
        {app.sections.map((section) => (
          <div key={section.title} className="mt-3">
            <p className="px-2 py-1 text-[13px] font-bold text-inktext">{section.title}</p>
            {section.items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={item.href === currentHref ? "page" : undefined}
                className="gw-sub"
              >
                <span className="min-w-0 truncate">{item.label}</span>
                {!item.ready && <SoonTag />}
              </Link>
            ))}
          </div>
        ))}
      </nav>
    </>
  );
}

function AllMenu({ apps, onClose }: { apps: ShellApp[]; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [readyOnly, setReadyOnly] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const match = (a: ShellApp) =>
    (!readyOnly || a.ready) &&
    (a.label + a.sections.flatMap((s) => s.items.map((i) => i.label)).join(" ")).toLowerCase().includes(query.trim().toLowerCase());
  const portal = apps.filter((a) => a.key !== "erp" && a.key !== "admin" && match(a));
  const erp = apps.find((a) => a.key === "erp");
  const admin = apps.find((a) => a.key === "admin");

  return (
    <div className="fixed inset-x-0 bottom-0 top-[var(--gw-top)] z-40 flex" role="dialog" aria-modal="true" aria-label="전체 메뉴">
      <div className="flex w-full max-w-[800px] flex-col overflow-y-auto bg-white shadow-xl">
        <div className="flex flex-wrap items-center gap-3 border-b border-mist px-5 py-3">
          <button type="button" className="gw-iconbtn" onClick={onClose} aria-label="전체 메뉴 닫기">
            <Icon path={ICONS.close} />
          </button>
          <h2 className="font-bold">전체 메뉴</h2>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="accent-brine" checked={readyOnly} onChange={(e) => setReadyOnly(e.target.checked)} />
            사용 가능한 메뉴만 보기
          </label>
          <input
            type="search"
            className="gw-input ml-auto w-full sm:w-48"
            placeholder="메뉴 검색"
            aria-label="전체 메뉴에서 검색"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="grid flex-1 content-start gap-x-6 gap-y-8 p-5 sm:grid-cols-[1.5fr_1fr]">
          <section>
            <h3 className="mb-3 text-sm font-bold">임직원포털</h3>
            <div className="grid grid-cols-2 gap-1">
              {portal.map((a) => (
                <Link key={a.key} href={a.href} onClick={onClose} className="gw-allitem">
                  <span className="gw-allicon">
                    <Icon path={a.icon} className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 truncate">{a.label}</span>
                  {!a.ready && <SoonTag />}
                </Link>
              ))}
            </div>
            {portal.length === 0 && <p className="text-sm text-muted">검색 결과가 없습니다.</p>}
          </section>
          <div className="space-y-6 sm:border-l sm:border-mist sm:pl-6">
            {[erp, admin].map(
              (a) =>
                a &&
                match(a) && (
                  <section key={a.key}>
                    <h3 className="mb-2 text-sm font-bold">{a.key === "erp" ? "경영업무포털" : a.label}</h3>
                    {a.sections.map((s) => (
                      <div key={s.title} className="mb-2">
                        {a.key === "erp" && <p className="px-2 pt-1 text-xs font-semibold text-muted">{s.title}</p>}
                        {s.items.map((i) => (
                          <Link key={i.href} href={i.href} onClick={onClose} className="gw-sub">
                            {i.label}
                          </Link>
                        ))}
                      </div>
                    ))}
                  </section>
                ),
            )}
          </div>
        </div>
      </div>
      <button type="button" className="flex-1 bg-black/35" onClick={onClose} aria-label="전체 메뉴 닫기" tabIndex={-1} />
    </div>
  );
}

function MenuSearch({ apps }: { apps: ShellApp[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const results = q
    ? apps
        .flatMap((a) => [
          { href: a.href, label: a.label, where: "", ready: a.ready },
          ...a.sections.flatMap((s) => s.items.map((i) => ({ href: i.href, label: i.label, where: a.label, ready: i.ready }))),
        ])
        .filter((r) => r.label.toLowerCase().includes(q))
        .slice(0, 8)
    : [];
  return (
    <form
      className="relative hidden w-72 md:block"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (results[0]) {
          router.push(results[0].href);
          setQuery("");
        }
      }}
      onKeyDown={(e) => e.key === "Escape" && setQuery("")}
    >
      <Icon path={ICONS.search} className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-muted" />
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="메뉴 검색"
        aria-label="메뉴 검색"
        className="h-9 w-full rounded-full border border-mist bg-white pl-10 pr-4 text-sm outline-none focus:border-brine"
      />
      {q && (
        <div className="absolute inset-x-0 top-11 z-50 rounded-lg border border-mist bg-white p-1 shadow-lg">
          {results.map((r) => (
            <Link key={r.where + r.href} href={r.href} onClick={() => setQuery("")} className="gw-sub">
              <span className="min-w-0 truncate">
                {r.label}
                {r.where && <span className="ml-2 text-xs text-muted">{r.where}</span>}
              </span>
              {!r.ready && <SoonTag />}
            </Link>
          ))}
          {results.length === 0 && <p className="px-3 py-3 text-sm text-muted">일치하는 메뉴가 없습니다.</p>}
        </div>
      )}
    </form>
  );
}

export function AppShell({
  userName,
  userTeam,
  businessNavItems = [],
  adminNavItems = [],
  isViewingAs = false,
  children,
}: {
  userName: string;
  userTeam: string;
  businessNavItems?: NavItem[];
  adminNavItems?: NavItem[];
  isViewingAs?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [memoOpen, setMemoOpen] = useState(false);
  const dockOpen = useSyncExternalStore(subscribeDock, readDock, () => false);
  const canMemo = !isViewingAs; // 다른 직원으로 보는 중에는 그 직원의 메모를 열 수 없다
  const [orgOpen, setOrgOpen] = useState(false);
  const closeOrg = useCallback(() => setOrgOpen(false), []);
  const [overlay, setOverlay] = useState<"all" | "mobile" | null>(null);
  const apps = useMemo(() => buildShellApps(businessNavItems, adminNavItems), [businessNavItems, adminNavItems]);
  const { app: current, item: currentItem } = findCurrent(apps, pathname);
  const isHome = pathname === "/";
  const erp = apps.find((a) => a.key === "erp");
  const admin = apps.find((a) => a.key === "admin");
  const rail = [
    { key: "home", label: "홈", icon: ICONS.home, href: "/" },
    ...apps.filter((a) => a.rail),
  ];
  const close = () => setOverlay(null);

  return (
    <div className="gw-shell flex min-h-screen flex-col" style={{ "--gw-top": isViewingAs ? "100px" : "56px" } as React.CSSProperties}>
      <div className="sticky top-0 z-30 print:hidden">
        {isViewingAs && (
          <div className="flex h-11 items-center justify-between gap-3 bg-[#8b2942] px-4 text-sm text-white">
            <span className="min-w-0 truncate font-medium">
              {userName}님({userTeam})으로 보는 중
            </span>
            <form action={stopViewAs}>
              <button type="submit" className="shrink-0 rounded-md bg-white/15 px-3 py-1.5 text-xs font-medium hover:bg-white/25">
                관리자로 복귀
              </button>
            </form>
          </div>
        )}
        <header className="flex h-14 items-center gap-2 border-b border-mist bg-white px-3 lg:px-5">
          <button type="button" className="gw-iconbtn lg:hidden" onClick={() => setOverlay("mobile")} aria-label="메뉴 열기">
            <Icon path={ICONS.menu} />
          </button>
          <Link href="/" aria-label="홈으로" className="shrink-0">
            <Image src="/logo.png" alt="태평염전 로고" width={403} height={143} className="h-9 w-auto sm:h-11" priority />
          </Link>
          <div className="ml-auto flex items-center gap-0.5 sm:gap-2">
            <MenuSearch apps={apps} />
            <NotificationBell />
            {canMemo && !memoOpen && (
              <button type="button" className="gw-iconbtn lg:hidden" aria-label="메모" onClick={() => setMemoOpen(true)}>
                <Icon path={ICONS.memo} />
              </button>
            )}
            {admin && (
              <Link href={admin.href} className="gw-iconbtn" aria-label="관리자 설정" title="관리자 설정">
                <Icon path={ICONS.gear} />
              </Link>
            )}
            {erp && (
              <Link href={erp.href} className="hidden rounded-full bg-brine px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#066a7a] sm:block">
                경영업무포털
              </Link>
            )}
            <Link href="/account" className="flex items-center gap-2 rounded-lg px-1 py-1.5 hover:bg-salt sm:px-2" title="내 정보">
              <span className="gw-avatar h-8 w-8 text-xs">{userName.slice(0, 1)}</span>
              <span className="hidden text-sm font-medium sm:inline">{userName}</span>
            </Link>
            <form action={signOut}>
              <button type="submit" className="gw-iconbtn" aria-label="로그아웃" title="로그아웃">
                <Icon path={ICONS.logout} />
              </button>
            </form>
          </div>
        </header>
      </div>

      <div className="flex flex-1">
        <AppRail
          header={
            <button type="button" className="gw-railitem" onClick={() => setOverlay(overlay === "all" ? null : "all")} aria-expanded={overlay === "all"}>
              <span className="gw-railicon">
                <Icon path={ICONS.grid} />
              </span>
              전체
            </button>
          }
          items={rail.map((a) => ({
            key: a.key,
            label: a.label,
            href: a.href,
            icon: <Icon path={a.icon} />,
            active: a.key === "home" ? isHome : a.key === current?.key,
          }))}
          footer={
            <button type="button" className={`gw-railitem ${orgOpen ? "active" : ""}`} aria-expanded={orgOpen} onClick={() => setOrgOpen(!orgOpen)}>
              <span className="gw-railicon">
                <Icon path={ICONS.org} />
              </span>
              조직도
            </button>
          }
        />

        {current && !isHome && (
          <aside className="gw-panel print:hidden">
            <SidePanel app={current} currentHref={currentItem?.href} />
          </aside>
        )}

        <main className="min-w-0 flex-1 bg-white">
          {SHELL_TITLED.includes(pathname) && currentItem && (
            <h1 className="gw-page-title px-5 pt-6 lg:px-8">{currentItem.label}</h1>
          )}
          {children}
        </main>
        {/* 막대를 숨겨도 쓰던 메모가 사라지지 않도록 화면에서만 감춘다 */}
        {canMemo && memoOpen && <MemoPanel className={dockOpen ? "" : "lg:hidden"} onClose={() => setMemoOpen(false)} />}
        {canMemo && !dockOpen && (
          <button type="button" className="gw-dockbtn print:hidden" aria-label="빠른 도구 펼치기" title="펼치기" onClick={() => setDock(true)}>
            <Icon path={ICONS.dockOpen} />
          </button>
        )}
        {canMemo && dockOpen && (
          <aside className="gw-rightrail print:hidden" aria-label="빠른 도구">
            <button type="button" className="gw-railitem" aria-label="빠른 도구 숨기기" title="숨기기" onClick={() => setDock(false)}>
              <span className="gw-railicon">
                <Icon path={ICONS.dockClose} />
              </span>
            </button>
            <button type="button" className={`gw-railitem ${memoOpen ? "active" : ""}`} aria-expanded={memoOpen} disabled={memoOpen} title="메모" onClick={() => setMemoOpen(true)}>
              <span className="gw-railicon">
                <Icon path={ICONS.memo} />
              </span>
              메모
            </button>
          </aside>
        )}
      </div>

      {orgOpen && <OrgChart onClose={closeOrg} />}
      {overlay === "all" && <AllMenu apps={apps} onClose={close} />}
      {overlay === "mobile" && (
        <div className="fixed inset-0 z-40 flex lg:hidden" role="dialog" aria-modal="true" aria-label="메뉴">
          <div className="flex w-72 max-w-[82%] flex-col overflow-y-auto bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-mist px-4 py-3">
              <button type="button" className="text-sm font-semibold text-brine" onClick={() => setOverlay("all")}>
                전체 메뉴 보기
              </button>
              <button type="button" className="gw-iconbtn" onClick={close} aria-label="닫기">
                <Icon path={ICONS.close} />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1 border-b border-mist bg-[#eaf3f6] p-2">
              {rail.map((a) => (
                <Link
                  key={a.key}
                  href={a.href}
                  onClick={close}
                  className={`gw-railitem ${(a.key === "home" ? isHome : a.key === current?.key) ? "active" : ""}`}
                >
                  <span className="gw-railicon">
                    <Icon path={a.icon} />
                  </span>
                  {a.label}
                </Link>
              ))}
            </div>
            {current && !isHome && <SidePanel app={current} currentHref={currentItem?.href} onNavigate={close} />}
            <button
              type="button"
              className="sticky bottom-0 mt-auto flex items-center gap-2.5 border-t border-mist bg-white px-5 py-3.5 text-sm font-semibold"
              onClick={() => {
                close();
                setOrgOpen(true);
              }}
            >
              <Icon path={ICONS.org} />
              조직도
            </button>
          </div>
          <button type="button" className="flex-1 bg-black/35" onClick={close} aria-label="메뉴 닫기" tabIndex={-1} />
        </div>
      )}
    </div>
  );
}

import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getGrantedHrefs } from "@/lib/auth/menu-access";
import { getVisibleBusinessNavItems, type NavItem } from "@/components/layout/nav-items";
import { getRecentPosts, type BoardListItem } from "@/lib/board/queries";
import { addDays, addMonths } from "@/lib/calendar/dates";
import { getOccurrences } from "@/lib/calendar/queries";
import type { Occurrence } from "@/lib/calendar/events";
import { kstNow, kstToday } from "@/lib/kst";

export type HomeUpload = { id: string; kind: string; name: string; createdAt: string; href: string };
export type HomeData = {
  today: string;
  name: string;
  team: string;
  role: string;
  canWriteWorklog: boolean;
  menus: NavItem[];
  worklogs: { id: string; date: string; submitted: boolean }[];
  uploads: HomeUpload[];
  posts: BoardListItem[] | null; // 불러오지 못하면 null
  events: Occurrence[] | null; // 달력 점 표시용(지난달 ~ 3달 뒤). 불러오지 못하면 null
  upcoming: Occurrence[]; // 오늘부터 일주일
  teammates: { id: string; name: string; role: string }[];
  pendingApprovals: number | null; // 관리자만
};

const UPLOAD_SOURCES = [
  { table: "production_requests", kind: "생산의뢰서", href: "/production-requests" },
  { table: "production_logs", kind: "생산일지", href: "/production-logs" },
  { table: "production_material_inventories", kind: "원재료·반제품", href: "/production-material-inventory" },
] as const;

// 메인 화면 자료. 전부 로그인한 사용자의 권한으로 조회하고, 볼 수 없는 메뉴의 자료는 아예 묻지 않는다.
export async function getHomeData(): Promise<HomeData | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase.from("profiles").select("full_name, team, role").eq("id", user.id).single();
  if (!profile) return null;

  const isAdmin = profile.role === "admin";
  const menus = getVisibleBusinessNavItems(profile.team, profile.role, await getGrantedHrefs(supabase, user.id));
  const hrefs = new Set(menus.map((m) => m.href));

  const today = kstToday();
  const now = kstNow();
  const month = `${today.slice(0, 7)}-01`;

  const [worklogs, uploads, teammates, pending, posts, events] = await Promise.all([
    supabase
      .from("daily_reports")
      .select("id, report_date, status")
      .eq("author_id", user.id)
      .order("report_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100),
    Promise.all(
      UPLOAD_SOURCES.filter((s) => hrefs.has(s.href)).map(async (s) => {
        const { data } = await supabase
          .from(s.table)
          .select("id, file_name, created_at")
          .order("created_at", { ascending: false })
          .limit(5);
        return (data ?? []).map((r) => ({
          id: r.id as string,
          kind: s.kind,
          name: r.file_name as string,
          createdAt: r.created_at as string,
          href: s.href,
        }));
      }),
    ),
    profile.team
      ? supabase
          .from("profiles")
          .select("id, full_name, role")
          .eq("team", profile.team)
          .eq("status", "approved")
          .order("full_name")
          .limit(12)
      : null,
    isAdmin ? supabase.from("profiles").select("id", { count: "exact", head: true }).eq("status", "pending") : null,
    getRecentPosts(["notice", "news"], 5),
    getOccurrences(user.id, addMonths(month, -1), addDays(addMonths(month, 4), -1)),
  ]);

  return {
    today,
    name: profile.full_name ?? "",
    team: profile.team ?? (isAdmin ? "관리자" : ""),
    role: profile.role ?? "",
    canWriteWorklog: profile.role === "member" || profile.role === "leader",
    menus,
    worklogs: (worklogs.data ?? []).map((r) => ({ id: r.id, date: r.report_date, submitted: r.status === "submitted" })),
    uploads: uploads
      .flat()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 6),
    teammates: (teammates?.data ?? []).map((p) => ({ id: p.id, name: p.full_name ?? "", role: p.role ?? "" })),
    posts,
    events,
    upcoming: (events ?? [])
      .filter((o) => o.end >= today && o.start <= addDays(today, 6) && !(o.end === today && o.event.endTime && o.event.endTime < now))
      .slice(0, 5),
    pendingApprovals: isAdmin ? (pending?.count ?? 0) : null,
  };
}

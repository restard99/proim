import "server-only";
import { createClient } from "@/lib/supabase/server";
import { BUSINESS_MENU_ITEMS } from "@/components/layout/nav-items";

// 로그인한 사용자에게 개인별로 추가 허용된 메뉴(href) 목록을 가져온다. 사이드바 노출
// 판정(getVisibleBusinessNavItems)과 각 페이지의 접근 가드가 공통으로 사용한다.
export async function getGrantedHrefs(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
): Promise<Set<string>> {
  const { data } = await supabase.from("user_menu_grants").select("menu_href").eq("user_id", userId);
  return new Set((data ?? []).map((r) => r.menu_href as string));
}

// 서버 액션은 페이지와 별개로 누구나 직접 호출할 수 있어서, 페이지 가드만으로는 데이터가
// 보호되지 않는다(FIX-019). 데이터를 돌려주는 서버 액션은 이 함수로 "그 메뉴를 볼 수 있는
// 사람인지"를 페이지 가드와 같은 기준(팀 규칙 OR 개인별 추가 허용)으로 다시 확인한다.
// 승인되지 않은 계정은 항상 거부한다(/pending 경로로 보낸 요청은 proxy가 막지 않기 때문).
export async function hasMenuAccess(href: string): Promise<boolean> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  const { data: profile } = await supabase.from("profiles").select("team, role, status").eq("id", user.id).single();
  if (!profile || profile.status !== "approved") return false;

  const entry = BUSINESS_MENU_ITEMS.find((e) => e.item.href === href);
  if (!entry) return false;
  if (entry.check(profile.team, profile.role)) return true;
  if (!entry.grantable) return false;

  const grantedHrefs = await getGrantedHrefs(supabase, user.id);
  return grantedHrefs.has(href);
}

// 화면이 결과 타입으로 실패를 표현할 수 없는 조회 액션용 — 권한이 없으면 예외를 던진다.
export async function assertMenuAccess(href: string): Promise<void> {
  if (!(await hasMenuAccess(href))) throw new Error("권한이 없습니다.");
}

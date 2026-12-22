"use server";

import { createClient } from "@/lib/supabase/server";
import { canUploadSeomdeulchaeSales } from "@/components/layout/nav-items";
import { getGrantedHrefs } from "@/lib/auth/menu-access";
import { getOkposRange, getOkposSales, type OkposSales } from "@/lib/yerp/okpos-sales";

export type OkposSalesResult = { ok: true; data: OkposSales } | { ok: false; message: string };

// 서버 액션은 화면을 거치지 않고도 호출될 수 있어 페이지와 같은 기준으로 권한을 다시 확인한다.
async function canView(): Promise<boolean> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  const { data: profile } = await supabase.from("profiles").select("team, role, status").eq("id", user.id).single();
  if (!profile || profile.status !== "approved") return false;
  if (canUploadSeomdeulchaeSales(profile.team, profile.role)) return true;
  return (await getGrantedHrefs(supabase, user.id)).has("/executive/sales-upload");
}

function parseDay(ymd: string): number | null {
  if (!/^\d{8}$/.test(ymd)) return null;
  const t = Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8));
  return new Date(t).toISOString().slice(0, 10).replaceAll("-", "") === ymd ? t : null;
}

// 기간을 비우면 데이터가 있는 가장 최근 달의 1일부터 마지막 수집일까지 조회한다.
export async function getOkposDashboard(period?: { from: string; to: string }): Promise<OkposSalesResult> {
  if (!(await canView())) return { ok: false, message: "권한이 없습니다." };
  try {
    let from = period?.from;
    let to = period?.to;
    if (!from || !to) {
      const { maxDate } = await getOkposRange();
      from = `${maxDate.slice(0, 6)}01`;
      to = maxDate;
    }
    const a = parseDay(from);
    const b = parseDay(to);
    if (a === null || b === null || a > b) return { ok: false, message: "조회 기간을 확인해주세요." };
    if (b - a > 366 * 86400000) return { ok: false, message: "한 번에 1년까지만 조회할 수 있습니다." };
    return { ok: true, data: await getOkposSales(from, to) };
  } catch (err) {
    console.error("[getOkposDashboard]", err);
    return { ok: false, message: "매출 DB 조회 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요." };
  }
}

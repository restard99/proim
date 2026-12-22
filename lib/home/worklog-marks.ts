import "server-only";
import { createClient } from "@/lib/supabase/server";

// 달력에 표시할 "내가 업무일지를 쓴 날" (최근 1년)
export async function getMyWorklogMarks(): Promise<Record<string, string>> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return {};
  const { data } = await supabase
    .from("daily_reports")
    .select("report_date")
    .eq("author_id", user.id)
    .order("report_date", { ascending: false })
    .limit(366);
  return Object.fromEntries((data ?? []).map((r) => [r.report_date as string, "업무일지"]));
}

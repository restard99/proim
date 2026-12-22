import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { canUploadSeomdeulchaeSales } from "@/components/layout/nav-items";
import { getGrantedHrefs } from "@/lib/auth/menu-access";
import {
  getSalesDashboardMonth,
  getSalesDashboardTrend,
  getSeomdeulchaeSalesRawSummary,
} from "@/app/actions/executive-seomdeulchae-sales";
import { ReportTitle } from "@/components/executive/ReportTitle";
import { SeomdeulchaeSalesDashboard } from "@/components/executive/SeomdeulchaeSalesDashboard";
import { SeomdeulchaeSalesUploadPanel } from "@/components/executive/SeomdeulchaeSalesUploadPanel";

export default async function SeomdeulchaeSalesUploadPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profiles").select("team, role").eq("id", user.id).single();
  if (!profile) redirect("/login");

  const grantedHrefs = await getGrantedHrefs(supabase, user.id);
  if (!canUploadSeomdeulchaeSales(profile.team, profile.role) && !grantedHrefs.has("/executive/sales-upload")) {
    redirect("/");
  }

  const summary = await getSeomdeulchaeSalesRawSummary();

  // 데이터가 있는 가장 최근 달을 기본으로 연다(업로드가 늦으면 이번 달은 비어 있을 수 있다).
  const latestMonth = summary.maxDate?.slice(0, 7) ?? null;
  const [month, trend] = latestMonth
    ? await Promise.all([getSalesDashboardMonth(latestMonth), getSalesDashboardTrend(latestMonth.slice(0, 4))])
    : [null, null];

  return (
    <div className="report-board">
      <header className="rb-head">
        <p className="rb-eyebrow">섬들채</p>
        <h1>매출현황</h1>
        {summary.minDate && (
          <p className="mt-2 text-sm text-white/75">
            업로드된 기간 {summary.minDate.replaceAll("-", ".")} ~ {summary.maxDate?.replaceAll("-", ".")}
          </p>
        )}
      </header>
      <div className="max-w-6xl space-y-5 px-5 py-8 lg:px-8">
        {month && trend && summary.minDate && summary.maxDate && (
          <SeomdeulchaeSalesDashboard
            key={summary.lastUploadedAt}
            initialMonth={month}
            initialTrend={trend}
            minMonth={summary.minDate.slice(0, 7)}
            maxDate={summary.maxDate}
          />
        )}
        <section className="rb-card">
          <ReportTitle title="매출 자료 업로드" />
          <p className="text-sm text-muted">
            섬들채 POS &quot;매출관리 &gt; 매출현황 &gt; 일자별 &gt; 상품별&quot;에서 내려받은 파일을 업로드합니다.
          </p>
          <ul className="mt-1 space-y-0.5 text-xs text-muted">
            <li>· 카드분류 확인: 매출관리 &gt; 승인현황 &gt; 승인현황 &gt; 카드승인현황</li>
            <li>· 면세 확인: 매출관리 &gt; 매출현황 &gt; 당일매출상세현황</li>
          </ul>
          <div className="mt-5">
            <SeomdeulchaeSalesUploadPanel summary={summary} />
          </div>
        </section>
      </div>
    </div>
  );
}

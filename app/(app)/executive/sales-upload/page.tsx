import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { canUploadSeomdeulchaeSales } from "@/components/layout/nav-items";
import { getGrantedHrefs } from "@/lib/auth/menu-access";
import { getSeomdeulchaeSalesRawSummary } from "@/app/actions/executive-seomdeulchae-sales";
import { getOkposDashboard } from "@/app/actions/okpos-sales";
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

  const [summary, sales] = await Promise.all([getSeomdeulchaeSalesRawSummary(), getOkposDashboard()]);

  return (
    <div className="report-board">
      <header className="rb-head">
        <p className="rb-eyebrow">섬들채</p>
        <h1>매출현황</h1>
      </header>
      <div className="max-w-[1480px] space-y-5 px-5 py-8 lg:px-8">
        {sales.ok ? (
          <SeomdeulchaeSalesDashboard initial={sales.data} />
        ) : (
          <p className="rb-card text-sm font-semibold text-crimsond">{sales.message}</p>
        )}
        <section className="rb-card">
          <ReportTitle title="주간업무보고용 매출 자료 업로드" />
          <p className="mb-2 text-sm">
            위 현황판은 매일 자동으로 갱신됩니다. 아래 업로드는 주간업무보고의 섬들채 실적에만 쓰입니다.
          </p>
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

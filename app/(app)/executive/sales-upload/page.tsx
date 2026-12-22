import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { canViewSeomdeulchaeSales } from "@/components/layout/nav-items";
import { getGrantedHrefs } from "@/lib/auth/menu-access";
import { getOkposDashboard } from "@/app/actions/okpos-sales";
import { SeomdeulchaeSalesDashboard } from "@/components/executive/SeomdeulchaeSalesDashboard";

export default async function SeomdeulchaeSalesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profiles").select("team, role").eq("id", user.id).single();
  if (!profile) redirect("/login");

  const grantedHrefs = await getGrantedHrefs(supabase, user.id);
  if (!canViewSeomdeulchaeSales(profile.team, profile.role) && !grantedHrefs.has("/executive/sales-upload")) {
    redirect("/");
  }

  const sales = await getOkposDashboard();

  return (
    <div className="report-board">
      <header className="rb-head">
        <p className="rb-eyebrow">섬들채</p>
        <h1>매출현황</h1>
      </header>
      <div className="max-w-[1480px] rb-body space-y-5">
        {sales.ok ? (
          <SeomdeulchaeSalesDashboard initial={sales.data} />
        ) : (
          <p className="rb-card text-sm font-semibold text-crimsond">{sales.message}</p>
        )}
      </div>
    </div>
  );
}

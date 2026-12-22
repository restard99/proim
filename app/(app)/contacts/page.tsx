import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ContactList } from "@/components/contacts/ContactList";

export default async function ContactsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // 같은 회사(테넌트)의 승인된 계정만 조회 정책이 돌려준다.
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, team, role")
    .eq("status", "approved")
    .order("team")
    .order("full_name");

  return (
    <div className="gw-page">
      <h1 className="gw-page-title">전사 주소록</h1>
      {error ? (
        <p className="mt-6 text-sm text-crimsond">주소록을 불러오지 못했습니다. 새로고침해 주세요.</p>
      ) : (
        <ContactList people={data ?? []} />
      )}
    </div>
  );
}

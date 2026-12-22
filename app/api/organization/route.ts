import { createClient } from "@/lib/supabase/server";

export type OrgPerson = { id: string; name: string; team: string | null; role: string };

// 조직도에 쓰는 직원 목록. 같은 회사의 승인된 계정만 조회 정책이 돌려준다.
export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("id, full_name, team, role").eq("status", "approved").order("full_name");
  if (error) return Response.json({ error: true }, { status: 503 });
  const people: OrgPerson[] = data.map((p) => ({ id: p.id, name: p.full_name ?? "이름 없음", team: p.team, role: p.role ?? "" }));
  return Response.json(people, { headers: { "Cache-Control": "no-store" } });
}
